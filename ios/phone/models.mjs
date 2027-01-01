import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';

const runtime='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_internal';
const modelBase='https://storage.googleapis.com/mediapipe-models/';
const urls=[
  [runtime+'.js','Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ='],
  [runtime+'.wasm','GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI='],
  [modelBase+'object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite','ByC/JHvXbmWU6ij6nG98UkK+d0gYmX277/xNpGDHI7s='],
  [modelBase+'object_detector/efficientdet_lite2/int8/1/efficientdet_lite2.tflite','s/UFVMsOpVnpAyiEX32bpNE8i/83KRTSTga8i7cvqJY='],
  [modelBase+'image_classifier/efficientnet_lite0/int8/1/efficientnet_lite0.tflite','vC/+GcERjeDAwqkIiZLaVYlyJlbg+6gUIThTAKSjSxY=']
];
export function download(url,file){
  execFileSync('curl',['-fsSL','--proto','=https','--max-time','90','--retry','3','-H','Accept: '+(file.endsWith('.jpg')?'image/jpeg':'*/*'),url,'-o',file]);
  return readFileSync(file);
}
export function stageModels(fixtures){
  mkdirSync(fixtures,{recursive:true});
  const mapping={};
  for(const [url,hash] of urls){
    const filename=url.split('/').pop();
    const data=download(url,join(fixtures,filename));
    if(createHash('sha256').update(data).digest('base64')!==hash)throw Error('Asset integrity '+filename);
    mapping[url]='./test-assets/'+filename;
  }
  return mapping;
}
