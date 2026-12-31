// Only the public application shell belongs here. Never cache requests for user files or API responses.
const assets=["./","index.html","stars.svg","empty.svg","apple-touch-icon.png","icon-192.png","icon-512.png","manifest.webmanifest","assets/deviceVision.worker-D8qMWpd4.js","assets/index-BbvwYGMf.js","assets/index-CjI1bLfp.css","assets/localPreview.worker-C3AFa1NN.js","assets/localVision-D7oG1lvH.js","assets/memories-BPuDMjUy.webp","assets/photoBackup-D4yfuHLy.js"];
const version='picfinder-pages-'+"502598e58f35286b";
const urls=new Set(assets.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(store=>store.addAll(assets.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith('picfinder-pages-')&&key!==version)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!urls.has(req.url))return;
  event.respondWith((async()=>{
    const store=await caches.open(version);
    if(req.mode==='navigate'){
      try{const response=await fetch(req);if(response.ok)return response}catch{}
    }
    return await store.match(req)||fetch(req);
  })());
});
