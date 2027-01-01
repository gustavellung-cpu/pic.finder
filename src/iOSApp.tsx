import {useEffect,useRef,useState} from 'react';
import {Images, Settings2} from 'lucide-react';
import LocalLibrary from './LocalLibrary';
import {cache,cacheRecord,native,scan,type Permission,type Row} from './services/cameraRoll';
import type {IndexedAsset} from './services/picfinderEngine';
import './cameraRoll.css';

const enabled='pf-camera-enabled', cloud='pf-camera-icloud', hold='pf-camera-paused';
const flag=(name:string)=>localStorage.getItem(name)==='yes';
export default function IOSApp(){
 const generation=useRef(0);
 const rows=useRef<Row[]>([]);
 const [items,set]=useState<IndexedAsset[]>([]);
 const [progress,status]=useState('');
 const [access,permission]=useState<Permission>('ask');
 const [connected,link]=useState(()=>flag(enabled));
 const [paused,pause]=useState(()=>flag(hold));
 const [icloud,download]=useState(()=>flag(cloud));
 const [message,note]=useState('');
 const [options,expand]=useState(false);
 const [stats,count]=useState({done:0,reused:0,missed:0,partial:0});
 const prompting=useRef(false);
 const returning=useRef(false);
 async function openSettings(){
   returning.current=true;
   try{await native('settings')}catch{note('Öppna Inställningar och välj PicFinder → Bilder.')}
 }
 function stop(clear:boolean){
   generation.current++;
   status('');
   if(clear){set([]);rows.current=[];count({done:0,reused:0,missed:0,partial:0})}
   void native('stop').catch(()=>{});
 }
 async function disconnect(){
   stop(true);link(false);pause(false);download(false);expand(false);
   permission(current=>current==='denied'?'denied':'ask');
   returning.current=false;
   for(const name of [enabled,cloud,hold])localStorage.removeItem(name);
   note('');
   try{await cache.clear()}catch{note('Kunde inte rensa sökdata. Försök igen.')}
 }
 async function sync(request=false,checkSettings=false){
   if(prompting.current||document.hidden||(!request&&!checkSettings&&!flag(enabled)))return;
   const run=++generation.current;
   const current=()=>run===generation.current&&!document.hidden;
   const active=()=>current()&&flag(enabled)&&!flag(hold);
   note('');status('Kontrollerar bildåtkomst…');
   try{
     prompting.current=request;
     const grant=await native<Permission>('access',{request});
     prompting.current=false;
     if(run!==generation.current)return;
     permission(grant);
     if(grant!=='limited'&&grant!=='full'){
       await disconnect();
       note('Ge PicFinder bildåtkomst i Inställningar eller välj bilder manuellt.');
       return;
     }
     localStorage.setItem(enabled,'yes');link(true);
     if(!active())return;
     status('Läser kamerarullen…');
     const vision=await import('./services/localVision');
     if(!active())return;
     vision.retryDetector();
     await scan({call:native,cloud:flag(cloud),active,store:cache,analyze:vision.analyzePhoto,
       show(photos,list,done,reused,missed,partial){
         if(!active())return;
         rows.current=list;set(photos);count({done,reused,missed,partial});
         status(done<photos.length?'Lokal AI · '+done+' av '+photos.length:'');
       }});
   }catch{
     if(current())note('Kamerarullen kunde inte läsas klart. Kontrollera åtkomst och ledigt utrymme.');
   }finally{
     if(run===generation.current){prompting.current=false;status('')}
   }
 }
 useEffect(()=>{
   let timer:number|undefined;
   const resume=()=>{
     window.clearTimeout(timer);
     if(prompting.current||(!returning.current&&!flag(enabled)))return;
     if(document.hidden){stop(true);return}
     timer=window.setTimeout(()=>{
       const check=returning.current;
       returning.current=false;
       void sync(false,check);
     },450);
   };
   document.addEventListener('visibilitychange',resume);
   window.addEventListener('pf-library-change',resume);
   void sync();
   return ()=>{window.clearTimeout(timer);generation.current++;window.removeEventListener('pf-library-change',resume);document.removeEventListener('visibilitychange',resume)};
 },[]);
 function togglePause(){
   if(paused){
     localStorage.removeItem(hold);pause(false);void sync();
   }else{
     localStorage.setItem(hold,'yes');pause(true);stop(true);
   }
 }
 async function edit(a:IndexedAsset){
   const i=items.findIndex(p=>p.localIdentifier===a.localIdentifier);
   const row=rows.current[i];
   if(!row||!flag(enabled)||flag(hold))throw Error('Missing photo');
   const running=!!progress;
   generation.current++;
   const next={...items[i],isFavorite:a.isFavorite,personOrPet:a.personOrPet,searchNotes:a.searchNotes,albumCategory:a.albumCategory};
   try{
     await cache.save(cacheRecord(row,next));
     set(old=>old.map(p=>p.localIdentifier===a.localIdentifier?next:p));
   }finally{if(running)void sync()}
 }
 const controls=<section className="pf-roll" data-connected={connected} aria-label="Kamerarulle" data-access={access} data-done={stats.done}
    data-count={items.length} data-reused={stats.reused} data-missed={stats.missed} data-basic={stats.partial}>
   <div className="pf-roll-line">
     <Images size={19} aria-hidden="true"/>
     <div><strong>Kamerarulle</strong>
       <p>{!connected?'Analysera automatiskt på din iPhone.':paused?'Pausad · bilderna är dolda':(access==='limited'?'Bara valda bilder':'Hela biblioteket')+' · '+(stats.done-stats.missed-stats.partial)+' av '+items.length+' klara'}</p>
     </div>
     {!connected ? null :
       <button type="button" aria-label="Kamerarullens inställningar" aria-expanded={options} onClick={()=>expand(!options)}><Settings2 size={19}/></button>}
   </div>
   {!connected && access!=='denied' && <>
     <p className="pf-access-tip">Välj full åtkomst i iOS. Dina original ändras inte.</p>
     <button type="button" disabled={!!progress} data-connect onClick={()=>void sync(true)}>
       <Images size={19} aria-hidden="true"/>Tillåt alla bilder
     </button>
   </>}
   {message&&<p role="status">{message}</p>}
   {!!stats.missed&&<p>{stats.missed} kunde inte läsas eller sparas. Kontrollera iCloud och lagringsutrymmet.</p>}
   {!!stats.partial&&<p>{stats.partial===1?'En bild har':stats.partial+' bilder har'} bara grundanalys. Tryck på Uppdatera för att försöka igen.</p>}
   {connected&&progress&&<p>Håll appen öppen. Analysen fortsätter nästa gång du öppnar den.</p>}
   {connected&&(paused||progress||options||!!message||!!stats.missed||!!stats.partial)&&<div className="pf-roll-buttons">
     <button type="button" data-pause onClick={togglePause}>{paused?'Fortsätt':'Pausa'}</button>
     {!progress&&!paused&&<button type="button" data-refresh onClick={()=>void sync()}>Uppdatera</button>}
   </div>}
   {(options||access==='denied'||access==='limited')&&<button type="button"
     data-connect={access!=='full'||undefined} onClick={()=>void openSettings()}>
     {access==='full'?'Ändra bildåtkomst':'Tillåt alla bilder'}</button>}
   {(access==='denied'||access==='limited')&&<p>Öppna Bilder i appens inställningar och välj full åtkomst. Du kan behålla ditt nuvarande val.</p>}
   {options&&<div className="pf-roll-more">
      <label><input type="checkbox" checked={icloud} onChange={e=>{
        const yes=e.currentTarget.checked;
        localStorage.setItem(cloud,yes?'yes':'no');download(yes);void sync();
      }}/>Hämta även bilder från iCloud</label>
      <p>Kan använda mobildata. Originalen i Bilder ändras inte.</p>
      <button type="button" data-disconnect onClick={()=>{
        if(confirm('Rensa kamerarullens lokala sökdata, anteckningar och favoriter? Originalen ligger kvar i Bilder.'))void disconnect();
      }}>Koppla från och rensa sökdata</button>
   </div>}
 </section>;
 return <LocalLibrary roll={{items,controls,progress,edit}}/>;
}
