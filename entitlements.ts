import {buildSearchDocument} from './src/services/picfinderEngine.ts';
import {INITIAL_SAMPLE_PHOTOS} from './src/data/samplePhotos.ts';
const samples=new Set(INITIAL_SAMPLE_PHOTOS.map(a=>buildSearchDocument(a.analysis)));
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, createHmac } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { PRO_CURRENCY, PRO_PRICE_ORE } from './src/services/payments.ts';
import { FREE_SEARCH_LIMIT } from './src/services/subscription.ts';

const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const day=86400000;
function monthEnd(start:number){
  const date=new Date(start), d=date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+2,0);
  date.setUTCDate(Math.min(date.getUTCDate(),d));
  return date.getTime();
}

// The browser receives a random capability. Only its hash is stored on disk.
export class Entitlements {
  db:DatabaseSync;
  constructor(file:string, private prod:boolean, private secret:string, private walletLive:boolean){
    this.db=new DatabaseSync(file);
    this.db.exec(`
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS plans (receipt TEXT PRIMARY KEY, holder TEXT NOT NULL, sub TEXT UNIQUE, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS usage (network TEXT PRIMARY KEY, reset INTEGER NOT NULL, used INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS passes (ticket TEXT PRIMARY KEY, holder TEXT NOT NULL, query TEXT NOT NULL, until INTEGER NOT NULL);
    `);
  }
  proof(text:string){
    return createHmac('sha256',this.secret).update('doc:'+text).digest('hex');
  }
  active(holder:string,now=Date.now()){
    return !!this.db.prepare('SELECT 1 FROM plans WHERE holder=? AND until>?').get(holder,now);
  }
  confirmed(id:string,holder:string){
    return !!this.db.prepare('SELECT 1 FROM plans WHERE receipt=? AND holder=? AND sub IS NOT NULL AND until>?').get(digest(id),holder,Date.now());
  }
  bind(id:string,holder:string,until=0){
    this.db.prepare('INSERT OR IGNORE INTO plans(receipt,holder,until) VALUES(?,?,?)').run(digest(id),holder,until);
  }
  // Called only after the existing signed webhook handler has accepted the event.
  acceptedEvent(event:any){
    if(this.prod && event.livemode!==true) return;
    const o=event.data?.object;
    if(!o || !Number.isSafeInteger(event.created)) return;
    const time=event.created*1000;
    if(event.type==='customer.subscription.deleted' && o.id){
      this.db.prepare('UPDATE plans SET until=-1 WHERE sub=?').run(o.id);
      return;
    }
    if(o.currency!==PRO_CURRENCY) return;
    if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)
        && o.payment_status==='paid' && o.amount_total===PRO_PRICE_ORE && o.mode==='subscription'
        && typeof o.subscription==='string' && typeof o.id==='string'){
      this.db.prepare('UPDATE plans SET sub=?,until=? WHERE receipt=? AND sub IS NULL AND until=0')
        .run(o.subscription,monthEnd(time),digest(o.id));
    }
    if(event.type==='invoice.paid' && o.status==='paid' && o.amount_paid===PRO_PRICE_ORE && o.billing_reason==='subscription_cycle'){
      const id=o.parent?.subscription_details?.subscription ?? o.subscription;
      const end=o.lines?.data?.[0]?.period?.end;
      if(typeof id==='string' && Number.isSafeInteger(end) && end*1000<=time+35*day)
        this.db.prepare('UPDATE plans SET until=max(until,?) WHERE sub=? AND until>0').run(end*1000,id);
    }
  }
  identity=(req:Request,res:Response,next:NextFunction)=>{
    const name=this.prod?'__Host-picfinder':'pf_local';
    const raw=req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
    const valid=raw && /^[a-f0-9]{64}$/.test(raw);
    const token=valid?raw:randomBytes(32).toString('hex');
    if(!valid) res.cookie(name,token,{httpOnly:true,secure:this.prod,sameSite:'lax',path:'/',maxAge:365*day});
    res.locals.holder=digest(token);
    res.locals.network=createHmac('sha256',this.secret).update(req.ip || 'local').digest('hex');
    res.set('Cache-Control','private, no-store');
    next();
  };
  // Observe successful server responses only. No client-supplied receipt grants access.
  observe=(req:Request,res:Response,next:NextFunction)=>{
    const send=res.json.bind(res);
    res.json=(body:any)=>{
      if(res.statusCode===200 && req.method==='POST'){
        const route=req.route?.path;
        if(route==='/api/payments/create-checkout-session' && body?.mode==='live' && typeof body.sessionId==='string')
          this.bind(body.sessionId,res.locals.holder);
        if(route==='/api/payments/google-pay-charge' && body?.verified===true && body.amountSek*100===PRO_PRICE_ORE
          && typeof body.paymentIntentId==='string' && (!this.prod || this.walletLive))
          this.bind(body.paymentIntentId,res.locals.holder,monthEnd(Date.now()));
        if(route==='/api/payments/webhook' && body?.received===true && Buffer.isBuffer(req.body))
          this.acceptedEvent(JSON.parse(req.body.toString('utf8')));
      }
      return send(body);
    };
    next();
  };
  status=(_req:Request,res:Response)=>{
    const {holder,network}=res.locals;
    const row=this.db.prepare('SELECT used FROM usage WHERE network=? AND reset>?').get(network,Date.now());
    res.json({isPro:res.locals.stripePro===true || this.active(holder),verificationPending:!!res.locals.retryPayment,searchesUsed:row?.used || 0});
  };
  consume(network:string,now:number){
    const reset=(Math.floor(now/day)+1)*day;
    return this.db.prepare(`INSERT INTO usage VALUES(?,?,1) ON CONFLICT(network) DO UPDATE SET
      used=CASE WHEN reset<=? THEN 1 ELSE used+1 END,reset=excluded.reset
      WHERE reset<=? OR used<?`).run(network,reset,now,now,FREE_SEARCH_LIMIT).changes===1;
  }
  guard=(req:Request,res:Response,next:NextFunction)=>{
    if(req.method!=='POST') return next();
    const path=req.path.toLowerCase().replace(/\/+$/,'');
    const body=req.body || {};
    const semantic=path==='/search/semantic';
    const doc=path==='/embed' && body.taskType==='RETRIEVAL_DOCUMENT' && !body.imageBase64 && Array.isArray(body.texts) && body.texts.length===1
      && typeof body.texts[0]==='string' && (samples.has(body.texts[0]) || body.proof===this.proof(body.texts[0]));
    if(doc || ![ '/search/semantic','/photos/match','/ask-library','/ask-library/stream','/embed' ].includes(path)) return next();
    const {network,holder}=res.locals;
    const now=Date.now();
    if(res.locals.stripePro===true || this.active(holder,now)) return next();
    const query=digest(String(body.query||'').trim());
    const ticket=req.get('X-PicFinder-Rerank');
    if(semantic && body.rerank && ticket && this.db.prepare('DELETE FROM passes WHERE ticket=? AND holder=? AND query=? AND until>?').run(digest(ticket),holder,query,now).changes) return next();
    this.db.prepare('DELETE FROM passes WHERE until<=?').run(now);
    this.db.prepare('DELETE FROM usage WHERE reset<=?').run(now);
    if(!this.consume(network,now)) return res.status(402).json({code:'QUOTA',message:'Dagens fria AI-sökningar är slut.'});
    // Reserve before calling the provider to close concurrent-request races.
    // A provider outage must not use a free search or leave a reusable rerank pass.
    let passHash='';
    res.once('finish',()=>{
      if(res.statusCode!==429 && res.statusCode<500)return;
      this.db.prepare('UPDATE usage SET used=used-1 WHERE network=? AND reset=? AND used>0')
        .run(network,(Math.floor(now/day)+1)*day);
      if(passHash)this.db.prepare('DELETE FROM passes WHERE ticket=?').run(passHash);
    });
    if(semantic && !body.rerank){
      const token=randomBytes(32).toString('hex');
      passHash=digest(token);
      this.db.prepare('INSERT INTO passes VALUES(?,?,?,?)').run(passHash,holder,query,now+120000);
      res.set('X-PicFinder-Rerank',token);
    }
    next();
  };
}
