// Optional Playwright regression test. All network and phone operations are local fixtures.
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import sharp from 'sharp';
const {chromium} = createRequire(import.meta.url)('playwright');
const origin = 'https://appassets.androidplatform.net';
const base = origin + '/assets/';
const api = 'https://picfinder-gfiq.onrender.com/v1/photos/';
const headers = {'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST',
  'access-control-allow-headers': 'authorization,content-type'};
const resultDir = 'android/build/checks';
await mkdir(resultDir, {recursive: true});
const browser = await chromium.launch({channel: 'chrome', headless: true});
const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,
  userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36',
  reducedMotion:'reduce',serviceWorkers:'block'});
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = [], sent = [], submitted = new Set();
const documents = new Map();
let simulatedOutage = true;
let busy = 0, peak = 0, release = false;
page.on('pageerror', e => errors.push(e.message));
const button = name => page.getByRole('button',{name,exact:true});
const shot = name => page.screenshot({path:resultDir + '/sync-' + name + '.png'});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const available = Number(process.argv[2] || 8);
const stress = available > 8;
const photo = (await sharp({create:{width:400,height:240,channels:3,background:'#5442a5'}}).jpeg().toBuffer()).toString('base64');
await page.addInitScript(({available,photo})=>{
  window.PicFinderPhotos = {postMessage(text) {
    const {request,action,before,id} = JSON.parse(text);
    const send = msg => window.PicFinderPhotos.onmessage({data:JSON.stringify({...msg,request})});
    const access = localStorage.getItem('access') || 'denied';
    if (action === 'status' || action === 'authorize') return send({access});
    if (action === 'list') {
      const n = access === 'partial' ? 3 : available;
      const all = Array.from({length:n}, (_,i)=>({id:String(n-i),key:'primary:'+(n-i),stamp:'v1',
        date:1700000000000 + i, name:'Bild ' + (n-i) + '.jpg'}));
      const rows = all.filter(x=>!before || Number(x.id)<Number(before)).slice(0,40);
      return send({page:{rows,total:n,more:rows.length===40}});
    }
    if (action === 'read') {
      localStorage.setItem('reads', String(Number(localStorage.getItem('reads') || 0)+1));
      const hash = (id==='2' ? '1' : id).padStart(64,'0');
      setTimeout(()=>{
        send({chunk:photo.slice(0,64)});send({chunk:photo.slice(64)});
        send({photo:{hash,thumbnail:photo,width:400,height:240}});
      }, available>8 ? 0 : 160);
    }
  }};
  window.PicFinderExport = {postMessage(text) {
    if (text==='start') window.file='';
    if (text.startsWith('data:')) window.file+=text.slice(5);
    this.onmessage({data:text==='start'?'ready':text==='finish'?'saved':'next'});
  }};
}, {available,photo});
await ctx.route('**/*',async route=>{
  const req=route.request(), url=req.url();
  if (url.startsWith(base)) {
    const path = new URL(url).pathname.slice('/assets/'.length);
    if (!/^(assets\/)?[a-zA-Z0-9._-]+$/.test(path)) return route.abort();
    return route.fulfill({path:resolve('android/build/web',path)});
  }
  if (!url.startsWith(api)) return route.abort();
  if (req.method()==='OPTIONS') return route.fulfill({status:204,headers});
  const action=url.slice(api.length), body=req.postDataJSON();
  sent.push(action);
  const reply=(json,status=200)=>route.fulfill({json,headers,status}).catch(()=>{});
  if (action==='session') return reply({v:3,rank_effort:'xhigh',mode:body.mode,model:'gpt-6.3-astra'});
  if (action==='describe') {
    if (submitted.has(body.image_id)) errors.push('Duplicate submission');
    submitted.add(body.image_id);
    const i=submitted.size;
    const doc={image_id:body.image_id, literal_description_sv:'Två personer i en ishall.',
      literal_description_en:'Two people in an ice rink.', objects_colors_and_micro_details:'Blå keps i bakgrunden',
      people_appearance_and_actions:'En person i förgrunden och en delvis synlig person med blå keps i bakgrunden.',
      visible_text_ocr:'TORGET 94',situation_and_story:'Ishall',mood_atmosphere_and_vibe:'Kallt ljus',
      everyday_user_phrasings_sv:Array.from({length:10},(_,i)=>'Sökfras '+i), conceptual_associations_and_synonyms:Array.from({length:45},(_,j)=>'term '+j)};
    documents.set(i,doc);
    peak=Math.max(peak,++busy);
    await delay(50);busy--;
    if(i===2) return reply({ticket:'saved-ticket'},202);
    return reply(doc);
  }
  if(action==='result') {
    assert.equal(body.ticket,'saved-ticket');
    if(release && simulatedOutage){simulatedOutage=false;return reply({code:'WAIT'},503)}
    return release?reply(documents.get(2)):reply({ticket:'saved-ticket'},202);
  }
  if(action==='match')return reply({intent:{summary_sv:body.query,concepts:[],excluded_terms:[],text_search:false},
    grant:'a'.repeat(36)+'@'+'b'.repeat(43)});
  if(action==='rank') {
    if(body.descriptions.length!==1 || JSON.stringify(body).includes('base64')) errors.push('Incorrect index during processing');
    return reply([{image_id:body.descriptions[0].image_id,relevance_score:98,match_reason_sv:'En blå keps syns bakom den främre personen.'}]);
  }
  return route.abort();
});
async function counts(){
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const db=indexedDB.open('picfinder_library_db');
    db.onerror=reject;
    db.onsuccess=()=>{
      const tx=db.result.transaction(['user_assets','photo_bytes','photo_queue','ai_descriptions','photo_state']);
      const photos=tx.objectStore('user_assets').getAll(), blobs=tx.objectStore('photo_bytes').count(),
        queue=tx.objectStore('photo_queue').getAll(), docs=tx.objectStore('ai_descriptions').count(),
        cursor=tx.objectStore('photo_state').get('scan');
      tx.oncomplete=()=>{
        db.result.close();
        resolve({count:photos.result.length,small:photos.result.every(p=>p.imageUrl.startsWith('pf-blob:')),
          blobs:blobs.result,queued:queue.result.length,waiting:queue.result.filter(j=>j.ticket).length,
          docs:docs.result,reads:Number(localStorage.getItem('reads')),phase:cursor.result?.phase,
          leaked:JSON.stringify([...queue.result,cursor.result,localStorage,sessionStorage]).includes('test-code-only')});
      };
    };
  }));
}
const connect=async()=>{
  await button('Inställningar för AI-sökning').click();
  await page.getByLabel('Åtkomstkod till PicFinder').fill('test-code-only');
  await button('Aktivera för sessionen').click();
  await page.getByText('Astra',{exact:true}).waitFor();
};
const activate=async()=>{
  await page.locator('.ai-row .ai-action').click();
  await button('Starta analys').click();
};
async function waitFor(test,seconds=15,watchScan=false){
  const max=Date.now()+seconds*1000;
  let info,previous=0;
  while(Date.now()<max){
    // Observe the actual progress control while importing thousands of rows.
    // Reading every photo and serializing the entire queue every 100 ms
    // competes with the scanner for the same database. Still check every
    // record, byte count and job at completion under the same deadline.
    if(watchScan){
      const progress=await page.evaluate(()=>{
        const el=document.querySelector('.ai-scan progress');
        return el?{scanned:el.value,total:el.max}:null;
      });
      if(progress){
        assert.ok(progress.scanned>=previous&&progress.scanned<=progress.total);
        previous=progress.scanned;
        info=progress;
        await delay(120);
        continue;
      }
    }
    info=await counts();
    if(test(info)) return info;
    await delay(100);
  }
  throw Error('Timed out with '+JSON.stringify(info));
}
try {
  await page.goto(base+'index.html');
  await button('Tillåt alla bilder').waitFor();
  await shot('home');
  await button('Tillåt alla bilder').click();
  await page.getByText('Bildåtkomst saknas.',{exact:false}).first().waitFor();
  assert.equal((await counts()).count,0);
  assert.equal(sent.length,0);
  await page.evaluate(()=>localStorage.setItem('access','partial'));
  await button('Tillåt alla bilder').click();
  const partial=await waitFor(c=>c.count===2 && c.phase==='complete');
  assert.equal(partial.reads,3);
  assert.equal(partial.queued,2);
  assert.equal(partial.blobs,4);
  assert.equal(sent.length,0);
  await button('Tillåt alla bilder').waitFor();
  await button('Bara valda bilder · Ändra åtkomst').click();
  await shot('partial');
  await page.evaluate(()=>localStorage.setItem('access','full'));
  await page.getByRole('dialog',{name:'Bildbibliotek'}).getByRole('button',{name:'Tillåt alla bilder',exact:true}).click();
  await button('Pausa synk').waitFor();
  await delay(190);
  await button('Pausa synk').click();
  const paused=await waitFor(c=>c.phase==='paused');
  assert.ok(paused.count<available-1);
  await page.reload();
  await page.getByRole('button',{name:/Fortsätt synka/}).waitFor();
  assert.equal((await counts()).reads,paused.reads);
  await connect();
  await page.getByRole('button',{name:/Fortsätt synka/}).click();
  await shot('scanning');
  const complete=await waitFor(c=>c.count===available-1 && c.phase==='complete',180,stress);
  assert.equal(complete.reads,available);
  assert.equal(complete.queued,available-1);
  assert.ok(complete.small);
  assert.equal(complete.blobs,2*(available-1));
  assert.deepEqual(sent,['session']);
  await page.getByText('Hela biblioteket · '+available+' foton',{exact:true}).waitFor();
  assert.equal(await button('Tillåt alla bilder').count(),0);
  assert.ok(!complete.leaked);
  console.log('Permission, deduplication, pause and restart passed.',complete);
  await button('Synka').click();
  await button('Synka nya bilder').click();
  await button('Synka').waitFor();
  assert.equal((await counts()).reads,available);
  if (!stress) {
    await activate();
    const checkpoint=await waitFor(c=>c.waiting===1 && c.docs===1);
    assert.ok(!checkpoint.leaked);
    assert.equal(submitted.size,2);
    await page.getByLabel('Sök bilder').fill('person med blå keps i bakgrunden');
    await button('Sök').click();
    await page.locator('.ai-reason').waitFor();
    assert.match(await page.locator('.ai-reason').innerText(),/98\/100/);
    await shot('search-during-analysis');
    await button('Pausa').click();
    await page.reload();
    await page.getByText('Aktivera AI-sökning',{exact:true}).waitFor();
    await page.getByText('AI pausad',{exact:false}).first().waitFor();
    assert.equal(submitted.size,2);
    assert.equal((await counts()).waiting,1);
    release=true;
    await connect();
    await activate();
    const finished=await waitFor(c=>c.docs===7 && c.queued===0);
    assert.ok(!finished.leaked);
    assert.equal(submitted.size,7);
    assert.ok(peak<=2);
    assert.ok(!simulatedOutage && sent.filter(x=>x==='result').length>=2);
    assert.equal(sent.filter(x=>x==='rank').length,1);
    assert.equal(finished.reads,8);
    await button('Inställningar').click();
    await button('Exportera kopia').click();
    await page.getByText('Kopian är exporterad.',{exact:false}).first().waitFor();
    const backup=await page.evaluate(()=>JSON.parse(window.file));
    assert.equal(backup.assets.length,7);
    assert.ok(backup.assets.every(a=>a.imageUrl.startsWith('data:image/jpeg;base64,')));
    console.log('Search while running, durable receipt, resume, no duplicate posts and backup passed.');
  }
  assert.deepEqual(errors,[]);
} catch(e) {
  console.error('Observed calls',sent.slice(-20),'errors',errors);
  await shot('failure');
  throw e;
} finally { await browser.close(); }
