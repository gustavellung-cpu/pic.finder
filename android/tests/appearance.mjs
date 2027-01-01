// Run after npm run pages. Local assets only. Use --webkit and optionally
// PF_BROWSER for a WebKit executable. No key, account or real library needed.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {strict as assert} from 'node:assert';

const webkit=process.argv.includes('--webkit');
const {chromium,webkit:safari}=createRequire(import.meta.url)('playwright');
const origin='https://app.test/pic.finder/';
const folder=resolve('android/build/checks');
await mkdir(folder,{recursive:true});
const browser=await (webkit?safari:chromium).launch({
  ...(webkit?{}:{channel:'chrome'}),headless:true,executablePath:process.env.PF_BROWSER||undefined
});
const name=webkit?'webkit':'chrome';
const sizes=[[320,568],[360,640],[375,667],[390,844],[412,915],[844,390],[768,1024],[1024,768],[1440,900]];
const errors=[];
try {
  const context=await browser.newContext({
    hasTouch:true,isMobile:true,viewport:{width:390,height:844},serviceWorkers:'block',
    userAgent:webkit?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1':
      'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36',
    locale:'sv-SE',reducedMotion:'reduce'
  });
  let failHero=false;
  await context.route('**/*',async r=>{
    const url=r.request().url();
    if(url.endsWith('/favicon.ico'))return r.fulfill({status:204});
    const rel=url.slice(origin.length)||'index.html';
    if(r.request().method()!=='GET'||!url.startsWith(origin)||!/^(assets\/)?[\w.-]+$/u.test(rel)){
      errors.push('Unexpected request '+new URL(url).pathname);return r.abort();
    }
    if(failHero&&rel.endsWith('.webp'))return r.abort();
    return r.fulfill({path:resolve('docs',rel)});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',err=>errors.push(err.message));
  const btn=name=>page.getByRole('button',{name,exact:true});
  const photo=btn('Tillåt alla bilder');
  const capture=id=>page.screenshot({path:resolve(folder,'access-'+name+'-'+id+'.png')});
  await page.goto(origin);
  await photo.waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.pf-moment img').length===3 &&
    [...document.querySelectorAll('.pf-moment img')].every(i=>i.complete&&i.naturalWidth>1000));
  assert.equal(await page.locator('.pf-intro,.pf-photo').count(),0);
  assert.equal(await page.locator('.pf-moment').evaluateAll(nodes=>nodes.reduce((n,el)=>n+el.getAnimations().length,0)),0);
  assert.equal(await page.getByRole('heading',{level:1}).count(),1);
  const measure=()=>page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const nav=rect('nav');
    const action=rect('.pf-all-photos');
    return {right:rect('.pf-brand').right, left:rect('.pf-head>.pf-actions').left,
      width:innerWidth, height:innerHeight, overflow:document.documentElement.scrollWidth-innerWidth,
      nav:nav.top,footer:nav.bottom, button:action.bottom,active:action.height,
      gap:nav.top-rect('.pf-welcome').bottom,bar:rect('form').height,
      title:rect('.pf-introduction h1').width,available:rect('.pf-introduction').width,
      touches:[...document.querySelectorAll('nav button, .pf-head .pf-round,.pf-send,.pf-pick,.pf-all-photos')].map(e=>{
        const r=e.getBoundingClientRect();return Math.min(r.width,r.height);
      }),
    };
  });
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>window.scrollTo(0,0));
    const b=await measure();
    await capture(width);
    const issues=[];
    if(b.right>b.left+1||b.overflow>1)issues.push('horizontal overflow');
    if(b.title>b.available+1)issues.push('title');
    if(b.active<44||b.bar<44||Math.min(...b.touches)<43.9)issues.push('touch size');
    if(width<=900&&(b.footer>b.height+1||b.button>b.nav+1||b.gap < -1))issues.push('covered by navigation');
    if(issues.length)errors.push(name+' '+issues.join(', ')+' '+JSON.stringify(b));
  }
  await page.setViewportSize({width:390,height:844});
  await btn('Inställningar').tap();
  await btn('Ljust läge').tap();
  if(await btn('Stäng').isVisible())await btn('Stäng').tap();
  if(await page.locator('.pf-shade').count())await page.keyboard.press('Escape');
  await page.locator('.pf[data-theme=light]').waitFor();
  await capture('light');
  await photo.tap();
  await page.getByRole('dialog',{name:'Hela biblioteket'}).waitFor();
  await capture('sheet');
  await btn('Stäng bildåtkomst').tap();
  if(webkit){
    await btn('Spara på hemskärmen').tap();
    await page.getByRole('dialog',{name:'PicFinder på hemskärmen'}).waitFor();
    await capture('install');
    await btn('Klar').tap();
  }
  await page.setViewportSize({width:320,height:568});
  await page.addStyleTag({content:'.pf h1{font-size:35px!important}.pf p,.pf button{font-size:18px!important}'});
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  const zoom=await measure();
  if(zoom.button>zoom.nav+1||zoom.overflow>1)errors.push('Large text '+JSON.stringify(zoom));
  await capture('large');
  failHero=true;
  await page.reload();
  await photo.waitFor();
  await page.waitForFunction(()=>!document.querySelector('.pf-moment'));
  await capture('fallback');
  assert.deepEqual(errors,[]);
  console.log(name,'passed',sizes.length,'viewport sizes, reduced motion, light theme, library picker, large type, fallback');
}finally{await browser.close()}
