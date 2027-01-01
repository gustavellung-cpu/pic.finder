import test from 'node:test';
import assert from 'node:assert/strict';
import type {Detection} from '@mediapipe/tasks-vision';
import {detailViews,inspectWithContext} from './detailDetection';
import {attachDeviceAnalysis,describeDevicePhoto,needsDeviceIndex,DEVICE_MODEL,FALLBACK_MODEL} from './deviceVision';
import {computeLexicalScores,type IndexedAsset} from './picfinderEngine';

function box(x:number,y:number,width:number,height:number,score:number,categoryName='person'):Detection{
  return {boundingBox:{originX:x,originY:y,width,height,angle:0},keypoints:[],
    categories:[{index:0,categoryName,score,displayName:''}]};
}
const pixels={data:new Uint8ClampedArray(400*400*4),width:400,height:400};
const sample:IndexedAsset={title:'IMG_0123',imageUrl:'pf-blob:full:id',thumbnailUrl:'pf-blob:thumb:id',
  localIdentifier:'id',isUserUpload:true,status:'pending',creationDate:'',modificationDate:''};
function match(photo:IndexedAsset,q:string){
  return Object.hasOwn(computeLexicalScores(q,[photo]),photo.localIdentifier);
}

test('views stay inside odd frames and yield before each pass',async()=>{
  for(const [w,h] of [[401,303],[311,515],[64,100]]){
    const tiles=detailViews(w,h);
    assert.equal(tiles.length,w<96?2:7);
    for(const t of tiles)assert.ok(t.x>=0&&t.y>=0&&t.x+t.width<=w&&t.y+t.height<=h);
    let elapsed=0;
    await inspectWithContext([],w,h,()=>[],async()=>{elapsed++});
    assert.equal(elapsed,tiles.length);
  }
});
test('a person in the corner is counted once across overlapping and mirrored views',async()=>{
  const edge=box(0,20,50,100,.32);
  const hits=await inspectWithContext([edge],400,400,r=>{
    if(r.width===400)return [box(1,21,50,100,.52)];
    if(!r.x&&!r.y)return [box(0,19,51,100,.58)];
    // Looks like an arm, cut off by an internal seam of a crop.
    return [box(0,0,30,30,.98)];
  });
  assert.equal(hits.detections.length,1);
  assert.equal(hits.uncertainPeople,false);
  const a=describeDevicePhoto(pixels,hits.detections,{refined:true,uncertainPeople:false});
  assert.equal(a.description,'1 person · 1 vid bildkanten');
});
test('crop positions map to the original and a single weak fragment cannot add a person',async()=>{
  const hits=await inspectWithContext([],400,400,r=>{
    if(r.width===400)return [box(332,320,40,65,.56)];
    if(r.x===152&&r.y===152)return [box(180,168,40,65,.88)];
    if(!r.x&&!r.y)return [box(8,10,12,17,.42)];
    return [];
  });
  assert.deepEqual(hits.detections.map(d=>d.boundingBox),[box(332,320,40,65,.88).boundingBox]);
});
test('independent agreement can recover a weak edge member but not a competing object',async()=>{
  const edge=box(0,176,25,48,.25);
  const result=await inspectWithContext([edge],400,400,r=>{
    if(r.width===400)return [edge];
    if(!r.x)return [box(0,176-r.y,25,48,.25)];
    return [];
  });
  assert.equal(result.detections.length,1);
  const single=await inspectWithContext([edge],400,400,()=>[]);
  assert.equal(single.detections.length,0);
  const rival=box(0,176,25,48,.86,'dog');
  const collision=await inspectWithContext([edge,rival],400,400,r=>r.width===400?[rival,edge]:[]);
  assert.deepEqual(collision.detections.map(d=>d.categories[0].categoryName),['dog']);
});
test('a tentative fifth person permits minimum and group queries but does not assert an exact four',async()=>{
  const strong=[0,80,160,240].map(x=>box(x,20,54,132,.83));
  const maybe=box(330,15,34,98,.29);
  const hits=await inspectWithContext([...strong,maybe],400,400,r=>r.width===400?[...strong,maybe]:[]);
  assert.equal(hits.detections.length,4);
  assert.ok(hits.uncertainPeople);
  const analysis=describeDevicePhoto(pixels,hits.detections,{refined:true,uncertainPeople:true});
  assert.match(analysis.description,/Minst 4 personer/);
  const photo=attachDeviceAnalysis(sample,analysis,false);
  assert.ok(match(photo,'grupp bild på ett gäng personer'));
  assert.ok(match(photo,'minst fyra personer'));
  assert.ok(!match(photo,'fyra personer'));
  assert.ok(!match(photo,'högst fyra personer'));
  assert.ok(!match(photo,'fem personer'));
  assert.ok(match({...photo,searchNotes:'Fyra personer'},'fyra personer'));
});
test('tiny figures near a margin still need evidence of contact with the frame',()=>{
  const a=describeDevicePhoto(pixels,[box(8,100,10,20,.43),box(0,260,10,20,.43)],
    {refined:true,uncertainPeople:false});
  assert.equal(a.description,'2 personer · 1 vid bildkanten');
});
test('an optional model failure leaves a searchable index and enables a future upgrade',()=>{
  const a=describeDevicePhoto(pixels,[box(0,20,80,160,.8)]);
  const fallback=attachDeviceAnalysis(sample,a,false,false);
  assert.equal(fallback.analysisModel,FALLBACK_MODEL);
  assert.ok(needsDeviceIndex(fallback));
  assert.ok(match(fallback,'person'));
  assert.equal(attachDeviceAnalysis(fallback,a,true,false),fallback);
  const ready=attachDeviceAnalysis(fallback,a,false,true);
  assert.equal(ready.analysisModel,DEVICE_MODEL);
  assert.ok(!needsDeviceIndex(ready));
  assert.equal(attachDeviceAnalysis(ready,a,false,false),ready);
});
test('an upright, weak edge proposal needs another detector and an established subject',async()=>{
  const center=box(180,90,90,235,.81);
  const clipped=box(0,115,24,112,.28);
  const verify=(r:{width:number;flip?:boolean})=>r.width===400&&!r.flip?[box(0,113,24,110,.29)]:[];
  const both=await inspectWithContext([center,clipped],400,400,verify);
  assert.equal(both.detections.length,2);
  assert.equal((await inspectWithContext([clipped],400,400,verify)).detections.length,0);
  assert.equal((await inspectWithContext([center,clipped],400,400,()=>[])).detections.length,1);
});
test('a mirrored pair cannot override an intact margin shared by all views',async()=>{
  const reference=box(15,100,55,120,.31);
  const hits=await inspectWithContext([reference],400,400,r=>r.width===400?[box(r.flip?8:9,100,55,120,.5)]:[]);
  assert.equal(hits.detections.length,1);
  const a=describeDevicePhoto(pixels,hits.detections,{refined:true,uncertainPeople:false});
  assert.equal(a.description,'1 person');
});
