import type {Detection} from '@mediapipe/tasks-vision';
type Box = NonNullable<Detection['boundingBox']>;
export type Region={x:number;y:number;width:number;height:number};
type Person = Detection & {boundingBox: Box};
function person(d:Detection): d is Person {
  return !!d.boundingBox && d.boundingBox.width>0 && d.boundingBox.height>0 && d.categories[0]?.categoryName==='person';
}
function overlap(a:Box,b:Box){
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
