import {StoredPhoto} from './StoredPhoto';
import React from 'react';
import {X} from 'lucide-react';
import type {IndexedAsset} from './services/picfinderEngine';

export function Copies({sets,close,remove}:{sets:IndexedAsset[][];close:()=>void;remove:(ids:string[])=>Promise<void>}){
  const [picked,set]=React.useState<string[]>([]);
  const [failed,error]=React.useState(false),[busy,wait]=React.useState(false);
  const choices=new Set(sets.flatMap(g=>g.slice(1).map(a=>a.localIdentifier)));
  const ids=picked.filter(id=>choices.has(id));
  async function submit(){
    if(!ids.length||busy||!confirm('Ta bort '+ids.length+' valda kopior ur PicFinder? Originalen i mobilens galleri påverkas inte.'))return;
    wait(true);
    try{await remove(ids);close()}catch{error(true);wait(false)}
  }
  return <div className="pf-shade"><section className="pf-copies" role="dialog" aria-modal="true" aria-label="Dubbletter">
    <div className="pf-line"><h2>Dubbletter</h2><button aria-label="Stäng" className="pf-round" onClick={close}><X/></button></div>
    <p>{sets.length?'Välj vilka kopior du vill ta bort ur PicFinder. En bild i varje grupp sparas alltid.':'Inga identiska kopior hittades.'}</p>
    {sets.map(group=><div key={group[0].duplicateGroup}>
      {group.map((a,i)=><label key={a.localIdentifier}>
        <StoredPhoto alt="" src={a.thumbnailUrl||a.imageUrl} loading="lazy"/>
        <span>{a.title}{a.isFavorite?' ♥':''}<small>{[a.personOrPet,a.albumCategory].filter(Boolean).join(' · ')}</small></span>
        {i===0?<strong>Sparas</strong>:<input type="checkbox" checked={ids.includes(a.localIdentifier)}
          onChange={e=>set(e.target.checked?[...ids,a.localIdentifier]:ids.filter(id=>id!==a.localIdentifier))}/>}
      </label>)}
    </div>)}
    {failed&&<p role="alert">Kunde inte ta bort bilderna. Uppdatera biblioteket och försök igen.</p>}
    {!!sets.length&&<button className="pf-add" disabled={!ids.length||busy} onClick={submit}>Ta bort valda ({ids.length})</button>}
  </section></div>
}
