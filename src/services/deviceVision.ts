import type {Detection} from '@mediapipe/tasks-vision';
import type {ImageAnalysis, IndexedAsset} from './picfinderEngine';

import {nearBoundary} from './people';
const OLD_DEVICE_MODEL = 'EfficientDet-Lite0 · lokal';
export const DEVICE_MODEL = 'EfficientDet-Lite0 · lokal v2';
export const COLOR_MODEL = 'Lokal färganalys';
const categories:Record<string,string> = {
  person:'person', bicycle:'cykel', car:'bil', motorcycle:'motorcykel', airplane:'flygplan',
  bus:'buss', train:'tåg', truck:'lastbil', boat:'båt', 'traffic light':'trafikljus',
  'fire hydrant':'brandpost', 'stop sign':'stoppskylt', 'parking meter':'parkeringsautomat',
  bench:'bänk', bird:'fågel', cat:'katt', dog:'hund', horse:'häst', sheep:'får', cow:'ko',
  elephant:'elefant', bear:'björn', zebra:'zebra', giraffe:'giraff', backpack:'ryggsäck',
  umbrella:'paraply', handbag:'handväska', tie:'slips', suitcase:'resväska', frisbee:'frisbee',
  skis:'skidor', snowboard:'snowboard', 'sports ball':'boll', kite:'drake', 'baseball bat':'basebollträ',
  'baseball glove':'basebollhandske', skateboard:'skateboard', surfboard:'surfbräda',
  'tennis racket':'tennisracket', bottle:'flaska', 'wine glass':'vinglas', cup:'kopp',
  fork:'gaffel', knife:'kniv', spoon:'sked', bowl:'skål', banana:'banan', apple:'äpple',
  sandwich:'smörgås', orange:'apelsin', broccoli:'broccoli', carrot:'morot', 'hot dog':'varmkorv',
  pizza:'pizza', donut:'munk', cake:'tårta', chair:'stol', couch:'soffa', 'potted plant':'krukväxt',
  bed:'säng', 'dining table':'bord', toilet:'toalett', tv:'tv', laptop:'dator', mouse:'datormus',
  remote:'fjärrkontroll', keyboard:'tangentbord', 'cell phone':'mobiltelefon', microwave:'mikrovågsugn',
  oven:'ugn', toaster:'brödrost', sink:'diskho', refrigerator:'kylskåp', book:'bok', clock:'klocka',
  vase:'vas', scissors:'sax', 'teddy bear':'nalle', 'hair drier':'hårtork', toothbrush:'tandborste'
};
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
  if(h<45)return high<161?'brun':low>139?'beige':'orange';
  if(h<69)return 'gul';
  if(h<168)return 'grön';
  if(h<192)return 'turkos';
  if(h<255)return 'blå';
  return h<309?'lila':'rosa';
}

function palette(image:Pixels,box?:Detection['boundingBox']) {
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
    if(data[i+3]<160)continue;
    const c=color(data[i],data[i+1],data[i+2]);
    counts.set(c,(counts.get(c)||0)+1);n++;
  }
  return [...counts].filter(([,v])=>v>=n*(box?.width?0.25:0.105))
    .sort((a,b)=>b[1]-a[1]).slice(0,box?2:3).map(([c])=>c);
}

export function describeDevicePhoto(pixels:Pixels,detections:Detection[]):ImageAnalysis {
  const dominantColors=palette(pixels);
  const tags=new Set<string>();
  const items=detections.flatMap(d=>{
    const c=d.categories[0], b=d.boundingBox;
    if(!b||!c||c.score<0.44||!Object.hasOwn(categories,c.categoryName))return [];
    const key=c.categoryName,name=categories[key];
    tags.add(name);
    for(const word of extraTags[key]||[])tags.add(word);
    const x=(b.originX+b.width/2)/pixels.width, y=(b.originY+b.height/2)/pixels.height;
    const locationInFrame=x<0.36?'vänster':x>0.64?'höger':'mitten';
    const attributes=palette(pixels,b);
    if(key==='person' && nearBoundary(b,pixels.width,pixels.height)){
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
  const description=names.map(name=>{
    const count=items.filter(o=>o.name===name).length;
    if(name==='person')return count===1?'1 person':count+' personer';
    return count>1?name+' ('+count+')':name;
  }).join(' · ')+(partial?' · '+partial+' vid bildkanten':'');
  return {
    description:description || '', primarySubject:names[0], mediaType:'foto', scene:[],
    dominantColors, relations:[...new Set(relations)], tags:[...tags],
    objects:items.map(({name,locationInFrame,attributes})=>({name,count:1,locationInFrame,attributes}))
  };
}

export function needsDeviceIndex(a:IndexedAsset) {
  return !!a.isUserUpload && (!a.analysis || a.analysisModel===COLOR_MODEL || a.analysisModel===OLD_DEVICE_MODEL) &&
    /^data:image\/(?:jpeg|png|webp|avif|gif);base64,/i.test(a.thumbnailUrl || a.imageUrl);
}

export function attachDeviceAnalysis(a:IndexedAsset, analysis:ImageAnalysis, colorOnly:boolean):IndexedAsset {
  if(!needsDeviceIndex(a) || (colorOnly&&a.analysisModel===OLD_DEVICE_MODEL))return a;
  return {...a, analysis, analysisModel:colorOnly?COLOR_MODEL:DEVICE_MODEL,
    indexedAt:new Date().toISOString(), status:'indexed',lastError:undefined};
}
