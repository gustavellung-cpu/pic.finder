import type {Detection} from '@mediapipe/tasks-vision';
export type Box = NonNullable<Detection['boundingBox']>;
export type Region={x:number;y:number;width:number;height:number;flip?:boolean};
type Person = Detection & {boundingBox: Box};
function person(d:Detection): d is Person {
  return !!d.boundingBox && d.boundingBox.width>0 && d.boundingBox.height>0 && d.categories[0]?.categoryName==='person';
}
export function overlap(a:Box,b:Box){
  const w=Math.min(a.originX+a.width,b.originX+b.width)-Math.max(a.originX,b.originX);
  const h=Math.min(a.originY+a.height,b.originY+b.height)-Math.max(a.originY,b.originY);
  const common=Math.max(w,0)*Math.max(h,0);
  const area=a.width*a.height, other=b.width*b.height;
  return {iou:common/(area+other-common),inside:common/Math.min(area,other)};
}
function same(a:Box,b:Box){
  const {iou,inside}=overlap(a,b);
  return iou>.49 || inside>.78;
}
function edge(b:Box,w:number,h:number){
  const distances=[b.originX/w,1-(b.originX+b.width)/w,b.originY/h,1-(b.originY+b.height)/h];
  const nearest=Math.min(...distances);
  return nearest<.026?distances.indexOf(nearest):-1;
}
export function nearBoundary(b:Box,w:number,h:number){return edge(b,w,h)>=0}

function region(b:Box,w:number,h:number):Region{
  const side=edge(b,w,h),halfW=Math.ceil(w/2),halfH=Math.ceil(h/2);
  if(side===0||side===1)return {x:side?w-halfW:0,y:0,width:halfW,height:h};
  if(side===2||side===3)return {x:0,y:side===3?h-halfH:0,width:w,height:halfH};
  // Give a small or partially obscured subject more resolution, preserving context.
  const width=Math.min(w,Math.ceil(Math.max(.58*w,b.width*1.6)));
  const height=Math.min(h,Math.ceil(Math.max(.68*h,b.height*1.5)));
  return {x:Math.min(w-width,Math.max(0,Math.round(b.originX+(b.width-width)/2))),
    y:Math.min(h-height,Math.max(0,Math.round(b.originY+(b.height-height)/2))),width,height};
}

/** Only proposals in the original image may add a person. A cut at a tile
 * boundary never counts as evidence of truncation in the original photo. */
export function confirmPeople(raw:Detection[],w:number,h:number,inspect:(r:Region)=>Detection[]){
  const confident=raw.filter(d=>d.categories[0]?.score>=.44);
  const found=confident.filter(person);
  const candidates=raw.filter(person).filter(d=>d.categories[0].score>=.24&&d.categories[0].score<.44)
    .sort((a,b)=>Number(nearBoundary(b.boundingBox,w,h))-Number(nearBoundary(a.boundingBox,w,h))||
      b.categories[0].score-a.categories[0].score);
  const tiles=new Map<string,Person[]>();
  for(const candidate of candidates){
    const box=candidate.boundingBox;
    if(found.some(d=>same(box,d.boundingBox))||box.width*box.height<w*h*.002)continue;
    const rect=region(box,w,h);
    const key=JSON.stringify(rect);
    if(!tiles.has(key)){
      if(tiles.size>=2||rect.width*rect.height===w*h)continue;
      const local=inspect(rect).filter(person).map(d=>({...d,boundingBox:{...d.boundingBox,
        originX:rect.x+d.boundingBox.originX,originY:rect.y+d.boundingBox.originY}}));
      tiles.set(key,local);
    }
    const hit=tiles.get(key)!.find(d=>d.categories[0].score>=(nearBoundary(box,w,h) ? .48 : .58)
      && overlap(d.boundingBox,box).iou>=.43 && !found.some(p=>same(d.boundingBox,p.boundingBox)));
    if(hit){
      const confirmed={...candidate,categories:hit.categories};
      found.push(confirmed);confident.push(confirmed);
    }
  }
  return confident;
}

// Map a detection back to the original frame. Any side touching an artificial
// edge of a crop may be an isolated body part, not a separate subject.
function fromCrop(d:Detection, tile:Region, w:number, h:number){
  const b=d.boundingBox;
  if(!b || !d.categories[0] || b.width<=0 || b.height<=0)return;
  const marginX=tile.width*.024, marginY=tile.height*.024;
  if((tile.x>0 && b.originX<=marginX) ||
     (tile.y>0 && b.originY<=marginY) ||
     (tile.x+tile.width<w && b.originX+b.width>=tile.width-marginX) ||
     (tile.y+tile.height<h && b.originY+b.height>=tile.height-marginY))return;
  return {...d,boundingBox:{...b,originX:tile.x+b.originX,originY:tile.y+b.originY}};
}

function adjacentCopies(a:Box,b:Box){
  const {iou,inside}=overlap(a,b);
  if(iou>.42 || inside>.76)return true;
  const dx=Math.abs(a.originX+a.width/2-b.originX-b.width/2);
  const dy=Math.abs(a.originY+a.height/2-b.originY-b.height/2);
  return iou>.27 && dx<Math.min(a.width,b.width)*.32 && dy<Math.min(a.height,b.height)*.32;
}

// Four overlapping views share a single detector. Bound both the extra work and
// the size of the candidate list independently of the size of the original file.
export async function inspectDetails(raw:Detection[],w:number,h:number,
  inspect:(region:Region)=>Detection[],yieldFrame?:()=>Promise<void>){
  // A memory limit on a crop must not discard the original detections.
  const scan=(tile:Region)=>{
    try{return inspect(tile)}
    catch{return []}
  };
  const initial=confirmPeople(raw,w,h,scan);
  if(Math.min(w,h)<96)return initial;
  const width=Math.ceil(w*.62), height=Math.ceil(h*.62);
  const proposals:{hit:Detection & {boundingBox:Box},view:number}[]=[];
  let view=0;
  for(const y of [0,h-height])for(const x of [0,w-width]){
    if(yieldFrame)await yieldFrame();
    const tile={x,y,width,height};
    view++;
    for(const detection of scan(tile)){
      const hit=fromCrop(detection,tile,w,h);
      if(!hit || hit.categories[0].score<.28)continue;
      if(hit.boundingBox.width*hit.boundingBox.height<w*h*.0008)continue;
      proposals.push({hit,view});
    }
  }
  proposals.sort((a,b)=>b.hit.categories[0].score-a.hit.categories[0].score);
  const found=[...initial];
  for(const {hit,view} of proposals){
    const box=hit.boundingBox,{categoryName:name,score}=hit.categories[0];
    if(found.some(d=>d.boundingBox && (d.categories[0].categoryName===name?
       adjacentCopies(box,d.boundingBox):overlap(box,d.boundingBox).iou>.64)))continue;
    const supports=(d:Detection)=>d.categories[0]?.categoryName===name && d.boundingBox &&
      overlap(box,d.boundingBox).iou>=.36;
    const corroborated=raw.some(d=>d.categories[0]?.score>=.20 && supports(d)) ||
      proposals.some(p=>p.view!==view && supports(p.hit));
    const atEdge=name==='person' && nearBoundary(box,w,h);
    const threshold=name==='person'
      ? (corroborated ? (atEdge ? .33 : .36) : (atEdge ? .48 : .55))
      : (corroborated ? .40 : .63);
    if(score<threshold)continue;
    found.push(hit);
  }
  // A second view can recover a missing subject, never inflate an existing
  // count. Require independent spatial agreement in the original coordinates.
  if(yieldFrame)await yieldFrame();
  const mirror=scan({x:0,y:0,width:w,height:h,flip:true});
  const frames=[...raw,...mirror].filter(d=>d.boundingBox && d.categories[0]);
  const evidence=[...frames,...proposals.map(p=>p.hit)];
  for(const d of frames.sort((a,b)=>b.categories[0].score-a.categories[0].score)){
    const c=d.categories[0],b=d.boundingBox;
    if(!b || !c || c.score<.36 || b.width*b.height<w*h*.0003)continue;
    if(found.some(hit=>hit.categories[0].categoryName===c.categoryName ||
       hit.boundingBox && overlap(b,hit.boundingBox).iou>.60))continue;
    const supports=(p:Detection)=>p.boundingBox && p.categories[0]?.categoryName===c.categoryName &&
       p.categories[0].score>=(c.score>=.40 ? .28 : .34) && overlap(p.boundingBox,b).iou>=.60;
    if(!(raw.includes(d)?mirror:raw).some(supports))continue;
    if(evidence.some(p=>p.boundingBox &&
       p.categories[0].categoryName!==c.categoryName && p.categories[0].score>=.34 &&
       overlap(b,p.boundingBox).iou>=.60))continue;
    found.push(d);
  }
  return found;
}
