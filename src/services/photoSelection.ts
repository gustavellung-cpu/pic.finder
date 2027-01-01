import {PerspectiveIndex,fitRankRequest,photoFeatures} from './perspectiveIndex';
import {SHORTLIST_SIZE,type PhotoDescription,type SearchIntent} from './photoDescriptions';

export type SelectionMessage={type:'warm'}|{type:'remove';ids:string[]}|{type:'put';doc:PhotoDescription}|
  {type:'query';id:number;query:string;ids:string[];intent:SearchIntent};
type Selection=ReturnType<PerspectiveIndex['candidates']>;

export class LibrarySelector {
  private worker: Worker|null=null;
  private unavailable=false;
  private next=0;
  private pending=new Map<number,{finish:(result:Selection|null)=>void}>();
  private fallback?:PerspectiveIndex;
  private stop=()=>{
    this.worker?.terminate();
    this.worker=null;
    for(const entry of this.pending.values())entry.finish(null);
    this.pending.clear();
  };
  private failed=()=>{this.unavailable=true;this.stop()};
  dispose(){this.stop();this.fallback=undefined}
  private send(message:SelectionMessage){
    try{this.worker?.postMessage(message)}catch{this.failed()}
  }
  warm(size:number){
    if(this.worker||this.unavailable||size<=SHORTLIST_SIZE||typeof Worker==='undefined')return;
    try{
      this.worker=new Worker(new URL('./photoSelection.worker.ts', import.meta.url),{type:'module'});
      this.worker.onmessage=({data})=>{
        if(data.failed)this.failed();
        else this.pending.get(data.id)?.finish(data.result);
      };
      this.worker.onerror=e=>{e.preventDefault();this.failed()};
      this.send({type:'warm'});
    }catch{this.failed()}
  }
  put(doc:PhotoDescription){
    this.send({type:'put',doc});
    this.fallback?.put(photoFeatures(doc));
  }
  remove(ids:string[]){
    this.send({type:'remove',ids});
    for(const id of ids)this.fallback?.remove(id);
  }
  async select(query:string,ids:string[],docs:Map<string,PhotoDescription>,intent:SearchIntent,signal:AbortSignal){
    signal.throwIfAborted();
    const available=ids.filter(id=>docs.has(id));
    // A small library can be ranked in full unless unusually long OCR
    // would exceed the request budget.
    if(available.length<=SHORTLIST_SIZE){
      const descriptions=fitRankRequest(available,docs);
      if(descriptions.length===available.length)return {descriptions,indexed:available.length};
    }
    this.warm(docs.size);
    let result:Selection|null=null;
    if(this.worker){
      result=await new Promise<Selection|null>((resolve,reject)=>{
        const id=++this.next;
        const timer=setTimeout(()=>this.failed(),90000);
        const clean=()=>{
          clearTimeout(timer);
          this.pending.delete(id);
          signal.removeEventListener('abort',cancel);
        };
        const cancel=()=>{clean();reject(new DOMException('Avbruten','AbortError'))};
        signal.addEventListener('abort',cancel,{once:true});
        this.pending.set(id,{finish:value=>{clean();resolve(value)}});
        this.send({type:'query',id,query,ids:available,intent});
      });
    }
    signal.throwIfAborted();
    if(!result||result.indexed!==available.length){
      // Older WebViews may not support module workers. Keep the local path
      // cancellable and reuse it across searches instead of scanning again.
      if(!this.fallback||this.fallback.size!==docs.size){
        const index=new PerspectiveIndex();
        for(const doc of docs.values()){
          index.put(photoFeatures(doc));
          if(index.size%24===0){await new Promise(r=>setTimeout(r,0));signal.throwIfAborted()}
        }
        this.fallback=index;
      }
      result=this.fallback.candidates(query,available,intent);
    }
    return {descriptions:fitRankRequest(result.ids,docs),indexed:result.indexed};
  }
}
