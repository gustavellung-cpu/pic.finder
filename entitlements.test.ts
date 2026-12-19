import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Entitlements} from './entitlements.ts';
const make=()=>new Entitlements(':memory:',true,'fixture',false);
const time=Date.UTC(2026,0,31);
const event={type:'checkout.session.completed',created:time/1000,livemode:true,data:{object:{mode:'subscription',subscription:'sub_fixture',id:'checkout',currency:'sek',amount_total:6900,payment_status:'paid'}}};
test('only paid, live, matching checkouts grant a browser-scoped month',()=>{
 const db=make();
 db.acceptedEvent(event);
 db.bind('checkout','a');db.bind('checkout','b');
 db.acceptedEvent({...event,livemode:false});
 for(const change of [{amount_total:0},{currency:'usd'},{payment_status:'unpaid'},{mode:'payment'}])
  db.acceptedEvent({...event,data:{object:{...event.data.object,...change}}});
 assert.equal(db.active('a',time),false);
 db.acceptedEvent(event);
 assert.equal(db.active('a',time),true);
 assert.equal(db.active('b',time),false);
 db.acceptedEvent({...event,created:time/1000+86400});
 assert.equal(db.active('a',Date.UTC(2026,1,28)),false);
});
test('renewal and cancellation cannot be replayed to reopen a terminated plan',()=>{
 const db=make();db.bind('checkout','a');db.acceptedEvent(event);
 const renew={type:'invoice.paid',created:Date.UTC(2026,1,28)/1000,livemode:true,data:{object:{status:'paid',subscription:'sub_fixture',currency:'sek',amount_paid:6900,billing_reason:'subscription_cycle',lines:{data:[{period:{end:Date.UTC(2026,2,28)/1000}}]}}}};
 db.acceptedEvent(renew);assert.ok(db.active('a',Date.UTC(2026,2,1)));
 db.acceptedEvent({...event,type:'customer.subscription.deleted',data:{object:{id:'sub_fixture'}}});
 db.acceptedEvent(renew);db.acceptedEvent(event);
 assert.equal(db.active('a',Date.UTC(2026,2,1)),false);
});
test('atomic quota resets daily',()=>{
 const db=make();
 assert.ok(db.consume('a',time));assert.ok(db.consume('a',time));
 assert.equal(db.consume('a',time),false);assert.ok(db.consume('a',time+86400000));
});
test('forged Pro flag and cookie rotation cannot bypass quota; rerank is bound and single use',()=>{
 const db=make();let ticket='';
 function run(path:string,holder:string,query:string,rerank=false){
  let result=0;
  const req={method:'POST',path,body:{isPro:true,query,rerank},get:()=>ticket};
  const res={once:()=>{},locals:{holder,network:'n'},set:(_:string,value:string)=>{ticket=value},status:(code:number)=>{result=code;return {json:()=>{}}}};
  db.guard(req as any,res as any,()=>{result=200});return result;
 }
 assert.equal(run('/search/semantic','a','cat'),200);
 assert.equal(run('/ask-library/stream','a','q'),200);
 assert.equal(run('/ASK-LIBRARY/','b','q'),402);
 assert.equal(run('/search/semantic','b','cat',true),402);
 assert.equal(run('/search/semantic','a','dog',true),402);
 assert.equal(run('/search/semantic','a','cat',true),200);
 assert.equal(run('/search/semantic','a','cat',true),402);
 db.bind('paid','a',Date.now()+10000);
 assert.equal(run('/ask-library','a','q'),200);
});

test('return verification requires paid webhook and original browser',()=>{
 const db=make();
 db.bind('checkout','a');
 assert.equal(db.confirmed('checkout','a'),false);
 db.acceptedEvent({...event,created:Math.floor(Date.now()/1000)});
 assert.equal(db.confirmed('checkout','a'),true);
 assert.equal(db.confirmed('checkout','b'),false);
 assert.equal(db.confirmed('different','a'),false);
});
