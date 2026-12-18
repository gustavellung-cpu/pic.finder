import {createHmac, timingSafeEqual} from 'node:crypto';
import type {Request, Response, NextFunction} from 'express';
import type Stripe from 'stripe';
import {PRO_CURRENCY, PRO_PRICE_ORE} from './src/services/payments.ts';

type Options = {
  key: string;
  production: boolean;
  link: string;
  price: string;
  url: string;
};
type Ticket = {start:number; session?:string};
type Check = {ok:boolean; until:number; session?:string; sub?:string};

// Stripe holds the durable association. Nothing in the browser or a return URL
// is accepted as evidence of payment. The cookie only narrows the lookup.
export class StripePlans {
  private cache=new Map<string,Check>();
  private sessions=new Map<string,string>();
  private inFlight=new Map<string,Promise<Check>>();
  private generation=0;
  private name:string;
  private checkedUntil=0;
  private retryAfter=0;
  private checking?:Promise<boolean>;
  constructor(private client:Stripe|null,private opts:Options){
    this.name=opts.production?'__Host-pf-checkout':'pf-checkout';
  }
  private mac(input:string){
    return createHmac('sha256',this.opts.key).update(input).digest('hex');
  }
  private reference(holder:string){
    return 'pf_'+this.mac('checkout:'+holder);
  }
  private remember(res:Response,holder:string,t:Ticket){
    const value=t.start+'.'+(t.session||'');
    res.cookie(this.name,value+'.'+this.mac('ticket:'+holder+':'+value),{
      httpOnly:true,secure:this.opts.production,sameSite:'lax',path:'/',maxAge:365*86400000
    });
  }
  private read(req:Request,holder:string):Ticket|undefined {
    const value=req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith(this.name+'='))?.slice(this.name.length+1);
    const match=value?.match(/^(\d{10})\.(cs_[a-zA-Z0-9_]{1,250}|)\.([a-f0-9]{64})$/);
    if(!match)return;
    const [,time,session,mac]=match;
    const expected=this.mac('ticket:'+holder+':'+time+'.'+session);
    if(!timingSafeEqual(Buffer.from(mac),Buffer.from(expected)))return;
    return {start:Number(time),session:session||undefined};
  }
  async ready(){
    const {key,link,price,url}=this.opts;
    if(!this.client || key.length<24 || !/^plink_[a-zA-Z0-9]+$/.test(link)
      || !/^price_[a-zA-Z0-9]+$/.test(price) || !/^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_]+$/.test(url))return false;
    if(this.checkedUntil>Date.now())return true;
    if(this.retryAfter>Date.now())return false;
    const client=this.client;
    return this.checking??=Promise.all([
      client.checkout.sessions.list({payment_link:link,limit:1}),
      client.subscriptions.list({price,limit:1}),
      client.paymentLinks.retrieve(link),
      client.paymentLinks.listLineItems(link,{limit:2})
    ]).then(([, ,payment,items])=>{
      const item=items.data[0];
      if(!payment.active || payment.livemode!==this.opts.production || payment.url!==url ||
         items.has_more || items.data.length!==1 || item.quantity!==1 || !this.validPrice(item.price))return false;
      this.checkedUntil=Date.now()+300000;
      return true;
    }).catch(()=>false).then(ok=>{if(!ok)this.retryAfter=Date.now()+60000;return ok}).finally(()=>{this.checking=undefined});
  }
  private validPrice(p:Stripe.Price|null|undefined){
    return p?.id===this.opts.price && p.currency===PRO_CURRENCY && p.unit_amount===PRO_PRICE_ORE
      && p.recurring?.interval==='month' && p.recurring.interval_count===1;
  }
  begin(res:Response){
    const holder=res.locals.holder;
    const url=new URL(this.opts.url);
    url.searchParams.set('client_reference_id',this.reference(holder));
    this.remember(res,holder,{start:Math.floor(Date.now()/1000)-120});
    return url.toString();
  }
  private matches(session:Stripe.Checkout.Session,ref:string){
    return session.livemode===this.opts.production && session.payment_link===this.opts.link
      && session.client_reference_id===ref && session.mode==='subscription' && session.status==='complete'
      && session.payment_status==='paid' && session.amount_total===PRO_PRICE_ORE && session.currency===PRO_CURRENCY
      && typeof session.subscription==='string';
  }
  // Verified events invalidate cached decisions. Never trust event delivery order.
  notify(event:Stripe.Event){
    if(event.livemode!==this.opts.production)return;
    if(event.type==='checkout.session.completed'||event.type==='checkout.session.async_payment_succeeded'){
      const session=event.data.object, ref=session.client_reference_id;
      if(!ref || !/^pf_[a-f0-9]{64}$/.test(ref) || !this.matches(session,ref))return;
      if(this.sessions.size>=2000)this.sessions.delete(this.sessions.keys().next().value!);
      this.sessions.set(ref,session.id);
      this.cache.delete(ref);
    }else if(event.type==='customer.subscription.deleted'||event.type==='invoice.paid'){
      const sub=event.type==='customer.subscription.deleted'?event.data.object.id:
        event.data.object.parent?.subscription_details?.subscription;
      for(const [key,value] of this.cache)if(!sub || value.sub===sub)this.cache.delete(key);
    }else return;
    this.generation++;
  }
  private async verify(ref:string,ticket:Ticket):Promise<Check>{
    const client=this.client!;
    const no=()=>({ok:false,until:Date.now()+15000});
    const validate=async(s:Stripe.Checkout.Session):Promise<Check|undefined>=>{
      if(!this.matches(s,ref))return;
      const sub=await client.subscriptions.retrieve(s.subscription as string);
      const item=sub.items.data[0];
      if(sub.livemode!==this.opts.production || sub.status!=='active'||sub.items.data.length!==1
        || !this.validPrice(item.price) || item.quantity!==1 || !(item.current_period_end*1000>Date.now()))return;
      return {ok:true,session:s.id,sub:sub.id,until:Math.min(Date.now()+300000,item.current_period_end*1000)};
    };
    const exact=ticket.session || this.sessions.get(ref);
    if(exact){
      const session=await client.checkout.sessions.retrieve(exact);
      const result=await validate(session);
      if(result)return result;
      if(ticket.session)return no();
      this.sessions.delete(ref);
    }
    // Covers a missed webhook or a cold start between checkout and the first refresh.
    const params={payment_link:this.opts.link,status:'complete' as const,limit:100,
      created:{gte:ticket.start,lte:ticket.start+86400*2}};
    for await(const session of client.checkout.sessions.list(params)){
      const result=await validate(session);
      if(result)return result;
    }
    if(ticket.start+172800<Date.now()/1000)return {ok:false,until:Date.now()+3600000};
    return no();
  }
  restore=async(req:Request,res:Response,next:NextFunction)=>{
    const holder=res.locals.holder;
    const ticket=this.read(req,holder);
    if(!ticket)return next();
    if(!this.client){res.locals.retryPayment=true;return next()}
    const ref=this.reference(holder);
    let status=this.cache.get(ref);
    if(!status || status.until<=Date.now()){
      const version=this.generation;
      try{
        let pending=this.inFlight.get(ref);
        if(!pending){
          pending=this.verify(ref,ticket).finally(()=>this.inFlight.delete(ref));
          this.inFlight.set(ref,pending);
        }
        status=await pending;
        if(version!==this.generation){res.locals.retryPayment=true;return next()}
        if(this.cache.size>=4000)this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(ref,status);
      }catch{res.locals.retryPayment=true;return next()}
    }
    res.locals.stripePro=status.ok;
    if(status.ok && status.session!==ticket.session)this.remember(res,holder,{...ticket,session:status.session});
    next();
  };
}
