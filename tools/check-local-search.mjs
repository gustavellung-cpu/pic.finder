// Run from the repository root after npm run build. This test never serves
// the supplied images, makes external requests or uses model API credentials.
// Each cases.json entry has a q string, a group and an expected array of IDs.
import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve,parse,basename} from 'node:path';
import assert from 'node:assert/strict';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const [photos,models,platform='webkit',scenario='']=process.argv.slice(2);
assert.ok(['','--write-interrupted','--detail-unavailable'].includes(scenario));
if(!photos||!models||!['webkit','chromium'].includes(platform))
  throw Error('Use node tools/check-local-search.mjs <photos> <models> [webkit|chromium]');
const cases=scenario?[]:JSON.parse(readFileSync(join(photos,'cases.json'),'utf8'));
const all=readdirSync(photos).filter(n=>/\.(jpe?g|png|webp)$/i.test(n)).sort();
const files=scenario?all.slice(0,3):all;
const names=files.map(n=>parse(n).name);
assert(files.length&&new Set(names).size===files.length);
if(!scenario)assert(cases.length&&cases.every(c=>c.q&&c.group&&Array.isArray(c.expected)&&c.expected.every(id=>names.includes(id))));
const apple=platform==='webkit';
const browser=await (apple?webkit:chromium).launch({
  headless:true,executablePath:process.env.PF_BROWSER||undefined
});
try{
  const blocked=[],errors=[];
  let detailReads=0,unavailable=scenario==='--detail-unavailable';
  const base='https://picfinder.invalid/test/';
  const ctx=await browser.newContext({hasTouch:true,viewport:{width:393,height:852},
    isMobile:true,reducedMotion:'reduce',serviceWorkers:'block',
    userAgent:apple?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1':
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/145.0 Mobile Safari/537.36'});
  await ctx.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(['blob:','data:'].includes(u.protocol))return route.continue();
    if(req.method()==='GET'&&!u.search){
      const rel=u.href.slice(base.length);
      if(u.href.startsWith(base)&&/^(?:assets\/)?[a-zA-Z0-9._-]+$/.test(rel)&&!rel.includes('..'))
        return route.fulfill({path:resolve('dist/test',rel)});
      const name=basename(u.pathname);
      if(name==='efficientdet_lite2.tflite'&&u.host==='storage.googleapis.com'){
        detailReads++;
        if(unavailable)return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}});
        if(scenario==='--write-interrupted'&&detailReads===1)
          return route.fulfill({body:'truncated',headers:{'access-control-allow-origin':'*'}});
      }
      const asset=(path)=>route.fulfill({path,headers:{'access-control-allow-origin':'*'}});
      if(u.host==='cdn.jsdelivr.net'&&/^vision_wasm_(module_)?internal\.(wasm|js)$/.test(name))
        return asset(resolve('node_modules/@mediapipe/tasks-vision/wasm',name));
      if(u.host==='storage.googleapis.com'&&/^efficient(det_lite[02]|net_lite0)\.tflite$/.test(name))
        return asset(resolve(models,name));
      if(u.pathname==='/favicon.ico')return route.fulfill({status:204});
    }
    blocked.push(req.method()+' '+u.host);
    return route.abort();
  });
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  if(scenario==='--write-interrupted')await page.addInitScript(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(row,...args){
      const req=put.call(this,row,...args);
      if(!window.failedOnce&&this.name==='user_assets'&&row?.analysisModel?.endsWith('lokal v5')){
        window.failedOnce=true;
        this.transaction.abort();
      }
      return req;
    };
  });
  await page.goto(base+'index.html');
  await page.waitForFunction(()=>document.querySelector('input[type=file]:enabled'));
  await page.getByRole('button',{name:'Tillåt alla bilder',exact:true}).waitFor();
  await page.locator('input[type=file]').first().setInputFiles(files.map(f=>resolve(photos,f)));
  async function checkIndex(){
    await page.waitForFunction(n=>document.querySelectorAll('.pf-photo').length===Math.min(n,80)&&
      document.querySelector('form[data-working="false"]'),files.length,{timeout:Math.max(90000,files.length*12000)});
    return page.evaluate(()=>new Promise((resolve,reject)=>{
      const db=indexedDB.open('test.picfinder_library_db');
      db.onerror=()=>reject(db.error);
      db.onsuccess=()=>{
        const req=db.result.transaction('user_assets').objectStore('user_assets').getAll();
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          db.result.close();
          resolve(req.result.map(r=>[r.title,r.analysisModel,r.indexedAt]));
        };
      };
    }));
  }
  if(scenario){
    const retry=page.getByRole('button',{name:'Försök igen',exact:true});
    await retry.waitFor({timeout:180000});
    const incomplete=await checkIndex();
    assert.equal(detailReads,2,'A failed model resource has one bounded retry');
    if(unavailable)assert.ok(incomplete.every(([,v])=>v?.endsWith('lokal v4')));
    else{
      assert.equal(await page.evaluate(()=>window.failedOnce),true);
      assert.equal(incomplete.filter(([,v])=>!v).length,1);
      assert.equal(incomplete.filter(([,v])=>v?.endsWith('lokal v5')).length,files.length-1);
    }
    unavailable=false;
    await retry.click();
    await retry.waitFor({state:'detached'});
    await page.waitForFunction(()=>new Promise((resolve,reject)=>{
      const db=indexedDB.open('test.picfinder_library_db');
      db.onerror=()=>reject(db.error);
      db.onsuccess=()=>{
        const request=db.result.transaction('user_assets').objectStore('user_assets').getAll();
        request.onsuccess=()=>{db.result.close();resolve(request.result.every(r=>r.analysisModel?.endsWith('lokal v5')))};
        request.onerror=()=>reject(request.error);
      };
    }),undefined,{timeout:180000});
    const recovered=await checkIndex();
    for(const [name,version,stamp] of incomplete)if(version?.endsWith('lokal v5')){
      assert.equal(recovered.find(([key])=>key===name)?.[2],stamp,'Completed work must survive retry');
    }
    assert.equal(await retry.count(),0);
    console.log(platform,scenario,'saved',recovered.length,'after retry, total detail model requests',detailReads);
  }
  const first=await checkIndex();
  assert.deepEqual(first.map(row=>row[0]).sort(),[...names].sort());
  const versions={};
  for(const [,v] of first)versions[v||'pending']=(versions[v||'pending']||0)+1;
  console.log('Committed analysis versions',versions);
  assert(first.every(([,version])=>version?.endsWith('lokal v5')),'Local model unavailable '+JSON.stringify(versions));
  const results=Object.create(null);
  const field=page.getByLabel('Sök bilder');
  for(const {q,group,expected} of cases){
    await field.fill(q);
    await page.waitForFunction(q=>document.querySelector('input[aria-label="Sök bilder"]')?.value===q&&
      document.querySelector('main[aria-busy="false"] form[data-working="false"]'),q);
    const more=page.getByText('Visa fler',{exact:true});
    while(await more.isVisible())await more.click();
    const matches=await page.locator('button.pf-photo img').evaluateAll(imgs=>imgs.map(img=>img.alt));
    assert.equal(matches.length,new Set(matches).size);
    const tp=matches.filter(id=>expected.includes(id)).length;
    for(const key of new Set(['Total',group])){
      const s=results[key]??={correct:0,wrong:0,expected:0};
      s.correct+=tp;s.wrong+=matches.length-tp;s.expected+=expected.length;
    }
  }
  await page.reload();
  assert.deepEqual(await checkIndex(),first,'Cached analyses changed after reload');
  assert.deepEqual(errors,[]);
  assert.deepEqual(blocked,[]);
  for(const stats of Object.values(results)){
    stats.recall=stats.expected?100*stats.correct/stats.expected:null;
    stats.precision=stats.correct?100*stats.correct/(stats.correct+stats.wrong):null;
  }
  console.log(platform,files.length,'photos',cases.length,'queries');
  console.table(results);
  if(!scenario&&process.env.PF_BASELINE){
    const baseline=JSON.parse(readFileSync(process.env.PF_BASELINE,'utf8'));
    assert.equal(results.Total.expected,baseline.expected);
    assert.ok(results.Total.correct>baseline.correct);
    assert.ok(results.Total.wrong<=baseline.wrong);
  }
}finally{await browser.close()}
