import type {Detection} from '@mediapipe/tasks-vision';
import {nearBoundary,overlap, type Box, type Region} from './people';

type Evidence={
  source:Detection; box:Box; label:string; score:number; area:number;
  view:number; full:boolean; edge:boolean; peers:Evidence[]; best:number; other:number; rival:number; rank:number;
};

// One independent full-frame detector (view 0), a higher-resolution pass,
// its reflection, and five overlapping crops. A crop is never a new photo.
export function detailViews(w:number,h:number):Region[]{
  const frame={x:0,y:0,width:w,height:h};
  const views:Region[]=[frame,{...frame,flip:true}];
  if(Math.min(w,h)<96)return views;
  const width=Math.ceil(w*.62),height=Math.ceil(h*.62);
  for(const y of [0,h-height])for(const x of [0,w-width])views.push({x,y,width,height});
  views.push({x:Math.floor((w-width)/2),y:Math.floor((h-height)/2),width,height});
  return views;
}

function record(d:Detection,view:number,r:Region,w:number,h:number):Evidence|undefined {
  const b=d.boundingBox,c=d.categories[0];
  if(!b||!c||!(c.score>=.20)||!(b.width>0&&b.height>0))return;
  // A cut along an internal seam can make a single limb look like a new person.
  const {x,y,width,height}=r;
  if((x>0&&b.originX<width*.025)||(y>0&&b.originY<height*.025)||
     (x+width<w&&b.originX+b.width>width*.975)||(y+height<h&&b.originY+b.height>height*.975))return;
  const area=b.width*b.height/(w*h);
  if(area<.00022)return;
  const box={...b,originX:x+b.originX,originY:y+b.originY};
  return {source:d,box,view,edge:nearBoundary(box,w,h),full:width===w&&height===h,area,label:c.categoryName,score:c.score,
    peers:[],best:0,other:0,rival:0,rank:0};
}

function support(a:Evidence,b:Evidence,iou:number){
  if(a.label!==b.label){
    if(iou>.60)a.rival=Math.max(a.rival,b.score);
    return;
  }
  if(a.view===b.view||iou<(a.label==='person' ? .40 : .45))return;
  a.peers.push(b);
  a.best=Math.max(a.best,b.score);
  if((a.view===0)!==(b.view===0))a.other=Math.max(a.other,b.score);
}
function distinctInSameFrame(a:Evidence,b:Evidence){
  const left=[a,...a.peers],right=[b,...b.peers];
  return left.some(x=>x.full&&right.some(y=>x.view===y.view));
}
function duplicate(a:Evidence,b:Evidence){
  const {iou,inside}=overlap(a.box,b.box);
  if(a.label!==b.label)return iou>.63;
  if(iou>.40)return true;
  const p=a.box,q=b.box;
  const dx=Math.abs(p.originX+p.width/2-q.originX-q.width/2)/Math.min(p.width,q.width);
  const dy=Math.abs(p.originY+p.height/2-q.originY-q.height/2)/Math.min(p.height,q.height);
  // A smaller person behind a larger one needs two separate full-frame
  // boxes and corroboration in another view before both may count.
  const behind=a.label==='person'&&iou<.20&&(dx>.7||dy>.8)&&
    a.best>=.35&&a.score>=.40&&b.best>.33&&b.score>=.40&&distinctInSameFrame(a,b);
  return (inside>.74&&!behind)||(iou>.24&&dx<.32&&dy<.32);
}
function confident(a:Evidence,hasPeople:boolean){
  const {score:s,other,best,rival}=a;
  if(rival>s+.04||(rival>0&&s<.42&&rival>=s-.03))return false;
  const supported=other>=.26, repeated=best>=.26;
  if(a.label!=='person'){
    if((s<.46&&rival>.29)||(!a.full&&s<.60&&best<.30))return false;
    return s>=(supported ? .40 : repeated ? .50 : .64);
  }
  // A wide, low-confidence patch can be a nearby object, or a full-frame
  // reflection may merely repeat the same uncertain edge fragment.
  if(a.area<.012&&a.box.width>=a.box.height&&rival>.30&&s<rival+.12)return false;
  if(a.edge&&a.area>.18&&a.other===0&&s<.57&&!a.peers.some(p=>!p.full))return false;
  if(!a.full&&((rival>=.33&&best<.38)||(!a.peers.length&&s<.67)))return false;
  // Vague, tiny fragments need independent support before they can turn a single portrait into a group.
  if(a.area<.01&&other<.24&&s<.50&&a.box.width>=a.box.height*.60&&a.peers.length<2&&!a.edge)return false;
  // A fragment at the true image edge may have a low score. Require
  // both detectors and at least three other views to agree, with no rival.
  if(a.edge&&a.full&&a.area>=.005&&a.other>=.23&&new Set(a.peers.map(p=>p.view)).size>=3&&!a.rival&&s>=.24)return true;
  if(a.edge&&a.full&&a.peers.length>=2&&a.other>=.23&&s>=.31&&!a.rival)return true;
  const smallGroupMember=a.area<.025&&(hasPeople||(a.peers.length>=2&&best>=.31));
  if(s>=.31&&best>=.29&&(other>=.27||smallGroupMember))return true;
  return s>=(supported ? .34 : repeated ? .42 : .60);
}

export async function inspectWithContext(raw:Detection[],w:number,h:number,
  detect:(r:Region)=>Detection[],yieldFrame?:()=>Promise<void>){
  const evidence:Evidence[]=[];
  function gather(ds:Detection[],r:Region,view:number){
    for(const d of ds.slice(0,40)){
      const hit=record(d,view,r,w,h);
      if(!hit)continue;
      for(const other of evidence){
        const {iou}=overlap(hit.box,other.box);
        if(iou<.40)continue;
        support(hit,other,iou);
        support(other,hit,iou);
      }
      evidence.push(hit);
    }
  }
  const views=detailViews(w,h);
  gather(raw,views[0],0);
  for(const [index,r] of views.entries()){
    if(yieldFrame)await yieldFrame();
    gather(detect(r),r,index+1);
  }
  for(const a of evidence)a.rank=a.score+.23*a.best+.22*a.other+(a.full ? .03 : 0);
  evidence.sort((a,b)=>b.rank-a.rank);
  const accepted:Evidence[]=[];
  let hasPeople=false;
  for(const a of evidence){
    if(!confident(a,hasPeople)||accepted.some(b=>duplicate(a,b)))continue;
    accepted.push(a);
    if(a.label==='person')hasPeople=true;
  }
  // Crops can recover a person cut off at the *actual* frame or a small
  // upright person behind a group. Require separate, consistent evidence.
  if(hasPeople){
    for(const a of evidence){
      if(a.label!=='person'||a.rival>0||a.score<.27||a.best<.23||a.area<=.004)continue;
      if(a.box.height<1.6*a.box.width||accepted.some(b=>duplicate(a,b)||b.label==='person'&&overlap(a.box,b.box).inside>.40))continue;
      const seen=new Set([a,...a.peers].map(p=>p.view)).size;
      const supported=a.other>=.24||seen>=3;
      if(a.edge ? supported : a.score>=.30&&seen>=3&&a.best>=.26)accepted.push(a);
    }
  }
  // Do not change a person's edge label because of a single mirrored view.
  // Prefer a strong overlapping reference box, then a full-frame majority.
  for(const a of accepted){
    if(a.label!=='person')continue;
    const peers=[a,...a.peers].filter(p=>p.full&&p.score>=.30).sort((a,b)=>b.score-a.score);
    const original=peers.find(p=>p.view===0);
    const safelyInside=(p:Evidence)=>Math.min(p.box.originX/w,1-(p.box.originX+p.box.width)/w,
      p.box.originY/h,1-(p.box.originY+p.box.height)/h)>.015;
    // Flipped views share a detector. If the other detector puts the
    // person inside and all boxes leave a margin, avoid inventing a crop.
    const originalFrame=[a,...a.peers].find(p=>p.view===0&&p.score>=.26);
    if(originalFrame&&!originalFrame.edge&&a.edge&&peers.length>=2&&peers.every(safelyInside))a.box=originalFrame.box;
    else if(original?.edge&&original.score>=.54&&overlap(original.box,a.box).iou>=.55)a.box=original.box;
    else if(peers.length>=3&&peers.slice(1).every(p=>p.edge!==peers[0].edge))a.box=peers[1].box;
  }
  // Require a reliable group member before counting very small unconfirmed
  // people in the background. Never infer a precise count from discarded hits.
  // Recheck identity after full-frame votes changed the boxes.
  for(let i=accepted.length-1;i>=0;i--){
    const a=accepted[i];
    if(a.label==='person'&&accepted.slice(0,i).some(b=>b.label==='person'&&overlap(a.box,b.box).iou>.42))accepted.splice(i,1);
  }
  const group=accepted.filter(p=>p.label==='person');
  if(group.length>=3&&!group.some(p=>p.score>=.56)){
    for(let i=accepted.length-1;i>=0;i--){
      const p=accepted[i];
      if(p.label==='person'&&p.area<.01&&p.score<.50&&p.other<.25)accepted.splice(i,1);
    }
  }
  // An unmatched but repeated weak proposal is not an extra person. It
  // prevents treating the visible minimum as an exact count in a crowd.
  const decisive=accepted.filter(p=>p.label==='person').every(p=>p.score>=.66&&p.other>=.38);
  const uncertainPeople=accepted.some(p=>p.label==='person')&&evidence.some(a=>a.label==='person'&&a.score>=.27&&a.best>=(decisive ? .28 : .23)&&a.rival<.34&&
    !accepted.some(b=>b.label==='person'&&overlap(a.box,b.box).iou>.20));
  return {uncertainPeople, detections:accepted.map(a=>({...a.source,boundingBox:a.box}))};
}
