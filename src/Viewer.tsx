import {StoredPhoto} from './StoredPhoto';
import {leaveLayer} from './panelMotion';
import {useEffect,useRef,type ReactNode} from 'react';
import {ChevronLeft, ChevronRight, Heart, Info, X} from 'lucide-react';
import type {IndexedAsset} from './services/picfinderEngine';

type Props={photo:IndexedAsset;index:number;count:number;photos?:IndexedAsset[];move:(step:number)=>void;
  android?:boolean;perspectives?:ReactNode;description?:string;showDescription?:()=>void;matchReason?:string;
  favorite:()=>void;details:()=>void;close:()=>void};

export function Viewer({android,photo,index,count,photos,move:advance,favorite,details,close:dismiss,description,perspectives,showDescription,matchReason}:Props){
  const touch=useRef<{x:number;y:number;time:number}|null>(null);
  const stage=useRef<HTMLDivElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const arrival=useRef(0);
  const motion=()=>android && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function close(){
    if(android)leaveLayer(dialog.current,dismiss,true);
    else dismiss();
  }
  function move(step:number){
    if(index+step<0||index+step>=count||!step)return;
    arrival.current=Math.sign(step);
    advance(step);
  }
  function enter(img:HTMLImageElement){
    const side=arrival.current;
    arrival.current=0;
    if(!motion()||!side||!img.animate)return;
    img.animate([
      {transform:'translate3d('+side*36+'%,0,0) scale(.97)',opacity:.35},
      {transform:'none',opacity:1}
    ],{duration:280,easing:'cubic-bezier(.16,.84,.27,1)'});
  }
  function finish(x?:number,y?:number){
    const from=touch.current;
    touch.current=null;
    const img=stage.current?.querySelector('img');
    if(from&&x!=null&&y!=null){
      const dx=x-from.x,dy=y-from.y;
      const fast=performance.now()-from.time<300;
      if(dy>(fast?60:110)&&dy>Math.abs(dx)*1.25)return close();
      const step=dx<0?1:-1;
      if(Math.abs(dx)>(fast?42:78)&&Math.abs(dx)>Math.abs(dy)*1.25&&index+step>=0&&index+step<count)return move(step);
    }
    if(img){
      if(img.style.transform&&motion()&&img.animate){
        img.animate([{transform:img.style.transform},{transform:'none'}],
          {duration:255,easing:'cubic-bezier(.2,.8,.25,1.12)'});
      }
      img.style.transform='';img.style.transition='';
    }
  }
  // A bounded window keeps long libraries from mounting thousands of images.
  const start=Math.max(0,Math.min(index-4,count-9));
  const strip=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const rail=strip.current;
    const active=rail?.querySelector<HTMLButtonElement>('[aria-current]');
    if(!rail||!active)return;
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.scrollTo({left:active.offsetLeft+(active.offsetWidth-rail.clientWidth)/2,behavior:reduce?'auto':'smooth'});
  },[index,count]);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="pf-viewer" aria-label="Bildvisning"
    onCancel={e=>{e.preventDefault();close()}}
    onKeyDown={e=>{if(e.key==='ArrowRight')move(1);if(e.key==='ArrowLeft')move(-1)}}>
    {photos && <StoredPhoto className="pf-ambient" src={photo.thumbnailUrl||photo.imageUrl} alt=""/>}
    <header>
      <button className="pf-round" aria-label="Stäng bild" onClick={close}><X/></button>
      <span aria-live="polite">{index+1} av {count}</span>
      <button className="pf-round" aria-label="Favorit" aria-pressed={!!photo.isFavorite} onClick={favorite}><Heart fill={photo.isFavorite?'#ee8ddb':'none'}/></button>
    </header>
    <div className="pf-stage" ref={stage}
      onTouchStart={e=>{
        if(e.touches.length!==1||(e.target as HTMLElement).closest('button')||(window.visualViewport?.scale||1)>1)return finish();
        if(motion())stage.current?.querySelector('img')?.getAnimations?.().forEach(a=>a.cancel());
        touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY,time:performance.now()};
      }}
      onTouchMove={e=>{
        if(!touch.current||e.touches.length!==1)return finish();
        const img=stage.current?.querySelector('img');
        if(!img||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
        const dx=e.touches[0].clientX-touch.current.x,dy=e.touches[0].clientY-touch.current.y;
        img.style.transition='none';
        const edge=android&&((dx>0&&!index)||(dx<0&&index===count-1));
        const drop=Math.max(0,dy);
        img.style.transform=Math.abs(dx)>Math.abs(dy)?'translate3d('+(edge?dx*.28:dx)+'px,0,0)':
          'translate3d(0,'+drop+'px,0)'+(android?' scale('+(1-Math.min(.17,drop/1050))+')':'');
      }}
      onTouchEnd={e=>finish(e.changedTouches[0]?.clientX,e.changedTouches[0]?.clientY)}
      onTouchCancel={()=>finish()}>
      <StoredPhoto key={photo.localIdentifier} src={photo.imageUrl} alt={photo.title} draggable={false}
        onLoad={android?e=>enter(e.currentTarget):undefined}/>
      <button aria-label="Föregående bild" disabled={!index} onClick={()=>move(-1)}><ChevronLeft/></button>
      <button aria-label="Nästa bild" disabled={index>=count-1} onClick={()=>move(1)}><ChevronRight/></button>
    </div>
    {photos && count>1 && <div ref={strip} className="pf-strip" role="group" aria-label="Bläddra mellan bilder">
      {photos.slice(start,start+9).map((a,i)=><button key={a.localIdentifier}
        aria-current={start+i===index?'true':undefined} aria-label={'Visa bild '+(start+i+1)+' av '+count}
        onClick={()=>move(start+i-index)}>
        <StoredPhoto src={a.thumbnailUrl||a.imageUrl} alt="" draggable={false}/>
      </button>)}
    </div>}
    <footer><div><h2>{photo.title}</h2><p className={matchReason?'ai-match-full':undefined}>{matchReason || description || photo.analysis?.description || 'Foto'}</p>
      {showDescription&&<button className="ai-inspect" onClick={showDescription}><img src="./stars.svg" width="21" alt=""/>AI-beskrivning</button>}
      {perspectives}</div>
      <button className="pf-round" onClick={details} aria-label="Bilddetaljer"><Info/></button></footer>
  </dialog>
}
