import test from 'node:test';
import assert from 'node:assert/strict';
import {scan,collect,cacheRecord,fromPhoto,keyFor,type Cached,type Call,type Row} from './cameraRoll';
import {DEVICE_MODEL,FALLBACK_MODEL} from './deviceVision';
import type {ImageAnalysis,IndexedAsset} from './picfinderEngine';

const photos=(length:number):Row[]=>Array.from({length},(_,slot)=>({
 id:'id-'+slot,slot,created:123,modified:456,width:600,height:400
}));
const demo:ImageAnalysis={mediaType:'foto',description:'katt',objects:[],scene:[],relations:[],tags:[]};
function harness(rows:Row[]){
 const saved=new Map<string,Cached>();
 const store={
   all:async()=>[...saved.values()],
   save:async (a:Cached)=>{saved.set(a.key,a)},
   remove:async (ids:string[])=>{ids.forEach(id=>saved.delete(id))},
   clear:async()=>saved.clear()
 };
 let active=true;
 const reads:number[]=[];
 const call:Call=async(action,fields)=>{
   if(action==='start')return {token:'test',count:rows.length} as any;
   const index=Number(fields?.slot);
   assert.equal(fields?.token,'test');
   if(action==='page')return rows.slice(index,index+100) as any;
   assert.equal(action,'analyze');
   reads.push(index);
   return ('data:image/jpeg;base64,'+index) as any;
 };
 let latest:IndexedAsset[]=[];
 let status:number[]=[];
 const opts={store,call,active:()=>active,cloud:false,
   analyze:async(_src:string)=>({analysis:demo,colorOnly:false}),
   show:(items:IndexedAsset[],_rows:Row[],done:number,reused:number,missed:number)=>{
     latest=items;status=[done,reused,missed];
   }};
 return {opts,reads,saved,items:()=>latest,status:()=>status,stop(){active=false}};
}
test('pages 10,007 PhotoKit identities without reading pixels, despite duplicate creation dates',async()=>{
 const rows=photos(10007), h=harness(rows);
 assert.deepEqual(await collect(h.opts.call,{token:'test',count:rows.length},()=>true),rows);
 assert.deepEqual(h.reads,[]);
});
test('imports every photo once and reuses the saved index after a session change',async()=>{
 const rows=photos(3),h=harness(rows);
 await scan(h.opts);
 assert.deepEqual(h.reads,[0,1,2]);
 for(const a of h.saved.values()){
   assert.equal(a.analysisModel,DEVICE_MODEL);
   assert.doesNotMatch(JSON.stringify(a),/pf-photo|imageUrl|thumbnailUrl|base64/);
 }
 await scan(h.opts);
 assert.deepEqual(h.status(),[3,3,0]);
 assert.deepEqual(h.reads,[0,1,2]);
 rows.unshift({...rows[0],id:'fresh'});rows.forEach((p,i)=>p.slot=i);
 await scan(h.opts);
 assert.deepEqual(h.reads,[0,1,2,0]);
 assert.deepEqual(h.status(),[4,3,0]);
});
test('a fallback is searched immediately and upgraded on a later photo sync',async()=>{
 const h=harness(photos(1));
 await scan({...h.opts,analyze:async()=>({analysis:demo,colorOnly:false,refined:false})});
 assert.equal(h.items()[0].analysisModel,FALLBACK_MODEL);
 await scan(h.opts);
 assert.deepEqual(h.reads,[0,0]);
 assert.equal(h.items()[0].analysisModel,DEVICE_MODEL);
 await scan(h.opts);
 assert.deepEqual(h.status(),[1,1,0]);
});
test('limited access drops removed analyses and refreshes edited photos, retaining annotations',async()=>{
 const rows=photos(4),h=harness(rows);
 await scan(h.opts);
 h.saved.get('ios:id-1')!.searchNotes='Milo';
 rows.splice(2);
 rows[1].modified++;
 await scan(h.opts);
 assert.deepEqual(h.reads,[0,1,2,3,1]);
 assert.deepEqual([...h.saved.keys()],['ios:id-0','ios:id-1']);
 assert.equal(h.items()[1].searchNotes,'Milo');
 rows.length=0;
 await scan(h.opts);
 assert.equal(h.saved.size,0);
 assert.deepEqual(h.items(),[]);
});
test('stale or cancelled enumeration cannot discard a valid index',async()=>{
 const rows=photos(3),h=harness(rows);
 await scan(h.opts);
 h.opts.call=async(action)=> (action==='start'?{count:3,token:'test'}:[]) as any;
 await assert.rejects(scan(h.opts),/Incomplete/);
 assert.equal(h.saved.size,3);
 h.stop();
 await scan(h.opts);
 assert.equal(h.saved.size,3);
});
test('unavailable photos and color-only results are retried without repeating successes',async()=>{
 const h=harness(photos(3)),analyze=h.opts.analyze;
 h.opts.analyze=async value=>{
   if(value.endsWith('0'))throw Error('Not on device');
   return {analysis:demo,colorOnly:value.endsWith('1')};
 };
 await scan(h.opts);
 assert.deepEqual(h.status(),[3,0,2]);
 assert.equal(h.saved.size,1);
 h.opts.analyze=analyze;
 await scan(h.opts);
 assert.deepEqual(h.reads,[0,1,2,0,1]);
 assert.deepEqual(h.status(),[3,1,0]);
});
test('revocation while analyzing keeps the in-flight response out of persistent storage',async()=>{
 const h=harness(photos(2));
 h.opts.analyze=async()=>{h.stop();return {analysis:demo,colorOnly:false}};
 await scan(h.opts);
 assert.equal(h.saved.size,0);
 assert.deepEqual(h.reads,[0]);
});
test('a different snapshot URL keeps valid analysis but a stale model triggers analysis',()=>{
 const row=photos(1)[0],a=fromPhoto(row,'initial');
 const record=cacheRecord(row,{...a,analysis:demo,analysisModel:DEVICE_MODEL});
 assert.equal(record.key,keyFor(row));
 const current=fromPhoto(row,'next',record);
 assert.equal(current.analysis,demo);
 assert.notEqual(current.thumbnailUrl,a.thumbnailUrl);
 assert.equal(fromPhoto(row,'next',{...record,analysisModel:'older'}).status,'pending');
});

test('camera roll keeps failed writes pending and reports basic analysis separately',async()=>{
 const h=harness(photos(3)),write=h.opts.store.save;
 let basic=-1;
 h.opts.store.save=async row=>{
   if(row.key==='ios:id-0')throw Error('Storage interrupted');
   return write(row);
 };
 await scan({...h.opts,analyze:async value=>({analysis:demo,colorOnly:false,refined:!value.endsWith('1')}),
   show:(items,rows,done,reused,missed,partial)=>{
     basic=partial;
     h.opts.show(items,rows,done,reused,missed);
   }});
 assert.equal(basic,1);
 assert.deepEqual(h.status(),[3,0,1]);
 assert.equal(h.items()[0].status,'pending');
 assert.equal(h.items()[1].analysisModel,FALLBACK_MODEL);
 assert.equal(h.items()[2].analysisModel,DEVICE_MODEL);
 h.opts.store.save=write;
 await scan(h.opts);
 assert.deepEqual(h.reads,[0,1,2,0,1]);
 assert.deepEqual(h.status(),[3,1,0]);
 assert.ok(h.items().every(a=>a.analysisModel===DEVICE_MODEL));
});
