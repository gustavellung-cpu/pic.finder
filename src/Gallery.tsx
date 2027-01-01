import {localExplanations} from './services/localExplanations';
import {libraryQuery} from './services/memoryLanguage';
import {StoredPhoto} from './StoredPhoto';
import {usePhotoPreview} from './services/usePhotoPreview';
import {leaveLayer} from './panelMotion';
import {PhotoProgress} from './PhotoProgress';
import React,{useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {Images,Heart,LayoutGrid,Search,Plus,SlidersHorizontal,Sun,Moon,X,ChevronLeft,ChevronRight,Sparkles,Folder,ArrowDownWideNarrow,Check,Settings2,CloudOff,Cloud,ArrowUpRight} from 'lucide-react';
import {libraryPhrasings,photoPhrasings} from './services/photoPhrasings';
import {type IndexedAsset,type SearchOutcome} from './services/picfinderEngine';
import {smartAlbums,duplicateSets} from './services/smartAlbums';
import {Copies} from './Copies';
import {Viewer} from './Viewer';
import './gallery.css';
import './iphone.css';
import {offerInstall,SaveToHome} from './iPhone';
import type {PhotoAssistant} from './AndroidLibrary';
import {MAX_QUERY} from './services/photoDescriptions';
import {Share,Ellipsis,UsersRound,PawPrint,Mountain,CarFront,Settings,Receipt,Sunset,CheckCircle2} from 'lucide-react';
import {Introduction} from './Introduction';
import './discovery.css';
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
function MoreDescriptions({photo,search}:{photo:IndexedAsset;search:(q:string)=>void}){
 const options=photoPhrasings(photo);
 if(!options.length)return null;
 return <details className="pf-other-descriptions">
   <summary><Sparkles size={16}/>Fler sätt att hitta bilden<ChevronRight size={16}/></summary>
   <div>{options.map(q=><button key={q} className="pf-phrase" type="button" onClick={()=>search(q)}>{q}</button>)}</div>
 </details>;
}
function IdeaSymbol({query}:{query:string}){
 const Icon=/person|människa|grupp|gänget/i.test(query)?UsersRound:/hund|katt|husdjur/i.test(query)?PawPrint:
   /bil|buss/i.test(query)?CarFront:/berg|sjö|natur/i.test(query)?Mountain:
   /kvitto|receipt/i.test(query)?Receipt:/hav|solnedgång|kväll|vattnet/i.test(query)?Sunset:Search;
 return <Icon size={16}/>;
}
// Progress updates arrive more often than thumbnails change. Keep loaded
// images, gestures and icons mounted while a new batch moves down the grid.
const PhotoTile=React.memo(function PhotoTile({photo,slot,android,indexed,reason,localReason,view,favorite}:{
 photo:IndexedAsset;slot:number;android:boolean;indexed:boolean;
 localReason?:string;reason?:{score:string;text:string};view:(id:string)=>void;
 favorite:React.RefObject<Props['favorite']>;
}){
 const id=photo.localIdentifier;
 const caption=React.useId();
 function ready(e:React.SyntheticEvent<HTMLImageElement>){e.currentTarget.classList.add('ready')}
 return <article style={android?{'--pf-stagger':Math.min(slot,8)*28+'ms'} as React.CSSProperties:undefined}>
   <button className="pf-photo" aria-label={'Öppna '+photo.title} aria-describedby={reason||localReason?caption:undefined} onClick={e=>{
     const rect=e.currentTarget.getBoundingClientRect();
     document.documentElement.style.setProperty('--pf-origin',(rect.left+rect.width/2)+'px '+(rect.top+rect.height/2)+'px');
     view(id);
   }}>
     <StoredPhoto onLoad={ready} onError={ready} loading={slot<10?'eager':'lazy'} src={photo.thumbnailUrl||photo.imageUrl} alt={photo.title}/>
     {localReason&&<span className="pf-found-by" id={caption}><Sparkles size={15}/><span>{localReason}</span></span>}
     {indexed&&!localReason&&<span className="pf-indexed" aria-label="AI-beskrivning sparad"><CheckCircle2 size={12}/>AI</span>}
     {reason&&<span className="ai-reason" id={caption}><strong><Sparkles size={12}/>{reason.score}</strong><span>{reason.text}</span></span>}
   </button>
   <button className="pf-heart" aria-label={'Favorit '+photo.title} aria-pressed={!!photo.isFavorite} onClick={()=>favorite.current(id)}>
     <Heart size={20} fill={photo.isFavorite?'white':'none'}/>
   </button>
 </article>;
});
export function Gallery(p:Props){
 const ai=p.assistant;
 const importLocked=!!p.progress || !!ai?.library.busy;
 const webImport=!p.cameraRoll&&(ai?ai.browserTest:!!p.local||p.offline);
 const [importOpen,openImport]=useState(false);
 const [install,guide]=useState(false);
 const [filter,filters]=useState(false),[previewId,view]=useState('');
 const [section,go]=useState(0), [album,select]=useState(''), [menu,settings]=useState(false);
 const [sort,sortBy]=useState(false),[compact,density]=useState(false);
 const [value,type]=useState(''), [submitted,commit]=useState('');
 // A follow-up is opt-in. Keep only the selected query and its matching
 // IDs in this view. Closing the scope forgets both immediately.
 const [within,refine]=useState<{query:string;ids:Set<string>}>();
 const request=libraryQuery(value);
 const context=ai?.active&&!request.all?within:undefined;
 useEffect(()=>{if(!ai?.active)refine(undefined)},[ai?.active]);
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
 const sectionPhotos=useMemo(()=>album?groups.get(album)||[]:section===1?all.filter(a=>a.isFavorite):all,[album,groups,section,all]);
 const scoped=useMemo(()=>request.all?all:context?sectionPhotos.filter(a=>context.ids.has(a.localIdentifier)):sectionPhotos,[sectionPhotos,context,request.all,all]);
 const result=!p.offline&&submitted&&submitted===p.outcome?.query?p.outcome:null;
 const reasons=useMemo(()=>ai && result?new Map(result.results.map(r=>[r.id,{score:Math.round(r.score*100)+'/100',text:r.matchReasons?.[0]||''}])):null,[!!ai,result]);
 const byId=useMemo(()=>result?new Map(scoped.map(a=>[a.localIdentifier,a])):null,[result,scoped]);
 const preview=useDeferredValue(request.text);
 const {scores,pending}=usePhotoPreview(!result&&!ai?.searching?preview:'',scoped,!!ai||!!p.local);
 const filtered=useMemo(()=>result?result.results.map(r=>byId!.get(r.id)).filter((a):a is IndexedAsset=>!!a):
   ai?.searching?[]:scores?scoped.filter(a=>scores[a.localIdentifier]>0).sort((a,b)=>scores[b.localIdentifier]-scores[a.localIdentifier]):scoped,
   [result,byId,ai?.searching,scores,scoped]);
 function edit(query:string){ai?.clearSearch();type(query);commit('');more(80)}
 function clear(){refine(undefined);edit('')}
 function wholeLibrary(query:string){
   go(0); select(''); refine(undefined); edit(query);
 }
 function fromPhoto(phrase:string){
   view('');
   wholeLibrary(phrase);
   // Applying a suggestion is always free. Only submitting can start a cloud search.
   window.scrollTo({top:0,behavior:'instant'});
 }
 function withinResults(){
   if(!result?.query||!filtered.length)return;
   refine({query:result.query,ids:new Set(filtered.map(a=>a.localIdentifier))});
   edit('');
   input.current?.focus();
 }
 function submit(e:React.FormEvent){
   e.preventDefault();
   if(!value.trim()||p.busy)return;
   if(!all.length){input.current?.blur();return}
   if(request.all){
     wholeLibrary(request.text);
     if(!request.text){input.current?.blur();return}
   }
   const query=context?context.query+', '+request.text:request.text;
   commit(query); input.current?.blur();
   if(ai?.active)void ai.match(query,scoped);
   else if(!p.offline)p.search(query);
 }
 const albums=section===2&&!album&&!value&&!context;
 const showcase=!context&&!compact&&!sort&&!section&&!value&&filtered.length>=5;
 const lead=filtered[0];
 const ratio=lead?.width && lead?.height?lead.width/lead.height:1;
 const layout=value && filtered.length===1?'pf-single':compact?'pf-small':
   !showcase?'':ratio>=1.32?'pf-wide':ratio<=.8?'pf-tall':'';
 const title=album||sections[section][0];
 const at=filtered.findIndex(a=>a.localIdentifier===previewId);
 const selected=filtered[at];
 const selectedReason=selected && reasons?.get(selected.localIdentifier);
 const updating=preview!==request.text||pending;
 const working=p.busy||!!p.device.progress||!!p.progress||updating;
 // Local explanations use only the already visible page. No cloud requests
 // or full-library rescoring as the user types or opens a photo.
 const showEvidence=!reasons&&!result&&!!scores&&!!preview&&!updating&&!working&&layout!=='pf-small';
 const labels=useMemo(()=>showEvidence?localExplanations(preview,filtered.slice(0,limit)):null,
   [showEvidence,preview,filtered,limit]);
 const welcome=!all.length&&!section&&!p.busy&&!p.device.progress&&!p.progress;
 const atHome=welcome&&!value;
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
     if(value||context){clear();return true}
     if(album){select('');return true}
     if(section){go(0);return true}
     return false;
   }
   const root=window as Window & {picFinderBack?:()=>boolean};
   root.picFinderBack=back;
   return ()=>{delete root.picFinderBack};
 });
 const ideas=useMemo(()=>{
   if(section||working)return [];
   if(!scoped.length)return ['gruppbild','vid vattnet','hund eller katt','mysig kväll med vänner','kvitto eller viktig text','utomhus i solen','närbild på detaljer'];
   const local=p.offline?libraryPhrasings(scoped):[];
   return ai?[...new Set([...ai.suggestions().slice(0,3),...local,...ai.suggestions().slice(3)])].slice(0,7):local;
 },[section,working,p.offline,scoped,ai?.index]);
 const amount=(p.progress||p.device.progress).match(/(\d+) av (\d+)/);
 return <div className={ai?'pf pf-glass pf-android':'pf pf-glass'} data-theme={p.theme} data-thinking={thinking} data-welcome={atHome} data-start={welcome} data-library={!!p.cameraRoll?'ios':webImport?'web':ai?'android':'online'} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!p.progress&&!importLocked)p.upload(Array.from(e.dataTransfer.files))}}>
 <Intro android={!!ai}/><header className="pf-head">
  <button className="pf-brand" onClick={()=>{go(0);select('');clear()}}><img src="./stars.svg" alt=""/>PicFinder{p.pro&&<small>PRO</small>}</button>
  <nav aria-label="Bilder" style={{'--pf-section':section} as React.CSSProperties}>{sections.map(([name,Icon],i)=><button key={name} aria-current={section===i?'page':undefined} onClick={()=>{go(i);select('');clear()}}><span><Icon size={22}/></span>{name}</button>)}</nav>
  <div className="pf-actions">
   {ai?.headerStatus(!!p.device.progress)}
   {!ai&&p.local&&welcome&&<span className="pf-local-flag"><i/>Lokal AI</span>}
   <button className="pf-round" aria-label="Inställningar" onClick={()=>settings(true)}>{ai||p.local?<Settings size={19}/>:<Ellipsis size={23}/>}</button>
   <button className="pf-add" disabled={importLocked} aria-label="Lägg till bilder" onClick={()=>webImport?openImport(true):file.current?.click()}><Plus size={21}/><span>Lägg till</span></button>
   <input hidden disabled={importLocked} ref={file} type="file" accept="image/*" multiple onChange={e=>{p.upload(Array.from(e.target.files||[]));e.target.value='';go(0);select('');clear()}}/>
   {ai?.panel==='library'&&!ai.library.available&&<input hidden ref={node=>{folder.current=node;node?.setAttribute('webkitdirectory','')}} type="file" accept="image/*" multiple onChange={e=>{p.upload(Array.from(e.target.files||[]),true);e.target.value='';ai.close();go(0);select('');clear()}}/>}
  </div>
 </header>
 <main key={title} aria-busy={p.busy||updating||thinking}>
 {album&&<button className="pf-back" onClick={()=>{select('');clear()}}><ChevronLeft/>Album</button>}
 <div className="pf-line" hidden={welcome}>
  <div><h1>{title}</h1><p>{p.progress||p.device.progress||(albums?groups.size+' album':scoped.length===1?'1 bild':scoped.length+' bilder')}{p.offline&&!ai&&!p.device.progress?' · Lokal AI':''}{all.length&&!all.some(a=>a.isUserUpload)?' · Exempelbilder':''}</p></div>
  <div className="pf-actions">
  {albums&&<button className="pf-filter" onClick={()=>review(true)}>Dubbletter{duplicates.length?' · '+duplicates.length:''}</button>}
  {!albums&&<button className="pf-filter" aria-label="Filter och visning" onClick={()=>filters(true)}><SlidersHorizontal size={18}/>Visa</button>}
  </div>
 </div>
 {amount&&(ai?<PhotoProgress label="Bearbetar bilder" max={Number(amount[2])} value={Number(amount[1])}/>:
   <progress className="pf-progress" aria-label="Bearbetar bilder" max={Number(amount[2])} value={Number(amount[1])}/>)}
 {p.stopImport&&<button className="pf-filter" onClick={p.stopImport}>Avbryt import</button>}
 {welcome&&<Introduction cloud={!!ai?.active} iphone={!!p.cameraRoll} web={webImport} folders={canPickFolder}/>}
 {!welcome&&!section&&!value&&!album&&p.cameraRoll}
 <form data-working={working||thinking} onSubmit={submit}><Search className="pf-glass-search" size={21}/><input ref={input} aria-label="Sök bilder" maxLength={ai?MAX_QUERY-(context?context.query.length+2:0):undefined} placeholder={welcome?'Sök med egna ord…':context?'Lägg till en ledtråd…':all.length&&!section&&!album?'Sök i hela biblioteket…':ai?.active?'Beskriv bilden…':'Sök med egna ord…'} enterKeyHint="search" value={value} onChange={e=>edit(e.target.value)}/>
 {value&&<button type="button" aria-label="Rensa" onClick={()=>{clear();input.current?.focus()}}><X size={19}/></button>}
 <button type="submit" className="pf-send" aria-label="Sök" disabled={p.busy} >{working?<Sparkles size={20}/>:<img src="./stars.svg" width="26" alt=""/>}</button></form>
 {context&&<button className="pf-context" onClick={clear} aria-label="Avsluta sökning i träffarna">
   <Search size={16}/><span>Inom ”{context.query}”</span><X size={17}/>
 </button>}
 {(context||section===1||album)&&!request.all&&!ai?.searching&&
   <button className="pf-all-scope" onClick={()=>wholeLibrary([context?.query,request.text].filter(Boolean).join(', '))}>
     <Images size={17}/>Sök i hela biblioteket
   </button>}
 {webImport&&all.length>0&&!section&&!album&&!value&&!working&&
   <button className="pf-library-link" aria-label={libraryAction} onClick={()=>openImport(true)} disabled={importLocked}>
     <Images size={17}/><span>{libraryAction}</span><small>{canPickFolder?'Mapp eller foton':'Flera foton'}</small><ChevronRight size={17}/>
   </button>}
 {ai?.active&&result&&ai.scope&&ai.scope.sent<ai.scope.total&&!context&&!album&&!section&&
   <button className="pf-all-scope" onClick={()=>wholeLibrary(request.text)}>
     <Images size={17}/>Sök lokalt i hela biblioteket
   </button>}
 {ai?.controls(!!p.progress)}
 {!context && !value && ideas.length>0 && <div className="pf-ideas" role="group" aria-label="Sökförslag">{ideas.map(q=>
   <button key={q} onClick={()=>{type(q);commit('');more(80)}}><IdeaSymbol query={q}/>{q[0].toLocaleUpperCase('sv-SE')+q.slice(1)}</button>)}</div>}
 {p.device.failed&&p.offline&&!p.device.progress&&<p role="status">Lokal analys är ofullständig. <button onClick={p.device.retry}>Försök igen</button></p>}
 {value&&!ai?.searching&&<p role="status">{request.all&&!request.text?'Hela biblioteket · '+scoped.length+(scoped.length===1?' bild':' bilder'):welcome?'Lägg till bilder för att söka i ditt bibliotek.':ai?.active&&!result ? (ai.error?'Lokala träffar visas om de finns.':'Lokal förhandsvisning · Tryck på sök för AI-matchning') : p.busy||p.device.progress||updating?'Söker…':filtered.length+(filtered.length===1?' träff · ':' träffar · ')+(result&&!result.textOnly?'AI-sökning':result?.fallbackReason?'Lokal sökning · '+result.fallbackReason:p.offline?'Lokal sökning':'Lokal sökning · OpenAI är inte tillgängligt')}</p>}
 {ai?.active&&result?.query&&filtered.length>1&&result.query.length<MAX_QUERY-32&&
   <button className="pf-context" onClick={withinResults}><SlidersHorizontal size={16}/>Sök i träffarna</button>}
 {working&&!filtered.length?<div className="pf-grid" aria-label="Söker">{[1,2,3,4].map(n=><article key={n}/>)}</div>:albums?<div className="pf-albums">{Array.from(groups,([name,list])=><button key={name} onClick={()=>select(name)}><StoredPhoto alt="" src={list[0].thumbnailUrl||list[0].imageUrl}/><strong>{name}</strong><p>{list.length} bilder</p></button>)}</div>:
 <div className={'pf-grid '+layout+(reasons?' ai-results':labels?.size?' pf-local-results':'')}>{filtered.slice(0,limit).map((a,i)=>
   <PhotoTile key={a.localIdentifier} photo={a} slot={Math.min(i,10)} android={!!ai}
     indexed={!!ai&&!result&&ai.index.has(a.localIdentifier)} reason={reasons?.get(a.localIdentifier)} localReason={labels?.get(a.localIdentifier)}
     view={view} favorite={favorite}/>
 )}</div>}
 {!albums&&filtered.length>limit&&<button className="pf-add" onClick={()=>more(limit+80)}>Visa fler</button>}
 {welcome && (ai ? ai.welcome(()=>file.current?.click(),importLocked,()=>openImport(true),offerInstall?()=>guide(true):undefined) :
  <section className="pf-welcome" aria-labelledby="pf-start-title">
    <div className="pf-welcome-copy">
     {p.cameraRoll||<button className="pf-add pf-all-photos" disabled={importLocked}
        onClick={()=>webImport?openImport(true):file.current?.click()}><Images size={20}/>{webImport?libraryAction:'Lägg till bilder'}</button>}
     <button className="pf-pick" disabled={importLocked} onClick={()=>file.current?.click()}>Välj enskilda bilder<ChevronRight size={16}/></button>
     {p.local&&offerInstall?<button className="pf-install" onClick={()=>guide(true)}><Share size={16}/>Spara på hemskärmen</button>:
      p.offline&&<p className="pf-local-hint"><CheckCircle2 size={15}/>Analysen sker på din enhet</p>}
    </div>
  </section>)}
 {(!!value||!!section)&&!working&&!(albums?groups.size:filtered.length)&&!(ai?.active&&value&&!result)&&<div className="pf-empty">
 {value?<Search size={38}/>:section===1?<Heart size={38}/>:<Folder size={38}/>}
 <h2>{value?'Inga träffar':section===1?'Inga favoriter än':album?'Albumet är tomt':'Inga album än'}</h2>
 <p>{value?(result&&ai?'Prova ett bredare motiv, en plats eller ord från en skylt. Skriv till exempel ”vid sjön” eller ”kvitto”.':'Prova färre detaljer eller sök på alternativ som ”hund eller katt”.'):section===1?'Tryck på hjärtat på en bild för att spara den här.':'Lägg till bilder i biblioteket för att skapa album.'}</p>
 </div>}
 </main>
 {webImport&&importOpen&&<LibraryAccess close={()=>openImport(false)} onFiles={files=>{
   p.upload(files,true);go(0);select('');clear();
 }}/>}
 {install&&<SaveToHome close={()=>guide(false)}/>}
 {copies&&<Copies sets={duplicates} close={closeCopies} remove={p.removeCopies}/>}
 {selected&&<Viewer android={!!ai} photo={selected} index={at} count={filtered.length} photos={filtered}
   description={ai?.index.has(selected.localIdentifier)?ai.summary(ai.index.get(selected.localIdentifier)!).full_description_sv:undefined}
   showDescription={ai?.index.has(selected.localIdentifier)?()=>ai.inspect(selected.localIdentifier):undefined}
   perspectives={ai ? ai.explain(selected,fromPhoto) :
     <MoreDescriptions key={selected.localIdentifier} photo={selected} search={fromPhoto}/>}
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
