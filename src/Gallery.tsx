import {StoredPhoto} from './StoredPhoto';
import {usePhotoPreview} from './services/usePhotoPreview';
import React,{useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {Images,Heart,LayoutGrid,Search,Plus,SlidersHorizontal,Sun,Moon,X,ChevronLeft,Sparkles,Folder,ArrowDownWideNarrow,Check,Settings2,CloudOff,Cloud,ArrowUpRight} from 'lucide-react';
import {computeLexicalScores, type IndexedAsset,type SearchOutcome} from './services/picfinderEngine';
import {smartAlbums,duplicateSets} from './services/smartAlbums';
import {Copies} from './Copies';
import {Viewer} from './Viewer';
import {ListFilter, PlusCircle} from 'lucide-react';
import './gallery.css';
import {glass as deviceGlass,offerInstall,SaveToHome} from './iPhone';
import type {PhotoAssistant} from './AndroidLibrary';
import {MAX_QUERY} from './services/photoDescriptions';
import {Share,Ellipsis,UsersRound,PawPrint,Mountain,CarFront} from 'lucide-react';
import {Postcards} from './Postcards';

type Props={
 assistant?:PhotoAssistant,
 device:{progress:string,failed:boolean,retry:()=>void},
 photos:IndexedAsset[],theme:'dark'|'light',toggle:()=>void,offline:boolean, switchMode:()=>void,
 search:(q:string)=>void, busy:boolean, outcome:SearchOutcome|null,
 removeCopies:(ids:string[])=>Promise<void>, upload:(files:File[],folder?:boolean)=>void, favorite:(id:string)=>void, open:(id:string)=>void,
 tools:(page:'ask'|'db'|'simulator'|'api'|'code')=>void, premium:()=>void,
 pro?:boolean,progress:string,local?:boolean,backup?:()=>void,aiError:boolean
};
function Intro(){
 const [visible,show]=useState(()=>{try{return !matchMedia('(prefers-reduced-motion: reduce)').matches&&!sessionStorage.getItem('pf.intro')}catch{return false}});
 useEffect(()=>{
   if(!visible)return;
   try{sessionStorage.setItem('pf.intro','1')}catch{}
   const timeout=setTimeout(()=>show(false),matchMedia('(prefers-reduced-motion: reduce)').matches?220:1800);
   return ()=>clearTimeout(timeout);
 },[visible]);
 return visible?<button className="pf-intro" onClick={()=>show(false)} onKeyDown={e=>{if(e.key==='Escape')show(false)}}>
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
   const options=[query,count>1 && count<100 && count+' personer',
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
 const Icon=/person|människa/.test(query)?UsersRound:/hund|katt|husdjur/.test(query)?PawPrint:
   /bil|buss/.test(query)?CarFront:/berg|sjö|natur/.test(query)?Mountain:Search;
 return <Icon size={16}/>;
}
export function Gallery(p:Props){
 const ai=p.assistant;
 const glass=deviceGlass||!!ai;
 const importLocked=!!ai && (!!p.progress || !!ai.library.busy);
 const [install,guide]=useState(false);
 const [filter,filters]=useState(false),[previewId,view]=useState('');
 const [section,go]=useState(0), [album,select]=useState(''), [menu,settings]=useState(false);
 const [sort,sortBy]=useState(false),[compact,density]=useState(false);
 const [value,type]=useState(''), [submitted,commit]=useState('');
 const input=useRef<HTMLInputElement>(null),file=useRef<HTMLInputElement>(null);
 const folder=useRef<HTMLInputElement>(null);
 const [limit,more]=useState(80);
 useEffect(()=>{
   function key(e:KeyboardEvent){if(e.key==='Escape'){settings(false);filters(false);review(false)}}
   window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
 },[]);
 const [copies,review]=useState(false);
 const all=useMemo(()=>{
   const entries=p.photos.map((a,i)=>({a,i}));
   if(!sort)entries.sort((x,y)=>Number(y.a.isUserUpload||false)-Number(x.a.isUserUpload||false)||
     (x.a.isUserUpload?x.i-y.i:order.indexOf(x.i-p.photos.length+10)-order.indexOf(y.i-p.photos.length+10)));
   else entries.sort((x,y)=>Date.parse(y.a.creationDate)-Date.parse(x.a.creationDate));
   return entries.map(e=>e.a);
 },[sort,p.photos]);
 const groups=useMemo(()=>smartAlbums(all),[all]);
 const duplicates=useMemo(()=>duplicateSets(all),[all]);
 const scoped=useMemo(()=>album?groups.get(album)||[]:section===1?all.filter(a=>a.isFavorite):all,[album,groups,section,all]);
 const result=!p.offline&&submitted&&submitted===p.outcome?.query?p.outcome:null;
 const reasons=useMemo(()=>ai && result?new Map(result.results.map(r=>[r.id,Math.round(r.score*100)+'/100 · '+(r.matchReasons?.[0]||'')])):null,[!!ai,result]);
 const byId=useMemo(()=>result?new Map(scoped.map(a=>[a.localIdentifier,a])):null,[result,scoped]);
 const preview=useDeferredValue(value.trim());
 const {scores,pending}=usePhotoPreview(!result&&!ai?.searching?preview:'',p.photos,!!ai);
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
 const working=p.busy||!!p.device.progress||!!p.progress||pending;
 useEffect(()=>{
   function back(){
     if(ai?.panel){ai.close();return true}
     if(document.querySelector('.pf-meta[open]')){p.open('');return true}
     if(copies){review(false);return true}
     if(previewId){view('');return true}
     if(filter||menu){filters(false);settings(false);return true}
     if(value){clear();return true}
     if(album){select('');return true}
     if(section){go(0);return true}
     return false;
   }
   const root=window as Window & {picFinderBack?:()=>boolean};
   root.picFinderBack=back;
   return ()=>{delete root.picFinderBack};
 });
 const ideas=useMemo(()=>glass && !section && !working && p.offline?suggestions(scoped):[],[section,working,p.offline,scoped]);
 const amount=(p.progress||p.device.progress).match(/(\d+) av (\d+)/);
 return <div className={ai?'pf pf-glass pf-android':glass?'pf pf-glass':'pf'} data-theme={p.theme} data-welcome={!all.length&&!section&&!value&&!working} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!p.progress&&!importLocked)p.upload(Array.from(e.dataTransfer.files))}}>
 <Intro/><header className="pf-head">
  <button className="pf-brand" onClick={()=>{go(0);select('');clear()}}><img src="./stars.svg" alt=""/>PicFinder{p.pro&&<small>PRO</small>}</button>
  <nav aria-label="Bilder" style={{'--pf-section':section} as React.CSSProperties}>{sections.map(([name,Icon],i)=><button key={name} aria-current={section===i?'page':undefined} onClick={()=>{go(i);select('');clear()}}><span><Icon size={22}/></span>{name}</button>)}</nav>
  <div className="pf-actions">
   <button className="pf-round" aria-label="Inställningar" onClick={()=>settings(true)}>{glass?<Ellipsis size={23}/>:<SlidersHorizontal size={19}/>}</button>
   <button className="pf-add" disabled={importLocked} aria-label="Lägg till bilder" onClick={()=>file.current?.click()}><Plus size={21}/><span>Lägg till</span></button>
   <input hidden disabled={importLocked||!!p.progress&&p.progress.startsWith("Importerar")} ref={file} type="file" accept="image/*" multiple onChange={e=>{p.upload(Array.from(e.target.files||[]));e.target.value='';go(0);select('');clear()}}/>
   {ai?.panel==='library'&&!ai.library.available&&<input hidden ref={node=>{folder.current=node;node?.setAttribute('webkitdirectory','')}} type="file" accept="image/*" multiple onChange={e=>{p.upload(Array.from(e.target.files||[]),true);e.target.value='';ai.close();go(0);select('');clear()}}/>}
  </div>
 </header>
 <main key={title} aria-busy={p.busy}>
 {album&&<button className="pf-back" onClick={()=>{select('');clear()}}><ChevronLeft/>Album</button>}
 <div className="pf-line">
  <div><h1>{title}</h1><p>{p.progress||p.device.progress||(albums?groups.size+' album':scoped.length===1?'1 bild':scoped.length+' bilder')}{p.offline&&!p.device.progress?' · Lokal AI':''}{all.length&&!all.some(a=>a.isUserUpload)?' · Exempelbilder':''}</p></div>
  <div className="pf-actions">
  {albums&&<button className="pf-filter" onClick={()=>review(true)}>Dubbletter{duplicates.length?' · '+duplicates.length:''}</button>}
  {!albums&&<button className="pf-filter" aria-label="Filter och visning" onClick={()=>filters(true)}>{glass?<SlidersHorizontal size={18}/>:<ListFilter size={19}/>}Visa</button>}
  </div>
 </div>
 {amount&&<progress className="pf-progress" aria-label="Bearbetar bilder" max={Number(amount[2])} value={Number(amount[1])}/>}
 <form data-working={working||!!ai?.progress} onSubmit={submit}>{glass?<Search className="pf-glass-search" size={21}/>:<img className="pf-magic" alt="" src="./stars.svg"/>}<input ref={input} aria-label="Sök bilder" maxLength={ai?MAX_QUERY:undefined} placeholder={ai?.active?'Beskriv bilden…':glass?'Sök med egna ord…':'Sök i dina bilder'} enterKeyHint="search" value={value} onChange={e=>edit(e.target.value)}/>
 {value&&<button type="button" aria-label="Rensa" onClick={()=>{clear();input.current?.focus()}}><X size={19}/></button>}
 <button type="submit" className="pf-send" aria-label="Sök" disabled={p.busy} >{working?<Sparkles size={20}/>:glass?<img src="./stars.svg" width="26" alt=""/>:<Search size={21}/>}</button></form>
 {ai?.controls(!!p.progress)}
 {!value && ideas.length>0 && <div className="pf-ideas" role="group" aria-label="Sökförslag">{ideas.map(q=>
   <button key={q} onClick={()=>{type(q);commit('');more(80)}}><IdeaSymbol query={q}/>{q[0].toLocaleUpperCase('sv-SE')+q.slice(1)}</button>)}</div>}
 {p.device.failed&&p.offline&&!p.device.progress&&<p role="status">Lokal analys är ofullständig. <button onClick={p.device.retry}>Försök igen</button></p>}
 {value&&!ai?.searching&&<p role="status">{ai?.active&&!result ? (ai.error?'Lokala träffar visas om de finns.':'Lokal förhandsvisning · Tryck på sök för AI-matchning') : p.busy||p.device.progress?'Söker…':filtered.length+(filtered.length===1?' träff · ':' träffar · ')+(result&&!result.textOnly?'AI-sökning':result?.fallbackReason?'Lokal sökning · '+result.fallbackReason:p.offline?'Lokal sökning':'Lokal sökning · OpenAI är inte tillgängligt')}</p>}
 {working&&!filtered.length?<div className="pf-grid" aria-label="Söker">{[1,2,3,4].map(n=><article key={n}/>)}</div>:albums?<div className="pf-albums">{Array.from(groups,([name,list])=><button key={name} onClick={()=>select(name)}><StoredPhoto alt="" src={list[0].thumbnailUrl||list[0].imageUrl}/><strong>{name}</strong><p>{list.length} bilder</p></button>)}</div>:
 <div className={'pf-grid '+layout+(reasons?' ai-results':'')}>{filtered.slice(0,limit).map((a,i)=><article key={a.localIdentifier}>
 <button className="pf-photo" aria-label={'Öppna '+a.title} onClick={e=>{
 const rect=e.currentTarget.getBoundingClientRect();
 document.documentElement.style.setProperty('--pf-origin',(rect.left+rect.width/2)+'px '+(rect.top+rect.height/2)+'px');
 view(a.localIdentifier)
 }}><StoredPhoto onLoad={e=>e.currentTarget.classList.add('ready')} onError={e=>e.currentTarget.classList.add('ready')} loading={i<10?'eager':'lazy'} src={a.thumbnailUrl||a.imageUrl} alt={a.title}/>
 {reasons?.get(a.localIdentifier)&&<span className="ai-reason"><strong>Matchar</strong> {reasons.get(a.localIdentifier)}</span>}</button>
 <button className="pf-heart" aria-label={'Favorit '+a.title} aria-pressed={!!a.isFavorite} onClick={()=>p.favorite(a.localIdentifier)}><Heart size={20} fill={a.isFavorite?'white':'none'}/></button>
 </article>)}</div>}
 {!albums&&filtered.length>limit&&<button className="pf-add" onClick={()=>more(limit+80)}>Visa fler</button>}
 {!working&&!(albums?groups.size:filtered.length)&&!(ai?.active&&value&&!result)&&<div className="pf-empty">
 {!value&&section===0?(glass?<Postcards/>:<img src="./empty.svg" alt="" className="pf-art"/>):section===1?<Heart size={38}/>:<Search size={38}/>}
 <h2>{value?'Inga träffar':section===1?'Inga favoriter än':section===2?'Inga album än':glass?'Hitta dina ögonblick':'Börja med en bild'}</h2>
 <p>{value?(result&&ai?'Prova ett bredare motiv, en plats eller ord från en skylt. Skriv till exempel ”vid sjön” eller ”kvitto”.':'Prova färre detaljer eller sök på alternativ som ”hund eller katt”.'):section===1?'Tryck på hjärtat på en bild för att spara den här.':section===2?'Lägg till bilder i biblioteket för att skapa album.':ai?.active?'Välj foton så beskriver Astra dem automatiskt. Du kan sedan söka med dina egna ord.':glass?'Välj bilder och sök med egna ord. Bilderna sparas och analyseras på din enhet.':'Välj foton från mobilen. De sparas och analyseras på den här enheten.'}</p>
 {!section&&!value&&ai?.primary()}
 {!section&&!value&&<button className={ai?'pf-pick':'pf-add'} disabled={importLocked} onClick={()=>file.current?.click()}>{glass?<Images size={21}/>:<PlusCircle size={20}/>}Välj bilder</button>}
 {p.local&&offerInstall&&!section&&!value&&<button className="pf-install" onClick={()=>guide(true)}><Share size={17}/>Spara på hemskärmen</button>}</div>}
 </main>
 {install&&<SaveToHome close={()=>guide(false)}/>}
 {copies&&<Copies sets={duplicates} close={()=>review(false)} remove={p.removeCopies}/>}
 {selected&&<Viewer photo={selected} index={at} count={filtered.length} photos={glass?filtered:undefined}
   description={ai?.index.has(selected.localIdentifier)?ai.summary(ai.index.get(selected.localIdentifier)!).full_description_sv:undefined}
   showDescription={ai?.index.has(selected.localIdentifier)?()=>ai.inspect(selected.localIdentifier):undefined}
   matchReason={reasons?.get(selected.localIdentifier)}
   close={()=>view('')} details={()=>{view('');p.open(selected.localIdentifier)}}
   move={step=>{const next=filtered[at+step];if(next)view(next.localIdentifier)}}
   favorite={()=>p.favorite(selected.localIdentifier)}/>}
 {filter&&<div className="pf-shade" onClick={()=>filters(false)}>
  <section role="dialog" aria-modal="true" aria-label="Filter och visning" onClick={e=>e.stopPropagation()}>
    <div className="pf-line"><h2>Visa bilder</h2><button className="pf-round" aria-label="Stäng" onClick={()=>filters(false)}><X/></button></div>
    <button aria-pressed={sort} onClick={()=>sortBy(!sort)}><ArrowDownWideNarrow/>Nyaste först{sort&&<Check/>}</button>
    <button aria-pressed={compact} onClick={()=>density(!compact)}><LayoutGrid/>Kompakt rutnät{compact&&<Check/>}</button>
    <button className="pf-add" onClick={()=>filters(false)}>Klar</button>
  </section></div>}
 {menu&&<div className="pf-shade" onClick={()=>settings(false)}><section role="dialog" aria-modal="true" aria-label="Inställningar" onClick={e=>e.stopPropagation()}>
 <div className="pf-line"><h2>Inställningar</h2><button className="pf-round" aria-label="Stäng" onClick={()=>settings(false)}><X/></button></div>
 {ai&&<button onClick={()=>{settings(false);ai.settings()}}><Sparkles/>AI-sökning · {ai.active?'Astra':'Lokal'}</button>}
 {ai&&<button onClick={()=>{settings(false);ai.librarySettings()}}><Images/>Bildåtkomst och synk</button>}
 {p.local&&offerInstall&&<button onClick={()=>{settings(false);guide(true)}}><Share/>Spara på hemskärmen</button>}
 <button onClick={p.toggle}>{p.theme==='dark'?<Sun/>:<Moon/>}{p.theme==='dark'?'Ljust läge':'Mörkt läge'}</button>
 {p.local?<><button onClick={p.backup}><Folder/>Exportera kopia</button>
 <a href="https://picfinder-gfiq.onrender.com/" className="pf-link">PicFinder på Render <ArrowUpRight size={17}/></a></>:<>
 <button onClick={p.switchMode}>{p.offline?<Cloud/>:<CloudOff/>}{p.offline?'Slå på OpenAI':'Använd lokal AI'}</button>
 <button onClick={()=>{settings(false);p.premium()}}><Sparkles/>PicFinder Pro</button>
 <button onClick={()=>p.tools('ask')}><Search/>Avancerad sökning och frågor</button>
 <button onClick={()=>p.tools('db')}><Folder/>Bibliotek och säkerhetskopior</button>
 <button onClick={()=>p.tools('simulator')}><Settings2/>Fler verktyg och administration</button>
 </>}
 <p>Sök på flera detaljer, som ”buss med fyra personer”. Skriv ”hund eller katt” för alternativ. I bilddetaljer kan du lägga till egna beskrivningar.</p>
 <p>{p.offline?'Bilder analyseras på enheten utan API-krediter. Första gången hämtas modellerna och deras körmiljö (cirka 25 MB).':p.aiError?'OpenAI svarar inte. Lokal sökning är tillgänglig.':'OpenAI är aktiverat för den här sessionen.'}</p>
 </section></div>}
 {ai?.sheet}
 {ai?.panel==='library'&&ai.libraryControls(()=>file.current?.click(),()=>folder.current?.click())}
 </div>
}
