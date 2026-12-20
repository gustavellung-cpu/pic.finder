import {build} from 'vite';
import {copyFileSync, writeFileSync} from 'node:fs';
await build({base:'./',publicDir:false,build:{outDir:'docs',emptyOutDir:true},
 plugins:[{name:'local-library',enforce:'pre',transform(code,id){
   if(id.endsWith('/src/main.tsx'))return code.replace('./App.tsx','./LocalLibrary.tsx');
 },transformIndexHtml:{order:'pre',handler(html){
    return html.replace(/\r\n?/g,'\n').replace(/<title>[\s\S]*?<\/head>/,'<title>PicFinder · Mina bilder</title></head>').replace('/stars.svg','./stars.svg');
 }}}]});
copyFileSync('public/stars.svg','docs/stars.svg');
copyFileSync('public/empty.svg','docs/empty.svg');
writeFileSync('docs/.nojekyll','');
