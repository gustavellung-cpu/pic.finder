// Only the public application shell belongs here. Never cache requests for user files or API responses.
const assets=["./","index.html","stars.svg","empty.svg","apple-touch-icon.png","icon-192.png","icon-512.png","manifest.webmanifest","assets/deviceVision.worker-DW06zDz8.js","assets/index-Be8hQBj2.css","assets/index-DMZI6sAP.js","assets/localVision-B8onvmfi.js"];
const version='picfinder-pages-'+"31a9fc7621d88dee";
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
