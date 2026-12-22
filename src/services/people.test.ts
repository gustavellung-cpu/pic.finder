import test from 'node:test';
import assert from 'node:assert/strict';
import type {Detection} from '@mediapipe/tasks-vision';
import {confirmPeople,inspectDetails} from './people';
import {smartAlbums,duplicateSets} from './smartAlbums';
import {attachDeviceAnalysis,describeDevicePhoto,needsDeviceIndex} from './deviceVision';
import {computeLexicalScores,type IndexedAsset} from './picfinderEngine';

const img={width:100,height:100,data:new Uint8ClampedArray(40000)};
const sample:IndexedAsset={localIdentifier:'x',isUserUpload:true,imageUrl:'data:image/jpeg;base64,AAAA',
  title:'IMG_1234',creationDate:'2026-07-14T12:00:00Z',modificationDate:'2026-07-14T12:00:00Z',
  status:'pending',isFavorite:false};
function person(x:number,w:number,score:number,y=30,h=50):Detection{
  return {boundingBox:{originX:x,originY:y,width:w,height:h,angle:0},
    categories:[{categoryName:'person',score,index:1,displayName:''}],keypoints:[]};
}
const strong=[person(8,19,.8),person(28,15,.75),person(83,16,.72)];
const weak=person(0,9,.30,52,29);

test('one additional edge pass recovers a clipped person, never a repeated detection',()=>{
  let passes=0;
  const found=confirmPeople([...strong,weak,weak],100,100,r=>{
    passes++;
    assert.deepEqual(r,{x:0,y:0,width:50,height:100});
    return [person(0,9,.52,49,31),...strong];
  });
  assert.equal(passes,1);assert.equal(found.length,4);
  const a=attachDeviceAnalysis(sample,describeDevicePhoto(img,found),false);
  assert.equal(needsDeviceIndex(a),false);
  for(const query of ['fyra personer','4 människor','personer som bara syns delvis',
    'två delvis synliga personer','två personer vid bildkanten','avskurna personer']){
    assert.ok(computeLexicalScores(query,[a]).x,query);
  }
  for(const query of ['tre personer','en person','tre avskurna personer','utan personer']){
    assert.deepEqual(Object.keys(computeLexicalScores(query,[a])),[],query);
  }
});
test('right and bottom tiles use original coordinates and avoid double counts',()=>{
  const results=confirmPeople([person(93,7,.28),person(44,14,.32,87,13)],100,100,r=>
    r.x===50?[person(43,7,.68)]:[person(44,14,.67,37,13)]);
  assert.equal(results.length,2);
  assert.ok(results.some(d=>d.boundingBox?.originX===93));
  assert.ok(results.some(d=>d.boundingBox?.originY===87));
});
test('a weak edge, a mismatched tile, or a duplicate does not create a person',()=>{
  for(const more of [[],[person(0,9,.35,52,29)],[person(30,10,.87)]]){
    assert.equal(confirmPeople([weak],100,100,()=>more).length,0);
  }
  const both=[person(0,10,.7,50,30),weak];
  assert.equal(confirmPeople(both,100,100,()=>assert.fail()).length,1);
  assert.equal(confirmPeople(strong,100,100,()=>assert.fail()).length,3);
  assert.equal(confirmPeople([],100,100,()=>assert.fail()).length,0);
});
test('small interior subjects require independent confirmation, with a work limit',()=>{
  let passes=0;
  const found=confirmPeople([person(30,10,.34,31,20),weak,person(96,4,.27),person(60,6,.26,95,5)],100,100,()=>{passes++;return []});
  assert.equal(passes,2);assert.equal(found.length,0);
  const one=confirmPeople([person(30,10,.34,31,20)],100,100,r=>[person(30-r.x,10,.7,31-r.y,20)]);
  assert.equal(one.length,1);
});
test('version upgrade preserves previous results on error and never overwrites cloud metadata',()=>{
  const old={...sample,analysis:describeDevicePhoto(img,strong),analysisModel:'EfficientDet-Lite0 · lokal'};
  assert.equal(needsDeviceIndex(old),true);
  assert.equal(attachDeviceAnalysis(old,describeDevicePhoto(img,[]),true),old);
  assert.equal(needsDeviceIndex({...old,analysisModel:'cloud'}),false);
});
test('manual names group without case sensitivity and only exact file duplicates qualify',()=>{
  const a={...sample,personOrPet:'Anna, Leo',duplicateGroup:'sha256-'+'a'.repeat(64),analysis:describeDevicePhoto(img,strong)};
  const b={...a,localIdentifier:'y',isFavorite:true,personOrPet:'anna'};
  const groups=smartAlbums([a,b]);
  assert.equal(groups.get('Namn · Anna')?.length,2);
  assert.equal(groups.get('Namn · Leo')?.length,1);
  assert.equal(groups.get('Personer vid bildkanten')?.length,2);
  assert.deepEqual(duplicateSets([a,b,{...a,localIdentifier:'z',isUserUpload:false}]),[[b,a]]);
  assert.equal(duplicateSets([a,{...b,duplicateGroup:'heuristic'}]).length,0);
});

test('detail scans recover a missed person without counting the same person twice',async()=>{
  let passes=0;
  const found=await inspectDetails([],200,200,r=>{
    passes++;
    // Two views see the same person near the centre, one more at the real left edge.
    if(r.y!==0)return [];
    return [person(89-r.x,21,.58,38,47),...(r.x===0?[person(0,14,.62,20,49)]:[])];
  });
  assert.equal(passes,5);
  assert.equal(found.length,2);
  const a=describeDevicePhoto({...img,width:200,height:200,data:new Uint8ClampedArray(160000)},found);
  assert.equal(a.objects.filter(o=>o.attributes?.includes('delvis')).length,1);
});
test('a seam, weak proposal or zoomed copy is not a new person',async()=>{
  const main=person(32,34,.81,32,55);
  const found=await inspectDetails([main],200,200,r=>r.x||r.y?[]:[
    person(112,12,.87,10,35),person(88,10,.34,16,19),person(36,31,.81,34,52)]);
  assert.deepEqual(found,[main]);
});
test('the v3 index is refreshed only once and survives model failure',()=>{
  const old={...sample,analysis:describeDevicePhoto(img,strong),analysisModel:'EfficientDet-Lite0 · lokal v3',searchNotes:'På resa'};
  assert.equal(needsDeviceIndex(old),true);
  assert.equal(attachDeviceAnalysis(old,describeDevicePhoto(img,[]),true),old);
  const next=attachDeviceAnalysis(old,old.analysis,false);
  assert.equal(next.searchNotes,'På resa');
  assert.equal(needsDeviceIndex(next),false);
});

test('optional crops failing cannot erase the full-frame detections',async()=>{
  assert.deepEqual(await inspectDetails(strong,200,200,()=>{throw Error('canvas unavailable')}),strong);
});

test('mirrored evidence needs a matching label and position and cannot double a headcount',async()=>{
  const marked=(x:number,score:number,name='chair')=>{
    const d=person(x,20,score);
    d.categories[0].categoryName=name;
    return d;
  };
  const seat=marked(50,.41);
  const review=(other:Detection[],start:Detection[]=[seat])=>inspectDetails(start,200,200,r=>r.flip?other:[]);
  assert.deepEqual(await review([marked(51,.33)]),[seat]);
  assert.deepEqual(await review([marked(102,.42)]),[]);
  assert.deepEqual(await review([marked(50,.27)]),[]);
  assert.deepEqual(await review([marked(51,.42,'bench')]),[]);
  assert.deepEqual(await review([marked(51,.38)],[seat,marked(50,.37,'bench')]),[]);
  const p=person(32,18,.74);
  assert.deepEqual(await review([person(92,20,.42)],[p,person(93,20,.37)]),[p]);
});
