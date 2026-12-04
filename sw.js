const BASE="/ilachatirlatici/";
const CACHE="ilac-takip-pwa-v8";
const ASSETS=[BASE,BASE+"index.html",BASE+"styles.css?v=13",BASE+"app.js?v=13",BASE+"manifest.webmanifest",BASE+"icons/icon-192.png",BASE+"icons/icon-512.png"];
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>(key.startsWith("ilac-hatirlatici-shell-")||key.startsWith("ilac-takip-pwa-"))&&key!==CACHE).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET")return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin)return;
  if(event.request.mode==="navigate"){
    event.respondWith((async()=>{
      try{
        const response=await fetch(event.request,{cache:"no-store"});
        if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(BASE+"index.html",copy));}
        return response;
      }catch(error){
        return (await caches.match(BASE+"index.html"))||Response.error();
      }
    })());
    return;
  }
  event.respondWith((async()=>{
    const cached=await caches.match(event.request);
    try{
      const response=await fetch(event.request,{cache:"no-store"});
      if(response.ok)caches.open(CACHE).then(cache=>cache.put(event.request,response.clone()));
      return response;
    }catch(error){return cached||Response.error();}
  })());
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||"./",self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    for(const client of windows){if("focus" in client){await client.focus();return;}}
    if(self.clients.openWindow)await self.clients.openWindow(target);
  })());
});
