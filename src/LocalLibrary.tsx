import {useEffect, useState, useRef} from 'react';
import {Search,Heart,ImagePlus,Download,Images,X,Trash2,FolderHeart} from 'lucide-react';
import type {IndexedAsset} from './services/picfinderEngine';
import {loadLibraryFromIndexedDB,upsertUserAssetsInIndexedDB,deleteUserAssetsFromIndexedDB,serializeLibraryBackup,requestPersistentStorage,optimizeImageFileForLibrary,isSupportedImageFile} from './services/libraryStorage';
import {DEFAULT_PHOTO_LIBRARIES} from './services/picfinderEngine';

export default function LocalLibrary(){
 const [items,set]=useState<IndexedAsset[]>([]);
 const [q,query]=useState(''),[mode,select]=useState('Alla'),[id,open]=useState('');
 const [busy,progress]=useState('Läser biblioteket…'),[notice,announce]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 useEffect(()=>{loadLibraryFromIndexedDB().then(x=>set(x.userAssets)).catch(()=>announce('Webbläsaren kan inte öppna biblioteket.')).finally(()=>progress(''))},[]);
 const photo=items.find(a=>a.localIdentifier===id);
 const counts=new Map<string,number>();
 for(const a of items) if(a.duplicateGroup) counts.set(a.duplicateGroup,(counts.get(a.duplicateGroup)||0)+1);
 const results=items.filter(a=>{
  const hay=[a.title,a.personOrPet,a.albumCategory,a.creationDate,a.descriptionText].join(' ').toLocaleLowerCase('sv');
  return q.trim().toLocaleLowerCase('sv').split(/\s+/).every(word=>hay.includes(word)) &&
    (mode==='Alla'|| (mode==='Favoriter'&&a.isFavorite)||(mode==='Personer'&&a.personOrPet)||(mode==='Dubbletter'&&(counts.get(a.duplicateGroup||'')||0)>1));
 }).sort((a,b)=>mode==='Personer'?(a.personOrPet||'').localeCompare(b.personOrPet||'','sv'):mode==='Dubbletter'?(a.duplicateGroup||'').localeCompare(b.duplicateGroup||''):b.creationDate.localeCompare(a.creationDate));
 async function add(files:File[]){
  if(busy)return;
  announce(''); void requestPersistentStorage();
  const valid=files.filter(isSupportedImageFile);
  let failed=files.length-valid.length;
  for(const [i,f] of valid.entries()){
   progress('Importerar '+(i+1)+' av '+valid.length);
   try{
    const hash=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
    const duplicateGroup='sha256-'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    const {dataUrl,thumbnailUrl,width,height}=await optimizeImageFileForLibrary(f,1440,0.84);
    if(!width){const image=new Image();image.src=dataUrl;await image.decode()}
    const date=new Date(f.lastModified||Date.now()).toISOString();
    const a:IndexedAsset={localIdentifier:'user-upload-'+crypto.randomUUID(),imageUrl:dataUrl,thumbnailUrl,width,height,duplicateGroup,
      title:f.name.replace(/\.[^.]+$/,''),libraryId:'default',creationDate:date,modificationDate:date,status:'pending',isUserUpload:true,mediaType:'foto'};
    await upsertUserAssetsInIndexedDB([a],true);set(old=>[a,...old]);
   }catch{failed++}
  }
  progress('');query('');select('Alla');
  if(failed)announce(failed+' bilder kunde inte sparas. Kontrollera filformat och ledigt utrymme.');
 }
 async function save(a:IndexedAsset){
  try{await upsertUserAssetsInIndexedDB([a],true);set(old=>old.map(x=>x.localIdentifier===a.localIdentifier?a:x))}
  catch{alert('Kunde inte spara ändringen.')}
 }
 function backup(){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([serializeLibraryBackup(items,DEFAULT_PHOTO_LIBRARIES)],{type:'application/json'}));
  link.download='PicFinder-bibliotek.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }
 const button='cursor-pointer px-4 py-3 rounded-2xl flex items-center justify-center gap-2 text-sm font-semibold disabled:opacity-50';
 const upload=<button className={button+' bg-violet-500 hover:bg-violet-400 text-white'} disabled={!!busy} onClick={()=>picker.current?.click()}><ImagePlus size={19}/>Lägg till bilder</button>;
 return <main className="min-h-screen bg-[radial-gradient(ellipse_at_top_right,#282053,transparent_55%)] bg-[#090e21] text-white px-5 pb-12" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void add([...e.dataTransfer.files])}}>
 <div className="max-w-6xl mx-auto">
 <header className="flex items-center justify-between border-b border-white/10 py-5 mb-10"><div className="flex items-center gap-2 text-xl font-bold"><img className="w-10" src="./stars.svg" alt=""/>PicFinder</div>
 <input hidden ref={picker} type="file" accept="image/*" multiple onChange={e=>{void add(Array.from(e.target.files||[]));e.target.value=''}}/>
 {items.length?upload:<span className="text-sm text-violet-200">Lokalt bibliotek</span>}</header>
 <aside className="mb-7 flex flex-wrap items-center justify-between gap-3 p-4 bg-violet-400/10 border border-violet-300/20 rounded-2xl"><div><strong>PicFinder AI</strong><p className="text-sm text-slate-300">Öppnas separat. För över bilder med Exportera kopia om du vill.</p></div><a className={button+' bg-white/10 hover:bg-white/20'} href="https://picfinder-gfiq.onrender.com/" rel="noreferrer">Öppna webbappen ↗</a></aside>
 <div className="flex flex-wrap items-center justify-between gap-4 mb-5"><h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">Mina bilder <span className="text-slate-400 text-lg">{items.length}</span></h1>
 {!!items.length&&<button className={button+' bg-white/10'} onClick={backup}><Download size={16}/>Exportera kopia</button>}</div>
 <label className="flex items-center gap-3 p-4 bg-white/5 border border-white/15 rounded-2xl focus-within:border-violet-400"><Search className="text-violet-300"/><input className="w-full outline-none" type="search" value={q} placeholder="Sök på filnamn, person, album eller datum" onChange={e=>query(e.target.value)}/></label>
 <nav className="flex flex-wrap gap-2 my-5">{['Alla','Favoriter','Personer','Dubbletter'].map(m=><button key={m} aria-pressed={mode===m} className={'cursor-pointer rounded-full px-3 py-2 text-sm '+(mode===m?'bg-violet-200 text-indigo-950':'text-slate-300 bg-white/5')} onClick={()=>select(m)}>{m}</button>)}</nav>
 <p role="status" className="text-violet-200">{busy||notice}</p>
 {!results.length&&!busy?<section className="flex flex-col items-center text-center py-16 gap-5 rounded-3xl border border-dashed border-violet-300/30 bg-indigo-400/5">
 <Images className="text-violet-300" size={48}/><h2 className="text-2xl font-semibold">{items.length?'Inga träffar':'Välj dina första bilder'}</h2>
 <p className="max-w-md px-4 text-slate-300">{items.length?'Prova ett annat sökord eller välj Alla.':'Välj från kamerarullen eller dra bilder hit. PicFinder sparar förminskade kopior i den här webbläsaren.'}</p>{!items.length&&upload}</section>:
 <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{results.map(a=><button key={a.localIdentifier} className="relative cursor-pointer text-left" onClick={()=>open(a.localIdentifier)}><img alt={a.title} loading="lazy" src={a.thumbnailUrl||a.imageUrl} className="w-full aspect-square object-cover rounded-2xl"/>{a.isFavorite&&<Heart fill="#f174ac" className="absolute right-2 top-2"/>}<span className="block truncate text-sm my-2">{a.personOrPet||a.title}</span></button>)}</div>}
 <p className="mt-8 text-sm text-slate-400 flex gap-2"><FolderHeart className="shrink-0" size={18}/>Bilderna stannar i webbläsaren. AI och Pro är inte tillgängliga i den lokala versionen.</p>
 {photo&&<dialog open className="fixed inset-0 w-full h-full max-w-none max-h-none bg-slate-950/95 text-white p-5 overflow-auto z-50"><div className="mx-auto max-w-2xl flex flex-col gap-4">
 <button className={button+' self-end bg-white/10'} onClick={()=>open('')}><X/>Stäng</button><img className="object-contain max-h-[50vh] rounded-xl" src={photo.imageUrl} alt={photo.title}/>
 <strong className="break-all">{photo.title}</strong>
 <form key={id} className="grid gap-3" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);void save({...photo,personOrPet:String(d.get('person')).trim(),albumCategory:String(d.get('album')).trim()}).then(()=>open(''))}}>
 <input aria-label="Person" className="bg-white/10 p-3 rounded-xl" name="person" maxLength={60} defaultValue={photo.personOrPet} placeholder="Namn på person eller djur"/>
 <input aria-label="Album" className="bg-white/10 p-3 rounded-xl" name="album" maxLength={60} defaultValue={photo.albumCategory} placeholder="Album"/>
 <div className="flex gap-2"><button className={button+' bg-violet-500'}>Spara</button><button type="button" aria-label="Favorit" className={button+' bg-white/10'} onClick={()=>save({...photo,isFavorite:!photo.isFavorite})}><Heart fill={photo.isFavorite?'pink':'none'}/></button>
 <button type="button" className={button+' bg-white/10 ml-auto'} aria-label="Ta bort" onClick={async()=>{if(confirm('Ta bort kopian ur PicFinder?')){try{await deleteUserAssetsFromIndexedDB([id],true)}catch{alert('Kunde inte ta bort bilden.');return}set(items.filter(a=>a!==photo));open('')}}}><Trash2/></button></div></form></div></dialog>}
 </div></main>
}
