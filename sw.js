'use strict';
const CACHE='study-design-060-r9';
const ASSETS=['./index.html','./manifest.json','./icon.png','./icon512.png'];
const INDEX=new URL('./index.html',self.location.href).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(ASSETS.map(path=>new Request(new URL(path,self.location.href),{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith('study-design-')&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const req=e.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin)return;
 const navigation=req.mode==='navigate';
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{
   const response=await fetch(req,navigation?{cache:'no-store'}:undefined);
   if(!response.ok)throw new Error('HTTP '+response.status);
   await cache.put(navigation?INDEX:req,response.clone());
   return response;
  }catch(err){
   const cached=await cache.match(navigation?INDEX:req);
   return cached||Response.error();
  }
 })());
});
