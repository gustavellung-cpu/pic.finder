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
page.setDefaultTimeout(7500);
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
  image_id: id, deep_scene_description_sv: phrases[n] ?? 'Testbild som tas bort under analys.',
  deep_scene_description_en: n === 0 ? 'Two giraffes cross their necks under a canopy of green leaves.' : 'Test photo ' + n,
  people_and_appearance: n === 0 ? 'Två giraffer med fläckig päls. Den främre lyfter huvudet.' : 'Testmotiv',
  foreground_and_background_details: 'Trädstammar, lövverk och grenar i bakgrunden.',
  place_weather_and_time: 'Utomhus i dagsljus, med sol och skugga.', colors_and_visual_style: 'Djur och natur, stillsamt',
  all_visible_text_ocr: n === 2 ? 'KVITTO 4701' : '',
  exhaustive_search_terms: 'djur animals natur nature skugga shade utomhus outdoors ljus light dag day landskap landscape park trees fauna savann safari blommor gräs grass pälsteckning päls fur grenar branches träd djurliv wildlife skog forest'.split(' '),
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
  if (action === 'session') json = {model: 'gpt-6.3-astra', mode: 'persistent', v: 2};
  if (action === 'describe') {
    const doc = fixture(body.image_id, next++);
    docs.push(doc);
    if (next === 2) await progressGate.promise;
    if (next === 6) await cancelGate.promise;
    if (next === 7) { deletionStarted.resolve(); await deletionGate.promise; }
    json = doc;
  }
  if (action === 'match') {
    if (calls('match').length === 1) await matchingGate.promise;
    if (body.query === 'avbryt') await wait(370);
    json = body.query === 'vintermatch' ? [{image_id: 'photo-2999', relevance_score: 97, match_reason_sv: 'ishockey på en isrink'}] :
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
    const img = await sharp(Buffer.from(body.jpeg, 'base64')).metadata();
    assert.equal(img.exif, undefined);
    assert.ok(Math.max(img.width, img.height) <= 2048);
  }
  await shot('04-gallery');
  await type('två giraffer bland gröna träd');
  assert.equal(calls('match').length, 0);
  await button('Sök').click();
  await visible('Astra jämför dina bilder…');
  await shot('05-search');
  matchingGate.resolve();
  await visible('2 träffar · AI-sökning');
  await shot('06-results');
  assert.deepEqual(await page.locator('.pf-photo').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))), ['Öppna Trädkronor', 'Öppna Gröna kullar']);
  const sentDocs = calls('match')[0].body.descriptions;
  assert.equal(sentDocs.length, 4);
  for (const doc of sentDocs) assert.deepEqual(doc, docs.find(d => d.image_id === doc.image_id));
  await button('Öppna Trädkronor').click();
  await button('AI-beskrivning').waitFor();
  await shot('07-view');
  await button('AI-beskrivning').click();
  await visible(phrases[0]);
  await shot('08-description');
  await button('English').click();
  await visible(docs[0].deep_scene_description_en);
  assert.equal(await page.locator('.ai-words li').count(), 32);
  await page.evaluate(() => window.picFinderBack());
  await button('Stäng bild').click();
  await type('inga');
  await button('Sök').click();
  await visible('Inga träffar');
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
  await visible('Redan importerade bilder hoppades över (1). ×');
  assert.equal(sent.length, before, 'zero provider calls on restart, local search and duplicate import');
  await choose([files[4]]);
  await button('Öppna Utsikt').waitFor();
  await openAI();
  await button('Analysera 1 bild').click();
  await button('Starta analys').click();
  await visible('5 av 5 beskrivna');
  assert.equal(calls('describe').length, 5);
  await choose([files[5]]);
  await visible('6 bilder i biblioteket · AI förstår bild 6 av 6');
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
        tx.objectStore('ai_descriptions').put({...doc, image_id: id,
          deep_scene_description_sv: i === 2999 ? 'Ishockeyspelare på isrink' : 'Träd i parken'});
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
  await button('Rensa').click();
  await openAI();
  await type('vintermatch');
  await button('Sök').click();
  await visible('1 träff · AI-sökning');
  await button('Öppna photo-2999').waitFor();
  const shortlist = calls('match').at(-1).body.descriptions;
  assert.ok(workers.some(url => url.includes('photoSelection.worker')));
  assert.equal(shortlist[0].image_id, 'photo-2999');
  assert.ok(shortlist.length <= 128 && Buffer.byteLength(JSON.stringify(shortlist)) <= 192 * 1024);
  assert.equal(calls('describe').length, 7);
  assert.deepEqual(errors, []);
  console.log('Android browser checks passed. All endpoints mocked. Screenshots in android/build/checks.');
} catch (e) {
  await page.screenshot({path: join(output, 'failure.png')});
  console.error(errors, await page.locator('body').innerText());
  throw e;
} finally {
  await browser.close();
}
