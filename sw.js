const CACHE='cine-assist-dev-252';
const ASSETS=['./','./index.html','./style.css','./app.js','./numeric-ink.js','./flick-keyboard.js','./joyo-dictionary.js','./mozc-dict-00.js','./mozc-dict-01.js','./mozc-dict-02.js','./mozc-dict-03.js','./mozc-dict-04.js','./mozc-dict-05.js','./mozc-dict-06.js','./mozc-dict-07.js','./mozc-dict-08.js','./mozc-dict-09.js','./mozc-dictionary-LICENSE.txt','./names-surnames.js','./names-given-a.js','./names-given-b.js','./manual.html','./manifest.json','./noggy-logo.svg','./noggy-icon-180-v3.png','./noggy-icon-192-v3.png','./noggy-icon-512-v3.png','./factor/index.html','./factor/icon-192.png','./factor/icon-512.png','./factor/manifest.json'];
const PDF=['https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs','https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs'];
const url=u=>new URL(u,self.registration.scope).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 try{await c.addAll(ASSETS.map(u=>new Request(url(u),{cache:'reload'})))}catch(err){await caches.delete(CACHE);throw err}
 await Promise.allSettled(PDF.map(u=>c.add(new Request(u,{mode:'cors',cache:'reload'}))));
})()));
// Do not force activation while a previous version is in use.
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const keys=(await caches.keys()).filter(k=>/^cine-assist-dev-\d+$/.test(k)&&Number(k.split('-').pop())<Number(CACHE.split('-').pop())).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()));
 let retained=false;
 for(const k of keys){const c=await caches.open(k);const complete=(await Promise.all(ASSETS.filter(a=>!a.includes('noggy-')&&!a.includes('mozc-')).map(a=>c.match(url(a))))).every(Boolean);if(complete&&!retained){retained=true;continue}await caches.delete(k)}
 await self.clients.claim();
})()));
self.addEventListener('message',e=>{if(e.data?.type!=='OFFLINE_CHECK')return;e.waitUntil((async()=>{const c=await caches.open(CACHE);const core=(await Promise.all(ASSETS.map(u=>c.match(url(u))))).every(Boolean);const pdf=(await Promise.all(PDF.map(u=>c.match(u)))).every(Boolean);e.ports[0]?.postMessage({core,pdf,version:CACHE})})())});
self.addEventListener('fetch',e=>{
 const req=e.request,u=new URL(req.url);
 if(req.method!=='GET')return;
 const pdf=u.origin==='https://cdn.jsdelivr.net'&&u.pathname.startsWith('/npm/pdfjs-dist@4.10.38/');
 if(u.origin!==location.origin&&!pdf)return;
 e.respondWith((async()=>{
 const c=await caches.open(CACHE);
 let hit=await c.match(req);
 if(!hit&&u.origin===location.origin&&req.mode==='navigate'){
 const scope=new URL(self.registration.scope);
 if(u.pathname===scope.pathname||u.pathname===scope.pathname+'index.html')hit=await c.match(url('./index.html'));
 if(u.pathname===scope.pathname+'factor/'||u.pathname===scope.pathname+'factor/index.html')hit=await c.match(url('./factor/index.html'));
 }
 if(hit)return hit;
 try{const response=await fetch(req);if(pdf&&response.ok){try{await c.put(req,response.clone())}catch(err){}}return response}catch(err){
 if(pdf)return Response.error();
 // Only use complete previous releases as a last-resort fallback.
 const keys=(await caches.keys()).filter(k=>/^cine-assist-dev-\d+$/.test(k)&&Number(k.split('-').pop())<Number(CACHE.split('-').pop())).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()));
 for(const k of keys){const old=await caches.open(k);if(!(await Promise.all(ASSETS.filter(a=>!a.includes('noggy-')&&!a.includes('mozc-')).map(a=>old.match(url(a))))).every(Boolean))continue;const fallback=await old.match(req);if(fallback)return fallback}
 return Response.error();
 }
 })());
});


// A cleaner request is served by the controlling worker, not by a page guessing
// which cache belongs to the current or installing app. Keep the current release,
// any newer installing release, and one complete fallback release.
async function cleanOldAppCaches(maximum=false){
 const current=Number(CACHE.split('-').pop()),currentCache=await caches.open(CACHE);
 const ready=(await Promise.all(ASSETS.map(a=>currentCache.match(url(a))))).every(Boolean);
 if(!ready)return {ok:false,deleted:0,reason:'オフライン起動用キャッシュの準備が完了していません。'};
 const pdfReady=(await Promise.all(PDF.map(a=>currentCache.match(a)))).every(Boolean);
 const removeFallback=maximum&&pdfReady;
 const old=(await caches.keys()).filter(k=>/^cine-assist-dev-\d+$/.test(k)&&Number(k.split('-').pop())<current).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()));
 let fallback=false,deleted=0;
 for(const k of old){
   const cache=await caches.open(k),complete=(await Promise.all(ASSETS.filter(a=>!a.includes('noggy-')&&!a.includes('mozc-')).map(a=>cache.match(url(a))))).every(Boolean);
   if(complete&&!fallback&&!removeFallback){fallback=true;continue}
   if(await caches.delete(k))deleted++;
 }
 return {ok:true,deleted,retainedFallback:fallback,reason:maximum&&!pdfReady?'PDF閲覧用キャッシュが未準備のため予備キャッシュを保持しました。':''}
}
self.addEventListener('message',e=>{
 if(e.data?.type!=='CLEAN_TRANSIENT_CACHE'||!e.ports[0])return;
 e.waitUntil((async()=>{let result;try{result=await cleanOldAppCaches(e.data.maximum===true)}catch{result={ok:false,deleted:0,reason:'キャッシュの整理に失敗しました。'}}e.ports[0].postMessage(result)})())
});
