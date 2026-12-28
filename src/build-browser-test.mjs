// Standalone /test/ entry on the existing Render service. No changes to the
// installed APK, the main web app, GitHub Pages or its saved photo database.
import {build} from 'vite';
import {copyFileSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import sharp from 'sharp';

const outDir='dist/test';
const namespaces={
  'libraryStorage.ts':['picfinder_library_db','picfinder_user_uploads_v1','picfinder_sample_cache_v1'],
  'LocalLibrary.tsx':['pf-light'],
  'Gallery.tsx':['pf.intro'],
};
const policy=[
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
  "script-src 'self' blob: 'wasm-unsafe-eval'", "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self' data:", "manifest-src 'self'",
  "connect-src blob: data: https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/ https://storage.googleapis.com/mediapipe-models/",
].join('; ');
await build({
  base:'./',mode:'phone-test',publicDir:false,envDir:false,
  build:{outDir,emptyOutDir:true},
  plugins:[{
    name:'picfinder-browser-test',enforce:'pre',
    transform(code,id){
      if(id.endsWith('/src/main.tsx')){
        if(!code.includes('./App.tsx'))throw Error('Missing app entry');
        return code.replace('./App.tsx','./AndroidLibrary.tsx');
      }
      if(id.endsWith('/src/services/photoCloud.ts')){
        // No API transport, credentials or simulated AI answers in this build.
        return `export class PhotoError extends Error {}
          async function offline(){throw new PhotoError('Webbtestet använder lokal AI.')}
          export {offline as connectPhotos,offline as requestDescription,offline as requestMatches};`;
      }
      const keys=namespaces[id.split('/').pop()];
      if(!keys)return;
      for(const key of keys){
        const literal="'"+key+"'";
        if(!code.includes(literal))throw Error('Missing browser storage key: '+key);
        code=code.replaceAll(literal,"'test."+key+"'");
      }
      return code;
    },
    transformIndexHtml:{order:'pre',handler(html){
      return html.replace('<head>',`<head>
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta name="robots" content="noindex,nofollow">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="PicFinder Test">
    <link rel="apple-touch-icon" href="./apple-touch-icon.png">
    <link rel="manifest" href="./manifest.webmanifest">`)
        .replace('/stars.svg','./stars.svg').replace('#090d20','#070B19')
        .replaceAll('PicFinder · Bibliotek','PicFinder · Webbtest')
        .replaceAll('Sök bland dina bilder, samla favoriter och upptäck album.','Testa PicFinder med egna bilder och lokal AI på din telefon.');
    }},
  }],
});
for(const f of ['stars.svg','empty.svg'])copyFileSync('public/'+f,join(outDir,f));
const manifest=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
writeFileSync(join(outDir,'manifest.webmanifest'),JSON.stringify({
  ...manifest,name:'PicFinder Test',short_name:'PicFinder Test',theme_color:'#070b19',background_color:'#070b19',
}));
const stars=readFileSync('public/stars.svg','utf8').replace('<svg ','<svg x="15" y="15" width="70" height="70" ');
const icon=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100">
  <defs><radialGradient id="sky" cx="0.15" cy="0" r="1.25"><stop stop-color="#33498b"/>
    <stop offset=".6" stop-color="#171b42"/><stop offset="1" stop-color="#070b19"/></radialGradient></defs>
  <rect width="100" height="100" fill="url(#sky)"/>${stars}</svg>`);
for(const size of [180,192,512]){
  await sharp(icon).resize(size).removeAlpha().png().toFile(join(outDir,size===180?'apple-touch-icon.png':'icon-'+size+'.png'));
}
const assets=join(outDir,'assets');
const code=readdirSync(assets).filter(name=>name.endsWith('.js')).map(name=>readFileSync(join(assets,name),'utf8')).join('\n');
if(code.includes('/v1/photos/')||code.includes('api.openai.com')||code.includes('Åtkomstkod till PicFinder')
   ||!code.includes('test.picfinder_library_db')||!code.includes('Så fungerar testet')){
  throw Error('Browser test must use isolated storage and on-device analysis');
}
