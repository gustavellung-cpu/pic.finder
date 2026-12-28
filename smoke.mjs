import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const access=randomUUID(), owner=randomUUID();
const server=spawn(process.execPath,['--import','tsx','server.ts'],{env:{PICFINDER_DATA_DIR:mkdtempSync(join(tmpdir(),'pf-')),SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,NODE_ENV:'production',APP_URL:'https://example.org',AI_ACCESS_CODE:access,OWNER_ADMIN_PASSCODE:owner,OPENAI_API_KEY:'',PORT:'39528'},stdio:['ignore','pipe','inherit']});
try {
 const base='http://127.0.0.1:39528';
 for(let i=0;i<60;i++){
  try{if((await fetch(base+'/v1/health')).ok)break}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 const post=(path,body={},headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 assert.equal((await post('/v1/analyze')).status,401);
 assert.equal((await post('/v1/analyze',{}, {Authorization:'Bearer '+access})).status,503);
 assert.equal((await post('/v1/analyze',{}, {origin:'https://wrong.example'})).status,403);
 assert.equal((await post('/api/payments/owner/login',{passcode:'bad'})).status,401);
 assert.equal((await post('/api/payments/owner/login',{passcode:owner})).status,200);
 assert.equal((await post('/api/payments/owner/claim')).status,409);
 assert.ok([401,403].includes((await fetch(base+'/api/payments/revenue')).status));
 assert.ok((await (await fetch(base+'/')).text()).includes('PicFinder'));
 const demo=await (await fetch(base+'/test/')).text();
 assert.match(demo,/PicFinder · Webbtest/);
 assert.match(demo,/Content-Security-Policy/);
 const [,bundle]=demo.match(/src="\.\/(assets\/index-[\w-]+\.js)"/)||[];
 assert.ok(bundle);
 const code=await (await fetch(base+'/test/'+bundle)).text();
 assert.match(code,/test\.picfinder_library_db/);
 assert.doesNotMatch(code,/\/v1\/photos\/|api\.openai\.com|\/api\/payments\/|Åtkomstkod till PicFinder/);
 const manifest=await (await fetch(base+'/test/manifest.webmanifest')).json();
 assert.equal(manifest.start_url,'./');
 assert.equal(manifest.scope,'./');
 for(const name of ['apple-touch-icon.png',...manifest.icons.map(icon=>icon.src)]){
   assert.match((await fetch(base+'/test/'+name)).headers.get('content-type'),/^image\/png/);
 }
 const status=await fetch(base+'/api/access',{headers:{cookie:'isPro=true'}});
 assert.equal((await status.json()).isPro,false);
 assert.match(status.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
 assert.equal((await post('/api/payments/create-checkout-session')).status,503);
 assert.equal((await post('/api/payments/webhook')).status,503);
 assert.equal((await (await fetch(base+'/api/payments/verify-session?session_id=cs_unpaid')).json()).verified,false);
 console.log('Production smoke OK');
}finally{server.kill()}

