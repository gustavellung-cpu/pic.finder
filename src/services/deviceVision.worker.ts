import {analyzePhoto} from './localVision';
self.onmessage=async({data}:MessageEvent<string>)=>{
  try{self.postMessage(await analyzePhoto(data))}
  catch{self.postMessage({error:true})}
};
