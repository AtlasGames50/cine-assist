const CACHE_VERSION='cine-assist-dev-397';
// Keep caches for the old and new publication paths separate during migration.
const CACHE_PREFIX=new URL(self.registration.scope).pathname.startsWith('/noggy-assist/')?'noggy-assist-dev-':'cine-assist-dev-';
const CACHE=CACHE_PREFIX+'397';
const isAppCache=k=>k.startsWith(CACHE_PREFIX)&&/^\d+$/.test(k.slice(CACHE_PREFIX.length));
const ASSETS=['./','./index.html','./style.css','./app.js','./numeric-ink.js','./flick-keyboard.js','./joyo-dictionary.js','./mozc-dict-00.js','./mozc-dict-01.js','./mozc-dict-02.js','./mozc-dict-03.js','./mozc-dict-04.js','./mozc-dict-05.js','./mozc-dict-06.js','./mozc-dict-07.js','./mozc-dict-08.js','./mozc-dict-09.js','./mozc-dictionary-LICENSE.txt','./names-surnames.js','./names-given-a.js','./names-given-b.js','./manual.html','./manifest.json','./noggy-logo.svg','./noggy-icon-180-v3.png','./noggy-icon-192-v3.png','./noggy-icon-512-v3.png','./factor/index.html','./factor/icon-192.png','./factor/icon-512.png','./factor/manifest.json'];
const PDF=['https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs','https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs'];
const url=u=>new URL(u,self.registration.scope).href;
const PDF_BASE='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const PDF_MANIFEST=url('./__noggy_pdf_resource_manifest_v1__');
const PDF_LIST_URL='https://data.jsdelivr.com/v1/package/npm/pdfjs-dist@4.10.38/flat';
async function fetchBounded(request,ms=6000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(request,{signal:controller.signal})}finally{clearTimeout(timer)}
}
async function olderCaches(){
 return (await caches.keys()).filter(k=>isAppCache(k)&&Number(k.split('-').pop())<Number(CACHE.split('-').pop())).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()))
}
async function cachedPdf(c,request){
 const hit=await c.match(request);if(hit)return hit;
 for(const key of await olderCaches()){const old=await (await caches.open(key)).match(request);if(old){try{await c.put(request,old.clone())}catch{}return old}}
 return null;
}
function validPdfResource(u){return typeof u==='string'&&u.startsWith(PDF_BASE)&&/^(?:cmaps\/[^/]+\.bcmap|standard_fonts\/[^/]+\.(?:pfb|ttf|otf))$/i.test(u.slice(PDF_BASE.length))}
async function pdfResourceList(c){
 const old=await cachedPdf(c,PDF_MANIFEST);
 if(old){try{const a=await old.json();if(Array.isArray(a)&&a.length>0&&a.every(validPdfResource))return a}catch{}}
 const response=await fetchBounded(new Request(PDF_LIST_URL,{mode:'cors',cache:'no-store'}),6000);
 if(!response.ok)throw Error('PDF resource list unavailable');
 const data=await response.json(),resources=[...new Set((data.files||[]).map(x=>PDF_BASE+String(x.name||'').replace(/^\//,'')).filter(validPdfResource))];
 if(!resources.some(u=>u.includes('/cmaps/'))||!resources.some(u=>u.includes('/standard_fonts/')))throw Error('Incomplete PDF resource list');
 await c.put(PDF_MANIFEST,new Response(JSON.stringify(resources),{headers:{'Content-Type':'application/json'}}));return resources;
}
async function pdfReadyState(c){
 const pdf=(await Promise.all(PDF.map(u=>c.match(u)))).every(Boolean);
 let resources=[];try{const r=await c.match(PDF_MANIFEST);if(r)resources=await r.json()}catch{}
 const pdfResources=Array.isArray(resources)&&resources.length>0&&resources.every(validPdfResource)&&(await Promise.all(resources.map(u=>c.match(u)))).every(Boolean);
 return {pdf,pdfResources};
}
let pdfPreparation=null;
function preparePdfOffline(c){
 if(pdfPreparation)return pdfPreparation;
 pdfPreparation=(async()=>{
  // Do not make the app shell wait for optional PDF support.
  const base=await Promise.all(PDF.map(async u=>{try{if(await cachedPdf(c,u))return true;const r=await fetchBounded(new Request(u,{mode:'cors',cache:'reload'}));if(!r.ok)return false;await c.put(u,r);return true}catch{return false}}));
  if(!base.every(Boolean))return;
  const list=await pdfResourceList(c);let next=0,failed=false;
  await Promise.all(Array.from({length:4},async()=>{while(!failed&&next<list.length){const u=list[next++];try{if(await cachedPdf(c,u))continue;const r=await fetchBounded(new Request(u,{mode:'cors',cache:'reload'}));if(!r.ok){failed=true;break}await c.put(u,r)}catch{failed=true}}}));
 })().catch(()=>{}).finally(()=>{pdfPreparation=null});return pdfPreparation;
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 try{await c.addAll(ASSETS.map(u=>new Request(url(u),{cache:'reload'})))}catch(err){await caches.delete(CACHE);throw err}
 // Reuse available PDF modules; network preparation runs after activation via OFFLINE_CHECK.
 await Promise.allSettled(PDF.map(async u=>{await cachedPdf(c,u)}));
})()));
// Do not force activation while a previous version is in use.
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const keys=(await caches.keys()).filter(k=>isAppCache(k)&&Number(k.split('-').pop())<Number(CACHE.split('-').pop())).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()));
 let retained=false;
 for(const k of keys){const c=await caches.open(k);const complete=(await Promise.all(ASSETS.filter(a=>!a.includes('noggy-')&&!a.includes('mozc-')).map(a=>c.match(url(a))))).every(Boolean);if(complete&&!retained){retained=true;continue}await caches.delete(k)}
 await self.clients.claim();
})()));
self.addEventListener('message',e=>{if(e.data?.type!=='OFFLINE_CHECK')return;e.waitUntil((async()=>{const c=await caches.open(CACHE);const core=(await Promise.all(ASSETS.map(u=>c.match(url(u))))).every(Boolean);const current=await pdfReadyState(c);e.ports[0]?.postMessage({core,...current,version:CACHE_VERSION});if(core&&!current.pdfResources){await preparePdfOffline(c);const ready=await pdfReadyState(c);if(ready.pdf!==current.pdf||ready.pdfResources!==current.pdfResources)e.source?.postMessage({type:'NOGGY_OFFLINE_READY',core,...ready,version:CACHE_VERSION})}})())});
self.addEventListener('fetch',e=>{
 const req=e.request,u=new URL(req.url);
 if(req.method!=='GET')return;
 const pdf=u.origin==='https://cdn.jsdelivr.net'&&u.pathname.startsWith('/npm/pdfjs-dist@4.10.38/');
 if(u.origin!==location.origin&&!pdf)return;
 e.respondWith((async()=>{
 const c=await caches.open(CACHE);
 let hit=await c.match(req);
 if(!hit&&pdf)hit=await cachedPdf(c,req);
 if(!hit&&u.origin===location.origin&&u.search){const normalized=new URL(u);normalized.search='';if(ASSETS.some(a=>url(a)===normalized.href))hit=await c.match(normalized.href);}
 if(!hit&&u.origin===location.origin&&req.mode==='navigate'){
 const scope=new URL(self.registration.scope);
 if(u.pathname===scope.pathname||u.pathname===scope.pathname+'index.html')hit=await c.match(url('./index.html'));
 if(u.pathname===scope.pathname+'factor/'||u.pathname===scope.pathname+'factor/index.html')hit=await c.match(url('./factor/index.html'));
 }
 if(hit)return hit;
 try{const response=await fetchBounded(req);if(pdf&&response.ok){try{await c.put(req,response.clone())}catch(err){}}return response}catch(err){
 if(pdf){const old=await cachedPdf(c,req);return old||Response.error();}
 // Only use complete previous releases as a last-resort fallback.
 const keys=(await caches.keys()).filter(k=>isAppCache(k)&&Number(k.split('-').pop())<Number(CACHE.split('-').pop())).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()));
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
 const pdfState=await pdfReadyState(currentCache),pdfReady=pdfState.pdf&&pdfState.pdfResources;
 const removeFallback=maximum&&pdfReady;
 const old=(await caches.keys()).filter(k=>isAppCache(k)&&Number(k.split('-').pop())<current).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()));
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

// Explicit activation is requested only by a page that has committed its project.
async function allowRequestedUpdate(source){
 if(!source?.id)return {ok:false,reason:'更新元の画面を確認できません。'};
 const scope=new URL(self.registration.scope);
 const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const others=windows.filter(w=>{
  if(w.id===source.id||w.frameType==='nested')return false;
  try{const u=new URL(w.url);return u.origin===scope.origin&&u.pathname.startsWith(scope.pathname)}catch{return false}
 });
 if(others.length)return {ok:false,reason:'別のNoggy Assist画面が開いています。そちらを閉じてから再度リロードしてください。'};
 const cache=await caches.open(CACHE);
 if(!(await Promise.all(ASSETS.map(a=>cache.match(url(a))))).every(Boolean))return {ok:false,reason:'更新ファイルが揃っていません。現在のバージョンを維持します。'};
 const pdfReady=(await Promise.all(PDF.map(a=>cache.match(a)))).every(Boolean);
 if(!pdfReady){for(const k of await caches.keys()){if(k===CACHE||!isAppCache(k))continue;const old=await caches.open(k);if((await Promise.all(PDF.map(a=>old.match(a)))).every(Boolean))return {ok:false,reason:'PDF閲覧用データの準備が完了していません。現在のバージョンを維持します。'}}}
 return {ok:true,version:CACHE_VERSION};
}
self.addEventListener('message',e=>{
 if(e.data?.type!=='NOGGY_APPLY_UPDATE'||!e.ports[0])return;
 e.waitUntil((async()=>{
  try{const result=await allowRequestedUpdate(e.source);if(!result.ok){e.ports[0].postMessage(result);return}
   await self.skipWaiting();e.ports[0].postMessage(result);
  }catch(err){e.ports[0].postMessage({ok:false,reason:'更新を適用できませんでした。'});}
 })());
});
