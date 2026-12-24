// Import neutral files through the real file input, wait for the real local
// index, then type into PicFinder and compare the rendered photo buttons.
(()=>{
 const report=window.picFinderTest={phase:'startup',tests:[],assets:[],blocked:[],errors:[],userAgent:navigator.userAgent};
 const original=window.fetch.bind(window);
 window.fetch=(input,init)=>{
   const url=typeof input==='string'?input:input.url||input.href;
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
 function ids(){
   return [...document.querySelectorAll('button.pf-photo')].map(b=>b.getAttribute('aria-label').replace(/^Öppna /,'')).sort();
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
     const ready=report.index.filter(a=>a.analysis&&a.model?.endsWith('lokal v4'));
     report.analyzed=ready.length;
     const titles=ready.map(a=>a.title).sort().join();
     return titles==='P0,P1,P2,P3,P4,P5'&&$('form[data-working="false"]')&&document.body.innerText.includes('6 bilder · Lokal AI');
   },240000);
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
     const shot=({'hund eller katt':'animals','dator med en gul kopp':'laptop','buss med tre personer':'three'})[q];
     if(shot&&report.platform==='ios'){await capture(shot);report.phase='queries'}
   }
   report.phase='queries';
   for(const [q,expected] of [
     ['hund',['P1']],['katt',['P2']],['svart bil',['P3']],['hund eller katt',['P1','P2']],
     ['dator med en gul kopp',['P4']],['berg',['P5']],['buss med tre personer',[]],['hund och katt',[]],
     ['buss utan person',[]],['fyra personer varav två vid kanten',['P0']],
     ['Buss med fyra personer varav två bara syns till viss del',['P0']],['4 personer',['P0']]
   ])await search(q,expected);
   await capture('results');
   if(ids().join()==='P0'){
     $('button.pf-photo').click();
     await until(()=>$('.pf-viewer[open]'));
     await wait(750);
     report.detail=$('.pf-viewer footer').innerText;
   }
   report.phase=report.blocked.every(host=>host==='odml.pa.googleapis.com')&&report.tests.every(t=>t.ok)&&!report.errors.length&&report.detail?.includes('4 personer')&&report.detail.includes('2 vid bildkanten')?'passed':'failed';
 }
 window.addEventListener('load',()=>run().catch(fail),{once:true});
})();
