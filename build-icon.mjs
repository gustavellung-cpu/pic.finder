import sharp from 'sharp';
import {readFileSync} from 'node:fs';
const stars=readFileSync('public/stars.svg','utf8').replace('<svg ','<svg x="14" y="13" width="72" height="72" ');
const vector=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">
<defs>
 <radialGradient id="blue" cx=".2" cy=".1" r="1.1"><stop stop-color="#4461ac"/><stop offset=".68" stop-color="#171640"/><stop offset="1" stop-color="#080c26"/></radialGradient>
 <linearGradient id="shine" x2=".7" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".55" stop-color="#b47fff" stop-opacity=".08"/><stop offset="1" stop-color="#837eff" stop-opacity=".37"/></linearGradient>
</defs>
<rect width="100" height="100" fill="url(#blue)"/>
<circle cx="92" cy="96" r="56" fill="#723ce4" opacity=".23"/>
<path d="M0 0H100V22Q52 16 0 76Z" fill="url(#shine)"/>
${stars}</svg>`);
for(const size of [180,192,512,1024]){
 const file=size===1024?'ios/phone/PicFinder.png':size===180?'docs/apple-touch-icon.png':'docs/icon-'+size+'.png';
 await sharp(vector).resize(size).removeAlpha().png({compressionLevel:9}).toFile(file);
}
