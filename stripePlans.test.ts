import {test} from 'node:test';
import assert from 'node:assert/strict';
import {StripePlans} from './stripePlans.ts';
import {randomBytes} from 'node:crypto';

function fixture(){
 const opts={key:randomBytes(32).toString('hex'),production:true,link:'plink_abc',price:'price_pro',url:'https://buy.stripe.com/abc'};
 const price={id:opts.price,unit_amount:6900,currency:'sek',recurring:{interval:'month',interval_count:1}};
 const item={price,quantity:1,current_period_end:Math.floor(Date.now()/1000)+86400};
 const sub={id:'sub1',livemode:true,status:'active',items:{data:[item]}};
 const session={id:'cs_live_session',livemode:true,payment_link:opts.link,mode:'subscription',status:'complete',
   payment_status:'paid',subscription:sub.id,amount_total:6900,currency:'sek',client_reference_id:''};
 let retrieves=0,lists=0,paid=false;
 const client={
  checkout:{sessions:{
    retrieve:async(id:string)=>{retrieves++;assert.equal(id,session.id);return session},
    list:async function*(args:any){lists++;assert.equal(args.payment_link,opts.link);if(paid)yield session}
  }},
  subscriptions:{retrieve:async()=>sub,list:async()=>({data:[]})},
  paymentLinks:{retrieve:async()=>({active:true,livemode:true,url:opts.url}),listLineItems:async()=>({data:[item]})}
 };
 const start=()=>new StripePlans(client as any,opts);
 let cookie='';
 const response=(holder='alice')=>({locals:{holder},cookie:(k:string,v:string,params:any)=>{
   assert.ok(params.secure && params.httpOnly && params.sameSite==='lax');
   cookie=k+'='+v;
 }}) as any;
 const server=start();
 const ref=new URL(server.begin(response())).searchParams.get('client_reference_id')!;
 session.client_reference_id=ref;
 const read=async(s=server,browser='alice',value=cookie)=>{
  const res=response(browser);
  let done=0;
  await s.restore({headers:{cookie:value}} as any,res,()=>{done++});
  assert.equal(done,1);
  return !!res.locals.stripePro;
 };
 const notify=()=>server.notify({type:'checkout.session.completed',livemode:true,data:{object:session}} as any);
 return {price,sub,item,server,start,session,read,notify,client,ref,initial:cookie,paid:()=>paid=true,calls:()=>({lists,retrieves})};
}
test('real price, interval, link and mode required by checkout',async()=>{
 const f=fixture();
 assert.equal(await f.start().ready(),true);
 f.price.unit_amount=7000;
 assert.equal(await f.start().ready(),false);
 f.price.unit_amount=6900;f.price.recurring.interval='year';
 assert.equal(await f.start().ready(),false);
});
test('recover from Stripe after empty server restart before or after a webhook',async()=>{
 const f=fixture();
 assert.equal(await f.read(),false);
 f.paid();f.notify();f.notify();
 assert.equal(await f.read(),true);
 assert.equal(await f.read(f.start()),true);
 assert.deepEqual(f.calls(),{lists:1,retrieves:2});
 assert.equal(await f.read(f.start(),'alice',f.initial),true);
 assert.equal(f.calls().lists,2);
});
test('mismatched browser, forged ticket and wrong Stripe references cannot unlock',async()=>{
 const f=fixture();f.paid();
 assert.equal(await f.read(f.start(),'bob'),false);
 assert.equal(await f.read(f.start(),'alice',f.initial+'0'),false);
 assert.equal(f.calls().lists,0);
 for(const change of [{livemode:false},{payment_status:'unpaid'},{amount_total:5},{currency:'usd'},{client_reference_id:'other'},{mode:'payment'},{status:'open'},{payment_link:'plink_other'}]){
   const original={...f.session};Object.assign(f.session,change);
   assert.equal(await f.read(f.start()),false);
   Object.assign(f.session,original);
 }
 assert.equal(await f.read(f.start()),true);
});
test('expired, past due, changed price and revoked subscriptions fail closed after restarts',async()=>{
 const f=fixture();f.paid();f.notify();
 assert.equal(await f.read(),true);
 f.sub.status='canceled';
 f.server.notify({type:'customer.subscription.deleted',livemode:true,data:{object:f.sub}} as any);
 f.notify();
 assert.equal(await f.read(),false);
 assert.equal(await f.read(f.start()),false);
 f.sub.status='past_due';
 assert.equal(await f.read(f.start()),false);
 f.sub.status='active';f.price.id='price_other';
 assert.equal(await f.read(f.start()),false);
 f.price.id='price_pro';f.item.current_period_end=1;
 assert.equal(await f.read(f.start()),false);
});
test('invoices invalidate stale decisions; unavailable Stripe grants nothing',async()=>{
 const f=fixture();f.paid();f.notify();
 assert.equal(await f.read(),true);
 f.server.notify({type:'invoice.paid',livemode:true,data:{object:{parent:{subscription_details:{subscription:f.sub.id}}}}} as any);
 f.client.subscriptions.retrieve=async()=>{throw new Error('unavailable')};
 assert.equal(await f.read(),false);
});
