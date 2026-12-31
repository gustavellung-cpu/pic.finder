import {useEffect,useRef,useState} from 'react';
import {Check,FolderHeart,Heart,NotebookPen,Trash2,UsersRound,X} from 'lucide-react';
import {StoredPhoto} from './StoredPhoto';
import {leaveLayer} from './panelMotion';
import type {IndexedAsset} from './services/picfinderEngine';
import './photoDetails.css';

type Props={
  photo:IndexedAsset;
  light:boolean;
  close:()=>void;
  save:(photo:IndexedAsset)=>Promise<boolean|undefined>;
  remove?:()=>Promise<void>;
};

export function PhotoDetails({photo,light,close,save,remove}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,working]=useState(false);
  const [error,warn]=useState('');
  useEffect(()=>{
    const box=dialog.current!;
    box.showModal();
    return ()=>box.close();
  },[]);
  const dismiss=()=>{if(!busy)leaveLayer(dialog.current,close)};
  async function change(action:()=>Promise<boolean|undefined>,done=false){
    if(busy)return;
    warn(''); working(true);
    try{
      const ok=await action();
      if(!ok)warn('Kunde inte spara. Kontrollera ledigt utrymme och försök igen.');
      else if(done)leaveLayer(dialog.current,close);
    }catch{warn('Ändringen kunde inte sparas. Försök igen.')}
    finally{working(false)}
  }
  return <dialog aria-labelledby="pf-details-title" ref={dialog} data-theme={light?'light':'dark'}
      className="pf-view pf-meta pf-detail-editor" onCancel={e=>{e.preventDefault();dismiss()}}>
    <div>
      <header><h2 id="pf-details-title">Bilddetaljer</h2>
        <button type="button" aria-label="Stäng" disabled={busy} onClick={dismiss}><X size={21}/></button>
      </header>
      <div className="pf-overview">
        <StoredPhoto src={photo.thumbnailUrl||photo.imageUrl} alt=""/>
        <div><strong>{photo.title}</strong>
          {photo.analysis?.description&&<p>{photo.analysis.description}</p>}
          {!!photo.analysis?.dominantColors?.length&&<p>{photo.analysis.dominantColors.join(' · ')}</p>}
        </div>
      </div>
      <form onSubmit={e=>{
        e.preventDefault();
        const d=new FormData(e.currentTarget);
        void change(()=>save({...photo,searchNotes:String(d.get('notes')).trim(),
          personOrPet:String(d.get('person')).trim(),albumCategory:String(d.get('album')).trim()}),true);
      }}>
        <label><span><NotebookPen/>Egna beskrivningar</span>
          <textarea aria-label="Egna beskrivningar" aria-describedby="pf-notes-guide" name="notes" maxLength={1200} rows={3}
            defaultValue={photo.searchNotes||''} placeholder={'Milo på stranden\nKvällspromenad i Visby'}/>
          <small id="pf-notes-guide">Skriv en beskrivning per rad. Du kan söka med ord från flera rader.</small>
        </label>
        <label><span><UsersRound/>Personer och djur</span>
          <input aria-label="Person" name="person" maxLength={60} defaultValue={photo.personOrPet} placeholder="Namn, separera med komma"/>
        </label>
        <label><span><FolderHeart/>Album</span>
          <input aria-label="Album" name="album" maxLength={60} defaultValue={photo.albumCategory} placeholder="Till exempel Sommarresan"/>
        </label>
        {error&&<p role="alert">{error}</p>}
        <footer>
          <button type="submit" disabled={busy}><Check size={19}/>Spara</button>
          <button type="button" aria-label="Favorit" aria-pressed={!!photo.isFavorite} disabled={busy}
            onClick={()=>void change(()=>save({...photo,isFavorite:!photo.isFavorite}))}>
            <Heart size={20} fill={photo.isFavorite?'currentColor':'none'}/>
          </button>
          {remove&&<button type="button" disabled={busy} aria-label="Ta bort" onClick={async()=>{
            if(!confirm('Ta bort kopian ur PicFinder?'))return;
            working(true);
            try{await remove()}catch{warn('Kunde inte ta bort bilden.');working(false)}
          }}><Trash2 size={20}/></button>}
        </footer>
      </form>
    </div>
  </dialog>;
}
