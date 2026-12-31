import {loadSearchFeatures} from './libraryStorage';
import {PerspectiveIndex,photoFeatures} from './perspectiveIndex';
import type {SelectionMessage} from './photoSelection';

// Keep one compact, local inverted index per library session. No image bytes
// or remote credentials enter this worker. Changes are serialized with warmup.
const index=new PerspectiveIndex();
let ready:Promise<void>|undefined;
let queue=Promise.resolve();
self.onmessage=({data}:MessageEvent<SelectionMessage>)=>{
  queue=queue.then(async()=>{
    ready??=loadSearchFeatures(row=>index.put(row));
    await ready;
    switch(data.type){
      case 'warm': break;
      case 'remove': for(const id of data.ids)index.remove(id);break;
      case 'put': index.put(photoFeatures(data.doc));break;
      case 'query':
        self.postMessage({id:data.id,result:index.candidates(data.query,data.ids,data.intent)});
    }
  }).catch(()=>{ready=undefined;self.postMessage({failed:true})});
};
