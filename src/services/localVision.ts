import { ObjectDetector } from '@mediapipe/tasks-vision';
import {confirmPeople} from './people';
import { describeDevicePhoto } from './deviceVision';

const mainThread=typeof document!=='undefined';
const runtime='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_'+(mainThread?'':'module_')+'internal';
const model='https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
const cacheName='picfinder-vision-v1';
async function asset(url:string,hash:string){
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
  const [script,wasm,weights]=await Promise.all([
    asset(runtime+'.js',mainThread?'Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ=':'NZojzNOfL0GEvFk41XiMhZ7/fwdgw23Cm1+sw1IiEMg='),
    asset(runtime+'.wasm',mainThread?'GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI=':'lVEWnPi6YzrvJs5wnsT8kIRUCxGXBkQPZs6PlnQYzxo='),
    asset(model,'ByC/JHvXbmWU6ij6nG98UkK+d0gYmX277/xNpGDHI7s=')
  ]);
  const wasmLoaderPath=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  const wasmBinaryPath=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
  try{
    return await ObjectDetector.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
      ...(mainThread?{canvas:document.createElement('canvas')}:{}),
      baseOptions:{modelAssetBuffer:new Uint8Array(weights),delegate:'CPU'},
      runningMode:'IMAGE', scoreThreshold:0.24, maxResults:40
    });
  }finally{
    URL.revokeObjectURL(wasmLoaderPath);
    URL.revokeObjectURL(wasmBinaryPath);
  }
}

let detector:Promise<ObjectDetector|null>|undefined;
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
    const instance=await detector;
    let detections:ReturnType<ObjectDetector['detect']>['detections']=[];
    let colorOnly=!instance;
    if(instance){
      try{
        const raw=instance.detect(canvas).detections;
        detections=confirmPeople(raw,canvas.width,canvas.height,({x,y,width,height})=>{
          const tile=surface(width,height);
          tile.getContext('2d')!.drawImage(canvas,x,y,width,height,0,0,width,height);
          return instance.detect(tile).detections;
        });
      }catch{colorOnly=true;lastFailure=Date.now()}
    }
    return {analysis:describeDevicePhoto(pixels,detections),colorOnly};
}
