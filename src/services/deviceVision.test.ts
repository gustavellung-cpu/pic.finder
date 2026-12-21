import assert from 'node:assert/strict';
import test from 'node:test';
import type {Detection} from '@mediapipe/tasks-vision';
import {aiFetch, enableCloudAI, setPaidSession} from '../aiFetch';
import {attachDeviceAnalysis,describeDevicePhoto,needsDeviceIndex,DEVICE_MODEL,COLOR_MODEL} from './deviceVision';
import {computeLexicalScores,type IndexedAsset} from './picfinderEngine';

const sample:IndexedAsset={
  localIdentifier:'photo001',isUserUpload:true,imageUrl:'data:image/jpeg;base64,AAAA',
  title:'IMG_1234',creationDate:'2026-07-14T12:00:00Z',modificationDate:'2026-07-14T12:00:00Z',
  status:'pending',isFavorite:true
};
const pixels=()=>{
  const data=new Uint8ClampedArray(40*20*4);
  for(let i=0;i<800;i++)data.set(i%40<20?[217,8,7,255]:[15,31,222,255],i*4);
  return {data,width:40,height:20};
};
const detection=(categoryName:string,originX:number,score=0.94):Detection=>({
  boundingBox:{originX,originY:1,width:16,height:18,angle:0},
  categories:[{categoryName,score,index:1,displayName:''}],keypoints:[]
});
const matches=(q:string,photo:IndexedAsset)=>Object.keys(computeLexicalScores(q,[photo])).length;

test('local AI is the default even for paid sessions and blocks all remote inference before fetch',async t=>{
  const http=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled')});
  for(const pro of [false,true]){
    setPaidSession(pro);
    for(const path of ['/v1/analyze','/v1/embed','/v1/search/semantic','/v1/ask-library/stream']){
      const response=await aiFetch(path,{method:'POST'});
      assert.equal((await response.json()).code,'LOCAL_MODE');
    }
  }
  assert.equal(http.mock.callCount(),0);
  enableCloudAI(false);setPaidSession(false);
});

test('local detections support Swedish queries, reject weak labels and bind colours to objects',()=>{
  const analysis=describeDevicePhoto(pixels(),[detection('car',2),detection('bus',22),detection('cat',25,0.18)]);
  const photo=attachDeviceAnalysis(sample,analysis,false);
  assert.equal(photo.analysisModel,DEVICE_MODEL);
  assert.equal(photo.isFavorite,true);
  assert.equal(photo.title,sample.title);
  assert.equal(needsDeviceIndex(photo),false);
  for(const query of ['röd bil','blå buss','bil till vänster om buss','buss till höger om bil','bil utan katt'])
    assert.equal(matches(query,photo),1,query);
  for(const query of ['blå bil','röd buss','buss till vänster om bil','katt','buss utan bil'])
    assert.equal(matches(query,photo),0,query);
});

test('counts and exclusions work with several detections in one photo',()=>{
  const photo=attachDeviceAnalysis(sample,describeDevicePhoto(pixels(),[detection('dog',2),detection('dog',22)]),false);
  assert.equal(matches('två hundar',photo),1);
  assert.equal(matches('tre hundar',photo),0);
  assert.equal(matches('husdjur utan hund',photo),0);
});

test('colour-only fallback can retry safely, without indexing external URLs or replacing richer analyses',()=>{
  const a=describeDevicePhoto(pixels(),[]);
  const fallback=attachDeviceAnalysis(sample,a,true);
  assert.equal(fallback.analysisModel,COLOR_MODEL);
  assert.ok(needsDeviceIndex(fallback));
  assert.equal(matches('röd',fallback),1);
  assert.equal(matches('hund',fallback),0);
  assert.equal(needsDeviceIndex({...sample,imageUrl:'https://example.com/image.jpg'}),false);
  assert.equal(needsDeviceIndex({...sample,isUserUpload:false}),false);
  const existing={...sample,analysis:a,analysisModel:'existing'};
  assert.equal(attachDeviceAnalysis(existing,a,false),existing);
});

test('background colours come from pixels outside detections, never from the foreground',()=>{
  const analysis=describeDevicePhoto(pixels(),[detection('car',2)]);
  const photo=attachDeviceAnalysis(sample,analysis,false);
  assert.deepEqual(analysis.backgroundColors,['blå']);
  assert.equal(matches('röd bil på blå bakgrund',photo),1);
  assert.equal(matches('röd bil mot röd bakgrund',photo),0);
  assert.equal(matches('blå bil mot blå bakgrund',photo),0);
});
