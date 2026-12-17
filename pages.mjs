import {writeFileSync} from 'node:fs';
const url=new URL(process.argv[2]);
if(url.protocol!=='https:' || url.origin!==process.argv[2] || url.username || url.password)
  throw new Error('Ange endast HTTPS-ursprunget utan avslutande snedstreck');
writeFileSync('docs/index.html',`<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${url.origin}/"><title>PicFinder</title><body style="background:#13152c;color:white;font:18px system-ui;padding:10vw"><a style="color:#c4b5fd" href="${url.origin}/">✦ ✧ ✦ Öppna PicFinder</a></body></html>`);
