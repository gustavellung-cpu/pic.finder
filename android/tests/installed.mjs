// Test the actual debug WebView using its emulator-only debugging socket.
// No test hooks, fixtures or credentials are linked into the APK.
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
const adb = (...args) => execFileSync('adb', args, {maxBuffer: 8 * 1024 * 1024, timeout: 15000});
async function focused() {
  for (let n = 0; n < 12; n++) {
    const lines = adb('shell', 'dumpsys', 'window').toString().split('\n');
    const focus = lines.find(l => l.includes('mCurrentFocus=')) ?? lines.find(l => l.includes('mFocusedApp='));
    if (focus?.includes('com.picfinder.android/')) { console.log('Android window is active.'); return; }
    if (n === 0) console.log('Waiting for Android focus', focus);
    if (focus?.includes('Application Not Responding: com.picfinder.android')) throw Error('Application not responding');
    if (focus?.includes('Application Not Responding:') && /nexuslauncher|launcher3/.test(focus)) {
      // Only an unrelated launcher startup dialog in this disposable emulator.
      // Leave app failures untouched so they fail the test.
      const dump = adb('shell', 'uiautomator', 'dump', '/dev/tty').toString();
      const waitButton = dump.match(/text="Wait"[^>]+resource-id="android:id\/aerr_wait"[^>]+bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (waitButton) {
        const [,x,y,r,b] = waitButton.map(Number);
        adb('shell', 'input', 'tap', String((x + r) >> 1), String((y + b) >> 1));
      }
    }
    await delay(800);
  }
  // An untouched WebView can report document.hasFocus() === false while
  // the Android activity owns the foreground window.
  const top = adb('shell', 'dumpsys', 'activity', 'activities').toString().split('\n')
    .find(line => /(?:ResumedActivity|topResumedActivity).*com\.picfinder\.android\//.test(line));
  assert.ok(top, 'PicFinder must be the resumed Android activity');
}
const screen = async name => {
  await delay(1800);
  try {
    const data = adb('exec-out', 'screencap', '-p');
    assert.equal(data.toString('ascii', 1, 4), 'PNG');
    writeFileSync('android/build/emulator/' + name + '.png', data);
    console.log('Captured ' + name);
  } catch { console.warn('Screenshot unavailable at ' + name); }
};
const pid = adb('shell', 'pidof', 'com.picfinder.android').toString().trim().split(' ')[0];
assert.match(pid, /^\d+$/);
adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid);
let target;
for (let i = 0; i < 45 && !target; i++) {
  const pages = await fetch('http://127.0.0.1:9222/json/list').then(r => r.json()).catch(() => []);
  target = pages.find(p => p.url === 'https://appassets.androidplatform.net/assets/index.html');
  if (!target) await delay(1000);
}
assert.ok(target?.webSocketDebuggerUrl, 'PicFinder debug WebView was not found');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
console.log('Connected to WebView.');
let id = 0;
const pending = new Map();
socket.onmessage = ({data}) => {
  const event = JSON.parse(data);
  if (pending.has(event.id)) pending.get(event.id)(event);
};
async function evaluate(expression) {
  const key = ++id;
  const response = await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error('WebView timed out on command ' + key)), 40000);
    pending.set(key, event => { clearTimeout(timer); pending.delete(key); ok(event); });
    socket.send(JSON.stringify({id: key, method: 'Runtime.evaluate', params: {
      expression, returnByValue: true, awaitPromise: true,
    }}));
  });
  if (response.error || response.result.exceptionDetails) throw new Error(JSON.stringify(response.error ?? response.result.exceptionDetails));
  return response.result.result.value;
}
async function until(condition) {
  for (let i = 0; i < 100; i++) {
    if (await evaluate('Boolean(' + condition + ')')) return;
    await delay(180);
  }
  throw new Error('Missing ' + condition + ' in ' + await evaluate('document.body.innerText'));
}
async function click(selector) {
  await until('document.querySelector(' + JSON.stringify(selector) + ')');
  await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
}
try {
  await until('document.querySelector(".pf-android .ai-mode") && !document.querySelector(".pf-intro")');
  await delay(450);
  if (process.argv[2] === 'media' || process.argv[2] === 'revoked') {
    assert.equal(await evaluate('!!window.PicFinderPhotos'), true, 'Missing trusted library bridge');
    await evaluate("window.photoCalls=0;window.fetch=async (url)=>{if(String(url).includes('/v1/photos/'))window.photoCalls++;throw new Error('Offline test')}");
    if (process.argv[2] === 'media') {
      await until('document.querySelector(".pf-all-photos") && !document.querySelector(".pf-all-photos").disabled');
      await click('.pf-all-photos');
      let button;
      for (let i=0; i<10 && !button; i++) {
        await delay(800);
        const dump = adb('shell', 'uiautomator', 'dump', '/sdcard/picfinder-permissions.xml').toString();
        if (!dump.includes('dumped')) continue;
        const xml = adb('shell', 'cat', '/sdcard/picfinder-permissions.xml').toString();
        button = xml.match(/resource-id="[^"]+:id\/permission_allow_all_button"[^>]+bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
          ?? xml.match(/text="Allow all(?: photos)?"[^>]+bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
        if (!button && i === 9) console.log(xml.match(/(?:text|resource-id)="[^"]+"/g));
      }
      assert.ok(button, 'Full Android permission choice should be offered');
      await screen('permission');
      const [,x,y,r,b] = button.map(Number);
      adb('shell', 'input', 'tap', String((x+r)>>1), String((y+b)>>1));
      await until('document.body.innerText.includes("Synka") && !document.querySelector(".ai-scan")');
    } else await until('document.body.innerText.includes("Bildåtkomst saknas")');
    await until('Array.from(document.querySelectorAll(".pf-photo img")).some(i=>i.alt.startsWith("PicFinderTest") && i.naturalWidth===360)');
    assert.equal(await evaluate('Array.from(document.querySelectorAll(".pf-photo img")).filter(i=>i.alt.startsWith("PicFinderTest")).length'), 1);
    await evaluate('Array.from(document.querySelectorAll(".pf-photo img")).find(i=>i.alt.startsWith("PicFinderTest")).click()');
    await until('Array.from(document.querySelectorAll(".pf-viewer img")).some(i=>i.naturalWidth===2048)');
    assert.equal(await evaluate('window.photoCalls'), 0);
    await screen(process.argv[2]);
    console.log('Full MediaStore fixture, duplicate suppression, 360/2048 px local copies, no cloud requests. Phase ' + process.argv[2]);
  } else if (process.argv[2] === 'restart') {
    await until('document.body.innerText.includes("1 bild beskriven") && document.body.innerText.includes("Aktivera AI-sökning")');
    await click('.pf-photo');
    await click('.ai-inspect');
    await until('document.querySelector(".ai-intro")?.textContent.includes("kvitto")');
    console.log('Restart kept the description and returned to local-only mode.');
  } else {
    await until('document.body.innerText.includes("Välj bilder")');
    await focused();
    await screen('home');
    assert.ok(await evaluate(`(() => {
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      const nav = bounds('.pf-head nav'), cta = bounds('.pf-welcome .pf-all-photos');
      return cta.height >= 44 && cta.bottom <= nav.top && nav.bottom <= innerHeight+1 &&
        bounds('.pf-brand').right <= bounds('.pf-presence').left+1 && document.documentElement.scrollWidth <= innerWidth;
    })()`), 'The native home screen must fit between the system bars');
    console.log('Home layout and full-library permission button verified in the installed app.');
    await evaluate(`(() => {
      window.checkCalls = [];
      window.fetch = async (url, options) => {
        const method = url.split('/').pop();
        const body = JSON.parse(options.body);
        window.checkCalls.push(method);
        let json;
        if (method === 'session') json = {model:'gpt-6.3-astra', mode:'persistent', v:3,rank_effort:'xhigh'};
        if (method === 'describe' && body.jpeg.startsWith('/9j/')) json = {
          image_id:body.image_id, literal_description_sv:'Ett kvitto från en matbutik ligger på ett blått underlag. På kvittot står det bröd, äpplen och mjölk.',
          literal_description_en:'A grocery receipt on a blue surface lists bread, apples and milk.',
          people_appearance_and_actions:'Inga synliga personer eller djur.', objects_colors_and_micro_details:'Ljust papper med mörk text, varor och priser.',
          situation_and_story:'Fotograferat ovanifrån.', mood_atmosphere_and_vibe:'Inköp och vardag',
          visible_text_ocr:'TORGET 94 kr', everyday_user_phrasings_sv:Array.from({length:10},(_,i)=>'Sökfras '+i), conceptual_associations_and_synonyms:'kvitto receipt mat grocery torget butik store papper paper blå blue bröd bread mjölk milk äpplen apples pris price milkcarton inköp livsmedel matkasse kvittot receiptpaper varor items radbelopp kr lista vardag inköpslista handling matvaror handlat kassakvitto kvittopapper underlag streckkod totalsumma kostnad total'.split(' ')
        };
        if (method === 'match' && !body.descriptions) json = {intent:{summary_sv:body.query,concepts:[],excluded_terms:[],text_search:false},
    grant:'a'.repeat(36)+'@'+'b'.repeat(43)};
        if (method === 'rank' && body.descriptions.length === 1 && !options.body.includes('base64')) json = [{
          image_id:body.descriptions[0].image_id, relevance_score:96, match_reason_sv:'kvitto med matvaror och priser'
        }];
        if (!json) throw Error('Unexpected request');
        return new Response(JSON.stringify(json), {status:200, headers:{'content-type':'application/json'}});
      };
    })()`);
    await click('.ai-mode');
    console.log('Opened AI settings.');
    await until('document.querySelector(".ai-access input")');
    await evaluate('document.querySelector(".ai-access input").value="emulator-only";document.querySelector(".ai-access").requestSubmit()');
    await until('document.querySelector(".ai-mode").innerText.includes("Astra")');
    console.log('Connected to the local fixture.');
    await evaluate(`(async () => {
      const c = document.createElement('canvas');
      c.width=900; c.height=600;
      const g = c.getContext('2d');
      g.scale(0.5, 0.5);
      const bg = g.createLinearGradient(0,0,1800,1200);
      bg.addColorStop(0,'#2c4572'); bg.addColorStop(1,'#789ae4');
      g.fillStyle=bg; g.fillRect(0,0,1800,1200);
      g.translate(900,600); g.rotate(-0.09);
      g.fillStyle='#fffbf1'; g.shadowColor='#17275b'; g.shadowBlur=42; g.fillRect(-360,-490,720,980);
      g.shadowBlur=0; g.fillStyle='#182a36'; g.font='bold 80px sans-serif'; g.fillText('TORGET',-255,-325);
      g.font='52px monospace';
      ['------------','Bröd   36 kr','Äpplen 32 kr','Mjölk  26 kr','------------','Summa  94 kr'].forEach((t,i)=>g.fillText(t,-255,-210+i*97));
      const data = new DataTransfer();
      data.items.add(new File([await new Promise(ok=>c.toBlob(ok, 'image/jpeg'))], 'Torget.jpg',{type:'image/jpeg'}));
      const picker = document.querySelector('input[type=file]');
      picker.files=data.files; picker.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await until('document.body.innerText.includes("1 bild beskriven")');
    console.log('Saved the receipt description.');
    await evaluate(`const q=document.querySelector('[aria-label="Sök bilder"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(q,'kvitto från mataffären');
      q.dispatchEvent(new Event('input',{bubbles:true}));`);
    await click('.pf-send');
    await until('document.querySelector(".ai-reason")');
    assert.deepEqual(await evaluate('window.checkCalls'), ['session','describe','match','rank']);
    await screen('match');
    assert.ok(await evaluate(`document.querySelector('.ai-reason').innerText.includes('96/100') &&
      document.querySelector('.ai-reason').getBoundingClientRect().bottom <= document.querySelector('.pf-head nav').getBoundingClientRect().top+1`),
      'The score and explanation must clear the navigation bar');
    await click('.pf-photo');
    await click('.ai-inspect');
    await until('document.querySelector(".ai-intro")?.textContent.includes("kvitto")');
    await focused();
    await screen('description');
    adb('shell', 'input', 'keyevent', '4');
    await until('!document.querySelector(".pf-ai-sheet") && document.querySelector(".pf-viewer[open]")');
    adb('shell','input','swipe','360','540','365','1000','320');
    await until('!document.querySelector(".pf-viewer[open]")');
    console.log('Android swipe down closed the full-screen image.');
    console.log('APK passed synthetic import, mocked description, match, details and Android back.');
  }
} catch (error) {
  console.error(error.message);
  await screen('failure');
  throw error;
} finally {
  socket.close();
}
