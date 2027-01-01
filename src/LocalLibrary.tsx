import {useDeviceIndex} from './services/useDeviceIndex';
import {Gallery} from './Gallery';
import {PhotoDetails} from './PhotoDetails';
import {useEffect, useState, useRef, useMemo, type ReactNode, type Dispatch, type SetStateAction} from 'react';
import {storePhoto} from './services/photoStore';
import type {IndexedAsset} from './services/picfinderEngine';
import {loadLibraryFromIndexedDB,savePhotoEdits,deleteUserAssetsFromIndexedDB,requestPersistentStorage,optimizeImageFileForLibrary,isSupportedImageFile} from './services/libraryStorage';
import type {PhotoAssistant} from './AndroidLibrary';

// Only the installed Pages site should register an offline shell. Render and
// native packages have different update mechanisms.
if(location.protocol==='https:' && location.hostname==='gustavellung-cpu.github.io' && 'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
}
// Only the Android entry supplies the cloud hook. Pages and iOS continue to
// bundle a fully local library with no cloud credentials or photo endpoints.
export function createLocalLibrary(useAssistant: (items: IndexedAsset[], set: Dispatch<SetStateAction<IndexedAsset[]>>, loaded: boolean) => PhotoAssistant | undefined){
 return function LocalLibrary({roll}:{roll?:{items:IndexedAsset[],controls:ReactNode,progress:string,edit:(asset:IndexedAsset)=>Promise<void>}}={}){
 const [items,set]=useState<IndexedAsset[]>([]);
 const [loaded,loadedUI]=useState(false);
 const assistant=useAssistant(items,set,loaded);
 const combined=useMemo(()=>roll?[...items,...roll.items]:items,[items,roll?.items]);
 const stopped=useRef(false);
 const importing=useRef(false);
 // Let the picker finish copying files before using the same thread for
 // inference in WebKit. New and existing records enter one local pass.
 const device=useDeviceIndex(assistant?.missing??items,set,loaded&&!importing.current&&!roll?.progress&&(!assistant || (assistant.ready && !assistant.progress && !assistant.library.busy)));
 const [id,open]=useState(''),[light,setLight]=useState(()=>{
  try{return localStorage.getItem('pf-light')==='1'}catch{return false}
 });
 useEffect(()=>{
   try{localStorage.setItem('pf-light',light?'1':'0')}catch{}
   document.querySelector('meta[name=theme-color]')?.setAttribute('content',light?'#f4f6ff':'#070b19');
 },[light]);
 const [busy,progress]=useState('Läser biblioteket…'),[notice,announce]=useState('');
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>announce(''),4500);return ()=>clearTimeout(t)},[notice]);
 useEffect(()=>{loadLibraryFromIndexedDB().then(x=>{set(x.userAssets);loadedUI(true)}).catch(()=>announce('Webbläsaren kan inte öppna biblioteket.')).finally(()=>progress(''))},[]);
 const photo=combined.find(a=>a.localIdentifier===id);
 async function add(files:File[],folder=false){
  if(busy || assistant?.library.busy || importing.current || !files.length)return;
  importing.current=true;stopped.current=false;
  assistant?.clearSearch();
  const imported: IndexedAsset[]=[];
  announce(''); void requestPersistentStorage();
  const valid=files.filter(isSupportedImageFile);
  const known=new Set(items.map(a=>a.duplicateGroup).filter(Boolean));
  let skipped=0;
  let failed=0,full=false;
  let batch: IndexedAsset[]=[];
  function flush(){
   if(!batch.length)return;
   const next=batch.reverse();batch=[];
   set(old=>next.concat(old));
  }
  for(const [i,f] of valid.entries()){
   if(stopped.current)break;
   progress('Importerar '+(i+1)+' av '+valid.length);
   try{
    const hash=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
    const duplicateGroup='sha256-'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    if(known.has(duplicateGroup)){skipped++;continue}
    const nativeAndroid=!!assistant&&!assistant.browserTest;
    const {dataUrl,thumbnailUrl,width,height}=await optimizeImageFileForLibrary(f,nativeAndroid?2048:1440,nativeAndroid?0.92:0.84);
    if(!width){const image=new Image();image.src=dataUrl;await image.decode()}
    const date=new Date(f.lastModified||Date.now()).toISOString();
    const a:IndexedAsset={localIdentifier:'user-upload-'+crypto.randomUUID(),imageUrl:dataUrl,thumbnailUrl,width,height,duplicateGroup,
      title:f.name.replace(/\.[^.]+$/,''),libraryId:'default',creationDate:date,modificationDate:date,status:'pending',isUserUpload:true,mediaType:'foto'};
    if(stopped.current)break;
    const row=await storePhoto(a,undefined,!nativeAndroid);
    if(!row){skipped++;continue}
    known.add(duplicateGroup);batch.push(row);imported.push(row);
    if(batch.length>=8||imported.length===1)flush();
   }catch(error){
    if(error instanceof DOMException&&error.name==='QuotaExceededError'){full=true;break}
    failed++;
   }
  }
  flush();
  importing.current=false;
  progress('');
  if(assistant?.active && imported.length && !folder&&!stopped.current&&!full)void assistant.analyze(imported);
  if(!valid.length)announce('Inga bildfiler hittades. Välj en mapp med bilder.');
  else if(full||stopped.current)announce((full?'Lagringen är full.':'Importen avbröts.')+' '+imported.length+' sparade. Välj samma mapp igen för att fortsätta.');
  else if(skipped||failed||folder)announce([imported.length+(imported.length===1?' bild sparad':' bilder sparade'),skipped&&(skipped===1?'1 dubblett överhoppad':skipped+' dubbletter överhoppade'),failed&&failed+' kunde inte sparas'].filter(Boolean).join(' · '));
 }
 async function save(a:IndexedAsset){
  if(roll&&a.localIdentifier.startsWith('ios:')){
   try{await roll.edit(a);return true}catch{announce('Kunde inte spara ändringen.');return false}
  }
  try{
    const saved=await savePhotoEdits(a);
    if(!saved)return false;
    const {searchNotes,albumCategory,isFavorite,personOrPet}=saved;
    set(old=>old.map(x=>x.localIdentifier===a.localIdentifier&&x.imageUrl===a.imageUrl?
      {...x,searchNotes,albumCategory,isFavorite,personOrPet}:x));
    return true;
  }
  catch{alert('Kunde inte spara ändringen.')}
 }
 async function backup(){
   if(busy)return;
   progress('Förbereder export…');
   try {
    const {exportPhotos}=await import('./services/photoBackup');
    if(await exportPhotos(items,progress))announce('Kopian är exporterad.');
   } catch {announce('Kunde inte exportera biblioteket. Kontrollera ledigt utrymme.')}
   finally {progress('')}

 }
 return <>
 <Gallery local device={device} photos={assistant?.photos??combined} cameraRoll={roll?.controls}
  stopImport={busy.startsWith('Importerar')?()=>{stopped.current=true}:undefined} theme={light?'light':'dark'} toggle={()=>setLight(!light)}
  assistant={assistant} offline={!assistant?.active} switchMode={()=>{}} aiError={false} search={()=>{}}
  busy={(!assistant&&!!busy)||!loaded||!!assistant?.searching} outcome={assistant?.outcome??null}
  removeCopies={async ids=>{
    await deleteUserAssetsFromIndexedDB(ids,true);
    assistant?.removed(ids);
    set(old=>old.filter(a=>!ids.includes(a.localIdentifier)));
    announce('Valda kopior har tagits bort.');
  }}
  upload={add} favorite={id=>{const a=combined.find(a=>a.localIdentifier===id);if(a)void save({...a,isFavorite:!a.isFavorite})}}
  open={open} tools={()=>{}} premium={()=>{}} progress={busy||roll?.progress||''} backup={backup}/>
 {notice&&<button className="pf-toast fixed bottom-28 left-1/2 -translate-x-1/2 text-white rounded-2xl p-4" onClick={()=>announce('')}>{notice} ×</button>}
 {photo&&<PhotoDetails key={id} photo={photo} light={light} save={save} close={()=>open('')}
    remove={id.startsWith('ios:')?undefined:async()=>{
      await deleteUserAssetsFromIndexedDB([id],true);
      assistant?.removed([id]);set(old=>old.filter(a=>a.localIdentifier!==id));open('');
    }}/>}
 </>
 }
}
export default createLocalLibrary(()=>undefined);
