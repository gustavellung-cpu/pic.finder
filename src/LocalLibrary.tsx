import {useDeviceIndex} from './services/useDeviceIndex';
import {Gallery} from './Gallery';
import {leaveLayer} from './panelMotion';
import {useEffect, useState, useRef, type Dispatch, type SetStateAction} from 'react';
import {StoredPhoto} from './StoredPhoto';
import {storePhoto} from './services/photoStore';
import {Search,Heart,ImagePlus,Download,Images,X,Trash2,FolderHeart} from 'lucide-react';
import type {IndexedAsset} from './services/picfinderEngine';
import {loadLibraryFromIndexedDB,upsertUserAssetsInIndexedDB,deleteUserAssetsFromIndexedDB,serializeLibraryBackup,requestPersistentStorage,optimizeImageFileForLibrary,isSupportedImageFile} from './services/libraryStorage';
import {DEFAULT_PHOTO_LIBRARIES} from './services/picfinderEngine';
import type {PhotoAssistant} from './AndroidLibrary';

// Only the installed Pages site should register an offline shell. Render and
// native packages have different update mechanisms.
if(location.protocol==='https:' && location.hostname==='gustavellung-cpu.github.io' && 'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
}
// Only the Android entry supplies the cloud hook. Pages and iOS continue to
// bundle a fully local library with no cloud credentials or photo endpoints.
export function createLocalLibrary(useAssistant: (items: IndexedAsset[], set: Dispatch<SetStateAction<IndexedAsset[]>>, loaded: boolean) => PhotoAssistant | undefined){
 return function LocalLibrary(){
 const [items,set]=useState<IndexedAsset[]>([]);
 const [loaded,loadedUI]=useState(false);
 const assistant=useAssistant(items,set,loaded);
 const device=useDeviceIndex(assistant?.missing??items,set,!assistant || (assistant.ready && !assistant.active && !assistant.library.busy));
 const [id,open]=useState(''),[light,setLight]=useState(()=>{
  try{return localStorage.getItem('pf-light')==='1'}catch{return false}
 });
 useEffect(()=>{
   try{localStorage.setItem('pf-light',light?'1':'0')}catch{}
   document.querySelector('meta[name=theme-color]')?.setAttribute('content',light?'#f4f6ff':assistant?'#070b19':'#080e21');
 },[light]);
 const [busy,progress]=useState('Läser biblioteket…'),[notice,announce]=useState('');
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>announce(''),4500);return ()=>clearTimeout(t)},[notice]);
 useEffect(()=>{loadLibraryFromIndexedDB().then(x=>{set(x.userAssets);loadedUI(true)}).catch(()=>announce('Webbläsaren kan inte öppna biblioteket.')).finally(()=>progress(''))},[]);
 const photo=items.find(a=>a.localIdentifier===id);
 async function add(files:File[],folder=false){
  if(busy || assistant?.library.busy)return;
  assistant?.clearSearch();
  const imported: IndexedAsset[]=[];
  announce(''); void requestPersistentStorage();
  const valid=files.filter(isSupportedImageFile);
  const known=new Set(items.map(a=>a.duplicateGroup).filter(Boolean));
  let skipped=0;
  let failed=files.length-valid.length;
  for(const [i,f] of valid.entries()){
   progress('Importerar '+(i+1)+' av '+valid.length);
   try{
    const hash=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
    const duplicateGroup='sha256-'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    if(known.has(duplicateGroup)){skipped++;continue}
    const {dataUrl,thumbnailUrl,width,height}=await optimizeImageFileForLibrary(f,assistant?2048:1440,assistant?0.92:0.84);
    if(!width){const image=new Image();image.src=dataUrl;await image.decode()}
    const date=new Date(f.lastModified||Date.now()).toISOString();
    const a:IndexedAsset={localIdentifier:'user-upload-'+crypto.randomUUID(),imageUrl:dataUrl,thumbnailUrl,width,height,duplicateGroup,
      title:f.name.replace(/\.[^.]+$/,''),libraryId:'default',creationDate:date,modificationDate:date,status:'pending',isUserUpload:true,mediaType:'foto'};
    // The local-only test URL uses the iPhone-compatible data URL format.
    // Android keeps its native file, thumbnail and analysis queue transaction.
    const row=assistant&&!assistant.browserTest?await storePhoto(a):(await upsertUserAssetsInIndexedDB([a],true),a);
    if(!row){skipped++;continue}
    known.add(duplicateGroup);set(old=>[row,...old]);imported.push(row);
   }catch{failed++}
  }
  progress('');
  if(assistant?.active && imported.length && !folder)void assistant.analyze(imported);
  if(skipped)announce('Redan importerade bilder hoppades över ('+skipped+').');
  if(failed)announce(failed+' bilder kunde inte sparas. Kontrollera filformat och ledigt utrymme.');
 }
 async function save(a:IndexedAsset){
  try{await upsertUserAssetsInIndexedDB([a],true);set(old=>old.map(x=>x.localIdentifier===a.localIdentifier?a:x));return true}
  catch{alert('Kunde inte spara ändringen.')}
 }
 async function backup(){
  if(assistant){
   if(busy)return;
   progress('Förbereder export…');
   try {
    const {exportPhotos}=await import('./services/photoBackup');
    if(await exportPhotos(items,progress))announce('Kopian är exporterad.');
   } catch {announce('Kunde inte exportera biblioteket. Kontrollera ledigt utrymme.')}
   finally {progress('')}
   return;
  }
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([serializeLibraryBackup(items,DEFAULT_PHOTO_LIBRARIES)],{type:'application/json'}));
  link.download='PicFinder-bibliotek.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }
 const button='cursor-pointer px-4 py-3 rounded-2xl flex items-center justify-center gap-2 text-sm font-semibold disabled:opacity-50';
 return <>
 <Gallery local device={device} photos={assistant?.photos??items} theme={light?'light':'dark'} toggle={()=>setLight(!light)}
  assistant={assistant} offline={!assistant?.active} switchMode={()=>{}} aiError={false} search={()=>{}}
  busy={(!assistant&&!!busy)||!loaded||!!assistant?.searching} outcome={assistant?.outcome??null}
  removeCopies={async ids=>{
    await deleteUserAssetsFromIndexedDB(ids,true);
    assistant?.removed(ids);
    set(old=>old.filter(a=>!ids.includes(a.localIdentifier)));
    announce('Valda kopior har tagits bort.');
  }}
  upload={add} favorite={id=>{const a=items.find(a=>a.localIdentifier===id);if(a)void save({...a,isFavorite:!a.isFavorite})}}
  open={open} tools={()=>{}} premium={()=>{}} progress={busy} backup={backup}/>
 {notice&&<button className="pf-toast fixed bottom-28 left-1/2 -translate-x-1/2 text-white rounded-2xl p-4" onClick={()=>announce('')}>{notice} ×</button>}
 {photo&&<dialog open aria-label="Bilddetaljer" data-theme={light?'light':'dark'} className={(assistant?'pf-edit ':'')+'pf-view pf-meta fixed inset-0 w-full h-full max-w-none max-h-none bg-slate-950/95 text-white p-5 overflow-auto z-50'}><div className="mx-auto max-w-2xl flex flex-col gap-4">
 {assistant&&<h2>Bilddetaljer</h2>}
 <button className={button+' self-end bg-white/10'} onClick={e=>assistant?leaveLayer(e.currentTarget.closest('dialog'),()=>open('')):open('')}><X/>Stäng</button><StoredPhoto className="object-contain max-h-[50vh] rounded-xl" src={photo.imageUrl} alt={photo.title}/>
 <strong className="break-all">{photo.title}</strong>
 {photo.analysis&&<p>{[photo.analysis.description,...(photo.analysis.dominantColors||[])].filter(Boolean).join(' · ')}</p>}
 <form key={id} className="grid gap-3" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);void save({...photo,searchNotes:String(d.get('notes')).trim(),personOrPet:String(d.get('person')).trim(),albumCategory:String(d.get('album')).trim()}).then(ok=>{if(ok)open('')})}}>
 <input aria-label="Person" className="bg-white/10 p-3 rounded-xl" name="person" maxLength={60} defaultValue={photo.personOrPet} placeholder="Namn, separera med komma"/>
 <input aria-label="Album" className="bg-white/10 p-3 rounded-xl" name="album" maxLength={60} defaultValue={photo.albumCategory} placeholder="Album"/>
 <label className="grid gap-1.5 text-sm font-medium">
   Egna beskrivningar
   <textarea aria-label="Egna beskrivningar" name="notes" maxLength={1200} rows={3}
    className="w-full rounded-xl border border-current/15 bg-slate-400/10 p-3 text-base font-normal"
    defaultValue={photo.searchNotes || ''} placeholder={'Milo på stranden\nKvällspromenad i Visby'}/>
   <span className="text-xs font-normal opacity-80">En beskrivning per rad. Du kan söka på ord från flera rader.</span>
  </label>
 <div className="flex gap-2"><button className={button+' bg-violet-500'}>Spara</button><button type="button" aria-label="Favorit" className={button+' bg-white/10'} onClick={()=>save({...photo,isFavorite:!photo.isFavorite})}><Heart fill={photo.isFavorite?'pink':'none'}/></button>
 <button type="button" className={button+' bg-white/10 ml-auto'} aria-label="Ta bort" onClick={async()=>{if(confirm('Ta bort kopian ur PicFinder?')){try{await deleteUserAssetsFromIndexedDB([id],true)}catch{alert('Kunde inte ta bort bilden.');return}assistant?.removed([id]);set(old=>old.filter(a=>a.localIdentifier!==id));open('')}}}><Trash2/></button></div></form></div></dialog>}
 </>
 }
}
export default createLocalLibrary(()=>undefined);
