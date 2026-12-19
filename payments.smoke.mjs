// Isolated production HTTP test. Only localhost requests reach a network socket.
import {randomBytes} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {Server} from 'node:http';
import {once} from 'node:events';

const rnd=()=>randomBytes(32).toString('hex');
const secret='whsec_'+rnd();
const local='http://127.0.0.1:39529';
const link='plink_fixture',price='price_pro',url='https://buy.stripe.com/fixture';
Object.assign(process.env,{
 NODE_ENV:'production',APP_URL:'https://example.org',PORT:'39529',RENDER:'true',PRO_CHECKOUT_ENABLED:'true',
 OWNER_ADMIN_PASSCODE:rnd(),SESSION_SIGNING_SECRET:rnd(),AI_ACCESS_CODE:rnd(),
 PICFINDER_DATA_DIR:mkdtempSync(join(tmpdir(),'pf-checkout-')),
 STRIPE_SECRET_KEY:'',STRIPE_READ_KEY:'rk_live_'+rnd(),STRIPE_WEBHOOK_SECRET:secret,
 STRIPE_PRO_PAYMENT_LINK_ID:link,STRIPE_PRO_PRICE_ID:price,STRIPE_PAYMENT_LINK_URL:url,
 OPENAI_API_KEY:'fixture'
});
const now=Math.floor(Date.now()/1000);
const item={price:{id:price,unit_amount:6900,currency:'sek',recurring:{interval:'month',interval_count:1}},quantity:1,current_period_end:now+86000};
const sub={id:'sub_fixture',status:'active',livemode:true,items:{data:[item]}};
const session={id:'cs_live_fixture',livemode:true,subscription:sub.id,payment_link:link,mode:'subscription',
  amount_total:6900,currency:'sek',status:'complete',payment_status:'paid'};
const sdk=new Stripe('fixture');
Object.assign(Object.getPrototypeOf(sdk.paymentLinks),{
 retrieve:async()=>({active:true,livemode:true,url}),listLineItems:async()=>({data:[item]})
});
Object.assign(Object.getPrototypeOf(sdk.subscriptions),{retrieve:async()=>sub,list:async()=>({data:[]})});
Object.assign(Object.getPrototypeOf(sdk.checkout.sessions),{
 retrieve:async()=>session,list:()=>({data:[],async *[Symbol.asyncIterator](){}})
});
const http=globalThis.fetch;
globalThis.fetch=async (target,init)=>{
 const path=new URL(target);
 if(path.origin===local)return http(target,init);
 assert.equal(path.origin,'https://api.openai.com');
 if(path.pathname.startsWith('/v1/models/'))return Response.json({id:path.pathname.split('/').pop()});
 const spec=JSON.parse(init.body);
 if(spec.input==='provider exhausted')
   return Response.json({error:{code:'insufficient_quota',message:'private upstream'}},{status:429});
 if(path.pathname==='/v1/responses'){
   assert.equal(spec.model,'gpt-6.3-astra');
   return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({intent:'hund med tulpan',expandedTerms:['hund']})}]}]});
 }
 assert.equal(path.pathname,'/v1/embeddings');
 assert.equal(spec.model,'text-embedding-3-large');
 return Response.json({data:[{embedding:Array(spec.dimensions).fill(0.5)}]});
};
const request=(path,body,cookie='',headers={})=>fetch(local+path,{
 method:body?'POST':'GET',headers:{'Content-Type':'application/json',cookie,...headers},body:body?JSON.stringify(body):undefined
});
const postEvent=(type,object,valid=true,live=true)=>{
 const body={id:'evt_fixture',object:'event',type,livemode:live,created:now,data:{object}};
 const sig=Stripe.webhooks.generateTestHeaderString({payload:JSON.stringify(body),secret:valid?secret:rnd()});
 return request('/api/payments/webhook',body,'',{'stripe-signature':sig});
};
let server;
const listen=Server.prototype.listen;
Server.prototype.listen=function(...args){server=this;return listen.apply(this,args)};
try{
 await import('./server.ts');
 if(!server.listening)await once(server,'listening');
 const status=async cookie=>(await request('/api/access',null,cookie)).json();
 const info=await (await request('/api/payments/payout-status')).json();
 assert.equal(info.checkoutReady,true);
 assert.equal(info.paymentLinkUrl,undefined);
 const id=(await request('/api/access')).headers.get('set-cookie').split(';')[0];
 const blocked=await request('/v1/search/semantic',{query:'provider exhausted',expandQuery:false,returnQueryVector:true},
   id,{Authorization:'Bearer '+process.env.AI_ACCESS_CODE});
 assert.equal(blocked.status,429);
 assert.equal((await blocked.json()).code,'OPENAI_QUOTA');
 assert.equal((await status(id)).searchesUsed,0);
 const checkout=await request('/api/payments/create-checkout-session',{},id);
 const data=await checkout.json();
 assert.equal(data.mode,'linked');
 const target=new URL(data.checkoutUrl);
 assert.equal(target.origin,'https://buy.stripe.com');
 session.client_reference_id=target.searchParams.get('client_reference_id');
 assert.match(session.client_reference_id,/^pf_[a-f0-9]{64}$/);
 const cookie=id+'; '+checkout.headers.get('set-cookie').split(';')[0];
 const search=()=>request('/v1/search/semantic',{query:'hund med tulpan',returnQueryVector:true},cookie);
 assert.equal((await search()).status,401);
 assert.equal((await postEvent('checkout.session.completed',session,false)).status,400);
 assert.equal((await postEvent('checkout.session.completed',session,true,false)).status,400);
 assert.equal((await status(cookie)).isPro,false);
 assert.equal((await postEvent('checkout.session.completed',session)).status,200);
 assert.equal((await status(cookie)).isPro,true);
 assert.equal((await status(cookie.replace(id,'isPro=true'))).isPro,false);
 assert.equal((await request('/api/payments/create-checkout-session',{},cookie)).status,409);
 for(let i=0;i<3;i++){
   const result=await (await search()).json();
   assert.equal(result.meta?.usedVectors,true);
   assert.equal(result.intent,'hund med tulpan');
   assert.equal(result.queryVector.length,768);
 }
 sub.status='canceled';
 assert.equal((await postEvent('customer.subscription.deleted',sub)).status,200);
 assert.equal((await status(cookie)).isPro,false);
 assert.equal((await search()).status,401);
 console.log('HTTP checkout, signature, Pro, AI search and cancellation passed with provider fixtures.');
}finally{
 Server.prototype.listen=listen;
 server?.closeAllConnections();
 server?.close();
}
