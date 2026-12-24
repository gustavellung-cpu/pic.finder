import { ImageClassifier, ObjectDetector } from '@mediapipe/tasks-vision';
import {sceneTags} from './sceneTags';
import {inspectDetails} from './people';
import { describeDevicePhoto } from './deviceVision';

const mainThread=typeof document!=='undefined';
const runtime='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_'+(mainThread?'':'module_')+'internal';
const model='https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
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
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(180000)});
  const data=await verified(response);
  if(!data)throw Error('model integrity');
  await cache?.put(url,new Response(data)).catch(()=>{});
  return data;
}

async function startDetector(){
  const [script,wasm,weights,sceneWeights]=await Promise.all([
    asset(runtime+'.js',mainThread?'Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ=':'NZojzNOfL0GEvFk41XiMhZ7/fwdgw23Cm1+sw1IiEMg='),
    asset(runtime+'.wasm',mainThread?'GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI=':'lVEWnPi6YzrvJs5wnsT8kIRUCxGXBkQPZs6PlnQYzxo='),
    asset(model,'ByC/JHvXbmWU6ij6nG98UkK+d0gYmX277/xNpGDHI7s='),
    asset(sceneModel,'vC/+GcERjeDAwqkIiZLaVYlyJlbg+6gUIThTAKSjSxY=').catch(()=>null)
  ]);
  const wasmLoaderPath=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  const wasmBinaryPath=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
  try{
    const objects=await ObjectDetector.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
      ...(mainThread?{canvas:document.createElement('canvas')}:{}),
      baseOptions:{modelAssetBuffer:new Uint8Array(weights),delegate:'CPU'},
      runningMode:'IMAGE', scoreThreshold:0.20, maxResults:40
    });
    let scenes:ImageClassifier|null=null;
    if(sceneWeights){
      try{
        scenes=await ImageClassifier.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
          ...(mainThread?{canvas:document.createElement('canvas')}:{}),
          baseOptions:{modelAssetBuffer:new Uint8Array(sceneWeights),delegate:'CPU'},
          runningMode:'IMAGE',maxResults:4
        });
      }catch{ /* Low-memory devices can still search detected objects. */ }
    }
    return {objects,scenes};
  }finally{
    URL.revokeObjectURL(wasmLoaderPath);
    URL.revokeObjectURL(wasmBinaryPath);
  }
}

let detector:Promise<Awaited<ReturnType<typeof startDetector>>|null>|undefined;
let lastFailure=0;
// A temporary network error shouldn't download the model again for every image.
export function retryDetector(){if(lastFailure){detector=undefined;lastFailure=0}}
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
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    if('close' in image)image.close();
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    if(lastFailure&&Date.now()-lastFailure>60000)retryDetector();
    detector??=startDetector().catch(()=>{lastFailure=Date.now();return null});
    const models=await detector;
    const instance=models?.objects;
    let detections:ReturnType<ObjectDetector['detect']>['detections']=[];
    let colorOnly=!instance;
    let candidates:string[]=[];
    if(instance){
      try{
        const raw=instance.detect(canvas).detections;
        candidates=raw.flatMap(d=>d.categories[0]?.categoryName||[]);
        detections=await inspectDetails(raw,canvas.width,canvas.height,({x,y,width,height,flip})=>{
          const tile=surface(width,height);
          try{
            const context=tile.getContext('2d')!;
            if(flip){context.translate(width,0);context.scale(-1,1)}
            context.drawImage(canvas,x,y,width,height,0,0,width,height);
            const hits=instance.detect(tile).detections;
            if(!flip)return hits;
            return hits.map(d=>{
              const box=d.boundingBox;
              return box?{...d,boundingBox:{...box,originX:width-box.originX-box.width}}:d;
            });
          }finally{
            // Release scratch buffers promptly on memory-constrained phones.
            tile.width=tile.height=1;
          }
        },mainThread?()=>new Promise<void>(resolve=>setTimeout(resolve,0)):undefined);
      }catch{colorOnly=true;lastFailure=Date.now()}
    }
    const analysis=describeDevicePhoto(pixels,detections);
    if(models?.scenes && !colorOnly){
      try{
        const labels=models.scenes.classify(canvas).classifications[0]?.categories||[];
        analysis.scene=sceneTags(labels,analysis.objects.map(o=>o.name),candidates);
      }catch{ /* Keep the detections and colours. */ }
    }
    return {analysis,colorOnly};
}
