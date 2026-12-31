// Optional browser regression suite. All network requests are intercepted.
// Run after "npm run android" with Playwright and Chrome installed.
import {createRequire} from 'node:module';
import {readFile, mkdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import sharp from 'sharp';
const {chromium} = createRequire(import.meta.url)('playwright');
const output = resolve('android/build/checks');
await mkdir(output, {recursive: true});
const origin = 'https://appassets.androidplatform.net';
const api = 'https://picfinder-gfiq.onrender.com/v1/photos/';
const browser = await chromium.launch({channel: 'chrome', headless: true});
const ctx = await browser.newContext({
  viewport: {width: 390, height: 844}, isMobile: true, deviceScaleFactor: 2, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36',
  reducedMotion: 'reduce', serviceWorkers: 'block',
});
const page = await ctx.newPage();
// Include structured cloning of all scoped IDs and the worker round trip.
// Keep instrumentation out of app code and omit network from the timing.
await page.addInitScript(()=>{
  window.selectionTimings = [];
  window.previewTransfers = {rows:0,private:false};
  const original=Worker.prototype.postMessage;
  Worker.prototype.postMessage=function(data,...options){
    if(Array.isArray(data?.photos)){
      window.previewTransfers.rows+=data.photos.length;
      window.previewTransfers.private ||= data.photos.some(a=>a.imageUrl||a.thumbnailUrl||a.documentProof||a.embedding);
    }
    if(data?.type==='query' && data?.intent && Array.isArray(data.ids)){
      const start=performance.now();
      const worker=this;
      function finish(event){
        if(event.data.id!==data.id)return;
        worker.removeEventListener('message',finish);
        window.selectionTimings.push(performance.now()-start);
      }
      this.addEventListener('message',finish);
    }
    return original.call(this,data,...options);
  };
});
page.setDefaultTimeout(18000);
const errors = [], sent = [], docs = [];
const workers = [];
page.on('worker', worker => workers.push(worker.url()));
page.on('pageerror', e => errors.push(e.message));
const calls = type => sent.filter(x => x.route === type);
const button = name => page.getByRole('button', {name, exact: true});
const visible = text => page.getByText(text, {exact: true}).first().waitFor({state: 'visible'});
const type = text => page.getByLabel('Sök bilder').fill(text);
const choose = files => page.locator('input[type=file]').setInputFiles(files);
const shot = async name => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow in ' + name);
  await page.screenshot({path: join(output, name + '.png')});
};
const openAI = async () => {
  await button('Inställningar för AI-sökning').click();
  await page.getByLabel('Åtkomstkod till PicFinder').fill('local-test-code');
  await button('Aktivera för sessionen').click();
  await visible('Astra');
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const progressGate = Promise.withResolvers();
const matchingGate = Promise.withResolvers();
const cancelGate = Promise.withResolvers();
const deletionGate = Promise.withResolvers();
const deletionStarted = Promise.withResolvers();
const names = ['Trädkronor', 'Gröna kullar', 'Vid glaset', 'På savannen', 'Utsikt', 'Kvällsljus'];
const phrases = [
  'Två giraffer står nära varandra bland gröna träd. Deras långa halsar korsar varandra. Solljuset faller genom lövverket på den fläckiga pälsen.',
  'En giraff sträcker sig mot ett träd i solskenet. En annan syns delvis bakom kullen.',
  'Två giraffer inomhus. Två besökare syns delvis på vänster sida av bilden.',
  'Tre zebror på en öppen grässlätt. Djuren står på olika avstånd.',
  'Berg vid sjön.', 'En skymning över vattnet.',
];
let next = 0;
const fixture = (id, n) => ({
  image_id: id, literal_description_sv: phrases[n] ?? 'Testbild som tas bort under analys.',
  literal_description_en: n === 0 ? 'Two giraffes cross their necks under a canopy of green leaves.' : 'Test photo ' + n,
  people_appearance_and_actions: n === 0 ? 'Två giraffer med fläckig päls. Den främre lyfter huvudet.' : 'Testmotiv',
  objects_colors_and_micro_details: 'Trädstammar, lövverk och grenar i bakgrunden.',
  situation_and_story: 'Utomhus i dagsljus, med sol och skugga.', mood_atmosphere_and_vibe: 'Djur och natur, stillsamt',
  visible_text_ocr: n === 2 ? 'KVITTO 4701' : '',
  everyday_user_phrasings_sv: [
    'Djuren i det gröna', 'Den lugna dagen i parken', 'I skuggan under träden', 'Där solen skiner mellan grenarna',
    'Bilden med det gröna ljuset', 'När jag var ute', 'En solig bild från naturen', 'Grenar i bakgrunden',
    'Utflykten i dagsljus', 'Naturen i solen',
  ],
  conceptual_associations_and_synonyms: 'djur animals natur nature skugga shade utomhus outdoors ljus light dag day landskap landscape park trees fauna savann safari blommor gräs grass pälsteckning päls fur grenar branches träd djurliv wildlife skog forest canopy parkland ute green leaves gren skuggor daylight sunshine leaf'.split(' '),
});
const headers = {'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST',
  'access-control-allow-headers': 'authorization,content-type'};
await ctx.route('**/*', async route => {
  const req = route.request(), url = req.url();
  if (url === origin + '/empty') return route.fulfill({contentType: 'text/html', body: '<!doctype html>'});
  if (url.startsWith(origin + '/assets/')) {
    const path = new URL(url).pathname.slice('/assets/'.length);
    if (!/^(assets\/)?[a-zA-Z0-9._-]+$/.test(path)) return route.abort();
    return route.fulfill({path: resolve('android/build/web', path)});
  }
  if (!url.startsWith(api)) return route.abort();
  if (req.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
  const action = url.slice(api.length);
  if (req.headers().authorization !== 'Bearer local-test-code' || req.headers().cookie) errors.push('authentication');
  const body = req.postDataJSON();
  sent.push({route: action, body});
  let json = null;
  if (action === 'session') json = {model: 'gpt-6.3-astra', mode: 'persistent', v: 3, rank_effort: 'xhigh'};
  if (action === 'describe') {
    const doc = fixture(body.image_id, next++);
    docs.push(doc);
    if (next === 2) await progressGate.promise;
    if (next === 6) await cancelGate.promise;
    if (next === 7) { deletionStarted.resolve(); await deletionGate.promise; }
    json = next === 8 ? {...doc, everyday_user_phrasings_sv: []} : doc;
  }
  if (action === 'match') {
    assert.deepEqual(Object.keys(body).sort(), ['mode', 'query', 'v']);
    assert.equal(body.v, 3);
    json = {intent: {summary_sv: body.query,
      concepts: body.query === 'vintermatch' ? [{clue: 'vintersport', alternatives: ['ishockeyspelare', 'isrink']}] : [],
      excluded_terms: [], text_search: false}, grant: 'a'.repeat(36) + '@' + 'b'.repeat(43)};
  }
  if (action === 'rank') {
    assert.equal(body.grant, 'a'.repeat(36) + '@' + 'b'.repeat(43));
    if (calls('rank').length === 1) await matchingGate.promise;
    if (body.query === 'avbryt') await wait(370);
    if(body.query.endsWith(', med korsade halsar')){
      assert.equal(body.descriptions.length,2);
      json=[{image_id:docs[0].image_id,relevance_score:99,match_reason_sv:'Giraffernas halsar korsar varandra.'}];
    }else json = (body.query === 'vintermatch'||body.query === 'ishockeyspelare på isrink') ? [{image_id: 'photo-2999', relevance_score: 97, match_reason_sv: 'ishockey på en isrink'}] :
      body.query === 'inga' ? [] : [
      {image_id: docs[1].image_id, relevance_score: 83, match_reason_sv: 'två giraffer i solljus vid träden'},
      {image_id: docs[2].image_id, relevance_score: 55, match_reason_sv: 'giraffer inomhus'},
      {image_id: docs[0].image_id, relevance_score: 96, match_reason_sv: 'två giraffer med korsade halsar bland gröna träd'},
    ];
  }
  return route.fulfill({json, headers}).catch(() => {});
});

try {
  await page.goto(origin + '/empty');
  await page.evaluate(() => new Promise((ok, fail) => {
    const db = indexedDB.open('picfinder_library_db', 2);
    db.onupgradeneeded = () => {
      db.result.createObjectStore('user_assets', {keyPath: 'localIdentifier'});
      db.result.createObjectStore('libraries', {keyPath: 'id'});
      db.result.createObjectStore('sample_cache');
    };
    db.onsuccess = () => { db.result.close(); ok(); };
    db.onerror = fail;
  }));
  await page.goto(origin + '/assets/index.html');
  await visible('Välj bilder');
  await shot('01-home');
  await button('Inställningar för AI-sökning').click();
  await shot('02-access');
  await page.getByLabel('Åtkomstkod till PicFinder').fill('sk-test-value');
  await button('Aktivera för sessionen').click();
  await visible('Använd bara PicFinders åtkomstkod. Ange aldrig en API-nyckel.');
  assert.equal(sent.length, 0);
  await button('Fortsätt lokalt utan kostnad').click();
  await openAI();
  const files = [];
  for (const [i, name] of names.entries()) {
    const buffer = process.argv[2 + i] ? await readFile(process.argv[2 + i]) :
      await sharp({create: {width: 2200, height: 1460, channels: 3, background: ['#294e72', '#308844', '#dc8953', '#61bfc7', '#711883', '#524133'][i]}})
        .withMetadata().jpeg().toBuffer();
    files.push({name: name + '.jpg', mimeType: 'image/jpeg', buffer});
  }
  await choose(files.slice(0, 4));
  await visible('4 bilder i biblioteket · AI förstår bild 2 av 4');
  await shot('03-progress');
  progressGate.resolve();
  await visible('4 av 4 beskrivna');
  assert.equal(calls('describe').length, 4);
  for (const {body} of calls('describe')) {
    assert.deepEqual(Object.keys(body).sort(), ['image_id', 'jpeg', 'mode', 'v']);
    assert.equal(body.v, 3);
    assert.equal(body.mode, 'persistent');
    const img = await sharp(Buffer.from(body.jpeg, 'base64')).metadata();
    assert.equal(img.exif, undefined);
    assert.ok(Math.max(img.width, img.height) <= 2048);
    if (!process.argv[2]) assert.equal(Math.max(img.width, img.height), 2048);
  }
  await shot('04-gallery');
  await type('Hela biblioteket');
  await visible('Hela biblioteket · 4 bilder');
  await button('Sök').click();
  assert.equal(calls('match').length,0,'a scope command is not a paid query');
  await type('två giraffer bland gröna träd');
  assert.equal(calls('match').length, 0);
  await button('Sök').click();
  await visible('Astra jämför dina bilder…');
  await shot('05-search');
  matchingGate.resolve();
  await visible('2 träffar · AI-sökning');
  await shot('06-results');
  assert.deepEqual(await page.locator('.pf-photo').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))), ['Öppna Trädkronor', 'Öppna Gröna kullar']);
  const sentDocs = calls('rank')[0].body.descriptions;
  assert.equal(sentDocs.length, 4);
  for (const doc of sentDocs) assert.deepEqual(doc, docs.find(d => d.image_id === doc.image_id));
  await button('Öppna Trädkronor').click();
  await button('AI-beskrivning').waitFor();
  await shot('07-view');
  const perspectives = page.locator('.pf-perspectives');
  await perspectives.getByText('Så förstår AI:n bilden').click();
  await perspectives.getByText('Stämning och ljus').waitFor();
  assert.equal(await perspectives.locator('li').count(), 10);
  await shot('07-perspectives');
  await button('Analysera om med Astra 6.3').click();
  await visible('Uppdatera bildanalys');
  await shot('07-confirm');
  await button('Avbryt').click();
  assert.equal(calls('describe').length, 4);
  await perspectives.locator('summary').click();
  await button('AI-beskrivning').click();
  await page.locator('.pf-ai-sheet').getByText(phrases[0], {exact:true}).waitFor();
  await shot('08-description');
  await button('English').click();
  await visible(docs[0].literal_description_en);
  assert.equal(await page.locator('.ai-words li').count(), 42);
  await page.evaluate(() => window.picFinderBack());
  await button('Stäng bild').click();
  await button('Sök i träffarna').click();
  await button('Avsluta sökning i träffarna').waitFor();
  await button('Sök i hela biblioteket').waitFor();
  await type('med korsade halsar');
  await button('Sök').click();
  await visible('1 träff · AI-sökning');
  assert.equal(calls('match').at(-1).body.query,'två giraffer bland gröna träd, med korsade halsar');
  assert.deepEqual(calls('rank').at(-1).body.descriptions.map(d=>d.image_id).sort(),docs.slice(0,2).map(d=>d.image_id).sort());
  await button('Avsluta sökning i träffarna').click();
  await type('inga');
  await button('Sök').click();
  await visible('Inga träffar');
  assert.equal(calls('match').at(-1).body.query,'inga');
  assert.equal(calls('rank').at(-1).body.descriptions.length,4);
  await shot('09-empty');
  await type('avbryt');
  await button('Sök').click();
  await visible('Astra jämför dina bilder…');
  await button('Rensa').click();
  await wait(460);
  assert.equal(await page.locator('.pf-photo').count(), 4);
  assert.ok(!await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes('local-test-code')));
  const before = sent.length;
  await page.reload();
  await visible('4 av 4 beskrivna');
  await visible('Aktivera AI-sökning');
  await type('KVITTO 4701');
  await button('Öppna Vid glaset').waitFor();
  assert.equal(await page.locator('.pf-photo').count(), 1);
  await button('Rensa').click();
  await choose([files[0]]);
  await page.getByText('0 bilder sparade · 1 dubblett överhoppad').waitFor();
  assert.equal(sent.length, before, 'zero provider calls on restart, local search and duplicate import');
  await choose([files[4]]);
  await button('Öppna Utsikt').waitFor();
  await openAI();
  await button('Analysera 1 bild').click();
  await button('Starta analys').click();
  await visible('5 av 5 beskrivna');
  assert.equal(calls('describe').length, 5);
  await choose([files[5]]);
  await visible('6 bilder i biblioteket · AI förstår bild 1 av 1');
  await button('Pausa').click();
  cancelGate.resolve();
  await visible('6 av 6 beskrivna');
  page.once('dialog', d => d.accept());
  await button('Öppna Kvällsljus').click();
  await button('Bilddetaljer').click();
  await button('Ta bort').click();
  await visible('5 av 5 beskrivna');
  await choose([files[5]]);
  await button('Återuppta 1 bild').waitFor();
  page.once('dialog', d => d.accept());
  await button('Öppna Trädkronor').click();
  await button('Bilddetaljer').click();
  await button('Ta bort').click();
  await visible('5 bilder');
  await button('Återuppta 1 bild').click();
  await button('Starta analys').click();
  await Promise.race([deletionStarted.promise, wait(7000).then(() => { throw Error('Expected request before delete'); })]);
  page.once('dialog', d => d.accept());
  await button('Öppna Kvällsljus').click();
  await button('Bilddetaljer').click();
  await button('Ta bort').click();
  await visible('4 bilder');
  deletionGate.resolve();
  await visible('4 av 4 beskrivna');
  await page.reload();
  await visible('4 av 4 beskrivna');
  const stored = await page.evaluate(() => new Promise(ok => {
    const db = indexedDB.open('picfinder_library_db');
    db.onsuccess = () => {
      const read = db.result.transaction('ai_descriptions').objectStore('ai_descriptions').getAll();
      read.onsuccess = () => { db.result.close(); ok(read.result); };
    };
  }));
  assert.equal(stored.length, 4);
  assert.ok(!stored.some(row => row.image_id === docs[0].image_id));
  for (const row of stored) assert.deepEqual(row, docs.find(d => d.image_id === row.image_id));
  for (const [width, height] of [[320, 568], [412, 915], [844, 390]]) {
    await page.setViewportSize({width, height});
    await shot('10-size-' + width);
  }
  await page.setViewportSize({width: 390, height: 844});
  await page.evaluate(doc => new Promise((ok, fail) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 10;
    const imageUrl = canvas.toDataURL();
    const db = indexedDB.open('picfinder_library_db');
    db.onsuccess = () => {
      const tx = db.result.transaction(['ai_descriptions', 'user_assets'], 'readwrite');
      for (let i = 0; i < 3000; i++) {
        const id = 'photo-' + i;
        const creationDate = new Date(Date.UTC(2020, 0, 1) - i * 86400000).toISOString();
        tx.objectStore('user_assets').put({localIdentifier: id, title: id, imageUrl, creationDate, status: 'pending', isUserUpload: true});
        tx.objectStore('ai_descriptions').put(i === 0 ? {
          image_id:id, deep_scene_description_sv:'En äldre bild i parken', deep_scene_description_en:'An older photo',
          foreground_and_background_details:'Blommor', people_and_appearance:'Inga personer',
          all_visible_text_ocr:'', place_weather_and_time:'Park', colors_and_visual_style:'Grön',
          exhaustive_search_terms:doc.conceptual_associations_and_synonyms.slice(0,32),
        } : {...doc, image_id: id,
          literal_description_sv: i === 2999 ? 'Ishockeyspelare på isrink' : 'Träd i parken'});
      }
      tx.oncomplete = () => { db.result.close(); ok(); };
      tx.onabort = fail;
    };
  }), docs[1]);
  await page.reload();
  await visible('3004 av 3004 beskrivna');
  await type('Ishockeyspelare');
  await button('Öppna photo-2999').waitFor();
  assert.equal(await page.locator('.pf-photo').count(),1);
  assert.ok(workers.some(url => url.includes('localPreview.worker')));
  const previewWorkers=workers.filter(url=>url.includes('localPreview.worker')).length;
  const previewBefore=await page.evaluate(()=>window.previewTransfers);
  assert.deepEqual(previewBefore,{rows:3004,private:false});
  const localTimings=[];
  for(const q of ['older photo','Ishockeyspelare på isrink','En äldre bild i parken','ishockeyspelare']){
    const begin=performance.now();
    await type(q);
    await button('Öppna photo-'+(/older|äldre/i.test(q)?'0':'2999')).waitFor();
    await page.locator('main[aria-busy="false"] form[data-working="false"]').waitFor();
    localTimings.push(Math.round(performance.now()-begin));
    assert.equal(await page.locator('.pf-photo').count(),1);
  }
  console.log('Warm local searches, including typing, DOM updates and Playwright polling, ms',localTimings);
  assert.equal(workers.filter(url=>url.includes('localPreview.worker')).length,previewWorkers);
  assert.deepEqual(await page.evaluate(()=>window.previewTransfers),previewBefore);
  await type('Träd i parken');
  await type('finns inte i mina bilder');
  await type('Ishockeyspelare');
  await button('Öppna photo-2999').waitFor();
  await page.locator('main[aria-busy="false"] form[data-working="false"]').waitFor();
  assert.equal(await page.locator('.pf-photo').count(),1);
  await button('Rensa').click();
  await openAI();
  await button('Uppdatera 1 beskrivning').waitFor();
  await type('vintermatch');
  await button('Sök').click();
  await visible('1 träff · AI-sökning');
  await button('Öppna photo-2999').waitFor();
  const shortlist = calls('rank').at(-1).body.descriptions;
  assert.ok(workers.some(url => url.includes('photoSelection.worker')));
  assert.equal(shortlist[0].image_id, 'photo-2999');
  assert.equal(shortlist.length, 56);
  assert.ok(Buffer.byteLength(JSON.stringify(shortlist)) <= 640 * 1024);
  assert.equal(calls('describe').length, 7);
  for(let i=0;i<10;i++){
    await type(i%2===1?'ishockeyspelare på isrink':'vintermatch');
    await button('Sök').click();
    await visible('1 träff · AI-sökning');
    await button('Öppna photo-2999').waitFor();
    assert.equal(calls('rank').at(-1).body.descriptions[0].image_id,'photo-2999');
  }
  const [first,...times]=await page.evaluate(()=>window.selectionTimings);
  assert.equal(times.length,10);
  times.sort((a,b)=>a-b);
  console.log('3004 records, worker round-trip milliseconds',{first,median:times[4],max:times.at(-1)});
  async function persisted() {
    return page.evaluate(() => new Promise((ok, fail) => {
      const open = indexedDB.open('picfinder_library_db');
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(['ai_descriptions', 'photo_queue', 'photo_features']);
        const row = tx.objectStore('ai_descriptions').get('photo-0');
        const queue = tx.objectStore('photo_queue').getAll();
        const size = tx.objectStore('photo_features').count();
        tx.oncomplete = () => {
          db.close();
          ok({row: row.result, queue: queue.result, size: size.result, version: db.version});
        };
        tx.onabort = fail;
      };
    }));
  }
  const beforeUpgrade = await persisted();
  assert.equal(beforeUpgrade.version, 5);
  assert.equal(beforeUpgrade.size, 3004);
  assert.deepEqual(beforeUpgrade.queue, []);
  assert.ok(beforeUpgrade.row.deep_scene_description_sv);
  await button('Sök lokalt i hela biblioteket').waitFor();
  await button('Sök lokalt i hela biblioteket').click();
  await button('Öppna photo-2999').waitFor();
  assert.equal(await page.locator('.ai-reason').count(),0);
  await button('Rensa').click();
  await button('Uppdatera 1 beskrivning').click();
  await button('Starta analys').click();
  await page.getByText('Beskrivningen var ofullständig.', {exact: false}).first().waitFor();
  const failedUpgrade = await persisted();
  assert.deepEqual(failedUpgrade.row, beforeUpgrade.row);
  assert.equal(failedUpgrade.queue.length, 1);
  assert.equal(failedUpgrade.queue[0].state, 'held');
  await page.reload();
  await visible('3004 av 3004 beskrivna');
  await openAI();
  await button('Uppdatera 1 beskrivning').click();
  await page.getByText(/nytt försök kan kosta/).waitFor();
  assert.equal(calls('describe').length, 8, 'no repeat paid upload after ambiguous failure');
  await button('Starta analys').click();
  await page.getByText('3004 av 3004 beskrivna', {exact:true}).waitFor();
  await button('Uppdatera 1 beskrivning').waitFor({state:'detached'});
  const upgraded = await persisted();
  assert.equal(calls('describe').length, 9);
  assert.deepEqual(upgraded.row, docs.at(-1));
  assert.equal(upgraded.size, beforeUpgrade.size);
  assert.deepEqual(upgraded.queue, []);
  assert.deepEqual(errors, []);
  console.log('Android browser checks passed. All endpoints mocked. Screenshots in android/build/checks.');
} catch (e) {
  await page.screenshot({path: join(output, 'failure.png')});
  console.error(errors, await page.locator('body').innerText());
  throw e;
} finally {
  await browser.close();
}
