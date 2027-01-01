// Run after npm run android with Playwright + Chrome. No external traffic or secrets.
// Optional local JPEG paths exercise real thumbnails instead of color samples.
import {createRequire} from 'node:module';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import sharp from 'sharp';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://appassets.androidplatform.net';
const base=origin+'/assets/';
const api='https://picfinder-gfiq.onrender.com/v1/photos/';
const output=resolve('android/build/checks');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({
  viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,
  userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36',
  reducedMotion:'no-preference',serviceWorkers:'block'
});
const page=await context.newPage();
page.setDefaultTimeout(7500);
const errors=[],requests=[];
const hold=Promise.withResolvers();
const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST',
  'access-control-allow-headers':'authorization,content-type'};
const descriptions=[];
page.on('pageerror',err=>errors.push(err.message));
await context.route('**/*',async route=>{
  const req=route.request(),url=req.url();
  if(url.startsWith(base)){
    const path=new URL(url).pathname.slice('/assets/'.length);
    if(!/^(assets\/)?[a-zA-Z0-9._-]+$/.test(path))return route.abort();
    return route.fulfill({path:resolve('android/build/web',path)});
  }
  if(!url.startsWith(api)){errors.push('Unexpected request to '+new URL(url).origin);return route.abort();}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const action=url.slice(api.length);
  requests.push(action);
  const body=req.postDataJSON();
  if(action==='session')return route.fulfill({json:{model:'gpt-6.3-astra',mode:'persistent',v:3,rank_effort:'xhigh'},headers});
  if(action==='describe'){
    if(descriptions.length===1)await hold.promise;
    const doc={image_id:body.image_id,literal_description_sv:'Två giraffer i solljus bland gröna träd.',
      literal_description_en:'Two giraffes under green trees.',people_appearance_and_actions:'Två djur',
      objects_colors_and_micro_details:'Grenar och grönska',situation_and_story:'I dagsljus',
      mood_atmosphere_and_vibe:'Gröna träd i solsken',visible_text_ocr:'',
      everyday_user_phrasings_sv:Array.from({length:10},(_,i)=>'Sökfras '+i), conceptual_associations_and_synonyms:'giraffer djur skog natur savann sommar sol grönt dag park kullar träd ljus päls grönska soligt himmel landskap gräs giraff hals grenar gröna djurliv safari skugga värme två afrika vilda fläckar habitat solstrålar lövverk stillhet giraffe giraffes foliage green trees animals'.split(' ')};
    descriptions.push(doc);
    return route.fulfill({json:doc,headers});
  }
  if(action==='match')return route.fulfill({headers,json:{intent:{summary_sv:body.query,concepts:[],excluded_terms:[],text_search:false},
    grant:'a'.repeat(36)+'@'+'b'.repeat(43)}});
  if(action==='rank')return route.fulfill({headers,json:[{image_id:descriptions[0].image_id,
    relevance_score:96,match_reason_sv:'Giraffer bland gröna träd'}]});
  errors.push('Unexpected endpoint '+action);
  return route.abort();
});
await page.addInitScript(()=>{
  window.PicFinderPhotos={postMessage(text){
    const {request}=JSON.parse(text);
    window.PicFinderPhotos.onmessage({data:JSON.stringify({request,access:'denied'})});
  }};
});
const button=name=>page.getByRole('button',{name,exact:true});
const css=selector=>page.locator(selector);
const later=ms=>page.waitForTimeout(ms);
const still=async name=>{
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow in '+name);
  await page.screenshot({path:resolve(output,'motion-'+name+'.png')});
};
const back=()=>page.evaluate(()=>window.picFinderBack());
const animations=()=>page.evaluate(()=>document.getAnimations().map(anim=>anim.animationName??anim.transitionProperty));
async function bounds(name){
  const area=await page.evaluate(()=>{
    const rect=sel=>document.querySelector(sel)?.getBoundingClientRect();
    const nav=rect('nav'),logo=rect('.pf-brand'),state=rect('.pf-presence');
    return {logo:logo.right,state:state.left,nav:nav.bottom,screen:innerHeight,
      cta:rect('.pf-all-photos')?.bottom,bar:nav.top,welcome:rect('.pf-welcome')?.bottom,
      caption:rect('.pf-single .ai-reason')?.bottom,
      total:document.documentElement.scrollWidth,width:innerWidth};
  });
  assert.ok(area.logo<=area.state+1&&area.nav<=area.screen&&area.total<=area.width,name+' header '+JSON.stringify(area));
  if(area.cta&&area.screen>=550)assert.ok(area.cta<=area.bar,name+' inaccessible permission '+JSON.stringify(area));
  if(area.welcome)assert.ok(area.welcome<=area.bar,name+' covered welcome '+JSON.stringify(area));
  if(area.caption)assert.ok(area.caption<=area.bar,name+' covered result '+JSON.stringify(area));
}
async function drag(dx,dy,cancel=false){
  const session=await context.newCDPSession(page);
  try{
    const box=await css('.pf-stage').boundingBox();
    const x=box.x+box.width*.5,y=box.y+box.height*.45;
    const send=(type,f)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:f===null?[]:[{x:x+dx*f,y:y+dy*f}]});
    await send('touchStart',0);
    for(const f of [.18,.43,.7,1])await send('touchMove',f);
    const during=await css('.pf-stage img').evaluate(img=>img.style.transform);
    await send(cancel?'touchCancel':'touchEnd',null);
    return during;
  }finally{await session.detach();}
}
try{
  await page.goto(base+'index.html');
  await css('.pf-intro').waitFor();
  assert.equal(await css('.pf-stardust i').count(),18);
  assert.ok((await animations()).includes('pf-gather'));
  const timing=await css('.pf-intro').evaluate(el=>el.getAnimations()[0].effect.getComputedTiming().endTime);
  assert.ok(timing>=1500&&timing<=2000);
  await css('.pf-intro').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('pf.intro')),'1');
  await page.reload();
  await button('Tillåt alla bilder').waitFor();
  assert.equal(await css('.pf-intro').count(),0);
  await page.evaluate(()=>sessionStorage.removeItem('pf.intro'));
  await page.reload();
  await css('.pf-intro').click();
  assert.equal(await css('.pf-intro').count(),0);
  await later(450);
  for(const [width,height] of [[320,568],[360,640],[412,915],[844,390],[390,844]]){
    await page.setViewportSize({width,height});
    await later(100);
    await bounds('welcome '+width);
    await still('home-'+width);
  }
  assert.equal(requests.length,0);
  await button('Gruppbild').click();
  assert.equal(await page.getByLabel('Sök bilder').inputValue(),'gruppbild');
  await button('Rensa').click();
  await later(285);
  assert.equal(await css('.pf-android main>form').evaluate(el=>getComputedStyle(el,'::before').opacity),'1');
  await page.getByLabel('Sök bilder').blur();
  await button('Favoriter').click();
  await page.getByText('Inga favoriter än').waitFor();
  await later(450);
  await still('favorites');
  await button('Album').click();
  await page.getByText('Inga album än').waitFor();
  await button('Bibliotek').click();
  await button('Inställningar').click();
  await later(365);
  await still('settings');
  await button('Ljust läge').click();
  assert.ok(await back());
  await css('.pf-options').waitFor({state:'detached'});
  await still('light');
  await button('Inställningar').click();
  await button('Mörkt läge').click();
  await button('Stäng').click();
  await css('.pf-options').waitFor({state:'detached'});
  await button('Inställningar för AI-sökning').click();
  await page.getByLabel('Åtkomstkod till PicFinder').fill('offline-fixture');
  await button('Aktivera för sessionen').click();
  await css('.pf-ai-sheet').waitFor({state:'detached'});
  assert.deepEqual(requests,['session']);
  const photos=[];
  for(const [i,tone] of ['#348b89','#b6cb9d','#454e91','#925487'].entries()){
    const buffer=process.argv[i+2]?await readFile(process.argv[i+2]):await sharp({
      create:{width:760,height:580,channels:3,background:tone}
    }).jpeg().toBuffer();
    photos.push({name:'Sommar '+(i+1)+'.jpg',mimeType:'image/jpeg',buffer});
  }
  await css('input[type=file]').setInputFiles(photos);
  await page.getByText(/AI förstår bild 2 av 4/).waitFor();
  await later(475);
  const active=await animations();
  for(const name of ['pf-scan','pf-current','pf-ring'])assert.ok(active.includes(name),'missing '+name);
  const properties=await page.evaluate(()=>[...new Set(document.getAnimations().flatMap(a=>a.effect.getKeyframes().flatMap(k=>Object.keys(k))))]);
  assert.deepEqual(properties.filter(p=>!['offset','easing','composite','computedOffset','opacity','transform'].includes(p)),[]);
  assert.equal(await css('.pf-track progress').evaluate(p=>p.value/p.max),.25);
  await still('index');
  hold.resolve();
  await page.getByText('4 av 4 beskrivna').waitFor();
  await later(370);
  assert.equal(await css('.pf-indexed').count(),4);
  for(const [width,height] of [[320,568],[360,640],[390,844]]){
    await page.setViewportSize({width,height});
    await bounds('library '+width);
  }
  // Cached cards must still point at the right image after list and tab changes.
  const firstTitle=await css('.pf-photo img').first().getAttribute('alt');
  await button('Favorit '+firstTitle).click();
  await css('.pf-heart[aria-pressed=true]').waitFor();
  await button('Favoriter').click();
  await button('Öppna '+firstTitle).waitFor();
  assert.equal(await css('.pf-photo').count(),1);
  await button('Album').click();
  await button('Dubbletter').click();
  await page.getByText('Inga identiska kopior hittades.').waitFor();
  assert.ok(await back());
  await css('.pf-copies').waitFor({state:'detached'});
  await css('.pf-albums button').filter({hasText:'Importerade'}).click();
  await button('Öppna '+firstTitle).waitFor();
  assert.equal(await css('.pf-photo').count(),4);
  await button('Bibliotek').click();
  await button('Favorit '+firstTitle).click();
  await css('.pf-heart[aria-pressed=true]').waitFor({state:'detached'});
  await button('Filter och visning').click();
  await button('Kompakt rutnät').click();
  await later(390);
  await still('filter');
  await button('Kompakt rutnät').click();
  await button('Klar').click();
  await css('.pf-options').waitFor({state:'detached'});
  await css('.pf-photo').first().click();
  await css('.pf-viewer[open]').waitFor();
  await later(350);
  assert.ok((await drag(-119,5)).includes('translate3d'));
  await page.getByText('2 av 4',{exact:true}).waitFor();
  await later(360);
  await drag(114,3);
  await page.getByText('1 av 4',{exact:true}).waitFor();
  await later(340);
  await drag(5,100,true);
  await later(300);
  assert.equal(await css('.pf-stage img').evaluate(el=>el.style.transform),'');
  await button('Bilddetaljer').click();
  await later(410);
  await still('edit');
  assert.equal(await css('.pf-detail-editor').evaluate(dialog=>dialog.matches(':modal')),true);
  await button('Stäng').click();
  await css('.pf-meta').waitFor({state:'detached'});
  await css('.pf-photo').first().click();
  await later(350);
  await drag(3,154);
  await css('.pf-viewer').waitFor({state:'detached'});
  await css('.pf-ideas button').first().click();
  await button('Sök').click();
  await css('.ai-reason').waitFor();
  await later(460);
  await bounds('single result');
  await still('match');
  assert.equal(requests.filter(x=>x==='describe').length,4);
  assert.equal(requests.filter(x=>x==='match').length,1);
  assert.equal(requests.filter(x=>x==='rank').length,1);
  await page.emulateMedia({reducedMotion:'reduce'});
  await button('Rensa').click();
  await page.getByLabel('Sök bilder').blur();
  await css('.pf-photo').first().click();
  assert.equal(await drag(-110,4),'');
  await page.getByText('2 av 4',{exact:true}).waitFor();
  await button('AI-beskrivning').click();
  assert.deepEqual(await animations(),[]);
  await back();
  await css('.pf-ai-sheet').waitFor({state:'detached'});
  await back();
  await css('.pf-viewer').waitFor({state:'detached'});
  await page.evaluate(()=>sessionStorage.removeItem('pf.intro'));
  await page.reload();
  await css('.pf-photo').first().waitFor();
  assert.equal(await css('.pf-intro').count(),0);
  assert.deepEqual(await animations(),[]);
  // The text is personal. It may affect local ranking, but must never
  // be printed on the gallery or trigger another remote request.
  const postsBeforeNotes=requests.length;
  await css('.pf-photo').first().click();
  await button('Bilddetaljer').click();
  await page.getByLabel('Egna beskrivningar').fill('Ledig tisdag\nUtflykt till Vaxholm');
  await button('Spara').click();
  await css('.pf-meta').waitFor({state:'detached'});
  await page.reload();
  await css('.pf-photo').first().waitFor();
  await page.getByLabel('Sök bilder').fill('tisdag Vaxholm');
  await css('.pf-found-by').first().waitFor();
  assert.equal(await css('.pf-photo').count(),1);
  assert.match(await css('.pf-found-by').innerText(),/Din beskrivning/);
  assert.doesNotMatch(await css('.pf-found-by').innerText(),/tisdag|Vaxholm/i);
  assert.equal(requests.length,postsBeforeNotes);
  assert.deepEqual(errors,[]);
  console.log('Passed splash, skip, layout, navigation, focus, progress, animated search, touch, Android Back, reduced motion. All requests intercepted.');
} catch(err){
  console.error('Local browser errors',errors);
  await still('failure').catch(()=>{});
  throw err;
} finally{
  hold.resolve();
  await browser.close();
}
