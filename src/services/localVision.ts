import { ImageClassifier, ObjectDetector } from '@mediapipe/tasks-vision';
import {sceneTags} from './sceneTags';
import {inspectDetails,type Region} from './people';
import {inspectWithContext} from './detailDetection';
import { describeDevicePhoto } from './deviceVision';

const mainThread=typeof document!=='undefined';
const runtime='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_'+(mainThread?'':'module_')+'internal';
const model='https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
const detailModel='https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/int8/1/efficientdet_lite2.tflite';
const sceneModel='https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/int8/1/efficientnet_lite0.tflite';
const cacheName='picfinder-vision-v1';
async function asset(url:string,hash:string){
  if(location.protocol==='capacitor:')url=new URL('./models/'+url.split('/').pop(),location.href).href;
  const cache=await self.caches?.open(cacheName).catch(()=>undefined);
  const old=await cache?.match(url).catch(()=>undefined);
  async function verified(response:Response) {
    if(!response.ok)throw Error('download');
    const data=await response.arrayBuffer();
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
    return btoa(String.fromCharCode(...digest))===hash?data:null;
  }
  if(old){
    const data=await verified(old).catch(()=>null);
    if(data)return data;
  }
  // Only pinned, static model resources are retried. Both attempts
  // share the initial time limit, with no image data or API calls.
  const signal=AbortSignal.timeout(180000);
  async function load(retry:boolean):Promise<ArrayBuffer>{
    try{
      const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal,
        cache:retry?'reload':'default'});
      const data=await verified(response);
      if(!data)throw Error('model integrity');
      return data;
    }catch(error){
      if(retry||signal.aborted||location.protocol==='capacitor:')throw error;
      await new Promise(resolve=>setTimeout(resolve,450));
      return load(true);
    }
  }
  const bytes=await load(false);
  await cache?.put(url,new Response(bytes)).catch(()=>{});
  return bytes;
}

async function startDetector(){
  const [script,wasm,weights,sceneWeights,detailWeights]=await Promise.all([
    asset(runtime+'.js',mainThread?'Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ=':'NZojzNOfL0GEvFk41XiMhZ7/fwdgw23Cm1+sw1IiEMg='),
    asset(runtime+'.wasm',mainThread?'GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI=':'lVEWnPi6YzrvJs5wnsT8kIRUCxGXBkQPZs6PlnQYzxo='),
    asset(model,'ByC/JHvXbmWU6ij6nG98UkK+d0gYmX277/xNpGDHI7s='),
    asset(sceneModel,'vC/+GcERjeDAwqkIiZLaVYlyJlbg+6gUIThTAKSjSxY=').catch(()=>null),
    asset(detailModel,'s/UFVMsOpVnpAyiEX32bpNE8i/83KRTSTga8i7cvqJY=').catch(()=>null)
  ]);
  // MediaPipe clears ModuleFactory after each task. ES modules run once per URL,
  // so each task must have its own loader URL even when the bytes are shared.
  const loader=new Blob([script],{type:'text/javascript'});
  const loaders:string[]=[];
  const files=()=>{
    const wasmLoaderPath=URL.createObjectURL(loader);
    loaders.push(wasmLoaderPath);
    return {wasmLoaderPath,wasmBinaryPath};
  };
  const wasmBinaryPath=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
  try{
    const objects=await ObjectDetector.createFromOptions(files(),{
      ...(mainThread?{canvas:document.createElement('canvas')}:{}),
      baseOptions:{modelAssetBuffer:new Uint8Array(weights),delegate:'CPU'},
      runningMode:'IMAGE', scoreThreshold:0.20, maxResults:40
    });
    // Reserve memory for people and object detection before the optional
    // scene classifier on devices with a small WebAssembly memory budget.
    let detail:ObjectDetector|null=null;
    if(detailWeights){
      try{
        detail=await ObjectDetector.createFromOptions(files(),{
          ...(mainThread?{canvas:document.createElement('canvas')}:{}),
          baseOptions:{modelAssetBuffer:new Uint8Array(detailWeights),delegate:'CPU'},
          runningMode:'IMAGE',scoreThreshold:.20,maxResults:40
        });
      }catch{ /* Keep the established detector on memory-constrained devices. */ }
    }
    let scenes:ImageClassifier|null=null;
    if(sceneWeights){
      try{
        scenes=await ImageClassifier.createFromOptions(files(),{
          ...(mainThread?{canvas:document.createElement('canvas')}:{}),
          baseOptions:{modelAssetBuffer:new Uint8Array(sceneWeights),delegate:'CPU'},
          runningMode:'IMAGE',maxResults:4
        });
      }catch{ /* Low-memory devices can still search detected objects. */ }
    }
    return {objects,scenes,detail};
  }finally{
    for(const url of loaders)URL.revokeObjectURL(url);
    URL.revokeObjectURL(wasmBinaryPath);
  }
}

let detector:Promise<Awaited<ReturnType<typeof startDetector>>|null>|undefined;
let lastFailure=0,detailUnavailable=false;
// A temporary network error shouldn't download the model again for every image.
export function retryDetector(){
  if(!lastFailure&&!detailUnavailable)return;
  // Retry only after a failed pass or an explicit request to finish the index.
  void detector?.then(models=>{
    models?.objects.close();
    models?.scenes?.close();
    models?.detail?.close();
  }).catch(()=>{});
  detector=undefined;lastFailure=0;detailUnavailable=false;
}
function surface(w:number,h:number){
  if(!mainThread)return new OffscreenCanvas(w,h);
  const el=document.createElement('canvas');el.width=w;el.height=h;return el;
}
export async function analyzePhoto(data:string){
    if(!/^data:image\/(?:jpeg|png|webp|avif|gif);base64,/i.test(data))throw Error('invalid image');
    const image=mainThread?new Image():await createImageBitmap(await (await fetch(data)).blob());
    if('decode' in image){image.src=data;await image.decode()}
    const scale=Math.min(1,512/Math.max(image.width,image.height));
    const canvas=surface(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
    try{
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      try{
        if(!ctx)throw Error('image buffer unavailable');
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
      }finally{if('close' in image)image.close()}
      return await analyzeCanvas(canvas,ctx.getImageData(0,0,canvas.width,canvas.height));
    }finally{
      canvas.width=canvas.height=1;
    }
}

async function analyzeCanvas(canvas:HTMLCanvasElement|OffscreenCanvas,pixels:ImageData){
    if(lastFailure&&Date.now()-lastFailure>60000)retryDetector();
    detector??=startDetector().catch(()=>{lastFailure=Date.now();return null});
    const models=await detector;
    const instance=models?.objects;
    detailUnavailable=!!instance&&!models?.detail;
    let detections:ReturnType<ObjectDetector['detect']>['detections']=[];
    let colorOnly=!instance;
    let refined=false,uncertainPeople=false;
    let candidates:string[]=[];
    if(instance){
      try{
        const raw=instance.detect(canvas).detections;
        candidates=raw.flatMap(d=>d.categories[0]?.categoryName||[]);
        const scan=(detector:ObjectDetector)=>({x,y,width,height,flip}:Region)=>{
          if(!flip&&width===canvas.width&&height===canvas.height)return detector.detect(canvas).detections;
          const tile=surface(width,height);
          try{
            const context=tile.getContext('2d')!;
            if(flip){context.translate(width,0);context.scale(-1,1)}
            context.drawImage(canvas,x,y,width,height,0,0,width,height);
            const hits=detector.detect(tile).detections;
            if(!flip)return hits;
            return hits.map(d=>{
              const box=d.boundingBox;
              return box?{...d,boundingBox:{...box,originX:width-box.originX-box.width}}:d;
            });
          }finally{
            // Release scratch buffers promptly on memory-constrained phones.
            tile.width=tile.height=1;
          }
        };
        const yieldFrame=mainThread?()=>new Promise<void>(resolve=>setTimeout(resolve,0)):undefined;
        if(models.detail){
          try{
            const result=await inspectWithContext(raw,canvas.width,canvas.height,scan(models.detail),yieldFrame);
            detections=result.detections;
            uncertainPeople=result.uncertainPeople;
            refined=true;
          }catch{detailUnavailable=true}
        }
        if(!refined)detections=await inspectDetails(raw,canvas.width,canvas.height,scan(instance),yieldFrame);
      }catch{colorOnly=true;lastFailure=Date.now()}
    }
    const analysis=describeDevicePhoto(pixels,detections,{refined,uncertainPeople});
    if(models?.scenes && !colorOnly){
      try{
        const labels=models.scenes.classify(canvas).classifications[0]?.categories||[];
        analysis.scene=sceneTags(labels,analysis.objects.map(o=>o.name),candidates);
      }catch{ /* Keep the detections and colours. */ }
    }
    return {analysis,colorOnly,refined};
}
