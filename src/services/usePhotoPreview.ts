import {useEffect, useMemo, useRef, useState} from 'react';
import {computeLexicalScores, type IndexedAsset} from './picfinderEngine';
import type {PreviewMessage, PreviewResult} from './localPreview.worker';

type Results = {query:string; scores:Record<string,number>; scope:IndexedAsset[]};
const batchSize=160;
function metadata(a:IndexedAsset): IndexedAsset {
  return {
    localIdentifier:a.localIdentifier, title:a.title, imageUrl:'', status:a.status,
    width:a.width, height:a.height, creationDate:a.creationDate, modificationDate:a.modificationDate,
    isFavorite:a.isFavorite, personOrPet:a.personOrPet, albumCategory:a.albumCategory,
    mediaType:a.mediaType, descriptionText:a.descriptionText, everydayPhrases:a.everydayPhrases,
    describedPeople:a.describedPeople, searchNotes:a.searchNotes, analysis:a.analysis,
    ocrText:a.ocrText, searchDocument:a.analysis?undefined:a.searchDocument,
  };
}

// A single search session reuses the index across rephrasings. Photos are
// immutable, so the worker only needs added, changed and removed records.
class PreviewSession {
  worker?:Worker;
  sent=new Map<string,IndexedAsset>();
  snapshot?:IndexedAsset[];
  serial=0;
  dispose(){
    this.worker?.terminate();
    this.worker=undefined;
    this.sent.clear();
    this.snapshot=undefined;
  }
}

export function usePhotoPreview(query:string, photos:IndexedAsset[], local:boolean){
  const large=local&&photos.length>160;
  const [results,setResults]=useState<Results>();
  const session=useRef<PreviewSession|null>(null);
  const instant=useMemo(()=>query&&!large?computeLexicalScores(query,photos):null,[large,query,photos]);

  useEffect(()=>()=>session.current?.dispose(),[]);
  useEffect(()=>{
    const state=session.current??=new PreviewSession();
    const id=++state.serial;
    if(!large||!query){
      setResults(undefined);
      if(!large||state.snapshot!==photos){state.dispose();return}
      const idle=setTimeout(()=>state.dispose(),30000);
      return ()=>clearTimeout(idle);
    }
    let timer:ReturnType<typeof setTimeout>;
    let finished=false;
    const publish=(scores:Results['scores'])=>{
      if(finished||id!==state.serial)return;
      finished=true;
      setResults({query,scope:photos,scores});
    };
    const fallback=()=>{
      if(finished||id!==state.serial)return;
      clearTimeout(timer);
      state.dispose();
      publish(computeLexicalScores(query,photos));
    };
    function start(){
      try{
        const worker=state.worker??=new Worker(new URL('./localPreview.worker.ts',import.meta.url),{type:'module'});
        const send=(data:PreviewMessage)=>worker.postMessage(data);
        worker.onmessage=({data}:MessageEvent<PreviewResult>)=>{if(data.id===id)publish(data.scores)};
        worker.onerror=e=>{e.preventDefault();fallback()};
        worker.onmessageerror=fallback;
        if(state.snapshot===photos){send({query,id});return}
        state.snapshot=undefined;
        const live=new Set(photos.map(a=>a.localIdentifier));
        const removed=[...state.sent.keys()].filter(key=>!live.has(key));
        if(removed.length){
          send({remove:removed});
          for(const key of removed)state.sent.delete(key);
        }
        const changes=photos.filter(a=>state.sent.get(a.localIdentifier)!==a);
        let offset=0;
        function transfer(){
          if(finished||state.serial!==id)return;
          try{
            const batch=changes.slice(offset,offset+batchSize);
            if(batch.length){
              send({photos:batch.map(metadata)});
              for(const a of batch)state.sent.set(a.localIdentifier,a);
              offset+=batch.length;
            }
            if(offset<changes.length){timer=setTimeout(transfer,0);return}
            state.snapshot=photos;
            send({query,id});
          }catch{fallback()}
        }
        transfer();
      }catch{fallback()}
    }
    // A cold library can require many batches. Coalesce fast typing, but
    // allow subsequent questions to use the warm index immediately.
    if(state.snapshot===photos)start();
    else timer=setTimeout(start,40);
    return ()=>{
      finished=true;
      clearTimeout(timer);
      if(state.worker){
        state.worker.onmessage=null;
        state.worker.onmessageerror=null;
        state.worker.onerror=()=>state.dispose();
      }
    };
  },[large,query,photos]);
  const pending=!!(large&&query&&(results?.query!==query||results.scope!==photos));
  const scores=large&&query?(results?.query===query?results.scores:{}):instant;
  return {scores,pending};
}
