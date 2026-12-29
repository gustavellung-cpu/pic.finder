import {StoredPhoto} from './StoredPhoto';
import {usePhotoPreview} from './services/usePhotoPreview';
import {leaveLayer} from './panelMotion';
import {PhotoProgress} from './PhotoProgress';
import React,{useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {Images,Heart,LayoutGrid,Search,Plus,SlidersHorizontal,Sun,Moon,X,ChevronLeft,Sparkles,Folder,ArrowDownWideNarrow,Check,Settings2,CloudOff,Cloud,ArrowUpRight} from 'lucide-react';
import {computeLexicalScores, type IndexedAsset,type SearchOutcome} from './services/picfinderEngine';
import {smartAlbums,duplicateSets} from './services/smartAlbums';
import {Copies} from './Copies';
import {Viewer} from './Viewer';
import {ListFilter, PlusCircle} from 'lucide-react';
import './gallery.css';
import './iphone.css';
import {glass as deviceGlass,offerInstall,SaveToHome} from './iPhone';
import type {PhotoAssistant} from './AndroidLibrary';
import {MAX_QUERY} from './services/photoDescriptions';
import {Share,Ellipsis,UsersRound,PawPrint,Mountain,CarFront,Settings,Receipt,Sunset,CheckCircle2} from 'lucide-react';
import {Postcards} from './Postcards';
import {LibraryAccess,libraryAction,canPickFolder} from './LibraryAccess';

type Props={
 cameraRoll?:React.ReactNode,
 stopImport?:()=>void,
 assistant?:PhotoAssistant,
 device:{progress:string,failed:boolean,retry:()=>void},
 photos:IndexedAsset[],theme:'dark'|'light',toggle:()=>void,offline:boolean, switchMode:()=>void,
 search:(q:string)=>void, busy:boolean, outcome:SearchOutcome|null,
 removeCopies:(ids:string[])=>Promise<void>, upload:(files:File[],folder?:boolean)=>void, favorite:(id:string)=>void, open:(id:string)=>void,
 tools:(page:'ask'|'db'|'simulator'|'api'|'code')=>void, premium:()=>void,
 pro?:boolean,progress:string,local?:boolean,backup?:()=>void,aiError:boolean
};
function Intro({android}: {android:boolean}){
 const [visible,show]=useState(()=>{try{return !matchMedia('(prefers-reduced-motion: reduce)').matches&&!sessionStorage.getItem('pf.intro')}catch{return false}});
 useEffect(()=>{
   if(!visible)return;
   try{sessionStorage.setItem('pf.intro','1')}catch{}
   let timeout:number;
   const start=()=>{timeout=window.setTimeout(()=>show(false),1800)};
   // Start the fallback timer on the first frame, even on a cold WebView.
   const frame=android?requestAnimationFrame(start):undefined;
   if(!android)start();
   return ()=>{clearTimeout(timeout);if(frame!==undefined)cancelAnimationFrame(frame)};
 },[visible,android]);
 return visible?<button className="pf-intro" onClick={()=>show(false)} onKeyDown={e=>{if(e.key==='Escape')show(false)}}>
  {android&&<div className="pf-stardust" aria-hidden="true">{Array.from({length:18},(_,i)=>
    <i key={i} style={{'--ray-angle':(20*i)+'deg','--ray-radius':(96+(i*37)%95)+'px','--ray-delay':(i%5*41)+'ms'} as React.CSSProperties}/>)}</div>}
  <img src="./stars.svg" alt=""/><strong>PicFinder</strong><span>Hoppa över</span>
 </button>:null;
}
const sections=[['Bibliotek',Images],['Favoriter',Heart],['Album',LayoutGrid]] as const;
const order=[7,0,2,5,8,9,4,3,6,1];
// Suggest only queries that have a real local match. Limit the sample so
// opening a large library doesn't trigger another full-library search.
function suggestions(photos:IndexedAsset[]){
 const ideas=new Set<string>();
 for(const photo of photos.slice(0,24)){
   const items=photo.analysis?.objects||[];
   const names=[...new Set(items.map(o=>o.name).filter(n=>n && n.length<22))];
   const people=items.filter(o=>o.name==='person');
   const count=people.reduce((n,o)=>n+(o.count??1),0);
   const other=names.find(n=>n!=='person');
   const query=people.length && other ? other+' med personer' :
     names.length>1 ? names[0]+' och '+names[1] : names[0];
   const options=[count>=3 && 'Gruppbild',query,count>1 && count<100 && count+' personer',
     people.some(o=>o.attributes?.includes('delvis')) && 'Personer vid bildkanten'];
   for(const option of options){
     if(!option || option.length>40 || ideas.has(option))continue;
     if(computeLexicalScores(option,[photo])[photo.localIdentifier]){
       ideas.add(option);
       if(ideas.size===5)return [...ideas];
     }
   }
 }
 return [...ideas];
}
function IdeaSymbol({query}:{query:string}){
 const Icon=/person|människa|grupp/i.test(query)?UsersRound:/hund|katt|husdjur/.test(query)?PawPrint:
   /bil|buss/.test(query)?CarFront:/berg|sjö|natur/.test(query)?Mountain:
   /kvitto|receipt/.test(query)?Receipt:/hav|solnedgång|kväll/.test(query)?Sunset:Search;
 return <Icon size={16}/>;
}
// Progress updates arrive more often than thumbnails change. Keep loaded
// images, gestures and icons mounted while a new batch moves down the grid.
const PhotoTile=React.memo(function PhotoTile({photo,slot,android,indexed,reason,view,favorite}:{
 photo:IndexedAsset;slot:number;android:boolean;indexed:boolean;
 reason?:{score:string;text:string};view:(id:string)=>void;
 favorite:React.RefObject<Props['favorite']>;
}){
 const id=photo.localIdentifier;
 const caption=React.useId();
 function ready(e:React.SyntheticEvent<HTMLImageElement>){e.currentTarget.classList.add('ready')}
 return <article style={android?{'--pf-stagger':Math.min(slot,8)*28+'ms'} as React.CSSProperties:undefined}>
   <button className="pf-photo" aria-label={'Öppna '+photo.title} aria-describedby={reason?caption:undefined} onClick={e=>{
     const rect=e.currentTarget.getBoundingClientRect();
     document.documentElement.style.setProperty('--pf-origin',(rect.left+rect.width/2)+'px '+(rect.top+rect.height/2)+'px');
     view(id);
   }}>
     <StoredPhoto onLoad={ready} onError={ready} loading={slot<10?'eager':'lazy'} src={photo.thumbnailUrl||photo.imageUrl} alt={photo.title}/>
     {indexed&&<span className="pf-indexed" aria-label="AI-beskrivning sparad"><CheckCircle2 size={12}/>AI</span>}
     {reason&&<span className="ai-reason" id={caption}><strong><Sparkles size={12}/>{reason.score}</strong><span>{reason.text}</span></span>}
   </button>
   <button className="pf-heart" aria-label={'Favorit '+photo.title} aria-pressed={!!photo.isFavorite} onClick={()=>favorite.current(id)}>
     <Heart size={20} fill={photo.isFavorite?'white':'none'}/>
   </button>
 </article>;
});
export function Gallery(p:Props){
 const ai=p.assistant;
 const glass=deviceGlass||!!ai;
 const importLocked=!!p.progress || !!ai?.library.busy;
 const webImport=p.local&&!p.cameraRoll&&(!ai||ai.browserTest);
 const [importOpen,openImport]=useState(false);
 const [install,guide]=useState(false);
 const [filter,filters]=useState(false),[previewId,view]=useState('');
 const [section,go]=useState(0), [album,select]=useState(''), [menu,settings]=useState(false);
 const [sort,sortBy]=useState(false),[compact,density]=useState(false);
 const [value,type]=useState(''), [submitted,commit]=useState('');
 const input=useRef<HTMLInputElement>(null),file=useRef<HTMLInputElement>(null);
 const folder=useRef<HTMLInputElement>(null);
 const [limit,more]=useState(80);
 useEffect(()=>{
   function key(e:KeyboardEvent){if(e.key==='Escape'){closeMenu();review(false)}}
   window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
 },[]);
 const [copies,review]=useState(false);
 const favorite=useRef(p.favorite);
 React.useLayoutEffect(()=>{favorite.current=p.favorite},[p.favorite]);
 const all=useMemo(()=>{
   const entries=p.photos.map((a,i)=>({a,i}));
   if(!sort)entries.sort((x,y)=>Number(y.a.isUserUpload||false)-Number(x.a.isUserUpload||false)||
     (x.a.isUserUpload?x.i-y.i:order.indexOf(x.i-p.photos.length+10)-order.indexOf(y.i-p.photos.length+10)));
   else entries.sort((x,y)=>Date.parse(y.a.creationDate)-Date.parse(x.a.creationDate));
   return entries.map(e=>e.a);
 },[sort,p.photos]);
 // These lists are only shown on Album. Do not rebuild them for each
 // progress update while the user is still on the library screen.
 const showGroups=section===2||!!album;
 const groups=useMemo(()=>showGroups?smartAlbums(all):new Map<string,IndexedAsset[]>(),[all,showGroups]);
 const duplicates=useMemo(()=>showGroups||copies?duplicateSets(all):[],[all,showGroups,copies]);
 const scoped=useMemo(()=>album?groups.get(album)||[]:section===1?all.filter(a=>a.isFavorite):all,[album,groups,section,all]);
 const result=!p.offline&&submitted&&submitted===p.outcome?.query?p.outcome:null;
 const reasons=useMemo(()=>ai && result?new Map(result.results.map(r=>[r.id,{score:Math.round(r.score*100)+'/100',text:r.matchReasons?.[0]||''}])):null,[!!ai,result]);
 const byId=useMemo(()=>result?new Map(scoped.map(a=>[a.localIdentifier,a])):null,[result,scoped]);
 const preview=useDeferredValue(value.trim());
 const {scores,pending}=usePhotoPreview(!result&&!ai?.searching?preview:'',p.photos,!!ai||!!p.local);
 const filtered=result?result.results.map(r=>byId!.get(r.id)).filter((a):a is IndexedAsset=>!!a):
   ai?.searching?[]:scores?scoped.filter(a=>scores[a.localIdentifier]>0).sort((a,b)=>scores[b.localIdentifier]-scores[a.localIdentifier]):scoped;
 function edit(query:string){ai?.clearSearch();type(query);commit('');more(80)}
 function clear(){edit('')}
 function submit(e:React.FormEvent){
   e.preventDefault();
   const query=value.trim();
   if(!query||p.busy)return;
   commit(query); input.current?.blur();
   if(ai?.active)void ai.match(query,scoped);
   else if(!p.offline)p.search(query);
 }
 const albums=section===2&&!album&&!value;
 const showcase=!compact&&!sort&&!section&&!value&&filtered.length>=5;
 const lead=filtered[0];
 const ratio=lead?.width && lead?.height?lead.width/lead.height:1;
 const layout=glass && value && filtered.length===1?'pf-single':compact?'pf-small':
   !showcase?'':!glass?'pf-mosaic':ratio>=1.32?'pf-wide':ratio<=.8?'pf-tall':'';
 const title=album||sections[section][0];
 const at=filtered.findIndex(a=>a.localIdentifier===previewId);
 const selected=filtered[at];
 const selectedReason=selected && reasons?.get(selected.localIdentifier);
 const updating=preview!==value.trim()||pending;
 const working=p.busy||!!p.device.progress||!!p.progress||updating;
 const welcome=!!ai&&!all.length&&!section&&!working;
 const thinking=!!(ai?.searching||ai?.progress);
 function closeMenu(){
   const dismiss=()=>{settings(false);filters(false)};
   if(ai)leaveLayer(document.querySelector('.pf-android .pf-shade>.pf-options'),dismiss);
   else dismiss();
 }
 function closeCopies(){
   if(ai)leaveLayer(document.querySelector('.pf-android .pf-copies'),()=>review(false));
   else review(false);
 }
 useEffect(()=>{
   function back(){
     if(ai?.panel){ai.close();return true}
     const meta=document.querySelector<HTMLElement>('.pf-meta[open]');
     if(meta){if(ai)leaveLayer(meta,()=>p.open(''));else p.open('');return true}
     if(copies){closeCopies();return true}
     if(previewId){if(ai)leaveLayer(document.querySelector('.pf-android .pf-viewer'),()=>view(''),true);else view('');return true}
     if(filter||menu){closeMenu();return true}
     if(value){clear();return true}
     if(album){select('');return true}
     if(section){go(0);return true}
     return false;
   }
   const root=window as Window & {picFinderBack?:()=>boolean};
   root.picFinderBack=back;
   return ()=>{delete root.picFinderBack};
 });
 const ideas=useMemo(()=>{
   if(!glass||section||working)return [];
   if(ai&&!scoped.length)return ['gruppbild','vid havet','kvitton'];
   const local=p.offline?suggestions(scoped):[];
   return ai?[...new Set([...local,...ai.suggestions()])].slice(0,5):local;
 },[section,working,p.offline,scoped,ai?.index]);
 const amount=(p.progress||p.device.progress).match(/(\d+) av (\d+)/);
 return <div className={ai?'pf pf-glass pf-android':glass?'pf pf-glass':'pf'} data-theme={p.theme} data-thinking={thinking} data-welcome={!all.length&&!section&&!value&&!working} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!p.progress&&!importLocked)p.upload(Array.from(e.dataTransfer.files))}}>
 <Intro android={!!ai}/><header className="pf-head">
  <button className="pf-brand" onClick={()=>{go(0);select('');clear()}}><img src="./stars.svg" alt=""/>PicFinder{p.pro&&<small>PRO</small>}</button>
  <nav aria-label="Bilder" style={{'--pf-section':section} as React.CSSProperties}>{sections.map(([name,Icon],i)=><button key={name} aria-current={section===i?'page':undefined} onClick={()=>{go(i);select('');clear()}}><span><Icon size={22}/></span>{name}</button>)}</nav>
  <div className="pf-actions">
   {ai?.headerStatus(!!p.device.progress)}
   <button className="pf-round" aria-label="Inställningar" onClick={()=>settings(true)}>{ai?<Settings size={19}/>:glass?<Ellipsis size={23}/>:<SlidersHorizontal size={19}/>}</button>
   <button className="pf-add" disabled={importLocked} aria-label={webImport&&all.length?libraryAction:"Lägg till bilder"} onClick={()=>webImport?openImport(true):file.current?.click()}><Plus size={21}/><span>Lägg till</span></button>
   <input hidden disabled={importLocked} ref={file} type="file" accept="image/*" multiple onChange={e=>{p.upload(Array.from(e.target.files||[]));e.target.value='';go(0);select('');clear()}}/>
   {ai?.panel==='library'&&!ai.library.available&&<input hidden ref={node=>{folder.current=node;node?.setAttribute('webkitdirectory','')}} type="file" accept="image/*" multiple onChange={e=>{p.upload(Array.from(e.target.files||[]),true);e.target.value='';ai.close();go(0);select('');clear()}}/>}
  </div>
 </header>
 <main key={title} aria-busy={p.busy||updating||thinking}>
 {album&&<button className="pf-back" onClick={()=>{select('');clear()}}><ChevronLeft/>Album</button>}
 <div className="pf-line" hidden={welcome}>
  <div><h1>{title}</h1><p>{p.progress||p.device.progress||(albums?groups.size+' album':scoped.length===1?'1 bild':scoped.length+' bilder')}{p.offline&&!p.device.progress?' · Lokal AI':''}{all.length&&!all.some(a=>a.isUserUpload)?' · Exempelbilder':''}</p></div>
  <div className="pf-actions">
  {albums&&<button className="pf-filter" onClick={()=>review(true)}>Dubbletter{duplicates.length?' · '+duplicates.length:''}</button>}
  {!albums&&<button className="pf-filter" aria-label="Filter och visning" onClick={()=>filters(true)}>{glass?<SlidersHorizontal size={18}/>:<ListFilter size={19}/>}Visa</button>}
  </div>
 </div>
 {amount&&(ai?<PhotoProgress label="Bearbetar bilder" max={Number(amount[2])} value={Number(amount[1])}/>:
   <progress className="pf-progress" aria-label="Bearbetar bilder" max={Number(amount[2])} value={Number(amount[1])}/>)}
 {p.stopImport&&<button className="pf-filter" onClick={p.stopImport}>Avbryt import</button>}
 {!section&&!value&&!album&&p.cameraRoll}
 <form data-working={working||thinking} onSubmit={submit}>{glass?<Search className="pf-glass-search" size={21}/>:<img className="pf-magic" alt="" src="./stars.svg"/>}<input ref={input} aria-label="Sök bilder" maxLength={ai?MAX_QUERY:undefined} placeholder={ai?.active?'Beskriv bilden…':glass?'Sök med egna ord…':'Sök i dina bilder'} enterKeyHint="search" value={value} onChange={e=>edit(e.target.value)}/>
 {value&&<button type="button" aria-label="Rensa" onClick={()=>{clear();input.current?.focus()}}><X size={19}/></button>}
 <button type="submit" className="pf-send" aria-label="Sök" disabled={p.busy} >{working?<Sparkles size={20}/>:glass?<img src="./stars.svg" width="26" alt=""/>:<Search size={21}/>}</button></form>
 {ai?.controls(!!p.progress)}
 {!value && ideas.length>0 && <div className="pf-ideas" role="group" aria-label="Sökförslag">{ideas.map(q=>
   <button key={q} onClick={()=>{type(q);commit('');more(80)}}><IdeaSymbol query={q}/>{q[0].toLocaleUpperCase('sv-SE')+q.slice(1)}</button>)}</div>}
 {p.device.failed&&p.offline&&!p.device.progress&&<p role="status">Lokal analys är ofullständig. <button onClick={p.device.retry}>Försök igen</button></p>}
 {value&&!ai?.searching&&<p role="status">{welcome?'Lägg till bilder för att söka i ditt bibliotek.':ai?.active&&!result ? (ai.error?'Lokala träffar visas om de finns.':'Lokal förhandsvisning · Tryck på sök för AI-matchning') : p.busy||p.device.progress||updating?'Söker…':filtered.length+(filtered.length===1?' träff · ':' träffar · ')+(result&&!result.textOnly?'AI-sökning':result?.fallbackReason?'Lokal sökning · '+result.fallbackReason:p.offline?'Lokal sökning':'Lokal sökning · OpenAI är inte tillgängligt')}</p>}
 {working&&!filtered.length?<div className="pf-grid" aria-label="Söker">{[1,2,3,4].map(n=><article key={n}/>)}</div>:albums?<div className="pf-albums">{Array.from(groups,([name,list])=><button key={name} onClick={()=>select(name)}><StoredPhoto alt="" src={list[0].thumbnailUrl||list[0].imageUrl}/><strong>{name}</strong><p>{list.length} bilder</p></button>)}</div>:
 <div className={'pf-grid '+layout+(reasons?' ai-results':'')}>{filtered.slice(0,limit).map((a,i)=>
   <PhotoTile key={a.localIdentifier} photo={a} slot={Math.min(i,10)} android={!!ai}
     indexed={!!ai&&!result&&ai.index.has(a.localIdentifier)} reason={reasons?.get(a.localIdentifier)}
     view={view} favorite={favorite}/>
 )}</div>}
 {!albums&&filtered.length>limit&&<button className="pf-add" onClick={()=>more(limit+80)}>Visa fler</button>}
 {welcome && ai?.welcome(()=>file.current?.click(),importLocked,()=>openImport(true))}
 {!welcome&&!working&&!(albums?groups.size:filtered.length)&&!(ai?.active&&value&&!result)&&<div className="pf-empty">
 {!value&&section===0?(glass?<Postcards/>:<img src="./empty.svg" alt="" className="pf-art"/>):section===1?<Heart size={38}/>:<Search size={38}/>}
 <h2>{value?'Inga träffar':section===1?'Inga favoriter än':section===2?'Inga album än':glass?'Hitta dina ögonblick':'Börja med en bild'}</h2>
 <p>{value?(result&&ai?'Prova ett bredare motiv, en plats eller ord från en skylt. Skriv till exempel ”vid sjön” eller ”kvitto”.':'Prova färre detaljer eller sök på alternativ som ”hund eller katt”.'):section===1?'Tryck på hjärtat på en bild för att spara den här.':section===2?'Lägg till bilder i biblioteket för att skapa album.':ai?.active?'Välj foton så beskriver Astra dem automatiskt. Du kan sedan söka med dina egna ord.':glass?'Välj bilder och sök med egna ord. Bilderna sparas och analyseras på din enhet.':'Välj foton från mobilen. De sparas och analyseras på den här enheten.'}</p>
 {!section&&!value&&ai?.primary()}
 {!section&&!value&&webImport&&<>
   <button className="pf-add pf-import-trigger" disabled={importLocked} onClick={()=>openImport(true)}><Images size={20}/>{libraryAction}</button>
   <p className="pf-import-caption">{canPickFolder?'Via en mapp eller flera valda foton.':'Välj flera bilder samtidigt.'}</p>
 </>}
 {!section&&!value&&<button className={ai||p.cameraRoll||webImport?'pf-pick':'pf-add'} disabled={importLocked} onClick={()=>file.current?.click()}>{glass?<Images size={21}/>:<PlusCircle size={20}/>}{webImport||p.cameraRoll?'Välj enskilda bilder':'Välj bilder'}</button>}
 {p.local&&offerInstall&&!section&&!value&&<button className="pf-install" onClick={()=>guide(true)}><Share size={17}/>Spara på hemskärmen</button>}</div>}
 </main>
 {webImport&&importOpen&&<LibraryAccess close={()=>openImport(false)} onFiles={files=>{
   p.upload(files,true);go(0);select('');clear();
 }}/>}
 {install&&<SaveToHome close={()=>guide(false)}/>}
 {copies&&<Copies sets={duplicates} close={closeCopies} remove={p.removeCopies}/>}
 {selected&&<Viewer android={!!ai} photo={selected} index={at} count={filtered.length} photos={glass?filtered:undefined}
   description={ai?.index.has(selected.localIdentifier)?ai.summary(ai.index.get(selected.localIdentifier)!).full_description_sv:undefined}
   showDescription={ai?.index.has(selected.localIdentifier)?()=>ai.inspect(selected.localIdentifier):undefined}
   matchReason={selectedReason?selectedReason.score+' · '+selectedReason.text:undefined}
   close={()=>view('')} details={()=>{view('');p.open(selected.localIdentifier)}}
   move={step=>{const next=filtered[at+step];if(next)view(next.localIdentifier)}}
   favorite={()=>p.favorite(selected.localIdentifier)}/>}
 {filter&&<div className="pf-shade" onClick={closeMenu}>
  <section className="pf-options" role="dialog" aria-modal="true" aria-label="Filter och visning" onClick={e=>e.stopPropagation()}>
    <div className="pf-line"><h2>Visa bilder</h2><button className="pf-round" aria-label="Stäng" onClick={closeMenu}><X/></button></div>
    <button aria-pressed={sort} onClick={()=>sortBy(!sort)}><ArrowDownWideNarrow/>Nyaste först{sort&&<Check/>}</button>
    <button aria-pressed={compact} onClick={()=>density(!compact)}><LayoutGrid/>Kompakt rutnät{compact&&<Check/>}</button>
    <button className="pf-add" onClick={closeMenu}>Klar</button>
  </section></div>}
 {menu&&<div className="pf-shade" onClick={closeMenu}><section className="pf-options" role="dialog" aria-modal="true" aria-label="Inställningar" onClick={e=>e.stopPropagation()}>
 <div className="pf-line"><h2>Inställningar</h2><button className="pf-round" aria-label="Stäng" onClick={closeMenu}><X/></button></div>
 {ai&&<button onClick={()=>{settings(false);ai.settings()}}><Sparkles/>AI-sökning · {ai.active?'Astra':'Lokal'}</button>}
 {webImport?<button disabled={importLocked} onClick={()=>{settings(false);openImport(true)}}><Images/>{libraryAction}</button>:
  ai&&<button onClick={()=>{settings(false);ai.librarySettings()}}><Images/>Bildåtkomst och synk</button>}
 {p.local&&offerInstall&&<button onClick={()=>{settings(false);guide(true)}}><Share/>Spara på hemskärmen</button>}
 <button onClick={p.toggle}>{p.theme==='dark'?<Sun/>:<Moon/>}{p.theme==='dark'?'Ljust läge':'Mörkt läge'}</button>
 {p.local?<><button onClick={p.backup}><Folder/>Exportera kopia</button>
 {!ai?.browserTest&&<a href="https://picfinder-gfiq.onrender.com/" className="pf-link">PicFinder på Render <ArrowUpRight size={17}/></a>}</>:<>
 <button onClick={p.switchMode}>{p.offline?<Cloud/>:<CloudOff/>}{p.offline?'Slå på OpenAI':'Använd lokal AI'}</button>
 <button onClick={()=>{settings(false);p.premium()}}><Sparkles/>PicFinder Pro</button>
 <button onClick={()=>p.tools('ask')}><Search/>Avancerad sökning och frågor</button>
 <button onClick={()=>p.tools('db')}><Folder/>Bibliotek och säkerhetskopior</button>
 <button onClick={()=>p.tools('simulator')}><Settings2/>Fler verktyg och administration</button>
 </>}
 <p>Prova ”ett gäng vid en buss” eller ”fyra personer varav två syns delvis”. Gruppbild söker efter minst tre personer. I bilddetaljer kan du lägga till egna beskrivningar.</p>
 <p>{p.offline?(p.cameraRoll?'Analysen sker på din iPhone. Modellerna finns i appen.':'Bilder analyseras på enheten utan API-krediter. Första gången hämtas modellerna och deras körmiljö (cirka 32 MB).'):p.aiError?'OpenAI svarar inte. Lokal sökning är tillgänglig.':'OpenAI är aktiverat för den här sessionen.'}</p>
 </section></div>}
 {ai?.sheet}
 {ai?.panel==='library'&&ai.libraryControls(()=>file.current?.click(),()=>folder.current?.click())}
 </div>
}
