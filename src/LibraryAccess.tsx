import {useEffect, useRef} from 'react';
import {FolderOpen, Images, ShieldCheck, X} from 'lucide-react';
import {apple} from './iPhone';
import './libraryAccess.css';

// A browser only receives the files picked by its user. It never requests
// native photo permissions, even when launched as a home-screen web app.
export const canPickFolder = 'webkitdirectory' in document.createElement('input');
export const libraryAction = 'Tillåt alla bilder';

export function LibraryAccess({onFiles,close}:{
  onFiles:(files:File[])=>void;
  close:()=>void;
}) {
  const box=useRef<HTMLDialogElement>(null);
  const album=useRef<HTMLInputElement>(null);
  const folder=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const dialog=box.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const receive=(e:React.ChangeEvent<HTMLInputElement>)=>{
    const images=Array.from(e.currentTarget.files??[]);
    e.currentTarget.value='';
    if(!images.length)return;
    close();
    onFiles(images);
  };
  return <dialog className="pf-import" aria-labelledby="access-title" ref={box}
    onClick={e=>{if(e.target===box.current)close()}} onCancel={e=>{e.preventDefault();close()}}>
    <section>
      <header>
        <span><Images size={22} aria-hidden="true"/></span>
        <h2 id="access-title">Hela biblioteket</h2>
        <button type="button" aria-label="Stäng bildåtkomst" onClick={close}><X size={20}/></button>
      </header>
      <p>{apple
        ? 'I Safari och på hemskärmen väljer du '+(canPickFolder?'en mapp eller ':'')+'flera foton. För automatisk åtkomst till hela kamerarullen behövs den installerade iPhone-appen.'
        : 'Välj '+(canPickFolder?'en hel bildmapp eller ':'')+'flera foton. Automatisk åtkomst till kamerarullen kräver mobilappen.'}</p>
      {canPickFolder&&<>
        <button className="pf-import-action" onClick={()=>folder.current?.click()}><FolderOpen size={22}/>Lägg till hela mappen</button>
        <input hidden multiple type="file" ref={node=>{folder.current=node;node?.setAttribute('webkitdirectory','')}} onChange={receive}/>
        <p>{apple?'Öppna en bildmapp i Filer och tryck på Öppna.':'Välj mappen med dina bilder, till exempel DCIM.'} Bilder i undermappar följer med. Dubbletter hoppas över när du väljer mappen igen.</p>
      </>}
      <button className="pf-import-action" onClick={()=>album.current?.click()}><Images size={22}/>{apple?'Välj från Bilder':'Välj flera bilder'}</button>
      <input hidden multiple type="file" accept="image/*" ref={album} onChange={receive}/>
      <p>Markera flera bilder samtidigt och bekräfta. Håll PicFinder öppet under importen.</p>
      <footer><ShieldCheck size={18}/><span>Analysen sker på din enhet. Dina original ändras inte.</span></footer>
    </section>
  </dialog>;
}
