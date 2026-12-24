import {build} from 'vite';
import {copyFileSync, writeFileSync, readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const iphone=process.argv.includes('--iphone');
await build({base:'./',publicDir:false,build:{outDir:iphone?'ios/phone/www':'docs',emptyOutDir:true},
 plugins:[{name:'local-library',enforce:'pre',transform(code,id){
   if(id.endsWith('/src/main.tsx'))return code.replace('./App.tsx',iphone?'./iOSApp.tsx':'./LocalLibrary.tsx');
 },transformIndexHtml:{order:'pre',handler(html){
    return html.replace(/\r\n?/g,'\n').replace(/<title>[\s\S]*?<\/head>/,'<link rel="manifest" href="./manifest.webmanifest"/><link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png"/><meta name="apple-mobile-web-app-capable" content="yes"/><meta name="mobile-web-app-capable" content="yes"/><meta name="apple-mobile-web-app-title" content="PicFinder"/><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/><title>PicFinder · Mina bilder</title></head>').replace('/stars.svg','./stars.svg');
 }}}]});
if(iphone){
 const dir='ios/phone/www/';
 for(const name of ['stars.svg','empty.svg','apple-touch-icon.png','manifest.webmanifest','icon-192.png','icon-512.png'])
   copyFileSync('docs/'+name,dir+name);
 const page=readFileSync(dir+'index.html','utf8');
 writeFileSync(dir+'index.html',page.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'self' capacitor:; script-src 'self' capacitor: blob: 'wasm-unsafe-eval' 'unsafe-eval'; style-src 'self' capacitor: 'unsafe-inline'; connect-src 'self' capacitor: blob: data:; img-src 'self' capacitor: data: blob: pf-photo:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'">`));
 process.exit(0);
}
copyFileSync('public/stars.svg','docs/stars.svg');
copyFileSync('public/empty.svg','docs/empty.svg');
writeFileSync('docs/.nojekyll','');

await import('./build-icon.mjs');
copyFileSync('public/manifest.webmanifest','docs/manifest.webmanifest');
const files=['index.html','stars.svg','empty.svg','apple-touch-icon.png','icon-192.png','icon-512.png','manifest.webmanifest',
 ...readdirSync('docs/assets').sort().map(f=>'assets/'+f)];
const template=readFileSync('pages-worker.js','utf8');
const hash=createHash('sha256').update(template);
for(const file of files)hash.update(file).update(readFileSync('docs/'+file));
writeFileSync('docs/sw.js',template.replace('__FILES__',JSON.stringify(['./',...files])).replace('__VERSION__',JSON.stringify(hash.digest('hex').slice(0,16))));
