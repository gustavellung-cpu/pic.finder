// On iOS the host seeds Photos through simctl. Only Safari uses the file picker.
(()=>{
 const report=window.picFinderTest={phase:'startup',tests:[],assets:[],blocked:[],errors:[],userAgent:navigator.userAgent};
 const original=window.fetch.bind(window);
 window.fetch=(input,init)=>{
   const url=typeof input==='string'?input:input.url||input.href;
   if(url.startsWith('capacitor://localhost/models/'))report.assets.push(url);
   const local=window.picFinderTestAssets[url];
   if(local){report.assets.push(local);return original(local)}
   if(/^https?:/.test(url)){
     report.blocked.push(new URL(url).hostname);
     return Promise.reject(Error('External request blocked by test'));
   }
   return original(input,init);
 };
 const $=s=>document.querySelector(s);
 const wait=n=>new Promise(r=>setTimeout(r,n));
 async function capture(phase){
   report.phase=phase;
   if(report.platform==='ios'){
     // Give the host time to capture a real simulator screen on a slow runner.
     for(let i=0;i<440&&window.picFinderCaptured!==phase;i++)await wait(200);
   }else await wait(3800);
 }
 const fail=e=>{report.errors.push(String(e.message||e).slice(0,200));report.phase='failed'};
 window.addEventListener('error',e=>{if(e.message)report.errors.push(e.message.slice(0,200))});
 async function until(fn,ms=20000){
   const start=Date.now();
   while(!await fn()){
     if(Date.now()-start>ms)throw Error('Timeout '+report.phase+' '+document.body.innerText.slice(0,130));
     await wait(100);
   }
 }
 const names=new Map();
 function title(b){return b.getAttribute('aria-label').replace(/^Öppna /,'')}
 function ids(){
   return [...document.querySelectorAll('button.pf-photo')].map(b=>names.size?names.get(title(b)):title(b)).filter(Boolean).sort();
 }
 async function cameraRoll(){
   report.fileChanges=0;
   $('input[type=file]').addEventListener('change',()=>report.fileChanges++);
   report.phase='index';
   await until(()=>$('[data-connect]')&&!$('[data-connect]').disabled);
   const button=$('[data-connect]');
   report.prompt=button.textContent.trim();
   if(report.prompt!=='Tillåt alla bilder'||button.getBoundingClientRect().height<44)
     throw Error('Missing or inaccessible photo permission prompt');
   await capture('access');
   report.phase='index';
   $('[data-connect]').click();
   function complete(min){
     const d=$('.pf-roll').dataset;
     report.analyzed=Number(d.done);
     report.ui=document.body.innerText.slice(0,280);
     report.total=Number(d.count);
     return d.access==='full'&&report.total>=min&&report.analyzed===report.total&&$('form[data-working="false"]');
   }
   await until(()=>complete(5),240000);
   report.initial=report.total;
   const originalToken=new URL($('button.pf-photo img').src).host;
   const before=new Set((await window.webkit.messageHandlers.photoLibrary.postMessage({action:'page',token:originalToken,slot:0})).map(a=>a.id));
   report.phase='addphoto';
   await until(()=>complete(report.initial+1),150000);
   report.phase='reconcile';
   const first=$('button.pf-photo img');
   await until(()=>first?.naturalWidth>0,20000);
   const token=new URL(first.src).host;
   const d=$('.pf-roll').dataset;
   report.reused=Number(d.reused);
   report.missed=Number(d.missed);
   const list=await window.webkit.messageHandlers.photoLibrary.postMessage({action:'page',token,slot:0});
   const saved=await new Promise((ok,fail)=>{
     const req=indexedDB.open('pf-camera-roll-v1');
     req.onsuccess=()=>{
       const all=req.result.transaction('photos').objectStore('photos').getAll();
       all.onsuccess=()=>{req.result.close();ok(all.result)};
       all.onerror=()=>fail(all.error);
     };
     req.onerror=()=>fail(req.error);
   });
   if(saved.some(r=>r.imageUrl||r.thumbnailUrl||r.data))throw Error('Persisted photo data');
   const sizes=['810x1080','800x1283','800x550','800x533','540x360','540x360'];
   report.index=[];
   for(const a of list){
     const row=saved.find(r=>r.key==='ios:'+a.id);
     const size=a.width+'x'+a.height;
     if(!sizes.includes(size))continue;
     // P5 was inserted after the first pass. Do not infer identity from labels or predictions.
     const n=size==='540x360'?(before.has(a.id)?4:5):sizes.indexOf(size);
     const id='P'+n;
     names.set('Bild '+(a.slot+1),id);
     report.index.push({title:id,model:row?.analysisModel,analysis:row?.analysis,width:a.width,height:a.height});
   }
   if(ids().join()!=='P0,P1,P2,P3,P4,P5')throw Error('Unexpected PhotoKit fixtures '+ids().join());
   if(report.fileChanges||report.reused<5||report.missed||saved.length!==report.total)throw Error('Incremental sync mismatch');
 }
 function indexed(){
   return new Promise((resolve,reject)=>{
     const req=indexedDB.open('picfinder_library_db');req.onerror=()=>reject(req.error);
     req.onsuccess=()=>{
       const db=req.result;
       const all=db.transaction('user_assets').objectStore('user_assets').getAll();
       all.onerror=()=>reject(all.error);
       all.onsuccess=()=>{db.close();resolve(all.result.map(a=>({title:a.title,model:a.analysisModel,analysis:a.analysis,width:a.width,height:a.height})))};
     };
   });
 }
 async function run(){
   report.scheme=location.protocol;
   report.platform=window.Capacitor?.getPlatform?.()||'web';
   report.capabilities={secure:isSecureContext,crypto:!!crypto.subtle,uuid:!!crypto.randomUUID};
   report.phase='loading';
   await until(()=>$('input[type=file]')&&$('input[aria-label="Sök bilder"]')&&!$('.pf-intro'),45000);
   if(ids().length)throw Error('Expected fresh simulator');
   if(report.platform==='ios')await cameraRoll();
   else{
   const files=new DataTransfer();
   for(let i=0;i<6;i++){
     const blob=await (await original('./test-assets/P'+i+'.jpg')).blob();
     if(!blob.size)throw Error('Photo data unavailable');
     files.items.add(new File([blob],'P'+i+'.jpg',{type:'image/jpeg'}));
   }
   report.phase='import';
   const field=$('input[type=file]');
   field.files=files.files;field.dispatchEvent(new Event('change',{bubbles:true}));
   await until(()=>ids().length===6,150000);
   report.phase='index';
   // The gallery can briefly be idle between the first photo and the next
   // batch. Wait for all six persisted records as well as an idle UI.
   await until(async()=>{
     report.index=await indexed();
     const ready=report.index.filter(a=>a.analysis&&a.model?.endsWith('lokal v5'));
     report.analyzed=ready.length;
     const titles=ready.map(a=>a.title).sort().join();
     return titles==='P0,P1,P2,P3,P4,P5'&&$('form[data-working="false"]')&&document.body.innerText.includes('6 bilder · Lokal AI');
   },240000);
   }
   await capture('gallery');
   const input=$('input[aria-label="Sök bilder"]');
   const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
   async function search(q,expected){
     set.call(input,q);
     input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(250);
     input.form.requestSubmit();
     await wait(550);
     const actual=ids();
     report.tests.push({q,expected,actual,ok:actual.join()===expected.join()&&input.value===q});
     const shot=({'hund eller katt':'animals','dator med en gul kopp':'laptop','buss med tre personer':'three',
       'grupp bild på ett gäng personer':'group'})[q];
     if(shot&&report.platform==='ios'){await capture(shot);report.phase='queries'}
   }
   report.phase='queries';
   for(const [q,expected] of [
     ['hund',['P1']],['katt',['P2']],['svart bil',['P3']],['hund eller katt',['P1','P2']],
     ['dator med en gul kopp',['P4']],['berg',['P5']],['buss med tre personer',[]],['hund och katt',[]],
     ['buss utan person',[]],['fyra personer varav två vid kanten',['P0']],
     ['grupp bild på ett gäng personer',['P0']],['gruppfoto med blå buss',['P0']],
     ['ett gäng personer utan buss',[]],['en gruppbild med fyra personer',['P0']],
     ['fyra personer varav tre bara syns delvis',[]],['två delvis synliga personer',['P0']],
     ['Buss med fyra personer varav två bara syns till viss del',['P0']],
     ["visa hela gänget vid bussen",["P0"]],
     ["en bild där vi är fyra stycken",["P0"]],
     ["två av oss är bara med till hälften",["P0"]],
     ["alla fyra på samma kort",["P0"]],
     ["gruppen på tre",[]],
     ["någon kom inte med helt",["P0"]],
     ["grupbild vid en blå buss",["P0"]],
     ["hunden men inga personer",["P1"]],
     ["kan du leta fram kortet med jycken",["P1"]],
     ["den där bilden på min katt",["P2"]],
     ["vovven alternativt kissen",["P1","P2"]],
     ["laptopen och en mugg",["P4"]],
     ["gruppbild med hund eller katt och buss",[]],
     ["flera stycken på samma bild",["P0"]],
     ['4 personer',['P0']]
   ])await search(q,expected);
   await capture('results');
   if(ids().join()==='P0'){
     [...document.querySelectorAll('button.pf-photo')].find(b=>(names.get(title(b))||title(b))==='P0').click();
     await until(()=>$('.pf-viewer[open]'));
     await wait(750);
     report.detail=$('.pf-viewer footer').innerText;
     const options=$('.pf-viewer .pf-other-descriptions');
     if(!options)throw Error('Missing local search phrases');
     options.querySelector('summary').click();
     report.phrases=[...options.querySelectorAll('button.pf-phrase')].map(b=>b.textContent);
     if(report.phrases.length<2)throw Error('Too few search phrases');
     await capture('perspectives');
     options.querySelector('button.pf-phrase').click();
     await until(()=>!$('.pf-viewer[open]')&&input.value===report.phrases[0]&&ids().join()==='P0');
     await wait(600);
     if(ids().join()!=='P0')throw Error('Suggested search lost the photo');
   }
   report.phase=report.blocked.every(host=>host==='odml.pa.googleapis.com')&&report.tests.every(t=>t.ok)&&!report.errors.length&&report.detail?.includes('4 personer')&&report.detail.includes('2 vid bildkanten')?'passed':'failed';
 }
 window.addEventListener('load',()=>run().catch(fail),{once:true});
})();
