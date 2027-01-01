import {useEffect, useRef, useState, type Dispatch, type SetStateAction} from 'react';
import {needsDeviceIndex} from './deviceVision';
import {saveDeviceAnalysis} from './libraryStorage';
import {photoData} from './photoStore';
import type {IndexedAsset, ImageAnalysis} from './picfinderEngine';

type Response={analysis?:ImageAnalysis; colorOnly:boolean; refined?:boolean; error?:boolean};

export function useDeviceIndex(assets:IndexedAsset[],setAssets:Dispatch<SetStateAction<IndexedAsset[]>>,enabled:boolean){
  const [progress,setProgress]=useState('');
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  const latest=useRef(assets);
  latest.current=assets;
  const running=useRef(false);
  const worker=useRef<Worker|null>(null);
  const tried=useRef(new Set<string>());
  const generation=useRef(0);

  useEffect(()=>{
    tried.current.clear();
    setProgress('');setFailed(false);
    return ()=>{
      generation.current++;
      worker.current?.terminate();
      worker.current=null;
      running.current=false;
    };
  },[enabled,attempt]);

  useEffect(()=>{
    if(!enabled || running.current)return;
    const pending=assets.filter(a=>needsDeviceIndex(a)&&!tried.current.has(a.localIdentifier));
    if(!pending.length)return;
    const batch=generation.current;
    running.current=true;
    async function run(){
      let incomplete=false;
      let waiting:ReturnType<typeof setTimeout>|undefined;
      try{
        // Some WebKit releases only support Canvas and WebGL on the main thread.
        const usePage=typeof OffscreenCanvas==='undefined'||/iPhone|iPad|iPod/.test(navigator.userAgent)||
          (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
        const runner=usePage?null:new Worker(new URL('./deviceVision.worker.ts',import.meta.url),{type:'module'});
        worker.current=runner;
        for(const [index,a] of pending.entries()){
          if(generation.current!==batch)return;
          const id=a.localIdentifier;
          tried.current.add(id);
          if(!latest.current.some(item=>item.localIdentifier===id&&item.imageUrl===a.imageUrl))continue;
          setProgress('Lokal AI · '+(index+1)+' av '+pending.length);
          if(index===0)waiting=setTimeout(()=>{
            if(generation.current===batch)setProgress('Förbereder lokal AI · första hämtningen är ca 32 MB');
          },4500);
          const source=await photoData(a.thumbnailUrl||a.imageUrl).catch(()=>'');
          if(!source){incomplete=true;continue}
          if(generation.current!==batch)return;
          let result:Response;
          if(!runner){
            const vision=await import('./localVision');
            if(generation.current!==batch)return;
            if(!index&&attempt)vision.retryDetector();
            await new Promise(resolve=>setTimeout(resolve,16));
            if(generation.current!==batch)return;
            result=await vision.analyzePhoto(source).catch(()=>({colorOnly:true,error:true}));
          }else result=await new Promise<Response>((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(new Error('timeout')),205000);
            runner.onerror=()=>{clearTimeout(timeout);reject(new Error('worker'))};
            runner.onmessage=({data})=>{clearTimeout(timeout);resolve(data)};
            runner.postMessage(source);
          });
          if(generation.current!==batch)return;
          clearTimeout(waiting);
          const {analysis,colorOnly,refined}=result;
          if(!analysis){incomplete=true;continue}
          // Only a committed row is complete. A failed write must remain
          // pending, including when a user taps retry without reloading.
          const saved=await saveDeviceAnalysis(a,analysis,colorOnly,refined).catch(()=>undefined);
          if(generation.current!==batch)return;
          if(!saved){incomplete=true;continue}
          if(needsDeviceIndex(saved))incomplete=true;
          const {analysis:stored,analysisModel,indexedAt,status,lastError}=saved;
          setAssets(prev=>prev.map(item=>item.localIdentifier===id && item.imageUrl===a.imageUrl?
            {...item,analysis:stored,analysisModel,indexedAt,status,lastError}:item));
        }
      }catch{
        incomplete=true;
        for(const a of pending)tried.current.add(a.localIdentifier);
      }finally{
        clearTimeout(waiting);
        if(generation.current===batch){
          worker.current?.terminate();
          worker.current=null;
          running.current=false;
          setFailed(previous=>previous||incomplete);
          setProgress('');
        }
      }
    }
    void run();
  },[enabled,assets,attempt,setAssets,progress]);

  // An import can append the next batch during an active pass. Do not
  // announce completion between two passes while photos are still waiting.
  const waiting=enabled&&!progress&&assets.some(a=>needsDeviceIndex(a)&&!tried.current.has(a.localIdentifier));
  return {progress:waiting?'Förbereder lokal AI…':progress,failed,retry:()=>retry(n=>n+1)};
}
