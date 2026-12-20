import {useEffect, useRef, useState, type Dispatch, type SetStateAction} from 'react';
import {attachDeviceAnalysis, needsDeviceIndex} from './deviceVision';
import {saveDeviceAnalysis} from './libraryStorage';
import type {IndexedAsset, ImageAnalysis} from './picfinderEngine';

type Response={analysis?:ImageAnalysis; colorOnly:boolean; error?:boolean};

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
          const source=a.thumbnailUrl||a.imageUrl;
          let result:Response;
          if(!runner){
            const vision=await import('./localVision');
            if(generation.current!==batch)return;
            if(!index&&attempt)vision.retryDetector();
            await new Promise(resolve=>setTimeout(resolve,16));
            if(generation.current!==batch)return;
            result=await vision.analyzePhoto(source).catch(()=>({colorOnly:true,error:true}));
          }else result=await new Promise<Response>((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(new Error('timeout')),65000);
            runner.onerror=()=>{clearTimeout(timeout);reject(new Error('worker'))};
            runner.onmessage=({data})=>{clearTimeout(timeout);resolve(data)};
            runner.postMessage(source);
          });
          if(generation.current!==batch)return;
          const {analysis,colorOnly}=result;
          if(!analysis){incomplete=true;continue}
          if(colorOnly)incomplete=true;
          setAssets(prev=>prev.map(item=>item.localIdentifier===id && item.imageUrl===a.imageUrl?
            attachDeviceAnalysis(item,analysis,colorOnly):item));
          await saveDeviceAnalysis(a,analysis,colorOnly).catch(()=>{incomplete=true});
        }
      }catch{
        incomplete=true;
        for(const a of pending)tried.current.add(a.localIdentifier);
      }finally{
        if(generation.current===batch){
          worker.current?.terminate();
          worker.current=null;
          running.current=false;
          setFailed(incomplete);
          setProgress('');
        }
      }
    }
    void run();
  },[enabled,assets,attempt,setAssets,progress]);

  return {progress,failed,retry:()=>retry(n=>n+1)};
}
