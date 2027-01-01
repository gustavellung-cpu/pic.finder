import {DEVICE_MODEL,FALLBACK_MODEL} from './deviceVision';
import type {IndexedAsset, ImageAnalysis} from './picfinderEngine';

export type Permission='full'|'limited'|'ask'|'denied';
export type Row={id:string,slot:number,created:number,modified:number,width:number,height:number};
export type Cached=Pick<IndexedAsset,'analysis'|'analysisModel'|'indexedAt'|'isFavorite'|'searchNotes'|'personOrPet'|'albumCategory'> & {key:string,version:string};
export type Snapshot={token:string,count:number};
export type Call=<T>(action:string,fields?:Record<string,unknown>)=>Promise<T>;
export const native:Call=(action,fields={})=>{
 const handler=(window as any).webkit?.messageHandlers?.photoLibrary;
 if(location.protocol!=='capacitor:'||!handler)throw Error('PhotoKit unavailable');
 return handler.postMessage({action,...fields});
};
export const keyFor=(row:Row)=>'ios:'+row.id;
const revision=(r:Row)=>[r.modified,r.width,r.height].join('/');
export function cacheRecord(r:Row,a:IndexedAsset):Cached{
 const {analysis,analysisModel,indexedAt,isFavorite,searchNotes,personOrPet,albumCategory}=a;
 return {key:keyFor(r),version:revision(r),analysis,analysisModel,indexedAt,isFavorite,searchNotes,personOrPet,albumCategory};
}
export function fromPhoto(r:Row,token:string,old?:Cached):IndexedAsset{
 const src='pf-photo://'+token+'/'+r.slot;
 const valid=old?.key===keyFor(r)&&old.version===revision(r)&&old.analysisModel===DEVICE_MODEL&&!!old.analysis;
 const date=(n:number)=>new Date(n*1000).toISOString();
 return {localIdentifier:keyFor(r),imageUrl:src+'?large',thumbnailUrl:src,width:r.width,height:r.height,
   title:'Bild '+(r.slot+1),creationDate:date(r.created),modificationDate:date(r.modified),
   isUserUpload:true,isFavorite:old?.isFavorite,searchNotes:old?.searchNotes,personOrPet:old?.personOrPet,
   albumCategory:old?.albumCategory,mediaType:'foto',status:valid?'indexed':'pending',
   ...(valid?{analysis:old.analysis,analysisModel:old.analysisModel,indexedAt:old.indexedAt}:{})};
}

// Keep PhotoKit metadata separate from imported copies and their export path.
let pendingDB:Promise<IDBDatabase>|undefined;
function database(){
 return pendingDB??=new Promise<IDBDatabase>((resolve,reject)=>{
   const req=indexedDB.open('pf-camera-roll-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('photos',{keyPath:'key'});
   req.onerror=()=>{pendingDB=undefined;reject(req.error)};
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();pendingDB=undefined};resolve(db)};
 });
}
async function write(fn:(store:IDBObjectStore)=>void){
 const db=await database();
 return new Promise<void>((ok,fail)=>{
   const tx=db.transaction('photos','readwrite');
   tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error);tx.onerror=()=>fail(tx.error);
   fn(tx.objectStore('photos'));
 });
}
export const cache={
 async all(){
   const db=await database();
   return new Promise<Cached[]>((ok,fail)=>{
     const req=db.transaction('photos').objectStore('photos').getAll();
     req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
   });
 },
 save:(record:Cached)=>write(store=>store.put(record)),
 clear:()=>write(store=>store.clear()),
 remove:(keys:string[])=>write(store=>{for(const key of keys)store.delete(key)})
};

export async function collect(call:Call,session:Snapshot,active:()=>boolean){
 const rows:Row[]=[];
 while(rows.length<session.count){
   if(!active())return null;
   const page=await call<Row[]>('page',{token:session.token,slot:rows.length});
   if(!page.length||page.some((r,i)=>!r.id||r.slot!==rows.length+i))throw Error('Incomplete library');
   rows.push(...page);
 }
 if(rows.length!==session.count||new Set(rows.map(keyFor)).size!==rows.length)throw Error('Invalid library snapshot');
 return active()?rows:null;
}

export async function scan(opts:{
   call:Call,cloud:boolean,active:()=>boolean,store:typeof cache,
   analyze:(src:string)=>Promise<{analysis:ImageAnalysis,colorOnly:boolean,refined?:boolean}>,
   show:(assets:IndexedAsset[],rows:Row[],done:number,reused:number,missed:number,partial:number)=>void
}){
 const {call,active,store,show}=opts;
 const session=await call<Snapshot>('start',{cloud:opts.cloud});
 const rows=await collect(call,session,active);
 if(!rows)return;
 const previous=new Map((await store.all()).map(s=>[s.key,s]));
 if(!active())return;
 const photos=rows.map(r=>fromPhoto(r,session.token,previous.get(keyFor(r))));
 const keys=new Set(photos.map(a=>a.localIdentifier));
 await store.remove([...previous.keys()].filter(k=>!keys.has(k)));
 if(!active())return;
 const reused=photos.reduce((n,a)=>n+Number(a.status==='indexed'),0);
 let done=reused,missed=0,partial=0,last=Date.now();
 show(photos.slice(),rows,done,reused,missed,partial);
 for(const r of rows){
   if(!active())return;
   const item=photos[r.slot];
   if(item.status==='indexed')continue;
   let analysis:ImageAnalysis|undefined,analysisModel=DEVICE_MODEL;
   try{
     const source=await call<string>('analyze',{token:session.token,slot:r.slot});
     if(!active())return;
     const result=await opts.analyze(source);
     if(!result.colorOnly)analysis=result.analysis;
     if(result.refined===false)analysisModel=FALLBACK_MODEL;
   }catch{/* An unavailable iCloud item must not stop later photos. */}
   if(!active())return;
   if(analysis){
     const next={...photos[r.slot],analysis,analysisModel,indexedAt:new Date().toISOString(),status:'indexed' as const};
     try{
       await store.save(cacheRecord(r,next));
       if(!active())return;
       photos[r.slot]=next;
       if(analysisModel===FALLBACK_MODEL)partial++;
     }catch{
       // A transient storage issue must not skip the remaining library.
       // Only the successfully committed rows are eligible for reuse.
       missed++;
     }
   }else missed++;
   done++;
   if(!active())return;
   if(Date.now()-last>=1200||done===photos.length){
     show(photos.slice(),rows,done,reused,missed,partial);
     last=Date.now();
   }
   await new Promise(resolve=>setTimeout(resolve,16));
 }
}
