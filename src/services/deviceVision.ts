import type {Detection} from '@mediapipe/tasks-vision';
import type {ImageAnalysis, IndexedAsset} from './picfinderEngine';

import {categories} from './photoVocabulary';
import {nearBoundary} from './people';
export const FALLBACK_MODEL = 'EfficientDet-Lite0 · lokal v4';
const legacyModels = new Set(['EfficientDet-Lite0 · lokal','EfficientDet-Lite0 · lokal v2','EfficientDet-Lite0 · lokal v3',FALLBACK_MODEL]);
export const DEVICE_MODEL = 'EfficientDet-Lite2 + Lite0 · lokal v5';
export const COLOR_MODEL = 'Lokal färganalys';
const extraTags:Record<string,string[]> = {
  person:['människa','folk'], dog:['djur','husdjur','vovve'], cat:['djur','husdjur','kisse'],
  bicycle:['fordon'], car:['fordon'], bus:['fordon'], truck:['fordon'], airplane:['flyg'],
  'cell phone':['mobil','telefon'], laptop:['laptop','bärbar dator'], couch:['soffa'], cup:['mugg'],
  sandwich:['macka','mat'], pizza:['mat'], cake:['fika'], bottle:['flaska'], 'potted plant':['växt']
};
export type Pixels = Pick<ImageData,'width'|'height'|'data'>;
function color(r:number,g:number,b:number) {
  const high=Math.max(r,g,b), low=Math.min(r,g,b), delta=high-low;
  if(high<49)return 'svart';
  if(delta<Math.max(14,high*0.14))return high>214?'vit':high<72?'svart':'grå';
  const h=((high===r?(g-b)/delta:high===g?2+(b-r)/delta:4+(r-g)/delta)*60+360)%360;
  if(h<15||h>=345)return high>190&&low>105?'rosa':'röd';
  if(h<41)return high<161?'brun':low>139?'beige':'orange';
  if(h<69)return 'gul';
  if(h<168)return 'grön';
  if(h<192)return 'turkos';
  if(h<255)return 'blå';
  return h<309?'lila':'rosa';
}

function palette(image:Pixels,box?:Detection['boundingBox'],mask?:Uint8Array) {
  const {width:w,height:h,data}=image;
  const counts=new Map<string,number>();
  // The centre of a detection is less likely to include the background.
  const x0=box?Math.max(0,Math.floor(box.originX+box.width*.22)):0;
  const x1=box?Math.min(w,Math.ceil(box.originX+box.width*.78)):w;
  const y0=box?Math.max(0,Math.floor(box.originY+box.height*.22)):0;
  const y1=box?Math.min(h,Math.ceil(box.originY+box.height*.78)):h;
  let n=0;
  for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){
    const i=4*(y*w+x);
    if(data[i+3]<160 || mask?.[y*w+x])continue;
    const c=color(data[i],data[i+1],data[i+2]);
    counts.set(c,(counts.get(c)||0)+1);n++;
  }
  // Don't infer the backdrop from tiny gaps between subjects.
  if(mask && n<w*h*.025)return [];
  return [...counts].filter(([,v])=>v>=n*(mask?0.24:box?.width?0.25:0.105))
    .sort((a,b)=>b[1]-a[1]).slice(0,box?2:3).map(([c])=>c);
}

// Brightness describes these pixels, not a time of day or the colour of
// an individual object. Ignore transparent padding and isolated light spots.
function lowLight({data,width,height}:Pixels) {
  let total=0, dark=0, sum=0;
  const stride=Math.max(1,Math.floor(Math.min(width,height)/64));
  for(let y=0;y<height;y+=stride)for(let x=0;x<width;x+=stride){
    const i=4*(y*width+x);
    if(data[i+3]<160)continue;
    const value=(54*data[i]+183*data[i+1]+19*data[i+2])/256;
    total++;
    sum+=value;
    if(value<75)dark++;
  }
  return total>0&&dark/total>=.68&&sum/total<72;
}

export function describeDevicePhoto(pixels:Pixels,detections:Detection[],options?:{refined:boolean,uncertainPeople:boolean}):ImageAnalysis {
  const dominantColors=palette(pixels);
  const tags=new Set<string>();
  if(lowLight(pixels))tags.add('mörk');
  const {width,height}=pixels;
  const mask=new Uint8Array(width*height);
  const items=detections.flatMap(d=>{
    const c=d.categories[0], b=d.boundingBox;
    if(!b||!c||c.score<(options?.refined ? .24 : .33)||!Object.hasOwn(categories,c.categoryName))return [];
    const key=c.categoryName,name=categories[key];
    const x0=Math.max(0,Math.floor(b.originX)),x1=Math.min(width,Math.ceil(b.originX+b.width));
    for(let row=Math.max(0,Math.floor(b.originY));row<Math.min(height,b.originY+b.height);row++){
      mask.fill(1,row*width+x0,row*width+x1);
    }
    tags.add(name);
    for(const word of extraTags[key]||[])tags.add(word);
    const x=(b.originX+b.width/2)/pixels.width, y=(b.originY+b.height/2)/pixels.height;
    const locationInFrame=x<0.36?'vänster':x>0.64?'höger':'mitten';
    const attributes=palette(pixels,b);
    // For a tiny subject, a margin of 2.6% of the photo can be wider than
    // the whole person. Require a small gap relative to the person as well.
    const tiny=options?.refined&&c.score<.50&&b.width*b.height<width*height*.005;
    const touches=!tiny||Math.min(b.originX,width-b.originX-b.width)<=b.width*.24||
      Math.min(b.originY,height-b.originY-b.height)<=b.height*.24;
    if(key==='person' && touches && nearBoundary(b,width,height)){
      attributes.push('delvis','bildkant');
      tags.add('delvis');tags.add('bildkant');
    }
    return [{name,x,y,attributes,locationInFrame,area:b.width*b.height,score:c.score}];
  }).sort((a,b)=>b.area*b.score-a.area*a.score);
  const relations:string[]=[];
  for(const a of items.slice(0,6))for(const b of items.slice(0,6)){
    if(a.name===b.name)continue;
    if(b.x-a.x>0.28)relations.push(a.name+' till vänster om '+b.name,b.name+' till höger om '+a.name);
    if(b.y-a.y>0.32)relations.push(a.name+' ovanför '+b.name,b.name+' under '+a.name);
  }
  const names=[...new Set(items.map(item=>item.name))];
  const partial=items.filter(o=>o.name==='person' && o.attributes.includes('delvis')).length;
  if(items.filter(o=>o.name==='person').length===1 && items.some(o=>o.name==='person' &&
    o.locationInFrame==='mitten' && o.area>width*height*.24)){
    tags.add('porträtt');
    if(dominantColors.length && dominantColors.every(c=>['grå','svart','vit'].includes(c)))tags.add('svartvit');
  }
  const description=names.map(name=>{
    const count=items.filter(o=>o.name===name).length;
    if(name==='person')return (options?.uncertainPeople?'Minst ':'')+(count===1?'1 person':count+' personer');
    return count>1?name+' ('+count+')':name;
  }).join(' · ')+(partial?' · '+partial+' vid bildkanten':'');
  return {
    ...(options?.uncertainPeople?{uncertainPeople:true}:{}),
    description:description || '', primarySubject:names[0], mediaType:'foto', scene:[],
    backgroundColors:items.length?palette(pixels,undefined,mask):[],
    dominantColors, relations:[...new Set(relations)], tags:[...tags],
    objects:items.map(({name,locationInFrame,attributes})=>({name,count:1,locationInFrame,attributes}))
  };
}

export function needsDeviceIndex(a:IndexedAsset) {
  return !!a.isUserUpload && (!a.analysis || a.analysisModel===COLOR_MODEL || legacyModels.has(a.analysisModel||'')) &&
    /^(?:data:image\/(?:jpeg|png|webp|avif|gif);base64,|pf-blob:thumb:)/i.test(a.thumbnailUrl || a.imageUrl);
}

export function attachDeviceAnalysis(a:IndexedAsset, analysis:ImageAnalysis, colorOnly:boolean,refined=true):IndexedAsset {
  if(!needsDeviceIndex(a) || (colorOnly&&legacyModels.has(a.analysisModel||'')) || (!refined&&a.analysisModel===FALLBACK_MODEL&&a.analysis))return a;
  return {...a, analysis, analysisModel:colorOnly?COLOR_MODEL:refined?DEVICE_MODEL:FALLBACK_MODEL,
    indexedAt:new Date().toISOString(), status:'indexed',lastError:undefined};
}
