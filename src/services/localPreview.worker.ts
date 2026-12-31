import type {IndexedAsset} from './picfinderEngine';
import {PreviewIndex} from './previewIndex';

export type PreviewMessage={photos:IndexedAsset[]}|{remove:string[]}|{query:string;id:number};
export type PreviewResult={id:number;scores:Record<string,number>};

// Changes and requests share an ordered port. No image bytes, AI session,
// embeddings or proof tokens are needed for a local search.
const index=new PreviewIndex();
self.onmessage=({data}:MessageEvent<PreviewMessage>)=>{
  if('photos' in data)for(const photo of data.photos)index.put(photo);
  else if('remove' in data)for(const id of data.remove)index.remove(id);
  else self.postMessage({id:data.id,scores:index.search(data.query)} satisfies PreviewResult);
};
