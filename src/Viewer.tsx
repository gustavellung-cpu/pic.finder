import {useEffect,useRef} from 'react';
import {ChevronLeft, ChevronRight, Heart, Info, X} from 'lucide-react';
import type {IndexedAsset} from './services/picfinderEngine';

type Props={photo:IndexedAsset;index:number;count:number;move:(step:number)=>void;
  favorite:()=>void;details:()=>void;close:()=>void};

export function Viewer({photo,index,count,move,favorite,details,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="pf-viewer" aria-label="Bildvisning"
    onCancel={e=>{e.preventDefault();close()}}
    onKeyDown={e=>{if(e.key==='ArrowRight')move(1);if(e.key==='ArrowLeft')move(-1)}}>
    <header>
      <button className="pf-round" aria-label="Stäng bild" onClick={close}><X/></button>
      <span aria-live="polite">{index+1} av {count}</span>
      <button className="pf-round" aria-label="Favorit" aria-pressed={!!photo.isFavorite} onClick={favorite}><Heart fill={photo.isFavorite?'#ee8ddb':'none'}/></button>
    </header>
    <div className="pf-stage">
      <img key={photo.localIdentifier} src={photo.imageUrl} alt={photo.title} draggable={false}/>
      <button aria-label="Föregående bild" disabled={!index} onClick={()=>move(-1)}><ChevronLeft/></button>
      <button aria-label="Nästa bild" disabled={index>=count-1} onClick={()=>move(1)}><ChevronRight/></button>
    </div>
    <footer><div><h2>{photo.title}</h2><p>{photo.analysis?.description || 'Foto'}</p></div>
      <button className="pf-round" onClick={details} aria-label="Bilddetaljer"><Info/></button></footer>
  </dialog>
}
