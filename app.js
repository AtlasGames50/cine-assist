;(async function(){
'use strict';const $=id=>document.getElementById(id),clone=x=>JSON.parse(JSON.stringify(x)),KEY='cine-assist-project-v1';const fresh=()=>({tab:0,data:{},keep:{},presets:{},records:[],project:'',date:'',stamps:[],undo:[],redo:[],diagram:{grid:true,scene:'屋内',zoom:100,angle:0},files:[],tabs:[],active:'',sub:'',floating:[35,48,62,48],annotations:{}});
// Project JSON shares the existing durable media database under a reserved non-Blob key.
// No database schema upgrade is required; attachment IDs remain untouched.
const projectStateID='__noggy_project_state_v2__';
const dbp=new Promise((resolve,reject)=>{const r=indexedDB.open('cine-assist-media',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('media'))r.result.createObjectStore('media')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('保存データベースを開けません。別のタブを閉じてください。'))});
async function mediaOp(mode,fn){const db=await dbp;return new Promise((resolve,reject)=>{try{const t=db.transaction('media',mode),r=fn(t.objectStore('media'));t.oncomplete=()=>resolve(r?.result);t.onerror=()=>reject(t.error||Error('保存トランザクション失敗'));t.onabort=()=>reject(t.error||Error('保存中断'))}catch(e){reject(e)}})}
function validateProjectJSON(raw){const p=JSON.parse(raw);if(!p||typeof p!=='object'||!Array.isArray(p.records)||!p.data||typeof p.data!=='object')throw Error('保存データの形式が不正です。');return p}
function removeLegacyProject(expected){try{if(localStorage.getItem(KEY)===expected)localStorage.removeItem(KEY)}catch(e){console.warn('Legacy project retained',e)}}
let legacyProjectJSON=null;try{legacyProjectJSON=localStorage.getItem(KEY)}catch(e){console.warn('Legacy project unavailable',e)}
let initialProjectJSON=await mediaOp('readonly',s=>s.get(projectStateID));
let state=fresh();
if(initialProjectJSON!==undefined&&initialProjectJSON!==null){if(typeof initialProjectJSON!=='string')throw Error('保存データを読み込めません。');state={...state,...validateProjectJSON(initialProjectJSON)}}
else if(legacyProjectJSON!==null){state={...state,...validateProjectJSON(legacyProjectJSON)};initialProjectJSON=null}
else initialProjectJSON=null;
function migrateStampSizes(project){
 if(project.stampSizeDefaults65===true)return false;
 for(const sheet of [project,...(Array.isArray(project.diagramArchive)?project.diagramArchive:[])]){
  if(!sheet||!Array.isArray(sheet.stamps))continue;
  const change=sheet.stamps.some(i=>i&&i.n!=='フリーハンド'&&i.size!==65);
  if(change){const previous=clone(sheet.stamps);sheet.undo=Array.isArray(sheet.undo)?sheet.undo:[];sheet.undo.push(previous);if(sheet.undo.length>100)sheet.undo.shift();sheet.redo=[]}
  for(const i of sheet.stamps)if(i&&i.n!=='フリーハンド'){i.size=65;if(i.label==null)i.label=''}
 }
 project.stampSizeDefaults65=true;return true
}
// Normalize camera format labels only; do not alter free-text notes or other user content.
function ogFormatLabel(v){return typeof v==='string'?v.replace(/\bopen\s+gate\b/gi,'OG'):v}
function migrateOGFormats(project){
 const normalizeData=d=>{if(!d||typeof d!=='object')return;for(const k of ['Sensor','センサーサイズ'])if(Object.hasOwn(d,k))d[k]=ogFormatLabel(d[k])};
 const normalizeList=a=>Array.isArray(a)?[...new Set(a.map(ogFormatLabel))]:a;
 normalizeData(project.data);normalizeData(project.reedit?.original?.data);
 for(const record of project.records||[]){normalizeData(record.data);normalizeData(record.editData)}
 for(const [k,v] of Object.entries(project.presets||{})){
  if(k==='Sensor'||k==='センサーサイズ'||k.endsWith(':Sensor')||k.endsWith(':センサーサイズ'))project.presets[k]=normalizeList(v);
  if(k==='カメラ仕様'&&Array.isArray(v))for(const p of v){if(!p||typeof p!=='object')continue;for(const k of ['sensor','s'])if(Array.isArray(p[k]))p[k]=normalizeList(p[k]);for(const m of p.modes||[]){m.sensor=ogFormatLabel(m.sensor);m.resolutions=normalizeList(m.resolutions)}}
 }
}
migrateOGFormats(state);
migrateStampSizes(state);
const statusObserver=new MutationObserver(()=>{const el=$('status');el.dataset.error=String(/失敗|エラー|容量/.test(el.textContent))});statusObserver.observe($('status'),{childList:true,characterData:true,subtree:true});$('status').dataset.error=String(/失敗|エラー|容量/.test($('status').textContent));
let resetting=false,lastSavedJSON=initialProjectJSON,queuedProjectJSON=null,projectSaveTask=null,projectWriteError=null,transferBusy=false,cleanerBusy=false;
function projectSaveStatus(t){$('status').textContent=t}
function drainProjectWrites(){
 if(projectSaveTask)return projectSaveTask;
 projectSaveTask=(async()=>{
  while(queuedProjectJSON!==null){
   const json=queuedProjectJSON;queuedProjectJSON=null;
   if(json===lastSavedJSON)continue;
   try{
    try{await mediaOp('readwrite',s=>s.put(json,projectStateID))}
    catch(e){
     if(e?.name!=='QuotaExceededError')throw e;
     // Only discard reproducible page pixels; never remove project or media to retry a save.
     await clearStoredFileRasters().catch(err=>console.warn('Quota cache cleanup',err));
     await mediaOp('readwrite',s=>s.put(json,projectStateID));
    }
    lastSavedJSON=json;projectWriteError=null;
    // Remove the old quota-limited copy only after the IndexedDB transaction commits.
    if(legacyProjectJSON!==null){removeLegacyProject(legacyProjectJSON);legacyProjectJSON=null}
   }catch(e){
    projectWriteError=e;if(queuedProjectJSON===null)queuedProjectJSON=json;
    console.error('Project persistence',e);projectSaveStatus('保存失敗：'+(e?.name==='QuotaExceededError'?'端末の保存容量不足':'端末内保存に失敗しました'));return false;
   }
  }
  projectWriteError=null;projectSaveStatus('端末内保存済み');return true;
 })().finally(()=>{projectSaveTask=null});
 return projectSaveTask;
}
function save(){
 if(resetting)return false;
 try{
  state.dataManual=[...manualFields];const json=JSON.stringify(state);
  if(json===lastSavedJSON&&!projectSaveTask){queuedProjectJSON=null;projectWriteError=null;if(legacyProjectJSON!==null){removeLegacyProject(legacyProjectJSON);legacyProjectJSON=null}projectSaveStatus('端末内保存済み');return true}
  queuedProjectJSON=json;projectSaveStatus('端末内保存中…');drainProjectWrites();return true;
 }catch(e){projectWriteError=e;console.error('Project serialization',e);projectSaveStatus('保存失敗：データを確認してください');return false}
}
async function saveCommitted(){if(!save())return false;while(projectSaveTask){if(!await projectSaveTask)return false}return !projectWriteError&&queuedProjectJSON===null}
async function waitProjectWrites(){while(projectSaveTask)await projectSaveTask}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const uid=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random();const sections=['factor','data','list','diagram','files'];const labels=['ファクター','データ','リスト','マップ','ノート'];const icons=['<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8v4H8z M8 14h2m4 0h2m-8 4h2m4 0h2"/>','<rect x="5" y="5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M8 11h8m-8 4h8m-8 4h5"/>','<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>','<path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17"/>','<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M3 7h4M3 12h4M3 17h4M10 8h6m-6 4h6m-6 4h4"/>'];function tab(i){if(state.tab===3&&i!==3){stopDiagramCallouts();diagramRulerObserver?.disconnect()}if(state.tab===2&&i!==2)flushCustomView();if(state.tab===4&&i!==4)suspendFileWorkspace();if(state.tab===1&&i!==1)releaseDataPhotoPreviews();if(state.tab===2&&i!==2)releaseListPreviews();state.tab=i;sections.forEach((s,j)=>$(s).hidden=i!==j);$('nav').innerHTML=labels.map((n,j)=>`<button class="${i===j?'active':''}" data-tab="${j}" aria-current="${i===j?'page':'false'}"><svg viewBox="0 0 24 24">${icons[j]}</svg>${n}</button>`).join('');$('nav').querySelectorAll('button').forEach(b=>b.onclick=()=>tab(+b.dataset.tab));if(i===1){if($('dProjectName'))$('dProjectName').value=editProjectName();if($('dShootDate'))$('dShootDate').value=editShootDate();}if(i===1&&dataPhotosReleased)renderDataPhotos();if(i===1)requestAnimationFrame(()=>{if($('data')._fitNumbers)$('data')._fitNumbers();$('data')._sideResize?.()});if(i===2)renderList();if(i===3)renderDiagram();if(i===4)showFileWorkspace();save()}const fields=[['撮影情報',['Cut#','Take','Reel','バミリNo.']],['カメラ',['カメラ名','センサーサイズ','Recフォーマット','Sensor Overdrive']],['露出',['FPS','感度 ISO/EI','Base ISO','シャッター方式','シャッター','色温度 K','Tint','絞り T/F','ND','コンバーター','フィルター 1','フィルター 2','フィルター 3']],['レンズ・位置',['レンズ名','レンズ種別','mm数/Z値','mm数','END mm数/Z値','Kh cm','END Kh cm','Lh cm','END Lh cm','Tilt °','END Tilt °','Roll °','END Roll °','距離単位','距離','END 距離']]];const lights=['キー','ベース','抑え','反射','フロント','バック','サイド（右）','サイド（左）','トップ','フット'];const presetFields=['カメラ名','レンズ名','フィルター'];const ratios=['1/128','1/96','1/80','1/64','1/48','1/40','1/32','1/24','1/20','1/16','1/12','1/10','1/8','1/6','1/5','1/4','1/3','1/2.5','1/2','1/1.5','1/1.25','N','1.25','1.5','2','2.5','3','4','5','6','8','10','12','16','20','24','32','40','48','64','80','96','128'];const options={'FPS':['23.976','23.98','24','25','29.97','30','47.952','50','59.94','60','100','119.88','120'],'感度 ISO/EI':['100','200','400','500','640','800','1000','1250','1600','3200','6400'],'シャッター方式':['Angle','Speed'],'シャッター':['180','172.8','144','90','45','360'],'絞り T/F':Array.from({length:28},(_,i)=>(2**(i/6)).toFixed(2).replace(/\.?0+$/,'')),'ND':Array.from({length:10},(_,i)=>(i*.3).toFixed(1)),'レンズ種別':['単玉','Zoom'],'mm数/Z値':['mm数','Z値'],'距離単位':['Feet','cm']};function field(n){let v=state.data[n]??'',opts=[...(options[n]||[]),...(state.presets[n]||[])];return `<label class="field"><span><input type="checkbox" data-keep="${esc(n)}" ${state.keep[n]?'checked':''}> ${esc(n)}</span><input data-field="${esc(n)}" ${opts.length?`list="dl${encodeURIComponent(n)}"`:''} value="${esc(v)}" placeholder="" ${['High','Low'].includes(n)?'readonly':''}>${opts.length?`<datalist id="dl${encodeURIComponent(n)}">${opts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`:''}</label>`}
let presetOpen=false,presetCategory='カメラ名',lensDraft=null,cameraDraft=null,ratioOpen='',manualFields=new Set(state.dataManual||[]),manualEditing=new Set(),manualOriginal=new Map();
const converterCatalog=[["Speed Booster ULTRA 0.71×",1],["Speed Booster XL 0.64×",1.3333333333333333],["ワイコン Cavision 0.7×（前玉）",0],["テレモア 1.4×（後玉）",-1],["テレモア 2×（後玉）",-2],["テレコン 1.4×（後玉）",-1],["テレコン 1.7×（後玉）",-1.5],["テレコン 2×（後玉）",-2],["IB/E PLx1.4 Extender",-1],["IB/E PLx2 Extender",-2],["Century 1.6× テレコン（前玉）",0],["Angénieux Optimo Extender 1.4×",-1],["Angénieux Optimo Extender 2×",-2],["IB/E HDx1.4 B4 Converter",-1],["IB/E HDx2 MII B4 Converter",-2.2]];
const converterThirdLabel=stops=>{const n=Math.floor(Math.abs(stops)*3+0.5+1e-10),whole=Math.floor(n/3),fraction=['','⅓','⅔'][n%3],approx=Math.abs(n/3-Math.abs(stops))>1e-8;return (approx?'約':'')+(stops>0?'+':stops<0?'−':'')+((whole?String(whole):'')+fraction||'0')+'段'};
const converterLabel=([name,stops])=>name+'（'+converterThirdLabel(stops)+'）';
const dataOptions={
'FPS':['23.976','23.98','24','25','29.97','30','47.952','48','50','59.94','60','72','75','90','96','100','119.88','120','150','180','200','240'],
'感度 ISO/EI':['50','64','80','100','125','160','200','250','320','400','500','640','800','1000','1250','1600','2000','2500','3200','4000','5000','6400','8000','10000','12800','16000','20000','25600'],
'絞り T/F':['1','1.1','1.2','1.4','1.6','1.8','2','2.2','2.5','2.8','3.2','3.5','4','4.5','5','5.6','6.3','7.1','8','9','10','11','13','14','16','18','20','22'],
'色温度 K':["3200","3400","3600","3800","4000","4200","4300","4400","4500","4600","4800","5000","5200","5400","5500","5600","5800","6000"],
'ND':Array.from({length:9},(_,i)=>((i+1)*.3).toFixed(1))};
const angleOptions=['360','270','216','180','172.8','144','120','90','72','60','45','30','22.5','15','11.25'];
const speedOptions=['24','25','30','32','40','48','50','60','64','80','96','100','120','125','160','200','240','250','320','400','480','500','640','800','1000','2000','4000','8000'].map(x=>'1/'+x);
const cameraProfiles={"Alexa35":{"s":["4.6K 3:2 OG","4.6K 16:9","4K 16:9","4K 2:1","3.8K 16:9","2K S16"],"r":["ARRIRAW","ProRes 4444 XQ","ProRes 4444","ProRes 422 HQ"],"b":["800"],"h":9.3,"l":7.7},"Alexa Mini":{"s":["3.4K OG","2.8K 4:3","2.8K 16:9","3.2K 16:9"],"r":["ARRIRAW","ProRes 4444 XQ","ProRes 4444","ProRes 422 HQ","ProRes 422","ProRes 422 LT"],"b":["800"],"h":7.4,"l":6.6},"Alexa Mini LF":{"b":["800"]},"Alexa LF":{"b":["800"]},"Alexa35 Xtreme":{"b":["800"],"h":9.3,"l":7.7},"AMIRA":{"b":["800"],"h":7.4,"l":6.6},"Alexa 265":{},"V-RAPTOR 8K":{},"KOMODO-X 6K":{},"KOMODO 6K":{},"GEMINI 5K":{},"Venice 2 6K":{"s":["6K 3:2","6K 17:9","6K 1.85:1","6K 2.39:1","4K 4:3","4K 6:5","4K 17:9"],"r":["X-OCN XT","X-OCN ST","X-OCN LT","ProRes 4444","ProRes 422 HQ"],"b":["500","2500"],"h":6,"l":9,"eiRanges":{"500":[125,2000],"2500":[640,10000]}},"Venice 2 8K":{"s":["8.6K 3:2","8.2K 17:9","8.2K 2.39:1","5.8K 6:5","5.8K 4:3"],"r":["X-OCN XT","X-OCN ST","X-OCN LT","ProRes 4444","ProRes 422 HQ"],"b":["800","3200"],"t":16,"h":6,"l":10,"eiRanges":{"800":[200,3200],"3200":[800,12800]}},"Venice":{"b":["500","2500"]},"BURANO":{"b":["800","3200"],"h":6,"l":10,"eiRanges":{"800":[160,3200],"3200":[800,12800]}},"FX6":{"b":["800","12800"]},"FX3":{"s":["Full Frame 4K","Full Frame HD"],"r":["XAVC S-I 4K","XAVC S 4K","XAVC HS 4K","XAVC S HD","XAVC S-I HD"],"b":["800","12800"]},"FX5":{},"FX9":{"b":["800","4000"]},"GFX ETERNA 55":{},"DJI Ronin 4D-8K":{},"DJI Ronin 4D-6K":{},"ポケシネ6K":{},"ポケシネ4K":{},"URSA CINE12K LF":{},"URSA MINI PRO12K":{},"PYXIS12K":{},"PYXIS6K":{},"PHANTOM Flex 4K":{},"E2F8":{},"E2F6":{}};

const extremes=['最明部','最暗部'],allLights=[...lights,...extremes],stopFields=['Total Stop','High','Low','白飛びまで','黒潰れまで'];
const cameraLibraryKey='カメラ仕様',cameraSensorKey='Sensor';
const cameraNameKey=name=>String(name??'').trim().toLowerCase().replace(/\s+/g,'');
const cameraListValues=v=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string').map(x=>x.trim()).filter(Boolean))]:[];
// ARRI Formats and Resolutions Overview v6.3 (2026-07-15), p.2, ALEXA 35 Premium, SUP 6.1+.
const arriProResCodecs=['ProRes 4444 XQ','ProRes 4444','ProRes 422 HQ'];
const alexa35RecordingModes=[
 ['4.6K 3:2 OG',['4.6K (4608×3164)'],['4.6K (4608×3164)']],
 ['4.6K 16:9',['4.6K (4608×2592)'],['4K (4096×2304)']],
 ['4K 16:9',['4K (4096×2304)'],['4K (4096×2304)','UHD (3840×2160)','2K (2048×1152)','HD (1920×1080)']],
 ['4K 2:1',['4K (4096×2048)'],['4K (4096×2048)']],
 ['3.8K 16:9',['UHD (3840×2160)'],['UHD (3840×2160)']],
 ['3.3K 6:5',['3.3K (3328×2790)'],['3.3K (3328×2790)','3.8K 2.39:1 Ana 2x (3840×1608)']],
 ['3K 1:1',['3K (3072×3072)'],['3K (3072×3072)','3.8K 2:1 Ana 2x (3840×1920)']],
 ['2.7K 8:9',[],['UHD 16:9 Ana 2x (3840×2160)']],
 ['2K 16:9 S16',[],['2K (2048×1152)']]
].flatMap(([sensor,raw,prores])=>[...(raw.length?[{sensor,codecs:['ARRIRAW'],resolutions:raw}]:[]),...(prores.length?[{sensor,codecs:arriProResCodecs,resolutions:prores}]:[])]);

// Manufacturer recording-format tables, checked 2026-12-07.
// Only documented links are represented. An empty sensor/codec denotes an
// unclassified candidate, NOT confirmation that every combination is supported.
const fmtRes=(label,w,h)=>label+' ('+w+'×'+h+')';
const fmtRow=(sensor,codecs,resolutions)=>({sensor,codecs:Array.isArray(codecs)?codecs:[codecs],resolutions:Array.isArray(resolutions)?resolutions:[resolutions]});
const fmtNative=(codec,entries)=>entries.map(([sensor,w,h,label])=>fmtRow(sensor,codec,fmtRes(label||sensor,w,h)));
const fmtDCI=fmtRes('4K DCI',4096,2160),fmtUHD=fmtRes('UHD',3840,2160),fmt2K=fmtRes('2K',2048,1080),fmtHD=fmtRes('HD',1920,1080);
const fmtRED=['REDCODE RAW (R3D)'],fmtREDPro=['ProRes 4444 XQ','ProRes 4444','ProRes 422 HQ','ProRes 422','ProRes 422 LT'];
const fmtXOCN=['X-OCN XT','X-OCN ST','X-OCN LT'],fmtSonyPro=['ProRes 4444','ProRes 422 HQ'],fmtBRAW=['Blackmagic RAW'];
const fmtMiniPro=['ProRes 4444 XQ','ProRes 4444','ProRes 422 HQ','ProRes 422','ProRes 422 LT'];
const fmtRed17=[[8192,4320],[7168,3780],[6144,3240],[5120,2700],[4096,2160],[3072,1620],[2048,1080]].map(([w,h])=>[w/1024+'K 17:9',w,h]);
const fmtRed24=[[8192,3456],[7168,3024],[6144,2592],[5120,2160],[4096,1728],[3072,1296],[2048,864]].map(([w,h])=>[w/1024+'K 2.4:1',w,h]);
const fmtKomodo=fmtRed17.filter(x=>[6144,5120,4096,2048].includes(x[1]));
const fmtVenice6=[['6K 3:2',6048,4032],['6K 1.85:1',6054,3272],['6K 17:9',6054,3192],['6K 2.39:1',6048,2534],['5.7K 16:9',5674,3192],['4K 6:5',4096,3432],['4K 4:3',4096,3024],['4K 4:3 SV',4552,3360],['4K 17:9',4096,2160],['4K 17:9 SV',4552,2400],['4K 2.39:1',4096,1716],['3.8K 16:9',3840,2160],['3.8K 16:9 SV',4268,2400]];
const fmtVenice8=[['8.6K 3:2',8640,5760],['8.6K 17:9',8640,4556],['8.2K 2.39:1',8192,3432],['8.2K 17:9',8192,4320],['8.1K 16:9',8100,4556],['7.6K 16:9',7680,4320],['5.8K 4:3',5792,4276],['5.8K 6:5',5792,4854],['5.8K 17:9',5792,3056],['5.5K 2.39:1',5480,2296],['5.4K 16:9',5434,3056]];
const fmtVenicePro=(dci,uhd)=>[...dci.map(n=>fmtRow(n,fmtSonyPro,fmtDCI)),...uhd.map(n=>fmtRow(n,fmtSonyPro,fmtUHD))];
const fmtLF12=[['12K 3:2 OG',12288,8040],['12K 16:9',12288,6912],['12K 17:9',12288,6480],['12K 2.4:1',12288,5112],['12K 6:5',9648,8040],['9K S35 3:2',9408,6264],['9K S35 16:9',8688,4896],['9K S35 17:9',9312,4896],['9K S35 2.4:1',9312,3864],['9K S35 6:5',7680,6408],['8K 3:2 OG',8192,5360],['8K 16:9',8192,4608],['8K 17:9',8192,4320],['8K 2.4:1',8192,3408],['8K 6:5',6432,5360],['4K 3:2 OG',4096,2680],['4K 16:9',4096,2304],['4K 17:9',4096,2160],['4K 2.4:1',4096,1704],['4K 6:5',3216,2680]];
// RED official Sensor Format Specifications / All Formats / DSMC2 GEMINI Formats.
// V-RAPTOR 955-0199 v1.3 Rev B, KOMODO-X 955-0219 v2.1 Rev B,
// KOMODO 955-0196 v1.7 Rev B, GEMINI v7.4. 8K 4:3 1.8x omitted
// because its published pixel width and millimetre dimensions conflict.
// ProRes: ProRes Resolution / Project Format; only documented combinations.
const redVerifiedSensorFormats={"V-RAPTOR 8K":[["8K 17:9",8192,4320],["8K 2:1",8192,4096],["8K 2.4:1",8192,3456],["8K 16:9",7680,4320],["8K 1:1",4320,4320],["8K 4:3 2x",5760,4320],["8K 6:5 2x",5184,4320],["8K 1:1 2x",4320,4320],["8K 3:2 1.8x",6480,4320],["8K 3:2 1.6x",6480,4320],["8K 16:9 1.5x",7680,4320],["8K 17:9 1.3x",8192,4320],["8K 16:9 1.3x",7680,4320],["8K 17:9 1.25x",8192,4320],["7K 17:9",7168,3780],["7K 2:1",7168,3584],["7K 2.4:1",7168,3002],["7K 16:9",6720,3780],["7K 1:1",3780,3780],["7K 4:3 2x",5040,3780],["7K 6:5 2x",4536,3780],["7K 1:1 2x",3780,3780],["7K 3:2 1.8x",5670,3780],["7K 4:3 1.8x",5040,3780],["7K 3:2 1.6x",5670,3780],["6K 17:9",6144,3240],["6K 2:1",6144,3072],["6K 2.4:1",6144,2592],["6K 16:9",5760,3240],["6K 1:1",3240,3240],["6K 16:9 1.5x",5760,3240],["6K 17:9 1.3x",6144,3240],["6K 16:9 1.3x",5760,3240],["6K 17:9 1.25x",6144,3240],["5K 17:9",5120,2700],["5K 2:1",5120,2560],["5K 2.4:1",5120,2160],["5K 16:9",4800,2700],["5K 1:1",2700,2700],["4K 17:9",4096,2160],["4K 2:1",4096,2048],["4K 2.4:1",4096,1728],["4K 16:9",3840,2160],["4K 1:1",2160,2160],["3K 17:9",3072,1620],["3K 2:1",3072,1536],["3K 2.4:1",3072,1296],["3K 16:9",2880,1620],["3K 1:1",1620,1620],["2K 17:9",2048,1080],["2K 2:1",2048,1024],["2K 2.4:1",2048,864],["2K 16:9",1920,1080],["2K 1:1",1080,1080],["4K 8:1",4096,512]],"KOMODO-X 6K":[["6K 17:9",6144,3240],["6K 2:1",6144,3072],["6K 2.4:1",6144,2592],["6K 16:9",5760,3240],["6K 1:1",3240,3240],["6K 4:3 2x",4320,3240],["6K 6:5 2x",3888,3240],["6K 1:1 2x",3240,3240],["6K 3:2 1.8x",4860,3240],["6K 4:3 1.8x",4320,3240],["6K 3:2 1.6x",4860,3240],["6K 16:9 1.5x",5760,3240],["6K 17:9 1.3x",6144,3240],["6K 17:9 1.25x",6144,3240],["5K 17:9",5120,2700],["5K 16:9",4800,2700],["4K 17:9",4096,2160],["4K 16:9",3840,2160],["2K 17:9",2048,1080]],"KOMODO 6K":[["6K 17:9",6144,3240],["6K 2:1",6144,3072],["6K 2.4:1",6144,2574],["6K 16:9",5760,3240],["6K 4:3 2x",4320,3240],["6K 6:5 2x",3888,3240],["6K 3:2 1.8x",4860,3240],["6K 4:3 1.8x",4320,3240],["6K 3:2 1.6x",4860,3240],["6K 16:9 1.5x",5760,3240],["6K 17:9 1.3x",6144,3240],["6K 17:9 1.25x",6144,3240],["5K 17:9",5120,2700],["4K 17:9",4096,2160],["4K 16:9",3840,2160],["2K 17:9",2048,1080]],"GEMINI 5K":[["5K Full Height 1.7:1",5120,3000],["5K Full Height 6:5",3600,3000],["5K FF",5120,2700],["5K 2:1",5120,2560],["5K 2.4:1 (WS)",5120,2160],["5K 16:9 (HD)",4800,2700],["5K 4:1",5120,1280],["5K 8:1",5120,640],["4.5K FF",4608,2412],["4.5K 2:1",4608,2304],["4.5K 2.4:1 (WS)",4608,1944],["4.5K 16:9 (HD)",4224,2376],["4.5K 3:2",4320,2880],["4.5K 4:1",4608,1152],["4.5K 8:1",4608,576],["4K FF",4096,2160],["4K 2:1",4096,2048],["4K 2.4:1 (WS)",4096,1728],["4K 16:9 (HD)",3840,2160],["4K 3:2",3840,2560],["4K 4:3",3840,2880],["4K 6:5",2592,2160],["4K 4:1",4096,1024],["4K 8:1",4096,512],["3.5K FF",3584,1876],["3.5K 2:1",3584,1792],["3.5K 2.4:1 (WS)",3584,1512],["3.5K 16:9 (HD)",3456,1944],["3.5K 3:2",3360,2240],["3.5K 4:3",3360,2520],["3.5K 5:4",3360,2688],["3.5K 4:1",3584,896],["3.5K 8:1",3584,448],["3K FF",3072,1620],["3K 2:1",3072,1536],["3K 2.4:1 (WS)",3072,1296],["3K 16:9 (HD)",2880,1620],["3K 3:2",2880,1920],["3K 4:3",2880,2160],["3K 5:4",2880,2304],["3K 6:5",1944,1620],["3K 4:1",3072,768],["3K 8:1",3072,384],["2.5K FF",2560,1340],["2.5K 2:1",2560,1280],["2.5K 2.4:1 (WS)",2560,1080],["2.5K 16:9 (HD)",2304,1296],["2.5K 3:2",2400,1600],["2.5K 4:3",2400,1800],["2.5K 5:4",2400,1920],["2.5K 4:1",2560,640],["2.5K 8:1",2560,320],["2K FF",2048,1080],["2K 2:1",2048,1024],["2K 2.4:1 (WS)",2048,864],["2K 16:9 (HD)",1920,1080],["2K 3:2",1920,1280],["2K 4:3",1920,1440],["2K 5:4",1920,1536],["2K 6:5",1296,1080],["2K 4:1",2048,512],["2K 8:1",2048,256]]};
function redVerifiedModes(name){
 const result=[],gemini=name==='GEMINI 5K',komodo=name==='KOMODO 6K';
 const pro422=['ProRes 422 HQ','ProRes 422','ProRes 422 LT'],pro444=['ProRes 4444 XQ','ProRes 4444'];
 for(const [sensor,w,h] of redVerifiedSensorFormats[name]){
  result.push(fmtRow(sensor,fmtRED,fmtRes(sensor.split(' ')[0],w,h)));
  if(gemini){
   // Apple ProRes Information: 4K 422, 2K 422/4444; below 4K output scales to 2K.
   // Only full-format windows are linked here; other aspect ratio outputs remain manual.
   if(/ FF$/.test(sensor)){
    result.push(fmtRow(sensor,pro444,fmt2K));
    result.push(fmtRow(sensor,pro422,parseFloat(sensor)>=4?[fmtDCI,fmt2K]:[fmt2K]));
   }
  }else{
   // 4K ProRes requires >=4K 17:9. Guides allow scaled aspect ratios,
   // but unusual anamorphic windows are not asserted without a specific test.
   const res=/ 17:9$/.test(sensor)?(w>=4096?[fmtDCI,fmtUHD,fmt2K,fmtHD]:[fmt2K,fmtHD]):/ 16:9$/.test(sensor)?(w>=3840?[fmtUHD,fmtHD]:[fmtHD]):[];
   if(res.length)result.push(fmtRow(sensor,komodo?['ProRes 422 HQ','ProRes 422']:[...pro444,...pro422],res));
  }
 }
 return result
}
const officialCameraFormats={
 'Alexa35':alexa35RecordingModes,
 // ARRI AFRO v6.3, pp. 2–4; Premium. Codec/licence/FPS variants are not exhaustive.
 'Alexa35 Xtreme':[
 ...fmtNative(['ARRIRAW','ARRICORE','ProRes 4444 XQ','ProRes 4444','ProRes 422 HQ'],[['4.6K 3:2 OG',4608,3164,'4.6K'],['4.6K 16:9',4608,2592,'4.6K'],['4K 16:9',4096,2304,'4K'],['3.8K 16:9',3840,2160,'UHD'],['3.8K 2.39:1',3840,1608,'3.8K'],['3.3K 6:5',3328,2790,'3.3K'],['2K 16:9 S16',2048,1152,'2K'],['HD 16:9 S16',1920,1080,'HD']]),
 fmtRow('4K 16:9',arriProResCodecs,[fmtUHD,fmtRes('2K',2048,1152),fmtHD]),fmtRow('3.3K 6:5',arriProResCodecs,fmtRes('3.8K 2.39:1 Ana 2x',3840,1608))],
 // ARRI technical data: active image area, file image content, and recording frame rates.
 'Alexa Mini':[
 ...fmtNative(['ARRIRAW'],[['3.4K OG',3424,2202,'3.4K'],['2.8K 16:9',2880,1620,'2.8K']]),
 fmtRow('3.2K 16:9',fmtMiniPro,[fmtRes('3.2K',3200,1800),fmtUHD]),
 fmtRow('2.8K 16:9',fmtMiniPro,fmtHD),fmtRow('2K 16:9 (2868×1612)',fmtMiniPro,fmtRes('2K',2048,1152)),
 fmtRow('2.8K 4:3',fmtMiniPro,fmtRes('2.8K',2880,2160)),
 fmtRow('2.39:1 2K Ana.',fmtMiniPro,fmtRes('2K Ana.',2048,858)),
 fmtRow('HD Ana.',fmtMiniPro,fmtHD),fmtRow('S16 16:9',fmtMiniPro,fmtHD)],
 // ALEXA Mini LF Recording Formats Sheet, 2023-01-24, p.2. Pixel counts are image content, not padded file containers.
 'Alexa Mini LF':[
 ...fmtNative(['ARRIRAW'],[['4.5K LF 3:2 OG',4448,3096,'4.5K'],['4.5K LF 2.39:1',4448,1856,'4.5K'],['3.8K LF 16:9',3840,2160,'UHD'],['2.8K LF 1:1',2880,2880,'2.8K'],['3.4K S35 3:2',3424,2202,'3.4K']]),
 fmtRow('4.5K LF 3:2 OG',arriProResCodecs,fmtRes('4.5K',4448,3096)),
 fmtRow('4.5K LF 2.39:1',arriProResCodecs,fmtRes('4.5K',4448,1856)),
 fmtRow('4.3K LF 16:9',arriProResCodecs,[fmtUHD,fmtHD]),
 fmtRow('3.8K LF 16:9',arriProResCodecs,[fmtUHD,fmtRes('2K',2048,1152),fmtHD]),
 fmtRow('2.8K LF 1:1',arriProResCodecs,fmtRes('2.8K',2880,2880)),
 fmtRow('3.2K S35 16:9',arriProResCodecs,fmtRes('3.2K',3200,1800)),
 fmtRow('2.8K S35 4:3',arriProResCodecs,fmtRes('2.8K',2880,2160)),
 fmtRow('2.8K S35 16:9',arriProResCodecs,fmtHD)],
 'Alexa LF':[
 ...fmtNative(['ARRIRAW'],[['LF OG',4448,3096,'4.5K'],['LF 2.39:1',4448,1856,'4.5K'],['LF 16:9',3840,2160,'UHD']]),
 fmtRow('LF OG',[...arriProResCodecs,'ProRes 422'],fmtRes('4.5K',4448,3096)),
 fmtRow('LF 2.39:1',[...arriProResCodecs,'ProRes 422'],fmtRes('4.5K',4448,1856)),
 fmtRow('LF 16:9',[...arriProResCodecs,'ProRes 422'],[fmtUHD,fmtRes('2K',2048,1152),fmtHD])],
 'AMIRA':[fmtRow('2.8K 16:9',['ARRIRAW'],fmtRes('2.8K',2880,1620)),fmtRow('3.2K 16:9',['ProRes'],[fmtRes('3.2K',3200,1800),fmtUHD]),fmtRow('2.8K 16:9',['ProRes'],[fmtRes('2K',2048,1152),fmtHD]),fmtRow('S16 16:9',['ProRes'],fmtHD),fmtRow('', ['MPEG-2 HD'],fmtHD)],
 'Alexa 265':fmtNative(['ARRIRAW'],[['6.5K OG',6560,3100,'6.5K'],['5.1K',5120,3100],['4.5K',4448,3096]]),
 // RED official tech specs / operation guides: R3D sensor windows; ProRes output rules.
 'V-RAPTOR 8K':redVerifiedModes('V-RAPTOR 8K'),
 'KOMODO-X 6K':redVerifiedModes('KOMODO-X 6K'),
 'KOMODO 6K':redVerifiedModes('KOMODO 6K'),
 'GEMINI 5K':redVerifiedModes('GEMINI 5K'),
 // Sony operation manuals: Imager Mode / Recording Format tables.
 'Venice 2 6K':[...fmtNative(fmtXOCN,fmtVenice6),...fmtVenicePro(['6K 17:9','6K 2.39:1','4K 6:5','4K 17:9','4K 17:9 SV','4K 2.39:1'],['5.7K 16:9','3.8K 16:9','3.8K 16:9 SV'])],
 'Venice 2 8K':[...fmtNative(fmtXOCN,fmtVenice8),...fmtVenicePro(['8.2K 17:9','5.8K 6:5','5.8K 17:9'],['7.6K 16:9','5.4K 16:9'])],
 'Venice':[...fmtNative(fmtXOCN.map(c=>c+' (AXS-R7)'),fmtVenice6.filter(x=>!x[0].includes('SV'))),fmtRow('4K 17:9',['RAW SQ (AXS-R7)'],fmtDCI),fmtRow('3.8K 16:9',['RAW SQ (AXS-R7)'],fmtUHD),fmtRow('',['ProRes 4444','ProRes 422 HQ','ProRes 422','ProRes 422 Proxy'],fmtHD),fmtRow('',['XAVC'],[fmtDCI,fmtUHD]),fmtRow('',['MPEG HD422'],fmtHD)],
 'BURANO':[
 ...fmtNative(['X-OCN LT'],[['FF 8.6K 16:9',8632,4856],['FF 8.6K 17:9',8632,4552],['FFc 6K 16:9',6052,3404],['FFc 6K 17:9',6052,3192],['FFc 3.8K 16:9',3840,2160],['S35 5.8K 16:9',5760,3240],['S35 5.8K 17:9',5760,3036],['S35c 4K 17:9',4096,2160],['S35 4.3K 4:3',4256,3192]]),
 fmtRow('FF 8.6K 16:9',['XAVC H-I XQ','XAVC H-I SQ','XAVC H-L'],fmtRes('8K UHD',7680,4320)),fmtRow('FF 8.6K 17:9',['XAVC H-I XQ','XAVC H-I SQ','XAVC H-L'],fmtRes('8K DCI',8192,4320)),
 ...[['FFc 3.8K 16:9',[fmtUHD]],['FFc 6K 16:9',[fmtUHD,fmtHD]],['FFc 6K 17:9',[fmtDCI]],['S35 5.8K 16:9',[fmtUHD,fmtHD]],['S35 5.8K 17:9',[fmtDCI]],['S35c 4K 17:9',[fmtDCI]],['S35 1.9K 16:9',[fmtHD]]].map(([n,v])=>fmtRow(n,['XAVC'],v))],
 'FX3':[fmtRow('Full Frame 16:9',['XAVC HS 4K','XAVC S 4K','XAVC S-I 4K'],fmtUHD),fmtRow('Full Frame 17:9',['XAVC S-I DCI 4K'],fmtDCI),fmtRow('Full Frame 16:9',['XAVC S HD','XAVC S-I HD'],fmtHD)],
 'FX6':[fmtRow('Full Frame',['XAVC-I'],[fmtDCI,fmtUHD,fmtHD]),fmtRow('Full Frame',['XAVC-L'],[fmtUHD,fmtHD])],
 'FX9':[['FF 6K',[fmtDCI,fmtUHD,fmtHD],[fmtUHD,fmtHD]],['FFcrop 5K',[fmtDCI,fmtUHD,fmtHD],[fmtUHD,fmtHD]],['S35 4K',[fmtDCI,fmtUHD,fmtHD],[fmtUHD,fmtHD]],['FF 2K',[fmtHD],[fmtHD]],['S35 2K',[fmtHD],[fmtHD]],['S16 2K',[fmtHD],[fmtHD]]].flatMap(([n,i,l])=>[fmtRow(n,['XAVC-I'],i),fmtRow(n,['XAVC-L'],l)]),
 // Sony ILME-FX5 help guide, Configuring Basic Operation > Imager mode and recording formats.
 'FX5':[
 fmtRow('FF 5K 16:9',['XAVC HS-L 422','XAVC HS-L 420'],fmtUHD),
 fmtRow('FF 5K 16:9',['XAVC S-L 422','XAVC S-L 420','XAVC S-I'],[fmtUHD,fmtHD]),
 fmtRow('FFc 4.5K 16:9',['XAVC HS-L 422','XAVC HS-L 420','XAVC S-L 422','XAVC S-L 420','XAVC S-I'],fmtUHD),
 fmtRow('FF 5K 17:9',['XAVC S-I'],fmtDCI),fmtRow('FFc 4.5K 17:9',['XAVC S-I'],fmtDCI),
 fmtRow('S35 3.2K 16:9',['XAVC S-L 422','XAVC S-L 420','XAVC S-I'],fmtHD),
 ...['FF 5K 3:2','FF 5K 17:9','FF 5K 16:9','FFc 3.8K 16:9'].map(n=>fmtRow(n,['X-OCN LT','X-OCN C1','X-OCN C2'],[])),
 ...['FFc 4.5K 17:9','FFc 4.5K 16:9'].map(n=>fmtRow(n,['HDMI RAW (external)'],[]))],
 // FUJIFILM official recording-format table; only confirmed mode links.
 'GFX ETERNA 55':[...fmtNative([],[['GF 4K OG',3840,2880],['GF DCI 4K',4096,2160],['Premista DCI 4K',4096,2160],['35mm DCI 4K',4096,2160],['S35 DCI 4K',4096,2160]]),fmtRow('GF 4K 16:9',['ProRes 422 HQ'],fmtUHD),fmtRow('',['H.265 4:2:2 Long GOP','H.265 4:2:2 All-Intra'],[fmtRes('8K DCI',8192,4320),fmtRes('8K UHD',7680,4320),fmtRes('8K 2.76:1',8192,2968),fmtRes('6.3K 16:9',6382,3590),fmtRes('5.8K 2.39:1',5824,2436),fmtRes('5.4K 17:9',5440,2868),fmtRes('4.8K 3:2',4776,3184),fmtRes('4.8K 16:9',4776,2688),fmtRes('4.6K 1.38:1',4664,3380),fmtRes('4K 1.195:1',4040,3380),fmtDCI,fmtUHD]),fmtRow('',['ProRes 422','ProRes 422 LT'],[])],
 // DJI Ronin 4D official specs / FAQ: verified RAW dimensions.
 'DJI Ronin 4D-8K':[fmtRow('Full Frame 8K 17:9',['Apple ProRes RAW'],fmtRes('8K',8192,4320)),fmtRow('',['ProRes 422 HQ','H.264'],[])],
 'DJI Ronin 4D-6K':[fmtRow('Full Frame 6K 17:9',['Apple ProRes RAW'],fmtRes('6K',6008,3168)),fmtRow('',['ProRes 4444 XQ','ProRes 422 HQ','ProRes 422 LT','H.264'],[])],
 // Blackmagic official technical specifications / shooting resolutions.
 'ポケシネ6K':[...fmtNative(fmtBRAW,[['6K 16:9',6144,3456],['6K 2.4:1',6144,2560],['5.7K 17:9',5744,3024],['4K DCI',4096,2160],['3.7K 6:5',3728,3104],['2.8K 17:9',2868,1512]]),fmtRow('',['ProRes'],[fmtDCI,fmtUHD,fmtHD])],
 'ポケシネ4K':[...fmtNative(fmtBRAW,[['4K DCI',4096,2160],['4K UHD',3840,2160],['2.8K 4:3',2880,2160],['2.6K 16:9',2688,1512]]),fmtRow('4K UHD',['ProRes'],fmtUHD),fmtRow('',['ProRes'],[fmtDCI,fmtHD])],
 'URSA CINE12K LF':fmtNative(fmtBRAW,fmtLF12),
 'PYXIS12K':fmtNative(fmtBRAW,fmtLF12),
 'URSA MINI PRO12K':fmtNative(fmtBRAW,[['12K DCI',12288,6480],['12K 16:9',11520,6480],['12K 2.4:1',12288,5112],['12K 6:5 Anamorphic',7680,6408],['8K DCI',8192,4320],['8K 16:9',7680,4320],['8K 2.4:1',8192,3408],['8K 6:5 Anamorphic',5120,4272],['6K S16',6144,3240],['4K DCI',4096,2160],['4K S16',4096,2160],['4K UHD',3840,2160],['4K 2.4:1',4096,1704],['4K 6:5 Anamorphic',2560,2136]]),
 'PYXIS6K':fmtNative(fmtBRAW,[['6K 3:2 OG',6048,4032],['6K 6:5',4832,4032],['6K 16:9',6048,3408],['6K 17:9',6048,3200],['6K 2.4:1',6048,2520],['4K 4:3',4096,3072],['4K 16:9',4096,2304],['4K 17:9',4096,2160],['S16 16:9',2112,1184],['HD',1920,1080]]),
 // Phantom Flex4K manual: native RAW and verified scaled ProRes output.
 'PHANTOM Flex 4K':[...fmtNative(['Cine RAW'],[['4K 16:9',4096,2304],['4K DCI',4096,2160],['4K 1.85:1',4096,2216],['4K 2.39:1',4096,1712],['Anamorphic',2752,2304],['2K 4:3',2048,1536],['2K 16:9',2048,1152],['2K DCI',2048,1080]]),fmtRow('4K 16:9',['ProRes 422 HQ'],[fmtRes('4K',4096,2304),fmtRes('2K',2048,1152)])],
 // Z CAM official E2-F8 specs / E2-F6 manual: H.265 verified; other profiles not linked.
 'E2F8':[...fmtNative(['H.265'],[['8K 2.4:1',8192,3456],['8K UHD',7680,4320],['6K DCI',6144,3240],['6K UHD',5760,3240],['4K UHD',3840,2160],['S16 16:9',3392,1908]]),fmtRow('',['H.264','ProRes','ZRAW'],[])],
 'E2F6':[...fmtNative(['H.265'],[['6K OG',6064,4040],['6K DCI',6144,3240],['6K UHD',5760,3240],['4K UHD',3840,2160]]),fmtRow('',['H.264','ProRes','ZRAW'],[])]
};

 // Manufacturer-specific codec variants. Keep quality within the existing Codec field.
const codecQualityVariants={
 'V-RAPTOR 8K':{'REDCODE RAW (R3D)':['HQ','MQ','LQ','ELQ'].map(q=>'REDCODE RAW '+q)},
 'KOMODO-X 6K':{'REDCODE RAW (R3D)':['HQ','MQ','LQ','ELQ'].map(q=>'REDCODE RAW '+q)},
 'KOMODO 6K':{'REDCODE RAW (R3D)':['HQ','MQ','LQ'].map(q=>'REDCODE RAW '+q)},
 'GEMINI 5K':{'REDCODE RAW (R3D)':Array.from({length:21},(_,i)=>'REDCODE RAW '+(i+2)+':1')},
 'AMIRA':{'ProRes':['ProRes 4444 XQ','ProRes 4444','ProRes 422 HQ','ProRes 422','ProRes 422 LT']},
 'ポケシネ6K':{'ProRes':['ProRes 422 HQ','ProRes 422','ProRes 422 LT','ProRes 422 Proxy']},
 'ポケシネ4K':{'ProRes':['ProRes 422 HQ','ProRes 422','ProRes 422 LT','ProRes 422 Proxy']},
 'BURANO':{'XAVC H-I XQ':['XAVC H-I HQ'],'XAVC':['XAVC-I','XAVC-L']},
 'GFX ETERNA 55':{'H.265 4:2:2 Long GOP':[720,360,200,100,50].map(v=>'H.265 4:2:2 Long GOP '+v+'Mbps'),'H.265 4:2:2 All-Intra':[720,360].map(v=>'H.265 4:2:2 All-Intra '+v+'Mbps')},
 'DJI Ronin 4D-8K':{'Apple ProRes RAW':['Apple ProRes RAW HQ','Apple ProRes RAW']},
 'DJI Ronin 4D-6K':{'Apple ProRes RAW':['Apple ProRes RAW HQ']}
};
for(const [n,ratios] of Object.entries({
 'ポケシネ6K':['3:1','5:1','8:1','12:1'],'ポケシネ4K':['3:1','5:1','8:1','12:1'],
 'PYXIS6K':['3:1','5:1','8:1','12:1'],'PYXIS12K':['3:1','8:1','12:1','18:1'],
 'URSA CINE12K LF':['3:1','8:1','12:1','18:1'],'URSA MINI PRO12K':['5:1','8:1','12:1','18:1']
})){
 codecQualityVariants[n]={...codecQualityVariants[n],'Blackmagic RAW':[...ratios,'Q0','Q1','Q3','Q5'].map(q=>'Blackmagic RAW '+q)};
}
for(const [name,variants] of Object.entries(codecQualityVariants)){
 if(!officialCameraFormats[name])continue;
 officialCameraFormats[name]=officialCameraFormats[name].map(row=>({...row,codecs:cameraListValues(row.codecs.flatMap(codec=>variants[codec]||[codec]))}));
}
const isR3dCodec=c=>/^REDCODE RAW(?: \(R3D\)| (?:HQ|MQ|LQ|ELQ|\d+:1))$/.test(c||'');
const isBrawCodec=c=>/^Blackmagic RAW(?: (?:\d+:1|Q[0135]))?$/.test(c||'');
// RED technical specifications: documented quality checkpoints, not interpolated maxima.
function redQualityCeiling(n,s,c,cap){
 if(n!=='V-RAPTOR 8K'||cap===null)return cap;
 const q=c.split(' ').at(-1);
 if(s==='8K 17:9'&&['HQ','MQ'].includes(q))return Math.min(cap,60);
 if(s==='6K 17:9'&&q==='HQ')return Math.min(cap,96);
 return cap;
}
// DJI FAQ lists the exact sensor-frame-rate-dependent RAW quality changes.
// Only existing, confirmed 8K / 6K native rows are asserted here.
function djiRawRates(n,s,c){
 if(n==='DJI Ronin 4D-8K'&&s==='Full Frame 8K 17:9'){
  if(c==='Apple ProRes RAW HQ')return [23.976,24,25];
  if(c==='Apple ProRes RAW')return [29.97,30,48,50,59.94,60,72,75];
 }
 if(n==='DJI Ronin 4D-6K'&&s==='Full Frame 6K 17:9'&&c==='Apple ProRes RAW HQ')return [23.976,24,25,29.97,30,48,50,59.94,60];
 return null;
}
function cameraPresetKey(k,name=String(state.data['カメラ名']||'')){return [cameraSensorKey,'センサーサイズ','Recフォーマット'].includes(k)?name+':'+k:k}
function cameraLibraryEdits(){return (Array.isArray(state.presets[cameraLibraryKey])?state.presets[cameraLibraryKey]:[]).filter(v=>v&&typeof v.id==='string'&&typeof v.name==='string'&&v.name.trim()&&Array.isArray(v.sensor)&&Array.isArray(v.s)&&Array.isArray(v.r))}
function cameraLibrary(){
 const overrides=new Map(cameraLibraryEdits().map(x=>[x.id,x])),baseNames=Object.keys(cameraProfiles),legacy=cameraListValues(state.presets['カメラ名']).filter(n=>!baseNames.some(b=>cameraNameKey(b)===cameraNameKey(n)));
 const merge=(n,k,v)=>cameraListValues([...(v||[]),...cameraListValues(state.presets[cameraPresetKey(k,n)])]);
 const rows=[...baseNames,...legacy].map(n=>{const base=Object.hasOwn(cameraProfiles,n)?cameraProfiles[n]:{},id='base:'+n,edit=overrides.get(id);overrides.delete(id);const official=Object.hasOwn(officialCameraFormats,n)?officialCameraFormats[n]:null;const extra=cameraListValues(state.presets[cameraPresetKey('センサーサイズ',n)]);return {...base,id,name:n,source:n,sensor:merge(n,cameraSensorKey,official?official.map(x=>x.sensor):base.sensor),s:merge(n,'センサーサイズ',official?official.flatMap(x=>x.resolutions):base.s),r:merge(n,'Recフォーマット',official?official.flatMap(x=>x.codecs):base.r),...(official?{officialFormats:!edit,modes:[...official,...(extra.length?[{sensor:'',resolutions:extra}]:[])]}:{}),...edit}});
 return [...rows,...overrides.values()]
}
function cameraProfile(){const name=cameraNameKey(state.data['カメラ名']);if(!name)return {};const all=cameraLibrary();return all.find(x=>cameraNameKey(x.name)===name)||all.find(x=>x.source&&cameraNameKey(x.source)===name)||{}}
function cameraSensorModes(p){
 const rows=Array.isArray(p.modes)?p.modes.filter(x=>x&&typeof x.sensor==='string'&&Array.isArray(x.resolutions)).map(x=>({sensor:x.sensor.trim(),resolutions:cameraListValues(x.resolutions),codecs:cameraListValues(x.codecs)})):[];
 if(Array.isArray(p.modes)){for(const sensor of cameraListValues(p.sensor))if(!rows.some(x=>x.sensor===sensor))rows.push({sensor,resolutions:[],codecs:[]});return rows}
 const grouped=new Map(),unassigned=[];
 // Legacy profiles retain their earlier resolution labels; codec relations are unknown until registered.
 for(const resolution of cameraListValues(p.s)){const match=resolution.match(/(?:^|\s)(\d+(?:\.\d+)?K)(?=\s|$)/i);if(!match){unassigned.push(resolution);continue}const sensor=match[1].toUpperCase();if(!grouped.has(sensor))grouped.set(sensor,[]);grouped.get(sensor).push(resolution)}
 for(const sensor of cameraListValues(p.sensor))if(!grouped.has(sensor))grouped.set(sensor,[]);
 return [...[...grouped].map(([sensor,resolutions])=>({sensor,resolutions,codecs:[]})),...(unassigned.length?[{sensor:'',resolutions:unassigned,codecs:[]}]:[])]
}
// Media-specific limits: ARRI CODEX Compact Drive / Frame Rate Limits, checked 2026-12-07.
const cameraMediaKey='Media',cameraCodecKey='Recフォーマット',cameraResKey='センサーサイズ';
const cameraCoreKeys=[cameraSensorKey,cameraCodecKey,cameraResKey];
const cameraBaseKey='Base FPS';
const cameraFormatKeys=[...cameraCoreKeys,cameraMediaKey,cameraBaseKey];
// Project rates (progressive); 23.98/47.95 are stored as 23.976/47.952.
const baseCommon=['23.976','24','25','29.97','30','50','59.94','60'];
const baseARRI=[...baseCommon,'48'].sort((a,b)=>Number(a)-Number(b));
const baseGEMINI=[...baseARRI,'47.952'].sort((a,b)=>Number(a)-Number(b));
const baseSony=['23.976','24','25','29.97','47.952','50','59.94'];
const baseFX=['23.976','24','25','29.97','50','59.94','100','119.88'];
const baseDefault=['23.976','23.98','24','25','29.97','30','47.952','47.95','48','50','59.94','60'];
const baseShortNames=new Set(['V-RAPTOR 8K','KOMODO-X 6K','KOMODO 6K','GEMINI 5K','Venice 2 6K','Venice 2 8K','Venice','FX3','FX5','FX6','FX9','BURANO']);
const baseDisplay=(p,v)=>baseShortNames.has(p.source||p.name)?({'23.976':'23.98','47.952':'47.95'}[v]||v):v;
const baseCanonical=v=>({'23.98':'23.976','47.95':'47.952'}[v]||v);
const baseRatesByCamera={
 'Alexa35':baseARRI,'Alexa35 Xtreme':baseARRI,'Alexa Mini':baseARRI,'Alexa Mini LF':baseARRI,'Alexa LF':baseARRI,'AMIRA':baseARRI,'Alexa 265':baseARRI,
 'V-RAPTOR 8K':baseCommon,'KOMODO-X 6K':baseCommon,'KOMODO 6K':baseCommon,'GEMINI 5K':baseGEMINI,
 'Venice 2 6K':baseSony,'Venice 2 8K':baseSony,'Venice':baseSony,'FX3':baseFX,'FX5':baseFX,
 'FX6':['23.976','24','25','29.97','50','59.94'],'FX9':['23.976','24','25','29.97','50','59.94'],'BURANO':['23.976','24','25','29.97','50','59.94'],
 'GFX ETERNA 55':['23.976','24','25','29.97','47.952','48','50','59.94'],'E2F6':['23.976','24','25','29.97','50','59.94'],'E2F8':['23.976','24','25','29.97','50','59.94'],
 'ポケシネ6K':baseCommon,'ポケシネ4K':baseCommon,'URSA CINE12K LF':baseCommon,'URSA MINI PRO12K':baseCommon,'PYXIS12K':baseCommon,'PYXIS6K':baseCommon
};
const axsMedia=['AXS S24','AXS S48','AXS S66'];
const fx3Media=['CFexpress Type A VPG200+','SDXC V90','SDXC V60'];
const mediaByCamera={
 'Alexa Mini':['CFast 2.0（ARRI認定）'],'Alexa LF':['CODEX SXR Capture Drive','SxS PRO+'],'AMIRA':['CFast 2.0（ARRI認定）'],
 'GEMINI 5K':['RED MINI-MAG 120/240GB','RED MINI-MAG 480/512/960GB/1TB'],
 'Venice 2 6K':axsMedia,'Venice 2 8K':axsMedia,'Venice':['AXS（AXS-R7）','SxS'],
 'BURANO':['CFexpress Type B VPG400','CFexpress Type B VPG200','CFexpress Type B（Non-VPG）'],
 'FX3':fx3Media,'FX6':['CFexpress Type A','SDXC'],'FX5':['CFexpress Type A VPG400','CFexpress Type A VPG200','SDXC V90','SDXC V60','SDXC V30'],'FX9':['XQD'],
 'GFX ETERNA 55':['CFexpress Type B','SDXC V90','SDXC V60','SDXC V30'],
 'DJI Ronin 4D-8K':['DJI PROSSD 1TB','CFexpress 2.0 Type B','USB-C SSD'],
 'DJI Ronin 4D-6K':['DJI PROSSD 1TB','CFexpress 2.0 Type B','USB-C SSD'],
 'ポケシネ6K':['CFast 2.0','SD UHS-II','USB-C外部SSD'],'ポケシネ4K':['CFast 2.0','SD UHS-II','USB-C外部SSD'],'URSA MINI PRO12K':['CFast 2.0','SD UHS-II','USB-C外部SSD','URSA Mini Recorder SSD'],
 'URSA CINE12K LF':['Blackmagic Media Module 8TB'],'PYXIS12K':['CFexpress Type B','USB-C外部SSD'],'PYXIS6K':['CFexpress Type B','USB-C外部SSD'],
 'PHANTOM Flex 4K':['CineMag IV','内蔵RAM'],
 'E2F8':['CFast 2.0','USB-C外部SSD'],'E2F6':['CFast 2.0','USB-C外部SSD']
};
// Sony X-OCN White Paper v2.0, pp.13–15. Columns: AXS S24/S48/S66.
// Null = no guaranteed entry in the published table; not a zero frame rate.
const venice8Limits={
 'X-OCN XT':{'8.6K 3:2':[null,null,30],'8.6K 17:9':[null,25,30],'8.1K 16:9':[null,25,30],'8.2K 17:9':[null,30,30],'7.6K 16:9':[null,30,30],'8.2K 2.39:1':[null,30,50],'5.8K 6:5':[null,30,48],'5.8K 4:3':[null,30,60],'5.8K 17:9':[30,60,75],'5.4K 16:9':[30,60,75],'5.5K 2.39:1':[30,75,110]},
 'X-OCN ST':{'8.6K 3:2':[null,30,30],'8.6K 17:9':[null,30,48],'8.1K 16:9':[null,30,48],'8.2K 17:9':[null,30,60],'7.6K 16:9':[null,30,60],'8.2K 2.39:1':[30,50,72],'5.8K 6:5':[25,48,48],'5.8K 4:3':[30,60,60],'5.8K 17:9':[30,75,90],'5.4K 16:9':[30,75,90],'5.5K 2.39:1':[50,110,120]},
 'X-OCN LT':{'8.6K 3:2':[25,30,30],'8.6K 17:9':[30,48,48],'8.1K 16:9':[30,48,48],'8.2K 17:9':[30,60,60],'7.6K 16:9':[30,60,60],'8.2K 2.39:1':[48,72,72],'5.8K 6:5':[48,48,48],'5.8K 4:3':[60,60,60],'5.8K 17:9':[75,90,90],'5.4K 16:9':[75,90,90],'5.5K 2.39:1':[100,120,120]}
};
const venice6Limits={
 'X-OCN XT':{'6K 3:2':[null,30,60],'6K 1.85:1':[25,50,72],'6K 17:9':[25,50,72],'5.7K 16:9':[25,50,72],'6K 2.39:1':[30,66,90],'4K 6:5':[30,72,72],'4K 4:3':[30,75,75],'4K 17:9':[60,110,110],'3.8K 16:9':[60,110,110],'4K 2.39:1':[75,120,120]},
 'X-OCN ST':{'6K 3:2':[30,60,60],'6K 1.85:1':[30,72,72],'6K 17:9':[30,72,72],'5.7K 16:9':[30,72,72],'6K 2.39:1':[48,90,90],'4K 6:5':[48,72,72],'4K 4:3':[60,75,75],'4K 17:9':[90,110,110],'3.8K 16:9':[90,110,110],'4K 2.39:1':[110,120,120]},
 'X-OCN LT':{'6K 3:2':[50,60,60],'6K 1.85:1':[66,72,72],'6K 17:9':[66,72,72],'5.7K 16:9':[66,72,72],'6K 2.39:1':[88,90,90],'4K 6:5':[72,72,72],'4K 4:3':[75,75,75],'4K 17:9':[110,110,110],'3.8K 16:9':[110,110,110],'4K 2.39:1':[120,120,120]}
};
const buranoLimits={'FF 8.6K 17:9':30,'FF 8.6K 16:9':30,'FFc 6K 17:9':60,'FFc 6K 16:9':60,'S35 5.8K 17:9':60,'S35 5.8K 16:9':60,'S35c 4K 17:9':120};
// GFX ETERNA 55 official specifications: Project FPS cannot exceed the maximum shooting FPS.
function gfxResolutionCeiling(r){
 if(/8192×4320|8192×2968|4776×3184|4664×3380|4040×3380/.test(r||''))return 24;
 if(/7680×4320|6382×3590|5824×2436|5440×2868|4776×2688/.test(r||''))return 29.97;
 if(/3840×2880/.test(r||''))return 48;
 if(/4096×2160|3840×2160/.test(r||''))return 59.94;
 if(/2048×1080|1920×1080/.test(r||''))return 119.8;
 return null;
}
// Public camera/sensor ceilings, NOT a guarantee for a particular card/quality setting.
const blackmagicSensorCeilings={
 'PYXIS12K':{'12K 3:2 OG':40,'12K 16:9':45,'12K 17:9':50,'12K 2.4:1':60,'12K 6:5':40,'9K S35 3:2':50,'9K S35 16:9':65,'9K S35 17:9':65,'9K S35 2.4:1':80,'9K S35 6:5':50,'8K 3:2 OG':72,'8K 16:9':84,'8K 17:9':90,'8K 2.4:1':112,'8K 6:5':72,'4K 3:2 OG':72,'4K 16:9':84,'4K 17:9':90,'4K 2.4:1':112,'4K 6:5':72},
 'URSA CINE12K LF':{'12K 3:2 OG':80,'12K 17:9':100,'12K 2.4:1':120,'9K S35 3:2':100,'8K 3:2 OG':144,'4K 3:2 OG':144,'8K 2.4:1':224,'4K 2.4:1':224},
 'URSA MINI PRO12K':{'12K DCI':60,'12K 2.4:1':75,'8K DCI':120,'4K DCI':120,'8K 2.4:1':160,'4K 2.4:1':160,'6K S16':120,'4K S16':240},
 'PYXIS6K':{'6K 3:2 OG':36,'6K 6:5':36,'6K 16:9':46,'6K 17:9':48,'6K 2.4:1':60,'4K 4:3':50,'4K 16:9':60,'4K 17:9':60,'S16 16:9':100,'HD':120},
 'ポケシネ4K':{'4K DCI':60,'2.6K 16:9':120}
};
// A display label is not a recording specification. Preserve the original manufacturer key.
const cameraAliasKeys=[cameraSensorKey,cameraCodecKey,cameraResKey,cameraMediaKey];
const cameraAliasStore='カメラ表示名';
function cameraFormatNameKey(v){
 return ogFormatLabel(String(v??'').normalize('NFKC')).toLowerCase().replace(/[×✕✖]/g,'x').replace(/[\s()]/g,'');
}
const cameraOfficialNameCache=new WeakMap();
function cameraOfficialNames(p,k){
 const rows=officialCameraFormats[p.source||p.name];
 if(k===cameraMediaKey)return cameraMediaValues(p);
 if(!rows)return [];
 let cached=cameraOfficialNameCache.get(rows);
 if(!cached){cached={};cameraOfficialNameCache.set(rows,cached)}
 return cached[k]||(cached[k]=cameraListValues(rows.flatMap(m=>k===cameraSensorKey?[m.sensor]:k===cameraCodecKey?m.codecs:m.resolutions)));
}
function cameraAliasEntries(p){
 const a=state.presets?.[cameraAliasStore]?.[p.id];
 return Array.isArray(a)?a:[];
}
function cameraCanonicalFormat(p,k,v,entries=cameraAliasEntries(p)){
 if(k===cameraBaseKey)return baseCanonical(v);
 if(!v||!cameraAliasKeys.includes(k))return v;
 const names=cameraOfficialNames(p,k);
 const exact=names.find(n=>n===v);if(exact)return exact;
 const key=cameraFormatNameKey(v),normalized=names.filter(n=>cameraFormatNameKey(n)===key);
 if(normalized.length===1)return normalized[0];
 const hits=[...new Set(entries.filter(a=>a.key===k&&cameraFormatNameKey(a.label)===key&&names.includes(a.original)).map(a=>a.original))];
 return hits.length===1?hits[0]:v;
}
function cameraDisplayFormat(p,k,v){
 const original=cameraCanonicalFormat(p,k,v);
 const a=cameraAliasEntries(p).filter(x=>x.key===k&&x.original===original).at(-1);
 return a?.label||v;
}
function cameraCanonicalData(p,d){
 return {...d,...(Object.hasOwn(d,cameraBaseKey)?{[cameraBaseKey]:baseCanonical(d[cameraBaseKey])}:{}),...Object.fromEntries(cameraAliasKeys.filter(k=>Object.hasOwn(d,k)).map(k=>[k,cameraCanonicalFormat(p,k,d[k])]))};
}
function cameraCanonicalMode(p,m){
 return {sensor:cameraCanonicalFormat(p,cameraSensorKey,m.sensor),codecs:m.codecs.map(v=>cameraCanonicalFormat(p,cameraCodecKey,v)),resolutions:m.resolutions.map(v=>cameraCanonicalFormat(p,cameraResKey,v))};
}
function cameraAliasAdd(p,entries,k,oldLabel,newLabel){
 const original=cameraCanonicalFormat(p,k,oldLabel,entries),label=ogFormatLabel(String(newLabel||'').trim());
 if(!label||!cameraOfficialNames(p,k).includes(original))return false;
 const existing=cameraCanonicalFormat(p,k,label,entries);
 if(existing!==label&&existing!==original||cameraOfficialNames(p,k).includes(existing)&&existing!==original)throw Error('同じ表示名が別の規格に登録されています：'+label);
 const collision=entries.some(a=>a.key===k&&cameraFormatNameKey(a.label)===cameraFormatNameKey(label)&&a.original!==original);
 if(collision)throw Error('同じ表示名が別の規格に登録されています：'+label);
 if(entries.filter(a=>a.key===k&&a.original===original).at(-1)?.label===label)return false;
 entries.push({key:k,original,label});return true;
}
function cameraSaveAliases(p,entries){
 state.presets[cameraAliasStore]={...(state.presets[cameraAliasStore]||{}),[p.id]:entries};
}
function cameraAliasPairs(before,after){
 const removed=before.filter(x=>!after.includes(x)),added=after.filter(x=>!before.includes(x));
 // Only an unambiguous one-for-one rename. Adding/removing formats does not imply a rename.
 return before.length===after.length&&removed.length===1&&added.length===1?[[removed[0],added[0]]]:[];
}
function chooseCameraOriginal(p,k,label){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.style.cssText='width:min(92vw,480px);max-height:85dvh;padding:16px;border:1px solid #9dbdbf;border-radius:12px;background:#f5f9fa;color:#17343e;box-sizing:border-box;overflow:auto';
  const h=document.createElement('h3');h.textContent=dataDisplayName(k)+' の元の規格';h.style.margin='0 0 8px';
  const msg=document.createElement('p');msg.textContent='「'+label+'」に対応するメーカー仕様を選択してください。名称はそのまま保持します。';
  const select=document.createElement('select');select.className='d-input';select.style.cssText='width:100%;min-height:40px;font-size:16px';select.setAttribute('aria-label','メーカーの元の規格');
  const empty=document.createElement('option');empty.value='';empty.textContent='元の規格を選択';select.append(empty);
  for(const n of cameraOfficialNames(p,k)){const option=document.createElement('option');option.value=n;option.textContent=n;select.append(option)}
  const row=document.createElement('div');row.style.cssText='display:flex;gap:8px;justify-content:flex-end;margin-top:12px';
  const cancel=document.createElement('button'),ok=document.createElement('button');cancel.type=ok.type='button';cancel.textContent='キャンセル';ok.textContent='紐付け';ok.className='primary';ok.disabled=true;select.onchange=()=>ok.disabled=!select.value;row.append(cancel,ok);dialog.append(h,msg,select,row);
  let result=null;cancel.onclick=()=>dialog.close();ok.onclick=()=>{result=select.value;dialog.close()};dialog.addEventListener('close',()=>{dialog.remove();resolve(result)},{once:true});document.body.append(dialog);dialog.showModal();
 });
}
async function renameCameraFormat(k){
 const p=cameraProfile(),old=state.data[k],names=cameraOfficialNames(p,k);let original=cameraCanonicalFormat(p,k,old),label;
 if(!p.id||!names.length){renderData();return}
 if(names.includes(original)){label=await nativeTextPrompt(dataDisplayName(k)+' の表示名（元の規格：'+original+'）',old)}
 else{original=await chooseCameraOriginal(p,k,old);label=original?old:null}
 if(label===null||!String(label).trim()||cameraProfile().id!==p.id||state.data[k]!==old){renderData();return}
 const entries=clone(cameraAliasEntries(p));try{cameraAliasAdd(p,entries,k,original,label)}catch(e){alert(e.message);renderData();return}
 cameraSaveAliases(p,entries);state.data[k]=ogFormatLabel(String(label).trim());manualFields.delete(k);manualEditing.delete(k);manualOriginal.delete(k);save();renderData();
}
function cameraBaseAllows(p,base,sensor,codec,resolution){
 sensor=cameraCanonicalFormat(p,cameraSensorKey,sensor);codec=cameraCanonicalFormat(p,cameraCodecKey,codec);resolution=cameraCanonicalFormat(p,cameraResKey,resolution);
 if(!base)return true;
 base=baseCanonical(base);
 const n=p.source||p.name||'';
 if(n==='E2F6'&&['6K OG','6K DCI','6K UHD'].includes(sensor)&&Number(base)>29.97)return false;
 if(n==='E2F8'&&/^[86]K /.test(sensor||'')&&Number(base)>29.97)return false;
 if(n==='FX6'&&base==='24'&&resolution&&resolution!==fmtDCI)return false;
 if(n==='GFX ETERNA 55'&&resolution){const cap=gfxResolutionCeiling(resolution);if(cap!==null&&Number(base)>cap)return false;}
 if(n==='FX3'){
  if(codec==='XAVC S-I DCI 4K')return !['100','119.88'].includes(base);
  if(codec&&base==='24')return false;
  if(codec==='XAVC HS 4K'&&base==='29.97')return false;
  if(codec==='XAVC S-I 4K'||codec==='XAVC S-I HD')return !['100','119.88'].includes(base);
 }
 if(n==='FX5'){
  if(/^X-OCN /.test(codec||'')||codec==='HDMI RAW (external)')return !['100','119.88'].includes(base);
  if(base==='24'&&codec&&codec!=='XAVC S-I')return false;
  if(base==='24'&&resolution&&resolution!==fmtDCI)return false;
  if(['100','119.88'].includes(base)&&codec==='XAVC S-I')return false;
  if(['25','29.97'].includes(base)&&/^XAVC HS-L/.test(codec||''))return false;
  if(sensor==='S35 3.2K 16:9'&&base==='24')return false;
  if(['100','119.88'].includes(base)&&['FF 5K 3:2','FF 5K 17:9','FFc 4.5K 17:9','FFc 3.8K 16:9'].includes(sensor))return false;
 }
 return true;
}
function cameraBaseValues(p,d={}){
 const n=p.source||p.name, rates=baseRatesByCamera[n]||baseDefault;
 return rates.filter(b=>cameraBaseAllows(p,b,d[cameraSensorKey],d[cameraCodecKey],d[cameraResKey]));
}
function cameraDocumentedMediaAllows(p,media,codec,sensor){
 const n=p.source||p.name||'';
 if(n==='Alexa LF'&&media==='SxS PRO+'&&codec==='ARRIRAW')return false;
 if(n==='Venice')return media==='AXS（AXS-R7）'?/AXS-R7/.test(codec):media==='SxS'?!/AXS-R7/.test(codec):true;
 if(n==='BURANO'&&codec==='X-OCN LT')return media==='CFexpress Type B VPG400';
 // Sony ILME-FX5/FX5B Recommended Memory Cards: X-OCN format, all documented project rates.
 if(n==='FX5'&&/^X-OCN /.test(codec||''))return media==='CFexpress Type A VPG400';
 if(n==='GFX ETERNA 55'){
  if(/^ProRes/.test(codec))return media==='CFexpress Type B';
  if(/720Mbps$/.test(codec))return ['CFexpress Type B','SDXC V90'].includes(media);
  if(/360Mbps$/.test(codec))return ['CFexpress Type B','SDXC V90','SDXC V60'].includes(media);
 }
 if(n.startsWith('DJI Ronin 4D')&&/^Apple ProRes RAW|^ProRes 4444/.test(codec))return media==='DJI PROSSD 1TB';
 if(n==='FX3'&&/^XAVC S-I/.test(codec)&&media==='SDXC V60')return false;
 const table=n==='Venice 2 8K'?venice8Limits:n==='Venice 2 6K'?venice6Limits:null;
 const row=table?.[codec]?.[sensor],i=axsMedia.indexOf(media);
 if(row&&i>=0)return row[i]!==null;
 return true;
}
// FX3 S&Q: Sony help guide S&Q Settings, Memory cards that can be used.
// Use exact discrete choices only where the codec/media/base rate are known.
function fx3ShootingRates(d){
 const b=d[cameraBaseKey],codec=d[cameraCodecKey],media=d[cameraMediaKey];
 if(!b||!codec||!media||!fx3Media.includes(media))return null;
 const isDCI=codec==='XAVC S-I DCI 4K',is4k=/4K/.test(codec),isI=/XAVC S-I/.test(codec),isPal=['25','50','100'].includes(b);
 if(!cameraBaseAllows({source:'FX3'},b,'',codec,''))return [];
 if(isDCI&&media!=='CFexpress Type A VPG200+')return null;
 if(isDCI&&b==='24')return [1,2,3,6,12,24,48];
 let a=isPal?[1,2,3,6,12,25,50,100,200]:[1,2,4,8,15,30,60,120,240];
 if(is4k)a=a.filter(x=>x<=120);
 if(isDCI)a=a.filter(x=>x<=60);
 if(media==='SDXC V60')a=a.filter(x=>x<(isPal?100:120));
 if(media==='SDXC V90'&&isI)a=a.filter(x=>x<=Number(b)+0.1);
 // Sony lists NTSC S&Q rates using nominal integer labels. Preserve those labels.
 if(!a.length)return null;
 return a;
}

const compactMedia=['CODEX Compact Drive 2TB','CODEX Compact Drive 1TB','CODEX Compact Drive Express 1TB'];
// RED limits are camera ceilings with qualified media, not card-model or quality guarantees.
const redFpsCeilings={
 // RED V-RAPTOR 8K VV Operation Guide v1.4 Rev A, Recording Frame Rate / Formats and Frame rates. Project Time Base 24.
 'V-RAPTOR 8K':{'8K 17:9':120,'8K 2:1':126,'8K 2.4:1':150,'8K 16:9':120,'8K 1:1':120,'7K 17:9':140,'7K 2:1':144,'7K 2.4:1':175,'7K 16:9':137,'7K 1:1':137,'6K 17:9':160,'6K 2:1':168,'6K 2.4:1':200,'6K 16:9':160,'6K 1:1':160,'5K 17:9':192,'5K 2:1':202,'5K 2.4:1':240,'5K 16:9':192,'5K 1:1':192,'4K 17:9':240,'4K 2:1':253,'4K 2.4:1':300,'4K 16:9':240,'4K 1:1':240,'3K 17:9':320,'3K 2:1':337,'3K 2.4:1':400,'3K 16:9':320,'3K 1:1':320,'2K 17:9':480,'2K 2:1':505,'2K 2.4:1':600,'2K 16:9':480,'2K 1:1':480,'4K 8:1':1000},
 // RED KOMODO-X Operation Guide v2.0 Rev B, same section, Project Time Base 24.
 'KOMODO-X 6K':{'6K 17:9':80,'6K 2:1':84,'6K 2.4:1':100,'6K 16:9':80,'6K 1:1':80,'5K 17:9':96,'5K 16:9':96,'4K 17:9':120,'4K 16:9':120,'2K 17:9':240},
 'KOMODO 6K':{'6K 17:9':40,'5K 17:9':48,'4K 17:9':60,'2K 17:9':120}
};
// ALEXA 35 Xtreme: native formats, 2TB / 1TB / Express, normal operation.
// ARRI AFRO v6.1 p.1 Premium / HFR license; media order 2TB, 1TB, Express.
const arriXtremeOverdriveFps={'4.6K 3:2 OG':[165,80,null],'4.6K 16:9':[200,100,null],'4K 16:9':[210,125,null],'3.8K 16:9':[240,145,null],'3.8K 2.39:1':[240,195,null],'3.3K 6:5':[210,125,null],'2K 16:9 S16':[660,505,null],'HD 16:9 S16':[660,590,null]};
const cameraOverdriveKey='Sensor Overdrive';
function arriXtremeOD(p,d){const n=p.source||p.name;if(n!=='Alexa35 Xtreme')return {available:false,active:false,mode:'OFF',max:null,normal:null};d=cameraCanonicalData(p,d);const sensor=d[cameraSensorKey],i=compactMedia.indexOf(d[cameraMediaKey]),codec=d[cameraCodecKey],resolution=d[cameraResKey],known=officialCameraFormats[n].some(m=>m.sensor===sensor&&m.codecs.includes(codec)&&m.resolutions.includes(resolution)),normal=known&&codec==='ARRICORE'?arriXtremeFpsTable[sensor]?.[1]?.[i]??null:null,max=known&&codec==='ARRICORE'?arriXtremeOverdriveFps[sensor]?.[i]??null:null,mode=['ON','OFF'].includes(d[cameraOverdriveKey])?d[cameraOverdriveKey]:'AUTO',available=max!==null,active=available&&(mode==='ON'||(mode==='AUTO'&&Number(d.FPS)>normal&&Number(d.FPS)<=max));return {available,active,mode,max,normal}}
function arriXtremeFPSOptions(base,cap,ordinary){const fractional=['23.976','29.97','47.952','59.94'].includes(String(base)),rates=[...ordinary,1,2,5,10,12,15,20,24,25,30,48,50,60,72,75,80,90,95,96,100,105,110,120,125,140,145,150,165,180,190,195,200,210,230,240,250,260,300,330,360,400,450,480,500,505,540,550,590,600,660,cap].map(Number).filter(x=>Number.isFinite(x)&&x>0&&x<=cap);const decimal=fractional?rates.filter(Number.isInteger).map(x=>(x*1000/1001).toFixed(3)):[];return [...new Set([...rates.map(String),...decimal,String(base)].filter(x=>Number(x)>0&&Number(x)<=cap))].sort((a,b)=>Number(a)-Number(b))}
function cameraOverdriveMarkup(p){if((p.source||p.name)!=='Alexa35 Xtreme')return '';const od=arriXtremeOD(p,state.data),text=od.active?(od.mode==='AUTO'?'OVD 自動判定・実機要確認':'OVD ON')+' / 11 stops・Base EI 1600':od.mode==='ON'&&!od.available?'ARRICORE・対応Media・Sensorを選択':'通常モード';return '<div class="d-field" style="grid-column:1/-1">'+dlabel(cameraOverdriveKey,'Sensor Overdrive')+dseg(cameraOverdriveKey,[['AUTO','自動'],['OFF','OFF'],['ON','ON']],'AUTO')+'<small style="font-size:11px;color:inherit;opacity:.8">'+esc(text)+'</small></div>'}

const arriXtremeFpsTable={
 '4.6K 3:2 OG':[[80,35],[120,80],[120,120,120],[120,90,90],[120,60,60]],
 '4.6K 16:9':[[95,45],[150,100],[150,150,150],[150,110,110],[140,70,70]],
 '4K 16:9':[[125,55],[150,125],[150,150,150],[150,135,135],[150,90,90]],
 '3.8K 16:9':[[140,65],[150,145],[150,150,150],[150,150,150],[150,105,105]],
 '3.8K 2.39:1':[[190,85],[240,195],[240,240,240],[240,210,210],[240,140,140]],
 '3.3K 6:5':[[120,55],[120,120],[120,120,120],[120,120,120],[120,90,90]],
 '2K 16:9 S16':[[330,230],[330,330],[330,330,330],[330,330,330],[330,330,330]],
 'HD 16:9 S16':[[330,260],[330,330],[330,330,330],[330,330,330],[330,330,330]]
};
const arri35FpsTable=[
 // sensor, resolution, ARRIRAW [2TB,1TB], ProRes [2TB,1TB,Express], XQ override for 1TB/Express
 ['4.6K 3:2 OG','4.6K (4608×3164)',[75,35],[60,60,60]],
 ['4.6K 16:9','4.6K (4608×2592)',[75,45],null],
 ['4.6K 16:9','4K (4096×2304)',null,[75,75,75]],
 ['4K 16:9','4K (4096×2304)',[120,55],[100,100,100],90],
 ['4K 16:9','UHD (3840×2160)',null,[120,120,120],105],
 ['4K 16:9','2K (2048×1152)',null,[120,120,120]],
 ['4K 16:9','HD (1920×1080)',null,[120,120,120]],
 ['4K 2:1','4K (4096×2048)',[120,65],[120,120,120],100],
 ['3.8K 16:9','UHD (3840×2160)',[120,65],[120,120,120],105],
 ['3.3K 6:5','3.3K (3328×2790)',[100,55],[75,75,75]],
 ['3.3K 6:5','3.8K 2.39:1 Ana 2x (3840×1608)',null,[90,90,90]],
 ['3K 1:1','3K (3072×3072)',[100,55],[90,90,90]],
 ['3K 1:1','3.8K 2:1 Ana 2x (3840×1920)',null,[100,100,100]],
 ['2.7K 8:9','UHD 16:9 Ana 2x (3840×2160)',null,[100,100,100]],
 ['2K 16:9 S16','2K (2048×1152)',null,[120,120,120]]
];
function cameraMediaValues(p,codec=''){
 if(codec)codec=cameraCanonicalFormat(p,cameraCodecKey,codec);
 const n=p.source||p.name;
 if(n==='Alexa35'||n==='Alexa35 Xtreme')return compactMedia.filter((m,i)=>i!==2||!codec||/^ProRes /.test(codec));
 if(n==='Alexa 265'||n==='Alexa Mini LF')return compactMedia.slice(0,2);
 if(n==='V-RAPTOR 8K'||n==='KOMODO-X 6K')return ['CFexpress Type B（RED認定）'];
 if(n==='KOMODO 6K')return ['CFast 2.0（RED認定）'];
 return (mediaByCamera[n]||[]).filter(m=>!codec||cameraDocumentedMediaAllows(p,m,codec,''));
}
function cameraMediaAllows(p,media,codec,sensor=''){
 if(!media||!codec)return true;
 media=cameraCanonicalFormat(p,cameraMediaKey,media);codec=cameraCanonicalFormat(p,cameraCodecKey,codec);sensor=cameraCanonicalFormat(p,cameraSensorKey,sensor);
 const known=cameraMediaValues(p);
 return (!known.includes(media)||cameraMediaValues(p,codec).includes(media))&&cameraDocumentedMediaAllows(p,media,codec,sensor);
}
// ARRI: image content vs sensor photosites are kept separate. For Mini LF both drives have the same listed fps.
function miniLfCeiling(s,r){
 const m={'4.5K LF 3:2 OG':40,'4.5K LF 2.39:1':60,'2.8K LF 1:1':60,'3.4K S35 3:2':60,'3.2K S35 16:9':75,'2.8K S35 4:3':75,'2.8K S35 16:9':100};
 if(s==='4.3K LF 16:9')return r===fmtHD?75:48;
 if(s==='3.8K LF 16:9')return r===fmtUHD?60:90;
 return m[s]??null;
}
function cameraPublishedCeiling(p,d){
 d=cameraCanonicalData(p,d);
 const n=p.source||p.name,s=d[cameraSensorKey],c=d[cameraCodecKey],r=d[cameraResKey],i=compactMedia.indexOf(d[cameraMediaKey]);
 if(!s||!c||!r||!cameraMediaValues(p,c).includes(d[cameraMediaKey])||!cameraMediaAllows(p,d[cameraMediaKey],c,s))return null;
 if(['Alexa Mini','Alexa Mini LF','Alexa LF'].includes(n)){
  if(!officialCameraFormats[n].some(m=>m.sensor===s&&m.codecs.includes(c)&&m.resolutions.includes(r)))return null;
  if(n==='Alexa Mini LF')return miniLfCeiling(s,r);
  if(n==='Alexa LF')return c==='ARRIRAW'?({'LF OG':90,'LF 2.39:1':150,'LF 16:9':90})[s]??null:({'LF OG':60,'LF 2.39:1':100,'LF 16:9':60})[s]??null;
  if(c==='ARRIRAW')return s==='3.4K OG'?30:48;
  return ({'3.2K 16:9':60,'2.8K 16:9':200,'2K 16:9 (2868×1612)':200,'2.8K 4:3':50,'2.39:1 2K Ana.':120,'HD Ana.':120,'S16 16:9':200})[s]??null;
 }
 const djiRates=djiRawRates(n,s,c);
 if(djiRates&&d[cameraMediaKey]==='DJI PROSSD 1TB'&&officialCameraFormats[n].some(m=>m.sensor===s&&m.codecs.includes(c)&&m.resolutions.includes(r)))return Math.max(...djiRates);
 if(n==='Venice 2 8K'||n==='Venice 2 6K')return (n==='Venice 2 8K'?venice8Limits:venice6Limits)[c]?.[s]?.[axsMedia.indexOf(d[cameraMediaKey])]??null;
 if(n==='BURANO'&&c==='X-OCN LT'&&d[cameraMediaKey]==='CFexpress Type B VPG400')return buranoLimits[s]??null;
 if(n==='FX6'&&/^XAVC-[IL]$/.test(c))return r===fmtDCI?60:r===fmtUHD?120:r===fmtHD?240:null;
 if(n==='GFX ETERNA 55')return gfxResolutionCeiling(r);
 if(n==='E2F8'&&c==='H.265')return ({'8K 2.4:1':30,'8K UHD':30,'6K DCI':30,'6K UHD':30,'4K UHD':60})[s]??null;
 if(isBrawCodec(c)&&blackmagicSensorCeilings[n])return blackmagicSensorCeilings[n][s]??null;
 if(n==='AMIRA'&&c==='ARRIRAW'&&s==='2.8K 16:9')return 48;
 if(n==='GEMINI 5K'&&isR3dCodec(c))return ({'5K Full Height 1.7:1':75,'5K FF':96,'5K 2.4:1 (WS)':120,'4K FF':120,'4K 2.4:1 (WS)':150,'3K FF':150,'3K 2.4:1 (WS)':200,'2K FF':240,'2K 2.4:1 (WS)':300})[s]??null;
 if(Object.hasOwn(redFpsCeilings,n)&&isR3dCodec(c)){
  const row=officialCameraFormats[n].find(a=>a.sensor===s&&a.codecs.includes(c)&&a.resolutions.includes(r));
  return row?redQualityCeiling(n,s,c,redFpsCeilings[n][s]??null):null;
 }
 if(i<0)return null;
 if(n==='Alexa35 Xtreme'){
  const od=arriXtremeOD(p,d);if(od.active)return od.max;const row=officialCameraFormats[n].find(m=>m.sensor===s&&m.resolutions.includes(r)&&m.codecs.includes(c));
  const codecIndex=['ARRIRAW','ARRICORE','ProRes 422 HQ','ProRes 4444','ProRes 4444 XQ'].indexOf(c);
  if(row?.sensor===s&&row.resolutions.includes(r)&&codecIndex>=0)return arriXtremeFpsTable[s]?.[codecIndex]?.[i]??null;
  if(arriProResCodecs.includes(c)&&s==='4K 16:9'&&[fmtUHD,fmtRes('2K',2048,1152),fmtHD].includes(r))return r===fmtUHD&&c==='ProRes 4444 XQ'&&i===2?105:150;
  if(arriProResCodecs.includes(c)&&s==='3.3K 6:5'&&r==='3.8K 2.39:1 Ana 2x (3840×1608)')return 120;
  return null;
 }
 if(n==='Alexa35'){
  const row=arri35FpsTable.find(a=>a[0]===s&&a[1]===r);if(!row)return null;
  if(c==='ARRIRAW')return row[2]?.[i]??null;
  if(arriProResCodecs.includes(c))return c==='ProRes 4444 XQ'&&i>0&&row[4]?row[4]:row[3]?.[i]??null;
 }
 if(n==='Alexa 265'&&c==='ARRIRAW'){
  const row=officialCameraFormats['Alexa 265'].find(a=>a.sensor===s&&a.resolutions.includes(r));
  if(row&&i<2)return ({'6.5K OG':[60,29],'5.1K':[60,37],'4.5K':[60,43]})[s]?.[i]??null;
 }
 return null;
}
function cameraFormatValues(p,key,values={},ignoreResolution=false){
 values=cameraCanonicalData(p,values);
 const display=a=>cameraListValues(a.map(v=>cameraDisplayFormat(p,key,v)));
 const modes=cameraSensorModes(p).map(m=>cameraCanonicalMode(p,m)),sensor=key===cameraSensorKey?'':String(values[cameraSensorKey]||''),codec=key===cameraCodecKey?'':String(values[cameraCodecKey]||''),resolution=key===cameraResKey||ignoreResolution?'':String(values[cameraResKey]||''),media=String(values[cameraMediaKey]||''),base=String(values[cameraBaseKey]||'');
 const generalCodecs=cameraListValues(p.r).map(v=>cameraCanonicalFormat(p,cameraCodecKey,v)),allCodecs=cameraListValues([...generalCodecs,...modes.flatMap(m=>m.codecs)]);
 const unassignedCodecs=generalCodecs.filter(c=>!modes.some(m=>m.codecs.includes(c)));
 const constrained=!!(sensor||codec||resolution);
 const allowed=(m,c,r=resolution)=>cameraMediaAllows(p,media,c,m.sensor)&&cameraBaseAllows(p,base,m.sensor,c,r);
 const selected=modes.filter(m=>(!sensor||m.sensor===sensor)&&(!codec||m.codecs.includes(codec))&&(!resolution||m.resolutions.includes(resolution))&&(codec?allowed(m,codec):!m.codecs.length||m.codecs.some(c=>allowed(m,c))));
 if(key===cameraSensorKey)return display(selected.filter(m=>!codec||cameraMediaAllows(p,media,codec)).map(m=>m.sensor));
 if(key===cameraCodecKey)return display([...(modes.length?selected.flatMap(m=>m.codecs.filter(c=>allowed(m,c))):allCodecs),...(!constrained?unassignedCodecs:[])].filter(c=>cameraMediaAllows(p,media,c)));
 return display(selected.flatMap(m=>m.resolutions.filter(r=>codec?allowed(m,codec,r):!m.codecs.length||m.codecs.some(c=>allowed(m,c,r)))));
}
function cameraChoices(k){
 const p=cameraProfile();if(k==='カメラ名')return [...new Set(cameraLibrary().map(x=>x.name))];
 if(k===cameraBaseKey)return cameraBaseValues(p,state.data).map(v=>baseDisplay(p,v));
 if(k===cameraMediaKey)return cameraMediaValues(p,state.data[cameraCodecKey]).filter(m=>cameraMediaAllows(p,m,state.data[cameraCodecKey],state.data[cameraSensorKey])).map(m=>cameraDisplayFormat(p,k,m));
 if(!p.id)return cameraListValues(state.presets[cameraPresetKey(k)]);
 return cameraFormatValues(p,k,state.data);
}
function cameraFpsLimit(p,d){
 d=cameraCanonicalData(p,d);
 if(!d[cameraBaseKey]||!d[cameraSensorKey]||!d[cameraCodecKey]||!d[cameraResKey]||!d[cameraMediaKey]||!cameraBaseValues(p,d).includes(d[cameraBaseKey]))return null;
 const n=p.source||p.name;
 if(!cameraBaseAllows(p,d[cameraBaseKey],d[cameraSensorKey],d[cameraCodecKey],d[cameraResKey]))return null;
 if(n==='FX3'){const a=fx3ShootingRates(d);return a?.length?Math.max(...a):null}
 // No claim of exact base-dependent RED / Sony limits where only a published ceiling exists.
 if(!['Alexa35','Alexa35 Xtreme','Alexa 265','Alexa Mini LF'].includes(n))return null;
 return cameraPublishedCeiling(p,d);
}
function cameraFpsChoices(p){
 const d=cameraCanonicalData(p,state.data),n=p.source||p.name,base=dataOptions.FPS,exact=cameraFpsLimit(p,d),ceiling=cameraPublishedCeiling(p,d),red24=['V-RAPTOR 8K','KOMODO-X 6K'].includes(n),max=exact??(red24&&d[cameraBaseKey]!=='24'?null:ceiling);
 if(n==='Alexa35 Xtreme'&&max!==null){const od=arriXtremeOD(p,d),limit=od.mode==='AUTO'&&od.available?od.max:max;return arriXtremeFPSOptions(d[cameraBaseKey],limit,base)}
 if(n==='FX3'&&exact!==null)return fx3ShootingRates(d).map(String);
 const djiRates=djiRawRates(n,d[cameraSensorKey],d[cameraCodecKey]);if(ceiling!==null&&djiRates)return djiRates.map(String);
 return max===null?base:[...new Set([...base.filter(x=>Number(x)<=max),String(max),...(Number(d[cameraBaseKey])<=max&&d[cameraBaseKey]?[d[cameraBaseKey]]:[])])].sort((a,b)=>Number(a)-Number(b));
}
function cameraFpsNote(p){
 const d=cameraCanonicalData(p,state.data),exact=cameraFpsLimit(p,d),cap=cameraPublishedCeiling(p,d),max=exact??cap,fps=Number(d.FPS),n=p.source||p.name;
 const djiRates=cap!==null?djiRawRates(n,d[cameraSensorKey],d[cameraCodecKey]):null;
 const over=max!==null&&fps>max&&(!['V-RAPTOR 8K','KOMODO-X 6K'].includes(n)||d[cameraBaseKey]==='24'),discrete=!!d.FPS&&((n==='FX3'&&exact!==null&&!fx3ShootingRates(d).includes(fps))||(djiRates&&!djiRates.includes(fps)));
 const legacyQuality=Object.hasOwn(codecQualityVariants[n]||{},d[cameraCodecKey]||'')&&!officialCameraFormats[n]?.some(m=>m.codecs.includes(d[cameraCodecKey]));
 const ready=cameraFormatKeys.every(k=>d[k]),invalid=ready&&((baseRatesByCamera[n]&&!cameraBaseValues(p,d).includes(d[cameraBaseKey]))||!cameraMediaAllows(p,d[cameraMediaKey],d[cameraCodecKey],d[cameraSensorKey])||!cameraBaseAllows(p,d[cameraBaseKey],d[cameraSensorKey],d[cameraCodecKey],d[cameraResKey]));
 const msg=legacyQuality?'Codecの記録品質を選択してください（旧データは保持）':invalid?'登録条件と不一致（実機を確認）':!ready?'Sensor・Codec・Resolution・Media・Base FPSを選択':exact!==null?'Max '+exact+' fps':cap!==null?(['V-RAPTOR 8K','KOMODO-X 6K'].includes(n)?'24fps基準の公称・確認済み上限 '+cap+' fps（品質・メディア別の全条件は未確認）':'公称上限 '+cap+' fps（全条件の上限は未確認・FPS候補は参考）'):'Max FPS：未確認（FPS候補は参考値）';
 const od=arriXtremeOD(p,d),odInvalid=n==='Alexa35 Xtreme'&&od.mode==='ON'&&!od.available;const note=(n==='Alexa35'||n==='Alexa35 Xtreme')&&max>60?' / HFRライセンス必要'+(od.active?' / OVD '+(od.mode==='AUTO'?'自動判定':'ON'):''):n==='FX3'&&exact!==null?' / S&Q、画質設定・カード条件あり':'';
 return '<small id="dCameraFpsNote" style="display:block;font-size:11px;color:'+(over||discrete||invalid||odInvalid?'#c03939':'#626b6b')+'">'+esc(msg+note+(odInvalid?' / OVD条件未対応':over?' / 設定値が上限超過':discrete?' / 確認済みFPS候補外':''))+'</small>';
}
// Estimated real-world recording time, not playback duration or remaining space on a mounted card.
// Sources: ARRI ALEXA 35 SUP 4.0 pp128–129; CODEX usable capacity;
// RED V-RAPTOR v1.7 / KOMODO-X v1.0 / KOMODO v1.3 R3D Quality;
// Blackmagic PYXIS specifications, Storage Rates; Apple ProRes target rates.
const mediaCapacityKey='Media Capacity GB';
function fixedMediaCapacity(m){
 if(/^CODEX Compact Drive (?:Express )?1TB$/.test(m||''))return 960;
 if(m==='CODEX Compact Drive 2TB')return 1920;
 if(m==='DJI PROSSD 1TB')return 1000;
 if(m==='Blackmagic Media Module 8TB')return 8000;
 return null;
}
function mediaCapacityGB(d,p=cameraProfile()){
 const media=cameraCanonicalFormat(p,cameraMediaKey,d[cameraMediaKey]);if(!media)return null;
 const fixed=fixedMediaCapacity(media);if(fixed!==null)return fixed;
 const v=Number(d[mediaCapacityKey]);return Number.isFinite(v)&&v>0?v:null;
}
function mediaCapacityChoices(d,p=cameraProfile()){
 const m=cameraCanonicalFormat(p,cameraMediaKey,d[cameraMediaKey])||'';
 if(m==='RED MINI-MAG 120/240GB')return ['120','240'];
 if(m==='RED MINI-MAG 480/512/960GB/1TB')return ['480','512','960','1000'];
 return ['32','64','120','128','160','192','240','256','320','480','512','640','960','1000','1280','1920','2000','4000','8000'];
}
const arriRaw24GBh={'4.6K 3:2 OG':2009,'4.6K 16:9':1648,'4K 16:9':1304,'4K 2:1':1160,'3.8K 16:9':1144,'3.3K 6:5':1283,'3K 1:1':1304};
const arriPro24GBh={'4608×3164':[633,945,1414],'4096×2304':[413,615,918],'4096×2048':[368,547,817],'3840×2160':[364,541,808],'2048×1152':[109,160,236],'3328×2790':[406,605,904],'3072×3072':[413,615,918],'3840×1608':[310,460,686],'3840×1920':[324,482,719]};
const redRecReference={
 'V-RAPTOR 8K':{'8K 17:9':[425,298,186,100],'6K 17:9':[239,168,105,65]},
 'KOMODO-X 6K':{'6K 17:9':[239,168,105,65]},
 'KOMODO 6K':{'6K 17:9':[280,175,110]}
};
const pyxis6Rates={
 '6048×4032':[370,223,140,94,[278,555],[186,444],[124,318],[75,186]],
 '4832×4032':[297,179,112,75,[223,445],[149,356],[100,255],[60,149]],
 '6048×3408':[313,188,118,79,[235,469],[157,375],[104,268],[63,157]],
 '6048×3200':[295,177,111,75,[221,441],[148,353],[99,253],[60,148]],
 '6048×2520':[233,140,88,59,[175,348],[117,279],[78,199],[47,117]],
 '4096×3072':[192,116,73,49,[145,288],[97,231],[65,165],[39,97]],
 '4096×2304':[144,87,55,37,[108,216],[73,173],[49,124],[30,73]],
 '4096×2160':[136,82,52,35,[102,203],[69,163],[46,117],[28,69]],
 '2112×1184':[40,24,16,11,[30,59],[21,48],[14,34],[9,21]],
 '1920×1080':[33,20,13,9,[25,49],[17,40],[12,29],[8,17]]
};
const pyxis12Rates={
 '12288×8040':{'3:1':1194,'8:1':448,'12:1':299,'18:1':199,Q0:[398,1433],Q1:[326,796],Q3:[179,448],Q5:[120,358]},
 '9408×6264':{'3:1':714,'8:1':268,'12:1':179,'18:1':119,Q0:[238,857],Q1:[195,476],Q3:[107,268],Q5:[72,214]},
 '8192×5360':{'3:1':533,'5:1':320,'8:1':200,'12:1':133,Q0:[320,639],Q1:[228,533],Q3:[133,400],Q5:[100,266]},
 '4096×2680':{'3:1':135,'4:1':101,'5:1':81,'6:1':68,Q0:[202,336],Q1:[135,311],Q3:[101,238],Q5:[81,202]}
};
// Correct PYXIS 12K compression ratios for scaled 8K and 4K modes per recording formats table.
officialCameraFormats.PYXIS12K=officialCameraFormats.PYXIS12K.map(row=>{
 const ratios=/^8K /.test(row.sensor)?['3:1','5:1','8:1','12:1']:/^4K /.test(row.sensor)?['3:1','4:1','5:1','6:1']:['3:1','8:1','12:1','18:1'];
 return {...row,codecs:[...ratios,'Q0','Q1','Q3','Q5'].map(q=>'Blackmagic RAW '+q)};
});
function recordingDataRate(p,d){
 d=cameraCanonicalData(p,d);
 const n=p.source||p.name||'',s=d[cameraSensorKey],codec=d[cameraCodecKey]||'',res=d[cameraResKey]||'',fps=Number(d.FPS),base=Number(d[cameraBaseKey]);
 if(!s||!codec||!res||!Number.isFinite(fps)||fps<=0)return null;
 // Never calculate a registered-invalid combination as supported.
 const official=officialCameraFormats[n],modes=official||cameraSensorModes(p).map(m=>cameraCanonicalMode(p,m));
 if(!modes.some(m=>m.sensor===s&&m.codecs.includes(codec)&&m.resolutions.includes(res)))return null;
 if(!cameraMediaAllows(p,d[cameraMediaKey],codec,s)||!cameraBaseAllows(p,d[cameraBaseKey],s,codec,res))return null;
 const max=cameraFpsLimit(p,d);if(max!==null&&fps>max)return null;
 const px=res.match(/(\d+)\s*[×x]\s*(\d+)/),key=px?px[1]+'×'+px[2]:'',q=codec.split(' ').at(-1);
 const rate=(v,scale=1,source='',kind='estimate')=>v==null?null:{lo:(Array.isArray(v)?v[0]:v)*scale,hi:(Array.isArray(v)?v[1]:v)*scale,source,kind};
 if(n==='Alexa35'){
  if(codec==='ARRIRAW')return rate(arriRaw24GBh[s],1000/3600*fps/24,'ARRI SUP 4.0 pp.128–129');
  const i=['ProRes 422 HQ','ProRes 4444','ProRes 4444 XQ'].indexOf(codec),v=arriPro24GBh[key]?.[i];
  if(v)return rate(v,1000/3600*fps/24,'ARRI SUP 4.0 pp.128–129');
 }
 if(redRecReference[n]&&isR3dCodec(codec)){
  const v=redRecReference[n][s]?.[['HQ','MQ','LQ','ELQ'].indexOf(q)];
  if(v)return rate(v,fps/(n==='KOMODO 6K'?23.976:24),'RED R3D Quality');
  return null;
 }
 if(n==='PYXIS6K'&&isBrawCodec(codec))return rate(pyxis6Rates[key]?.[['3:1','5:1','8:1','12:1','Q0','Q1','Q3','Q5'].indexOf(q)],fps/30,'Blackmagic PYXIS 6K Storage Rates');
 if(n==='PYXIS12K'&&/^Blackmagic RAW /.test(codec))return rate(pyxis12Rates[key]?.[q],fps/24,'Blackmagic PYXIS 12K Storage Rates');
 // Only explicit bitrates at their project rate: off-speed bitrate relation not assumed.
 const bit=codec.match(/(\d+)Mbps$/);if(bit&&base>0&&Math.abs(fps-base)<.03)return rate(Number(bit[1])/8,1,'選択したビットレート');
 // ProRes target bitrate scaled from Apple's 1920x1080 29.97 fps values.
 // This is a planning estimate, not a measured camera-specific rate.
 const pro={'ProRes 4444 XQ':500,'ProRes 4444':330,'ProRes 422 HQ':220,'ProRes 422':147,'ProRes 422 LT':102,'ProRes 422 Proxy':45}[codec];
 if(pro&&px)return rate(pro/8,Number(px[1])*Number(px[2])/(1920*1080)*fps/29.97,'Apple ProRes target bitrate','generic');
 return null;
}
function recordingDuration(p,d){
 const gb=mediaCapacityGB(d,p),r=recordingDataRate(p,d);
 if(!gb||!r||!(r.lo>0&&r.hi>=r.lo))return null;
 return {short:gb*1000/r.hi/60,long:gb*1000/r.lo/60,...r};
}
function recordingMinutes(m){return m<1?(m*60<1?'1秒未満':Math.floor(m*60)+'秒'):Math.floor(m)+'分'}
function cameraRecMarkup(p){
 const d=state.data,media=d[cameraMediaKey],v=recordingDuration(p,d),gb=mediaCapacityGB(d,p),fixed=fixedMediaCapacity(cameraCanonicalFormat(p,cameraMediaKey,media));
 const unresolved=cameraAliasKeys.some(k=>d[k]&&cameraOfficialNames(p,k).length&&!cameraOfficialNames(p,k).includes(cameraCanonicalFormat(p,k,d[k])));
 const txt=v?'約 '+recordingMinutes(v.short)+(Math.floor(v.short)!==Math.floor(v.long)?'〜'+recordingMinutes(v.long):''):unresolved?'元の規格を紐付け':!media?'—':!gb?'容量を選択':!d.FPS?'FPSを選択':'未確認';
 const sub=v?(v.kind==='generic'?'ProRes目安':'空メディア・概算')+' / '+(Math.abs(v.hi-v.lo)<.01?Math.round(v.hi):Math.round(v.lo)+'〜'+Math.round(v.hi))+' MB/s':'';
 return '<div class="d-field"><div class="d-sub">Rec Time</div><div style="min-height:36px;display:flex;align-items:center;justify-content:center;background:var(--surface,transparent);border:1px solid #9bbabb;border-radius:8px;padding:4px;color:inherit;font-size:16px;font-weight:600;text-align:center" title="'+esc(v?.source||'')+'">'+esc(txt)+'</div>'+(sub?'<small style="display:block;font-size:10px;line-height:1.2;color:inherit;opacity:.75">'+esc(sub)+'</small>':'')+'</div>';
}
function cameraMediaMarkup(p){
 const media=state.data[cameraMediaKey],fixed=fixedMediaCapacity(cameraCanonicalFormat(p,cameraMediaKey,media));
 return dfield(cameraMediaKey,'Media',dselect(cameraMediaKey,cameraChoices(cameraMediaKey))+(media?(fixed!==null?'<small style="display:block;font-size:10px;opacity:.75">計算容量 '+fixed+' GB</small>':'<div style="margin-top:4px"><div class="d-sub">容量（GB）</div>'+dselect(mediaCapacityKey,mediaCapacityChoices(state.data,p),x=>x+' GB')+'</div>'):''));
}
function cameraInputLines(value){return cameraListValues(String(value??'').split(/\r?\n/))}
function cameraRegistrationMarkup(){
 const x=cameraDraft||{name:'',sensor:[],s:[],r:[],modes:[]},modes=cameraSensorModes(x).map(m=>({sensor:cameraDisplayFormat(x,cameraSensorKey,m.sensor),codecs:m.codecs.map(v=>cameraDisplayFormat(x,cameraCodecKey,v)),resolutions:m.resolutions.map(v=>cameraDisplayFormat(x,cameraResKey,v))})),unused=cameraListValues(x.r).filter(c=>!modes.some(m=>m.codecs.includes(c)));
 return '<div class="d-camera-registration"><label>カメラ名<input id="presetCameraName" class="d-input" lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="カメラ名" value="'+esc(x.name)+'"></label><div class="d-camera-mode-heading"><strong>Sensor / Codec / Resolution</strong><button type="button" id="addCameraMode">＋ 組み合わせ</button></div><div id="cameraModeRows">'+(modes.length?modes:[{sensor:'',codecs:[],resolutions:[]}]).map(cameraModeMarkup).join('')+'</div><small class="d-preset-help">既存行の表示名変更は元の規格を保持します。新しい規格は別行を追加してください。Codec、Resolutionは1行に1件。複数の名称変更はデータ欄の「表示名変更」から1件ずつ行えます。</small><label>未分類Codec<textarea class="d-input" rows="2" id="presetCameraCodec" lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="対応関係が未登録のCodec">'+esc(unused.join('\n'))+'</textarea></label><small class="d-preset-help">対応関係がわからない候補は未分類のまま保持します。標準機種はメーカー公式資料で確認できた範囲のみ収録（全FPS・ファームウェア・ライセンス条件は未網羅）。Sensorが空欄の行は対応Sensor未確認です。</small><div class="d-preset-actions"><button id="presetCameraSave">'+(cameraDraft?'更新':'追加')+'</button>'+(cameraDraft?'<button id="presetCameraCancel">キャンセル</button>':'')+'</div></div><div class="d-camera-preset-list">'+cameraLibrary().map(y=>'<div class="d-preset-row d-camera-preset-row"><span>'+esc(y.name)+'<small>Sensor '+cameraListValues(cameraSensorModes(y).map(m=>m.sensor)).length+' / Resolution '+cameraListValues(cameraSensorModes(y).flatMap(m=>m.resolutions)).length+' / Codec '+y.r.length+'</small></span><button data-camera-edit="'+esc(y.id)+'">編集</button>'+(!y.source||!Object.hasOwn(cameraProfiles,y.source)?'<button data-camera-delete="'+esc(y.id)+'">削除</button>':'')+'</div>').join('')+'</div>';
}
function cameraModeMarkup(mode={sensor:'',codecs:[],resolutions:[]}){
 return '<div class="d-camera-mode" data-original-mode="'+esc(JSON.stringify(mode))+'"><div class="d-camera-mode-top"><label>Sensor<input class="d-input" data-camera-sensor lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="例：4K 16:9" value="'+esc(mode.sensor)+'"></label><button type="button" data-camera-mode-delete aria-label="組み合わせを削除">削除</button></div><label>Codec<textarea class="d-input" rows="2" data-camera-codecs lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="例：ARRIRAW">'+esc((mode.codecs||[]).join('\n'))+'</textarea></label><label>Resolution<textarea class="d-input" rows="2" data-camera-resolutions lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="例：4K (4096×2304)">'+esc(mode.resolutions.join('\n'))+'</textarea></label></div>'
}
function readCameraModes(container,p=null,aliases=[]){
 const map=new Map();for(const row of container.querySelectorAll('.d-camera-mode')){const sensor=ogFormatLabel(row.querySelector('[data-camera-sensor]').value.trim()),codecs=cameraInputLines(row.querySelector('[data-camera-codecs]').value),resolutions=cameraInputLines(row.querySelector('[data-camera-resolutions]').value).map(ogFormatLabel);if(!sensor&&!codecs.length&&!resolutions.length)continue;if(p&&row.dataset.originalMode){const old=JSON.parse(row.dataset.originalMode);if(old.sensor&&sensor&&old.sensor!==sensor)cameraAliasAdd(p,aliases,cameraSensorKey,old.sensor,sensor);for(const [k,a,b] of [[cameraCodecKey,old.codecs||[],codecs],[cameraResKey,old.resolutions||[],resolutions]])for(const [from,to] of cameraAliasPairs(a,b))cameraAliasAdd(p,aliases,k,from,to)}const key=JSON.stringify([sensor,[...codecs].sort()]);const previous=map.get(key);map.set(key,{sensor,codecs,resolutions:cameraListValues([...(previous?.resolutions||[]),...resolutions])})}return [...map.values()]
}
function cameraSetFormat(k,value){if(k===cameraMediaKey&&state.data[k]!==value){delete state.data[mediaCapacityKey];manualFields.delete(mediaCapacityKey)}if(value)state.data[k]=value;else delete state.data[k];manualFields.delete(k);manualEditing.delete(k);manualOriginal.delete(k)}
function changeCameraFormat(changed){
 const p=cameraProfile(),d=state.data;if(!p.id)return;
 if(d[changed]&&manualFields.has(changed))return;
 // Keep the newly selected value; preserve compatible selections, clearing only conflicts.
 const keys=[changed,...cameraFormatKeys.filter(k=>k!==changed)],accepted={};
 for(const k of keys){
  if(!d[k]||manualFields.has(k))continue;
  const opts=k===cameraBaseKey?cameraBaseValues(p,accepted).map(v=>baseDisplay(p,v)):k===cameraMediaKey?cameraMediaValues(p,accepted[cameraCodecKey]).filter(m=>cameraMediaAllows(p,m,accepted[cameraCodecKey],accepted[cameraSensorKey])):cameraFormatValues(p,k,accepted);
  if(k===changed||opts.some(v=>cameraCanonicalFormat(p,k,v)===cameraCanonicalFormat(p,k,d[k])))accepted[k]=d[k];else cameraSetFormat(k,'');
 }
}
function changeCamera(){for(let k of [cameraSensorKey,'センサーサイズ','Recフォーマット',cameraMediaKey,mediaCapacityKey,cameraBaseKey,cameraOverdriveKey,'Base ISO','感度 ISO/EI','Total Stop','最明部比率','最暗部比率']){delete state.data[k];manualFields.delete(k)}let p=cameraProfile();if(p.b?.length===1)state.data['Base ISO']=p.b[0];if(p.h!==undefined&&p.l!==undefined)state.data['Total Stop']=String(p.h+p.l);else if(p.t)state.data['Total Stop']=String(p.t)}
function calcStops(d,p){if(arriXtremeOD(p,d).active)return {h:NaN,l:NaN,rh:NaN,rl:NaN,ordered:true};let b=Number(d['Base ISO']||(p.b?.length===1?p.b[0]:NaN)),ei=Number(d['感度 ISO/EI']),t=Number(d['Total Stop']),delta=Math.log2(ei/b);let range=p.eiRanges?.[String(b)]||(!p.eiRanges?[160,p.h===7.4?3200:6400]:null);let ok=!!range&&ei>=range[0]&&ei<=range[1]&&Number.isFinite(p.h)&&Number.isFinite(p.l)&&Math.abs(t-p.h-p.l)<.01&&Number.isFinite(delta)&&p.h+delta>=0&&p.l-delta>=0;let h=ok?p.h+delta:NaN,l=ok?p.l-delta:NaN;let a=Math.log2(ratioNumber(d['最明部比率'])),z=Math.log2(ratioNumber(d['最暗部比率']));let ordered=!(Number.isFinite(a)&&Number.isFinite(z)&&a<z);return {h,l,rh:ordered?h-a:NaN,rl:ordered?l+z:NaN,ordered}}
function stopText(v,sign=''){return Number.isFinite(v)?sign+v.toFixed(1):''}
function remainText(v,i){return !Number.isFinite(v)?'':v<0?Math.abs(v).toFixed(1)+'段超過':v===0?'記録限界に到達':v.toFixed(1)+(i===0?'段開けると残らない':'段閉めると残らない')}
function updateStops(){let s=calcStops(state.data,cameraProfile());for(let [id,v,sign] of [['dHigh',s.h,'+'],['dLow',s.l,'−'],['dRemainH',s.rh,''],['dRemainL',s.rl,'']]){let e=$(id);if(e)e.textContent=stopText(v,sign)}for(let [i,id,v] of [[0,'dRemainH',s.rh],[1,'dRemainL',s.rl]]){let e=$(id);if(e){e.style.color=Number.isFinite(v)&&v<=0?'#c03939':Number.isFinite(v)&&v<=1?'#b7791f':'#47878b';e.nextElementSibling.textContent=remainText(v,i)}}if($('dStopWarning'))$('dStopWarning').hidden=s.ordered}
function clearMeasurements(){for(let k of ['最明部比率','最暗部比率']){delete state.data[k];manualFields.delete(k)}}
function transferIdentityError(d,records,editingId){
 const norm=v=>String(v??'').trim().normalize('NFKC'),cut=norm(d['Cut#']),take=norm(d.Take);
 if(!cut)return 'Cut#を入力してください。';
 if(!take)return 'Takeを入力してください。';
 if(records.some(r=>r.id!==editingId&&norm(r.data?.['Cut#'])===cut&&norm(r.data?.Take)===take))return '既に転記済みです。Takeを変えてください。';
 return ''
}
function transferData(d){const out=Object.fromEntries(Object.entries(d).filter(([k])=>k!=='Clip'&&!stopFields.includes(k)));if(out['距離単位']!=='cm')for(const k of ['距離','END 距離'])if(Object.hasOwn(out,k)&&feetValid(out[k]))out[k]=feetNotation(out[k]);return out}

// Record re-editing uses the stable record ID, never the displayed Cut#.
// Keep the previous draft independent, including its media references.
function editProjectName(){return state.reedit?state.reedit.project:state.project||''}
function editShootDate(){return state.reedit?state.reedit.date:state.date||''}
function draftSnapshot(){return {data:clone(state.data||{}),photos:clone(state.dataPhotos||[]),manual:[...manualFields]}}
function setDraft(d){state.data=clone(d.data||{});state.dataPhotos=clone(d.photos||[]);manualFields=new Set(d.manual||[]);manualEditing.clear();manualOriginal.clear();ratioOpen='';presetOpen=false;lensDraft=null;cameraDraft=null}
// Keep the complete input independently of the list/PDF display projection.
function recordTransferPayload(d,project,date,photos,manual,previous=null){
 const editData=clone(d||{});delete editData['案件名'];delete editData['撮影日'];
 if(previous?.data&&Object.hasOwn(previous.data,'Clip')&&!Object.hasOwn(editData,'Clip'))editData.Clip=clone(previous.data.Clip);
 const data=transferData({...clone(editData),'案件名':project||'','撮影日':date||''});
 const profile=cameraProfile(),od=arriXtremeOD(profile,editData);if(od.active&&od.mode==='AUTO')data[cameraOverdriveKey]='AUTO';
 if(previous?.data&&Object.hasOwn(previous.data,'Clip'))data.Clip=clone(previous.data.Clip);
 return {data,editData,photos:clone(photos||[]),manualFields:[...(manual||[])],editStops:Object.fromEntries(stopFields.filter(k=>Object.hasOwn(editData,k)).map(k=>[k,clone(editData[k])]))};
}
function recordEditorData(record){
 const hasSnapshot=record.editData&&typeof record.editData==='object'&&!Array.isArray(record.editData);
 const d=hasSnapshot?clone(record.editData):{...clone(record.data||{}),...clone(record.editStops||{})};
 delete d['案件名'];delete d['撮影日'];
 return d;
}
async function reeditRecord(id){
 if(transferBusy||resetting||projectBusy)return;
 const record=state.records.find(x=>x.id===id);if(!record)return alert('撮影記録が見つかりません。');
 if(state.reedit?.id===id){renderData();tab(1);$('data').scrollTop=0;return}
 if(state.reedit&&!confirm('現在の再編集内容を破棄して、別のカットを再編集しますか？'))return;
 const previous=draftSnapshot(),oldEdit=state.reedit;
 const original=oldEdit?.original||previous;
 const data=recordEditorData(record);
 state.reedit={id,original,project:record.data?.['案件名']??state.project??'',date:record.data?.['撮影日']??state.date??''};
 setDraft({data,photos:record.photos||[],manual:record.manualFields||[]});
 transferBusy=true;try{if(!await saveCommitted()){state.reedit=oldEdit;setDraft(previous);save();alert('再編集を開始できませんでした。入力内容は保持しています。');return}}finally{transferBusy=false}
 renderData();tab(1);$('data').scrollTop=0;
}
async function endReedit(saveChanges){
 if(transferBusy||resetting||projectBusy)return false;
 const edit=state.reedit;if(!edit)return false;
 const index=state.records.findIndex(x=>x.id===edit.id),old=index>=0?state.records[index]:null;
 if(saveChanges&&!old){alert('元の記録が削除されています。再編集を取り消してください。');return false}
 const working=draftSnapshot();
 if(saveChanges){
  const identityError=transferIdentityError(state.data,state.records,edit.id);if(identityError){alert(identityError);return false}
  const payload=recordTransferPayload(state.data,edit.project,edit.date,state.dataPhotos,manualFields,old);
  state.records[index]={...old,...payload};
 }
 setDraft(edit.original);delete state.reedit;
 transferBusy=true;try{if(!await saveCommitted()){if(saveChanges)state.records[index]=old;state.reedit=edit;setDraft(working);save();alert('保存できませんでした。再編集中の内容は保持しています。');return false}}finally{transferBusy=false}
 tab(2);renderData();$('status').textContent=saveChanges?'再編集した記録を上書きしました':'再編集を取り消しました';return true
}
function reeditBanner(){const edit=state.reedit;if(!edit)return '';const record=state.records.find(x=>x.id===edit.id);const label=record?String(record.data?.['Cut#']||'')+(record.data?.Take?' / Take '+record.data.Take:''):'元の記録がありません';return '<div class="d-reedit-banner"><div><strong>再編集中</strong><span>'+esc(label)+'</span></div><button type="button" id="cancelReedit">再編集を取り消す</button></div>'}

const dataDisplayName=k=>k==='センサーサイズ'?'Resolution':k==='Recフォーマット'?'Codec':k==='フィルター 1'?'Filter①':k==='フィルター 2'?'Filter②':k==='フィルター 3'?'Filter③':k;
const sheetDisplayName=k=>k==='コンバーター'?'Converter':k==='フィルター 1'?'Filter①':k==='フィルター 2'?'Filter②':k==='ND'?'内蔵ND':dataDisplayName(k);
// Existing records and preset keys retain their original names.
function sheetLabelStyle(style,text){
 if(!style||style.text===text)return style;
 if(sheetDisplayName(style.text)!==text||!Array.isArray(style.runs)||!style.text.length)return style;
 const scale=text.length/style.text.length;
 return {...style,text,runs:style.runs.map(r=>({...r,start:Math.round(r.start*scale),end:Math.round(r.end*scale)})).filter(r=>r.end>r.start)}
}

function dval(k,f=''){return state.data[k]??f}
function dlabel(k,n=k,extra=''){return '<div class="d-label"><label><input type="checkbox" data-dkeep="'+esc(k)+'" '+(state.keep[k]?'checked':'')+'><span>'+esc(n)+'</span></label>'+extra+'</div>'}
function dNumeric(k){if(k===cameraBaseKey||k===mediaCapacityKey)return true;let base=k.replace(/^END /,'');return /^(Kh cm|Lh cm|Tilt °|Roll °|FPS|感度 ISO\/EI|シャッター|絞り T\/F|ND|mm数|mm数\/Z値|色温度 K|Tint|距離|Total Stop)$/.test(base)||/ (K|Tint)$/.test(base)||base.endsWith('比率')}
function dSigned(k){return /(?:^| )Tint$|^(?:END )?(?:Tilt|Roll) °$/.test(k)}
function feetNotation(v){v=String(v??'').trim();if(!v||v==='−')return v;let m=v.match(/^(\d+)(?:[.,'′](\d{1,2})["″]?)?(?:\s*ft)?$/i);if(!m)return v;return m[1]+"'"+(m[2]===undefined?'0':String(Number(m[2])))+'"';}
function feetValid(v){v=String(v??'').trim();if(!v)return true;let m=feetNotation(v).match(/^(\d+)'(\d{1,2})"$/);return !!m&&Number(m[2])<=11}
function isFeetField(k){return /^(END )?距離$/.test(k)&&dval('距離単位','Feet')!=='cm'}
function dAffix(k){let b=k.replace(/^END /,'');if(b==='シャッター')return dval('シャッター方式','Angle')==='Speed'?['1/','']:['','°'];if(b==='mm数'||b==='mm数/Z値')return dval('mm数/Z値','mm数')==='Z値'?['Z','']:['','mm'];if(b==='Kh cm'||b==='Lh cm')return ['','cm'];if(b==='Tilt °'||b==='Roll °')return ['','°'];if(b==='距離')return ['',dval('距離単位','Feet')==='cm'?'cm':''];if(b==='色温度 K'||/ K$/.test(b))return ['','K'];return ['','']}
function signedNotation(v){v=String(v??'').trim().replace(/^−/,'-').replace(/^＋/,'+');if(!v||v==='-'||v==='+')return v;return /^[+-]/.test(v)?v:'+'+v}
function dRawInput(k,v){let [pre,post]=dAffix(k);v=String(v??'');if(pre&&v.startsWith(pre))v=v.slice(pre.length);if(post&&v.endsWith(post))v=v.slice(0,-post.length);if(k.endsWith('比率'))v=v.replace(/[×x]$/i,'');return isFeetField(k)?feetNotation(v):dSigned(k)?signedNotation(v):v}
function dStoreInput(k,v){if(k===cameraSensorKey||k===cameraResKey)return ogFormatLabel(v);if(k==='シャッター'&&dval('シャッター方式','Angle')==='Speed')return v?'1/'+v.replace(/^1\//,''):'';return isFeetField(k)?feetNotation(v):dSigned(k)?signedNotation(v):v}
function din(k,placeholder='',mode='text'){let numeric=dNumeric(k),signed=dSigned(k),[pre,post]=dAffix(k),v=dRawInput(k,dval(k));let sign=v.startsWith('-')?'-':'+';if(signed)v=v.replace(/^[+-]/,'');let integer=/^(感度 ISO\/EI|色温度 K|Tint)$/.test(k)||/ (K|Tint)$/.test(k);let input='<input class="d-input" aria-label="'+esc(k)+'" data-dfield="'+esc(k)+'" inputmode="'+(numeric?(integer?'numeric':'decimal'):mode)+'" value="'+esc(v)+'" placeholder="'+esc(placeholder)+'" '+(numeric?'autocomplete="off"':'lang="ja" data-noggy-japanese="1"')+(isFeetField(k)?' data-ink-feet="1"':'')+'>';if(!pre&&!post&&!signed)return input;return '<div class="d-number-wrap'+(signed?' d-signed':'')+'">'+'<div class="d-affix">'+(signed?'<button type="button" class="d-sign" data-sign="'+esc(k)+'" aria-label="正負を切り替え" aria-pressed="'+(sign==='-')+'">'+sign+'</button>':'')+(pre?'<span>'+esc(pre)+'</span>':'')+input+(post?'<span>'+esc(post)+'</span>':'')+'</div></div>'}
function dManualLabel(k,v){v=String(v??'').trim();if(!v)return '手入力';if(k==='シャッター')return dval('シャッター方式','Angle')==='Speed'?(v.startsWith('1/')?v:'1/'+v):(v.endsWith('°')?v:v+'°');if(k==='mm数'||k==='END mm数/Z値')return v.endsWith('mm')?v:v+'mm';if(k.endsWith('比率'))return v==='N'||v.includes('/')||/[×x]$/i.test(v)?v.replace(/x$/i,'×'):Number.isFinite(Number(v))?v+'×':v;return v}
function dManualEditor(k,placeholder='手入力'){return '<div class="d-manual-editor" data-manual-editor="'+esc(k)+'">'+din(k,placeholder)+'</div>'}
function dselect(k,opts,format=x=>x){let v=String(dval(k));if(k===cameraBaseKey&&!manualFields.has(k))v=baseDisplay(cameraProfile(),baseCanonical(v));let a=[...new Set(opts.map(String))],m=manualFields.has(k)||!!v&&!a.includes(v),editing=manualEditing.has(k);return '<select class="d-input" aria-label="'+esc(dataDisplayName(k))+'" data-dselect="'+esc(k)+'" '+(dNumeric(k)?'':'data-noggy-text-select="1"')+'><option value="__clear__" '+(!v&&!editing?'selected':'')+'></option>'+a.map(x=>'<option value="'+esc(x)+'" '+(!m&&!editing&&v===x?'selected':'')+'>'+esc(format(x))+'</option>').join('')+(m&&v?'<option value="__current_manual__" '+(!editing?'selected':'')+'>'+esc(dManualLabel(k,v))+'</option>':'')+(cameraAliasKeys.includes(k)&&v&&cameraOfficialNames(cameraProfile(),k).length?'<option value="__rename_format__">'+(cameraOfficialNames(cameraProfile(),k).includes(cameraCanonicalFormat(cameraProfile(),k,v))?'表示名変更':'元の規格を紐付け')+'</option>':'')+'<option value="__manual__" '+(editing?'selected':'')+'>手入力</option></select>'+(editing?dManualEditor(k):'')}
function dseg(k,opts,def){let v=dval(k,def)||def;return '<div class="d-seg">'+opts.map(([x,n])=>'<button type="button" data-dseg="'+esc(k)+'" data-value="'+esc(x)+'" class="'+(v===x?'chosen':'')+'">'+esc(n)+'</button>').join('')+'</div>'}
function dmode(k){let v=dval(k+' mode',dval('END '+k)?'MOVE':'FIX');return '<select class="d-input" aria-label="'+esc(k)+' 移動方式" data-dmode="'+esc(k)+'"><option value="FIX" '+(v!=='MOVE'?'selected':'')+'>FIX</option><option value="MOVE" '+(v==='MOVE'?'selected':'')+'>START / END</option></select>'}
function moving(k){return dval(k+' mode',dval(k==='mm数'?'END mm数/Z値':'END '+k)?'MOVE':'FIX')==='MOVE'}
function dExposureCell(k,n,control,prep='',note=''){return '<div class="d-exposure-cell">'+dlabel(k,n)+'<div class="d-exposure-prep">'+prep+'</div><div class="d-exposure-control">'+control+'</div><div class="d-exposure-note">'+note+'</div></div>'}
function dExposurePair(left,right){return '<div class="d-exposure-pair">'+left+right+'</div>'}
function dfield(k,n=k,control=din(k)){return '<div class="d-field">'+dlabel(k,n)+control+'</div>'}
function dplain(k,n,control=din(k)){return '<div class="d-field"><div class="d-sub">'+esc(n)+'</div>'+control+'</div>'}
function dmove(k,n,unit){return '<div class="d-box d-field d-motion">'+dlabel(k,n,'<span class="d-unit">'+esc(unit)+'</span>')+dmode(k)+(moving(k)?'<div class="d-grid two">'+dplain(k,'START')+dplain('END '+k,'END')+'</div>':din(k))+'</div>'}
function ratioNumber(v){if(v==='N')return 1;if(!v)return NaN;let p=String(v).replace(/[×x]/g,'').split('/');return p.length===2?Number(p[0])/Number(p[1]):Number(p[0])}
function ratioLabel(v){return v==='N'||v.includes('/')?v:v+'×'}
function lightCard(n){let k=n+'比率',v=String(dval(k)),num=ratioNumber(v),delta=num>0?Math.log2(num):NaN,ds=Number.isFinite(delta)?(delta>0?'+':'')+Number(delta.toFixed(2))+'段':'',a=ratios,menu=ratioOpen===n?'<div class="d-ratio-menu" data-ratio-menu="'+esc(n)+'">'+a.map(x=>'<button type="button" data-ratio="'+esc(n)+'" data-value="'+esc(x)+'" '+(x==='N'?'data-neutral="1"':'')+' class="'+(v===x?'chosen':'')+'">'+esc(ratioLabel(x))+'</button>').join('')+'<button type="button" data-ratio="'+esc(n)+'" data-value="__manual__">手入力</button><button type="button" data-ratio="'+esc(n)+'" data-value="">未入力に戻す</button></div>':'';
return '<div class="d-box d-light">'+dlabel(n,n,'<span class="d-stop" data-stop="'+esc(n)+'">'+esc(ds)+'</span>')+'<button type="button" class="d-ratio-button" data-ratio-open="'+esc(n)+'"><span>'+esc(v?dManualLabel(k,v):'')+'</span><span>⌄</span></button>'+menu+(manualEditing.has(k)?dManualEditor(k,'比率を入力'):'')+(extremes.includes(n)?'':'<div class="d-grid two">'+dplain(n+' K','色温度',dselect(n+' K',dataOptions['色温度 K'],x=>x+'K'))+dplain(n+' Tint','Tint')+'</div>')+'</div>'}
function dataGroups(){let g={'色温度 K':['色温度 K','Tint'],'シャッター':['シャッター','シャッター方式'],'レンズ名':['レンズ名','レンズ種別','レンズ登録ID'],'mm数':['mm数','END mm数/Z値','mm数/Z値','mm数 mode'],'距離':['距離','END 距離','距離単位','距離 mode']};for(let k of ['Kh cm','Lh cm','Tilt °','Roll °'])g[k]=[k,'END '+k,k+' mode'];g['感度 ISO/EI']=['感度 ISO/EI','Base ISO'];g[cameraMediaKey]=[cameraMediaKey,mediaCapacityKey];for(let n of allLights)g[n]=extremes.includes(n)?[n+'比率']:[n+'比率',n+' K',n+' Tint'];return g}
function migrateKeep(){let g=dataGroups();for(let [k,ks] of Object.entries(g))if(state.keep[k]===undefined&&ks.some(x=>state.keep[x]))state.keep[k]=true}

const keepPresetKey='noggy.data.keep-presets.v1';
function keepPresetRows(){try{const rows=JSON.parse(localStorage.getItem(keepPresetKey)||'[]');return Array.isArray(rows)?rows.filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&x.name.trim()&&Array.isArray(x.keys)&&x.keys.every(k=>typeof k==='string')).slice(0,100):[]}catch{return []}}
function writeKeepPresets(rows){try{localStorage.setItem(keepPresetKey,JSON.stringify(rows));return true}catch{alert('プリセットを保存できませんでした。端末の空き容量を確認してください。');return false}}
function keepBoxes(){return Array.from($('data').querySelectorAll('input[data-dkeep]'))}
function checkedKeepKeys(){return [...new Set(keepBoxes().filter(e=>e.checked).map(e=>e.dataset.dkeep))]}
function applyKeepKeys(keys){
 const boxes=keepBoxes(),valid=new Set(boxes.map(e=>e.dataset.dkeep)),next={},groups=dataGroups(),previous=state.keep;
 for(const k of new Set(keys)){if(!valid.has(k))continue;next[k]=true;for(const child of groups[k]||[])next[child]=true}
 state.keep=next;
 if(!save()){state.keep=previous;alert('チェック状態を保存できませんでした。');return false}
 for(const box of boxes)box.checked=!!next[box.dataset.dkeep];
 return true
}
function clearKeepChecks(){if(applyKeepKeys([]))$('status').textContent='チェックをすべて解除しました'}
function openKeepPresets(){
 if(document.getElementById('keepPresetDialog'))return;
 const d=document.createElement('dialog');d.id='keepPresetDialog';d.className='project-dialog d-keep-dialog';d.setAttribute('aria-labelledby','keepPresetTitle');
 d.innerHTML='<h2 id="keepPresetTitle">チェックプリセット</h2><p>リセット時に保持する項目のチェック状態を登録・呼び出しできます。撮影データの値は変更しません。</p><div class="d-keep-current" id="keepPresetCurrent"></div><label class="field">プリセット名<input id="keepPresetName" lang="ja" inputmode="text" data-noggy-japanese="1" maxlength="60" placeholder="例：カメラ基本設定"></label><button type="button" class="primary" id="keepPresetAdd">現在のチェック状態を登録</button><div id="keepPresetRows"></div><p id="keepPresetStatus" class="note" role="status" aria-live="polite"></p><button type="button" id="keepPresetClose">閉じる</button>';
 const q=id=>d.querySelector('#'+id),name=q('keepPresetName'),msg=q('keepPresetStatus'),list=q('keepPresetRows');
 function draw(){q('keepPresetCurrent').textContent='現在のチェック：'+checkedKeepKeys().length+'項目';list.replaceChildren();const rows=keepPresetRows();if(!rows.length){const p=document.createElement('p');p.className='note';p.textContent='登録済みのチェックプリセットはありません。';list.append(p);return}
 for(const row of rows){const item=document.createElement('div');item.className='d-keep-preset-row';const info=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('small');title.textContent=row.name;detail.textContent=row.keys.length+'項目';info.append(title,detail);
 const actions=document.createElement('div');actions.className='d-keep-preset-actions';
 const make=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;actions.append(b)};
 make('適用',()=>{const fresh=keepPresetRows().find(x=>x.id===row.id);if(fresh&&applyKeepKeys(fresh.keys)){d.close();$('status').textContent='プリセット「'+fresh.name+'」を適用しました'}});
 make('更新',()=>{if(!confirm('「'+row.name+'」を現在のチェック状態で上書きしますか？'))return;const rows=keepPresetRows();if(writeKeepPresets(rows.map(x=>x.id===row.id?{...x,keys:checkedKeepKeys()}:x))){draw();msg.textContent='プリセットを更新しました。'}});
 make('削除',()=>{if(!confirm('「'+row.name+'」を削除しますか？ 撮影データは変更されません。'))return;if(writeKeepPresets(keepPresetRows().filter(x=>x.id!==row.id))){draw();msg.textContent='プリセットを削除しました。'}});
 item.append(info,actions);list.append(item)
 }}
 q('keepPresetAdd').onclick=()=>{const value=name.value.trim();if(!value){msg.textContent='プリセット名を入力してください。';return}const rows=keepPresetRows();if(rows.some(x=>x.name===value)){msg.textContent='同じ名前があります。既存のプリセットを更新してください。';return}if(rows.length>=100){msg.textContent='登録できるプリセットは100件までです。';return}if(writeKeepPresets([...rows,{id:uid(),name:value,keys:checkedKeepKeys()}])){name.value='';draw();msg.textContent='プリセットを登録しました。'}};
 q('keepPresetClose').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);draw();d.showModal()
}

const dataProjectCSS=document.createElement('style');dataProjectCSS.textContent=`
#data{background:#f3f7f7;padding:12px 12px 20px}
#data .d-title.d-project-title{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;margin:0 0 10px}
#data .d-title .d-title-name{grid-row:1;grid-column:1;min-width:0}
#data .d-title .d-title-name h1{font-size:20px;letter-spacing:.01em;white-space:nowrap}
#data .d-title .d-title-name small{font-size:10px;letter-spacing:.08em;color:#73878b}
#data .d-reedit-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#e4f1ee;border:1px solid #bfdad6;border-radius:9px;padding:8px 10px;margin:0 0 9px;color:#286f70;font-size:12px}
#data .d-reedit-banner>div{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
#data .d-reedit-banner span{overflow-wrap:anywhere}
#data .d-reedit-banner button{flex:none;min-height:32px;padding:5px 8px;background:#fff;border:1px solid #cbdedd;border-radius:7px;font-size:11px;color:#286f70}
@media print{#data .d-reedit-banner{display:none!important}}
#data .d-title .d-title-actions{grid-row:1;grid-column:2;display:flex;justify-content:flex-end;gap:4px}
#data #clearDataChecks[hidden]{display:none!important}
#data .d-title .d-title-actions button{min-height:29px;padding:4px 7px;font-size:10px;border:1px solid #d8e3e4;border-radius:8px;background:#fff}
#data .d-title .d-project-info{grid-column:1/-1;grid-row:2;display:grid;grid-template-columns:minmax(0,1fr) minmax(112px, .65fr);gap:8px;min-width:0;background:#fff;border:1px solid #dce6e7;border-radius:10px;padding:7px 9px}
#data .d-project-info label{display:flex;flex-direction:column;align-items:stretch;gap:3px;font-size:10px;font-weight:650;color:#597078;min-width:0}
#data .d-project-info .d-input{box-sizing:border-box;display:block;width:100%;max-width:100%;min-width:0;height:31px;min-height:31px;max-height:31px;border-radius:6px;padding:4px 6px;background:#f3f7f7;border:1px solid #d9e4e4;font-size:16px;font-weight:400;line-height:21px}
#data .d-project-info input[type=date]{appearance:none;-webkit-appearance:none;font-size:16px;text-align:left;font-variant-numeric:tabular-nums;overflow:hidden}
#data .d-project-info input[type=date]::-webkit-date-and-time-value{text-align:left;margin:0;min-height:0}
#data .d-project-info input[type=date]::-webkit-datetime-edit{padding:0}
#data .d-project-info input[type=date]::-webkit-calendar-picker-indicator{margin:0;padding:0}
#data .d-heading{font-size:13px;letter-spacing:.025em;margin:15px 0 8px;color:#327b80;display:flex;align-items:center;gap:6px}
#data .d-heading:before{content:'';width:3px;height:13px;border-radius:3px;background:#37898b;flex:none}
#data hr{border-color:#dce5e5;margin:15px 0}
#data .d-grid{gap:8px}
#data #dPhotos .d-photo-grip{top:auto;right:auto;bottom:4px;left:4px;min-height:34px;min-width:44px;display:flex;align-items:center;justify-content:center;padding:3px 8px;border:1px solid #bcd3d5;border-radius:7px;background:#f0f7f7;color:#286f70;font-size:14px;font-weight:650;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;z-index:2}
#data #dPhotos .d-photo-dragging{outline:2px solid #37898b;border-radius:8px;background:#dcefee;opacity:.6}
#data #dPhotos .d-photo-before:after,#data #dPhotos .d-photo-after:after{content:'';position:absolute;top:0;bottom:0;width:4px;background:#37898b;border-radius:2px;pointer-events:none;z-index:3}
#data #dPhotos .d-photo-before:after{left:-3px}#data #dPhotos .d-photo-after:after{right:-3px}
@media print{#data #dPhotos .d-photo-grip{display:none!important}}
#data .d-grid.four{gap:5px}
#data .d-field{gap:4px}
#data .d-label{font-weight:600;color:#29434a}
#data .d-box{background:#e7f0f0;border:1px solid #dce8e8;border-radius:10px;padding:8px;margin:9px 0}
#data .d-input,#data .d-affix{background:#fff;border-color:#d1dfe0;border-radius:8px}
#data .d-affix .d-input{background:transparent;border:0;border-radius:0}
#data .d-stops output{height:37px;border-radius:7px;font-size:20px;color:#327b80}
#data .d-stops #dRemainH,#data .d-stops #dRemainL{height:34px}
#data .d-sub,#data .d-unit{font-size:11px;color:#65787b}
#data .d-seg{background:#e7eeee;border-radius:8px;padding:2px}
#data .d-seg button{border-radius:6px;min-height:24px;padding:3px 5px}
#data .d-seg button.chosen{background:#fff;color:#276f74;box-shadow:0 1px 2px #17343e12}
#data .d-ratio-button{border-radius:8px;min-height:34px}
#data .d-lights{gap:9px}
#data .d-light{margin:0;gap:7px}
#data .d-actions button{border-radius:9px;min-height:40px}
#data .d-memo textarea{background:white}
@media(min-width:750px){#data{padding:24px 30px}#data .d-title .d-project-info{grid-template-columns:minmax(0,1fr) minmax(130px,.45fr)}}
@media print{#data .d-title-actions{display:none!important}#data{background:white}}

.d-keep-dialog{width:min(94vw,520px);max-height:88dvh;overflow:auto}
.d-keep-dialog .d-keep-current{background:#e4f1ee;color:#286f70;border:1px solid #cbdedd;border-radius:8px;padding:9px;font-size:12px;font-weight:650}
.d-keep-dialog #keepPresetRows{display:grid;gap:6px;max-height:36dvh;overflow-y:auto;overscroll-behavior:contain}
.d-keep-dialog .d-keep-preset-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;border:1px solid #d7e3e4;border-radius:9px;padding:8px;background:white}
.d-keep-dialog .d-keep-preset-row>div:first-child{display:grid;gap:3px;flex:1;min-width:80px;overflow-wrap:anywhere}
.d-keep-dialog .d-keep-preset-row small{color:#73878b;font-size:11px}
.d-keep-dialog .d-keep-preset-actions{display:flex;gap:5px;flex:none}
.d-keep-dialog .d-keep-preset-actions button{width:auto;min-height:34px;padding:5px 9px;font-size:12px}
.d-keep-dialog .d-keep-preset-actions button:first-child{background:#47878b;color:#fff;border-color:#47878b}
@media screen and (max-width:420px){#data .d-title .d-title-actions{flex-wrap:wrap;gap:3px;max-width:180px}html body>main>section.page#data .d-title .d-title-actions button{font-size:10px;padding:4px 6px;min-height:30px}}
`;document.head.append(dataProjectCSS);
// Structured lens registrations coexist with legacy name-only presets.
const lensKey='レンズ仕様',lensIdKey='レンズ登録ID';
function lensProfiles(){return (Array.isArray(state.presets[lensKey])?state.presets[lensKey]:[]).filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&['単玉','Zoom'].includes(x.type)&&positiveFocal(x.min)&& (x.type==='単玉'||positiveFocal(x.max)&&Number(x.max)>Number(x.min)))}
function positiveFocal(v){return /^\d+(?:\.\d+)?$/.test(String(v??''))&&Number.isFinite(Number(v))&&Number(v)>0}
function lensSpec(x){const focal=x.type==='Zoom'?x.min+'–'+x.max+'mm':x.min+'mm';if(!positiveFocal(x.openAperture))return focal;const unit=x.apertureUnit==='F'?'F':'T',end=x.type==='Zoom'&&positiveFocal(x.openApertureEnd)&&Number(x.openApertureEnd)!==Number(x.openAperture)?'–'+unit+x.openApertureEnd:'';return focal+' / '+unit+x.openAperture+end}
function lensSelectLabel(x){const focal=x.type==='Zoom'?x.min+'–'+x.max+'mm':x.min+'mm';const name=x.name.trim();const normalized=v=>v.replace(/\s+/g,'').replace(/[–—−~〜～]/g,'-').toLowerCase();return normalized(name).endsWith(normalized(focal))?name:name+' '+focal}
function lensApertureOptions(x){const base=dataOptions['絞り T/F'];if(!x||!positiveFocal(x.openAperture))return base;const min=Number(x.openAperture);const extra=[String(min)];if(x.type==='Zoom'&&positiveFocal(x.openApertureEnd))extra.push(String(Number(x.openApertureEnd)));return [...new Set([...base.filter(v=>Number(v)>=min),...extra])].sort((a,b)=>Number(a)-Number(b))}
function selectedLens(){return lensProfiles().find(x=>x.id===dval(lensIdKey)&&x.name===dval('レンズ名'))}
function clearLensFocal(){for(const k of ['mm数','END mm数/Z値','mm数/Z値','mm数 mode']){delete state.data[k];manualFields.delete(k);manualEditing.delete(k);manualOriginal.delete(k)}}
function selectLensProfile(x){
  clearLensFocal();manualFields.delete('レンズ名');manualEditing.delete('レンズ名');manualOriginal.delete('レンズ名');
  state.data[lensIdKey]=x.id;state.data['レンズ名']=x.name;state.data['レンズ種別']=x.type;
  state.data['mm数/Z値']='mm数';state.data['mm数 mode']='FIX';
  if(x.type==='単玉')state.data['mm数']=String(x.min);
  const aperture=Number(String(dval('絞り T/F')).replace(/^[TF]/i,''));if(positiveFocal(x.openAperture)&&aperture>0&&aperture<Number(x.openAperture)){delete state.data['絞り T/F'];manualFields.delete('絞り T/F');manualEditing.delete('絞り T/F');manualOriginal.delete('絞り T/F');clearMeasurements()}
}
function selectLegacyLens(name){
  if(dval(lensIdKey)||String(dval('レンズ名'))!==name){clearLensFocal();delete state.data['レンズ種別']}
  delete state.data[lensIdKey];state.data['レンズ名']=name;
  manualFields.delete('レンズ名');manualEditing.delete('レンズ名');manualOriginal.delete('レンズ名');
}
function lensSelect(){
  const profiles=lensProfiles(),selected=selectedLens(),name=String(dval('レンズ名')),editing=manualEditing.has('レンズ名');
  const legacy=[...new Set((state.presets['レンズ名']||[]).map(String))].filter(n=>!profiles.some(x=>x.name===n)||(!selected&&n===name));
  if(name&&!selected&&!legacy.includes(name))legacy.push(name);
  return '<select class="d-input" aria-label="Lens" id="dLensSelect"><option value="clear" '+(!name&&!editing?'selected':'')+'>−</option>'+profiles.map(x=>'<option value="lens:'+esc(x.id)+'" '+(!editing&&selected?.id===x.id?'selected':'')+'>'+esc(lensSelectLabel(x))+'</option>').join('')+legacy.map((n,i)=>'<option value="old:'+i+'" data-lens-name="'+esc(n)+'" '+(!editing&&!selected&&name===n?'selected':'')+'>'+esc(n+'（仕様未登録）')+'</option>').join('')+'<option value="manual" '+(editing?'selected':'')+'>手入力</option></select>'+(editing?dManualEditor('レンズ名'):'');
}
function lensRegistrationMarkup(){
  const x=lensDraft||{name:'',type:'単玉',min:'',max:''},zoom=x.type==='Zoom';
  const names=[...new Set((state.presets['レンズ名']||[]).map(String))].filter(n=>!lensProfiles().some(y=>y.name===n));
  return '<div class="d-lens-registration"><label>レンズ名<input id="presetValue" class="d-input" lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="例：Signature Prime" value="'+esc(x.name)+'"></label><div class="d-grid two"><label>焦点距離 / 広角端 (mm)<input id="presetLensMin" class="d-input" inputmode="decimal" placeholder="35" value="'+esc(x.min)+'"></label><label>望遠端 (mm)<input id="presetLensMax" class="d-input" inputmode="decimal" placeholder="Zoomのみ" value="'+esc(zoom?x.max:'')+'"></label></div><small class="d-preset-help">単玉は左のみ、Zoomは両方入力。</small><div class="d-grid two"><label>開放値の種類<select id="presetLensApertureUnit" class="d-input"><option value="T" '+(x.apertureUnit!=='F'?'selected':'')+'>T値</option><option value="F" '+(x.apertureUnit==='F'?'selected':'')+'>F値</option></select></label><label>開放値<input id="presetLensAperture" class="d-input" inputmode="decimal" placeholder="例：1.8" value="'+esc(x.openAperture||'')+'"></label></div><label>望遠端の開放値（可変Zoomのみ）<input id="presetLensApertureEnd" class="d-input" inputmode="decimal" placeholder="例：4.5" value="'+esc(zoom?x.openApertureEnd||'':'')+'"></label><small class="d-preset-help">開放値は任意。固定開放のZoomは望遠端の開放値を空欄にしてください。</small><div class="d-preset-actions"><button id="presetAdd">'+(x.id?'更新':'追加')+'</button>'+(lensDraft?'<button id="presetLensCancel">キャンセル</button>':'')+'</div></div>'+lensProfiles().map(y=>'<div class="d-preset-row"><span>'+esc(y.name)+'<small>'+esc(lensSpec(y))+'</small></span><button data-lens-edit="'+esc(y.id)+'">編集</button><button data-lens-delete="'+esc(y.id)+'">削除</button></div>').join('')+names.map(n=>'<div class="d-preset-row"><span>'+esc(n)+'<small>仕様未登録</small></span><button data-lens-legacy="'+esc(n)+'">仕様登録</button><button data-lens-legacy-delete="'+esc(n)+'">削除</button></div>').join('')+(!lensProfiles().length&&!names.length?'<small>登録済みのレンズはありません</small>':'');
}
function syncRegisteredLens(){
  const x=selectedLens();if(!x)return;
  state.data['レンズ種別']=x.type;
  if(x.type==='単玉'){state.data['mm数']=String(x.min);state.data['mm数/Z値']='mm数';state.data['mm数 mode']='FIX';delete state.data['END mm数/Z値'];manualFields.delete('mm数');manualFields.delete('END mm数/Z値')}
}
const workChoices=[['固定',['FIX']],['移動',['トラックイン','トラックバック','右ドリー','左ドリー']],['高さ',['クレーンアップ','クレーンダウン']],['首振り',['パンライト','パンレフト','チルトアップ','チルトダウン']],['追従',['追っかけ','引っ張り','並走']],['レンズ',['ズームイン','ズームアウト','ドリーズーム']]];
function selectedWorks(d=state.data){return String(d.WORK||'').split(' / ').filter(w=>workChoices.some(g=>g[1].includes(w)))}
const rigNames=['三脚','直線レール','円形レール','スライダー','パンサー','ジブ（クレーン）','ステディ','ジンバル','ハンディ','イージーリグ'];
function rigFields(d){return '<div class="d-sub">使用機材</div><div class="d-seg" style="flex-wrap:wrap">'+rigNames.map(n=>'<button type="button" data-rig="'+n+'" class="'+(d.RIG===n?'chosen':'')+'">'+n+'</button>').join('')+'</div><div class="d-sub">レール</div><div class="d-seg">'+['なし','直線レール','円形レール'].map(n=>'<button type="button" data-rig-rail="'+n+'" class="'+((d.RAIL||'なし')===n?'chosen':'')+'">'+n+'</button>').join('')+'</div>'}
function rigVisual(){const key=workRecord()?.id;return key?((projectWorkMap().rigVisual??={})[key]??={}):{}}
function rigDraft(d,side){const v=rigVisual(),q=workDraft(d),rig=d.RIG,rail=v.rail??(rig==='直線レール'||rig==='円形レール'?rig:d.RAIL||'なし'),curve=rail==='円形レール',floor=260,L=120+(v.length??65)*2,R=45+(v.radius??65)*.7,sy=210-(v.sliderHeight??35),tripod=true;let out='<g data-side-draft="" pointer-events="visiblePainted">',pts=[],labels='';const line=(x,y,X,Y,col,w=2)=>'<path d="M'+x+' '+y+'L'+X+' '+Y+'" stroke="'+col+'" stroke-width="'+w+'" fill="none" stroke-linecap="round"/>',rect=(x,y,w,h,col)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="2" fill="'+col+'"/>',circle=(x,y,r,col)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="2"/>';const gray='#84969c';if(side)out+=line(12,floor,388,floor,gray,1);if(curve){out+='<ellipse cx="200" cy="'+(side?244:200)+'" rx="'+R+'" ry="'+(side?18:R)+'" fill="none" stroke="'+gray+'" stroke-width="3"/><ellipse cx="200" cy="'+(side?244:200)+'" rx="'+(R-12)+'" ry="'+(side?11:R-12)+'" fill="none" stroke="'+gray+'" stroke-width="2"/>'}else if(rail!=='なし'||rig==='スライダー'){let y=side?(rig==='スライダー'?sy:250):200;out+=line(200-L/2,y,200+L/2,y,gray,3)+line(200-L/2,y+(side?5:16),200+L/2,y+(side?5:16),gray,2);if(side&&rig==='スライダー')out+=line(200-L/2,y,200-L/2,floor,gray)+line(200+L/2,y,200+L/2,floor,gray)}
for(const tag of (q.change?['S','E']:['S'])){const end=tag==='E',col=end?'#9bc4c5':'#37898b',pos=v['pos'+tag]??(q.move?(end?78:22):50),a=(pos/100*260-130)*Math.PI/180,base=side?(curve?244+14*Math.sin(a):rail!=='なし'?246:floor):200;let x=curve?200+(R-6)*Math.cos(a):200+(pos-50)*L/100,y=side?base-Math.max(18,Math.min(165,(v['height'+tag]??(end?q.hE:q.hS)??100)*.65)):curve?200+(R-6)*Math.sin(a):200;let support='',flip=!!v['flip'+tag]!==!!v.flipX,sign=flip?-1:1;const tilt=(end?q.tE:q.tS)??0,rot=side?0:panAngle360(v['pan'+tag]);if(side){if(rig==='スライダー'){y=sy-15;support+=rect(x-18,sy-7,36,6,col)}else if(rig==='パンサー'){support+=rect(x-25,base-10,50,7,col)+circle(x-17,base-3,4,col)+circle(x+17,base-3,4,col)+line(x,base-10,x,y+8,col,6)}else if(rig==='ジブ（クレーン）'){const p=x,py=base-40,ang=(v['ang'+tag]??(end?35:10))*Math.PI/180,len=v['len'+tag]??90;x=p+sign*len*Math.cos(ang);y=py-len*Math.sin(ang);support+=rect(p-20,base-8,40,8,col)+line(p,base-8,p,py,col,5)+line(p,py,x,y,col,5)}else if(['ステディ','ジンバル','ハンディ','イージーリグ'].includes(rig)){const p=x-sign*28,head=base-125;support+=circle(p,head,10,col)+line(p,head+13,p,base-55,col,3)+line(p,base-55,p-12,base,col,3)+line(p,base-55,p+12,base,col,3)+line(p,head+20,x,y+8,col,3);if(rig==='ステディ')support+=line(p,base-65,x,y+22,col,3)+line(x,y+8,x,y+36,col,3);if(rig==='ジンバル')support+=line(x-12,y+8,x-12,y+20,col)+line(x-12,y+20,x+10,y+20,col);if(rig==='イージーリグ')support+=line(p-sign*12,base-55,p-sign*12,head-22,col,3)+line(p-sign*12,head-22,x,head-22,col,3)+line(x,head-22,x,y-8,col)}else{if(rail!=='なし'){support+=rect(x-22,base-8,44,5,col)+circle(x-15,base-2,4,col)+circle(x+15,base-2,4,col)}if(tripod)support+=line(x,y+8,x-20,base-8,col)+line(x,y+8,x+20,base-8,col)+line(x,y+8,x,base-8,col);else y=base-18}}else{if(rig==='パンサー')support+=rect(x-22,y-13,44,26,col);else if(rig==='ジブ（クレーン）')support+=line(x-sign*55,y,x,y,col,5);else if(rig==='三脚'||tripod&&rail!=='なし')for(let a of [0,2.094,4.189])support+=line(x,y,x+20*Math.cos(a),y+20*Math.sin(a),col);else if(['ステディ','ジンバル','ハンディ','イージーリグ'].includes(rig))support+=circle(x-sign*22,y,10,col)}
out+=support+'<g transform="translate('+x+' '+y+') rotate('+rot+') scale('+sign+' 1)">'+(side?'<g fill="'+col+'" stroke="'+col+'" transform="scale(1.3)">'+sideCameraLineSVG(v['pan'+tag],tilt+(v['tilt'+tag]??0))+'</g>':rect(-13,-8,23,16,col)+'<path d="M10 -4L19 -8V8L10 4Z" fill="'+col+'"/>')+'</g>';pts.push([x,y]);labels+='<text x="'+Math.max(25,Math.min(375,x))+'" y="'+Math.max(25,y-20-(end&& !q.move?18:0))+'" text-anchor="middle" font-size="10" fill="#17343e">'+tag+(side?' Lh '+((end?q.hE:q.hS)??'—')+'cm / Tilt '+tilt+'°':'')+'</text>'}
if(pts.length===2){const [p,e]=pts,dx=e[0]-p[0],dy=e[1]-p[1],dist=Math.hypot(dx,dy);if(dist>48){const x=p[0]+dx*.25,y=p[1]+dy*.25,X=p[0]+dx*.75,Y=p[1]+dy*.75;out+=line(x,y,X,Y,'#37898b')+'<path d="M-8 -4L0 0L-8 4Z" fill="#37898b" transform="translate('+X+' '+Y+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')"/>'}}return out+labels+'</g>'}
function bindRigPanel(){const r=workRecord();if(!r?.data.RIG||!sideCraneSelected||selectedStamp||drawMode||diagramEraseMode||diagramDataMode)return;const v=rigVisual(),rig=r.data.RIG,host=$('diagram'),panel=document.createElement('div');panel.className='card';const range=(k,min,max,def)=>'<input type="range" style="width:100%;min-width:0" data-rig-value="'+k+'" min="'+min+'" max="'+max+'" value="'+(k.startsWith('pan')?panAngle360(v[k]??def):(v[k]??def))+'">',row=(label,k,min,max,ds,de=ds)=>'<span>'+label+'</span>'+range(k+'S',min,max,ds)+range(k+'E',min,max,de);let fields=row('位置','pos',0,100,22,78)+row('パン','pan',0,360,0)+row('チルト','tilt',-90,90,0);if(rig==='ジブ（クレーン）')fields+=row('アーム上下','ang',-45,85,10,35)+row('アーム伸縮','len',30,150,90);else if(rig!=='スライダー')fields+=row('高さ','height',20,250,workDraft(r.data).hS??100,workDraft(r.data).hE??100);panel.innerHTML='<strong>'+rig+'の編集</strong><div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px"><span>図面調整</span><b>S</b><b>E</b>'+fields+'</div><label>レール<select data-rig-option="rail">'+['なし','直線レール','円形レール'].map(n=>'<option '+((v.rail??(rig.includes('レール')?rig:r.data.RAIL||'なし'))===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label>長さ '+range('length',10,100,65)+'</label><label>半径 '+range('radius',10,100,65)+'</label>'+(rig==='スライダー'?'<label>スライダー高 '+range('sliderHeight',0,100,35)+'</label>':'')+'<button data-rig-reset>リセット</button>';host.querySelector('.diagram-settings-scroll').prepend(panel);host.querySelector('.diagram-settings').classList.remove('idle-settings');host.querySelector('.diagram-settings').classList.add('has-settings');const refresh=()=>{const g=host.querySelector('[data-side-draft]');if(g)g.outerHTML=rigDraft(r.data,workSideView)};panel.querySelectorAll('[data-rig-value]').forEach(el=>{el.oninput=()=>{v[el.dataset.rigValue]=+el.value;refresh()};el.onchange=()=>save()});panel.querySelector('[data-rig-option]').onchange=e=>{v.rail=e.target.value;save();refresh()};panel.querySelector('[data-rig-reset]').onclick=()=>{Object.keys(v).forEach(k=>delete v[k]);save();renderDiagram()}}
function workMarkup(){const selected=selectedWorks();return '<div class="d-box d-field">'+dlabel('WORK','WORK / ワーク')+rigFields(state.data)+workChoices.map(([label,choices])=>'<div class="d-sub">'+esc(label)+'</div><div class="d-seg" style="flex-wrap:wrap">'+choices.map(w=>'<button type="button" data-work="'+esc(w)+'" aria-pressed="'+selected.includes(w)+'" class="'+(selected.includes(w)?'chosen':'')+'">'+esc(w)+'</button>').join('')+'</div>').join('')+'</div>'}
function bindWork(p){p.querySelectorAll('[data-rig],[data-rig-rail]').forEach(b=>b.onclick=()=>{const k=b.dataset.rig?'RIG':'RAIL',v=b.dataset.rig||b.dataset.rigRail;state.data[k]=state.data[k]===v?'':v;save();renderData()});p.querySelectorAll('[data-work]').forEach(b=>b.onclick=()=>{const w=b.dataset.work,old=selectedWorks();const next=old.includes(w)?old.filter(x=>x!==w):w==='FIX'?['FIX']:[...old.filter(x=>x!=='FIX'),w];if(next.length)state.data.WORK=next.join(' / ');else delete state.data.WORK;save();renderData()})}
function renderData(){
migrateKeep();if(!state.reedit)syncRegisteredLens();if(/^0(?:\.0+)?$/.test(String(dval('ND')).trim())){state.data.ND='';manualFields.delete('ND')}let p=$('data'),y=p.scrollTop;
let lens=selectedLens(),zoom=(lens?lens.type==='Zoom':dval('レンズ種別','単玉')==='Zoom'),lensFlexible=!lens||zoom,z=lensFlexible&&dval('mm数/Z値','mm数')==='Z値',mm=z?'Z値':'mm数',mv=lensFlexible&&dval('mm数 mode',dval('END mm数/Z値')?'MOVE':'FIX')==='MOVE';
let sh=dval('シャッター方式','Angle')||'Angle',dist=dval('距離単位','Feet')||'Feet';
let profile=cameraProfile(),pk=cameraPresetKey(presetCategory);let presetPanel=presetOpen?'<div class="d-presets"><strong>プリセット編集</strong><select class="d-input" id="presetCategory">'+presetFields.map(n=>'<option value="'+esc(n)+'" '+(n===presetCategory?'selected':'')+'>'+esc(dataDisplayName(n))+'</option>').join('')+'</select>'+(presetCategory==='カメラ名'?cameraRegistrationMarkup():presetCategory==='レンズ名'?lensRegistrationMarkup():'<div class="d-grid preset-add"><input class="d-input" id="presetValue" inputmode="text" lang="ja" data-noggy-japanese="1" placeholder="登録する値"><button id="presetAdd">追加</button></div>'+((state.presets[pk]||[]).map((v,i)=>'<div class="d-preset-row"><span>'+esc(v)+'</span><button data-preset-edit="'+i+'">編集</button><button data-preset-delete="'+i+'">削除</button></div>').join('')||'<small>登録済みのプリセットはありません</small>'))+'</div>':'';
const heading=n=>'<h2 class="d-heading">'+n+'</h2>';
let focalChoices=state.presets['mm数']||[];
if(lens?.type==='Zoom')focalChoices=[...new Set([String(lens.min),String(lens.max),...focalChoices.filter(v=>positiveFocal(v)&&Number(v)>=Number(lens.min)&&Number(v)<=Number(lens.max)).map(String)])].sort((a,b)=>Number(a)-Number(b));
let mmInput=k=>z||!focalChoices.length?din(k):dselect(k,focalChoices,x=>dManualLabel(k,x));
p.innerHTML='<div class="d-title d-project-title"><div class="d-title-name"><h1>CAMERA DATA</h1></div><div class="d-project-info"><label>案件名<input id="dProjectName" class="d-input" lang="ja" inputmode="text" data-noggy-japanese="1" aria-label="案件名" placeholder="案件名" value="'+esc(editProjectName())+'"></label><label>撮影日<input id="dShootDate" class="d-input" aria-label="撮影日" type="date" value="'+esc(editShootDate())+'"></label></div><div class="d-title-actions"><button id="resetData">↶ リセット</button><button id="keepPresets">プリセット</button><button id="presets">☷ '+(presetOpen?'閉じる':'編集')+'</button></div></div>'+reeditBanner()+presetPanel+
'<div class="d-box d-grid four d-cut-info">'+['Cut#','Take','Reel','バミリNo.'].map(k=>dfield(k)).join('')+'</div>'+
'<div class="d-land-section d-land-setting">'+heading('CAMERA / カメラ')+'<div class="d-grid two d-camera-fields">'+['カメラ名',cameraSensorKey,'センサーサイズ','Recフォーマット'].map(k=>dfield(k,dataDisplayName(k),dselect(k,cameraChoices(k)))).join('')+cameraMediaMarkup(profile)+cameraRecMarkup(profile)+cameraOverdriveMarkup(profile)+'</div>'+
'<div class="d-box d-stops"><div class="d-grid three">'+(arriXtremeOD(profile,state.data).active?'<div class="d-field"><div class="d-sub">Total Stop（OVD）</div><output>11</output><small style="font-size:10px">High/Low配分未確認</small></div>':dfield('Total Stop'))+['High','Low'].map(k=>'<div class="d-field"><div class="d-sub">'+k+'</div><output id="d'+k+'">−</output></div>').join('')+'</div><div class="d-grid two" style="margin-top:10px">'+['白飛びまで','黒潰れまで'].map((k,i)=>'<div class="d-field"><div class="d-sub">'+k+'</div><div style="background:white;border-radius:9px;text-align:center;padding:4px"><output id="dRemain'+(i?'L':'H')+'">−</output><small style="font-size:10px;color:#626b6b;display:block"></small></div></div>').join('')+'</div><small id="dStopWarning" hidden style="color:#c03939">最明部・最暗部の測光値を確認してください。</small></div><hr>'+
heading('EXPOSURE / 撮影設定')+'<div class="d-exposure-grid">'+
dExposurePair(
 dExposureCell(cameraBaseKey,'Base FPS',dselect(cameraBaseKey,cameraChoices(cameraBaseKey)),'',baseRatesByCamera[profile.source||profile.name]?'':'<small style="font-size:11px;color:#626b6b">共通候補・機種の対応は未確認</small>'),
 dExposureCell('FPS','FPS',dselect('FPS',cameraFpsChoices(profile)),'',cameraFpsNote(profile)))+
dExposurePair(
 dExposureCell('感度 ISO/EI','感度 ISO / EI',dselect('感度 ISO/EI',dataOptions['感度 ISO/EI']),((profile.b||[]).length>1?'<div class="d-exposure-baseiso"><span class="d-sub">Base ISO</span>'+dseg('Base ISO',profile.b.map(x=>[x,x]),'__none__')+'</div>':'')),
 dExposureCell('シャッター','シャッター',dselect('シャッター',sh==='Speed'?speedOptions:angleOptions,x=>sh==='Speed'?x:x+'°'),dseg('シャッター方式',[['Angle','角度'],['Speed','速度']],'Angle')))+
dExposurePair(
 dExposureCell('色温度 K','色温度 / Tint','<div class="d-grid two d-exposure-wb">'+dselect('色温度 K',dataOptions['色温度 K'],x=>x+'K')+din('Tint')+'</div>','<div class="d-grid two"><span class="d-sub">K</span><span class="d-sub">Tint</span></div>'),
 dExposureCell('絞り T/F','絞り T/F',dselect('絞り T/F',lensApertureOptions(selectedLens()))))+
dExposurePair(
 dExposureCell('ND','ND',dselect('ND',dataOptions.ND,x=>x+'(ND'+2**Math.round(Number(x)/.3)+'/-'+Math.round(Number(x)/.3)+'step)')),
 dExposureCell('コンバーター','Converter',dselect('コンバーター',converterCatalog.map(x=>x[0]),v=>converterLabel(converterCatalog.find(x=>x[0]===v)))))+
'<div class="d-exposure-pair" style="grid-template-columns:repeat(3,minmax(0,1fr))">'+['フィルター 1','フィルター 2','フィルター 3'].map(k=>dExposureCell(k,dataDisplayName(k),dselect(k,state.presets['フィルター']||[]))).join('')+'</div>'+'</div><hr>'+
'</div><div class="d-land-section d-land-position">'+heading('LENS / POSITION')+dfield('レンズ名','Lens',lensSelect())+
'<div class="d-box d-field">'+dlabel('mm数',mm)+(lensFlexible?'<div class="d-grid two">'+dseg('mm数/Z値',[['mm数','mm数'],['Z値','Z値']],'mm数')+'<select class="d-input" data-dmode="mm数"><option value="FIX" '+(!mv?'selected':'')+'>FIX</option><option value="MOVE" '+(mv?'selected':'')+'>START / END</option></select></div>':'')+
(lens?.type==='単玉'?'<output class="d-input" style="display:flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums">'+esc(lens.min+'mm')+'</output>':mv?'<div class="d-grid two">'+dplain('mm数','START '+mm,mmInput('mm数'))+dplain('END mm数/Z値','END '+mm,mmInput('END mm数/Z値'))+'</div>':mmInput('mm数'))+'</div>'+
'<div class="d-grid two">'+dmove('Kh cm','Kh','cm')+dmove('Lh cm','Lh','cm')+dmove('Tilt °','Tilt','°')+dmove('Roll °','Roll','°')+'</div>'+
'<div class="d-box d-field d-distance">'+dlabel('距離','距離',dseg('距離単位',[['Feet','Feet'],['cm','cm']],'Feet'))+dmode('距離')+(moving('距離')?'<div class="d-grid two">'+dplain('距離','START',din('距離','−'))+dplain('END 距離','END',din('END 距離','−'))+'</div>':din('距離','−'))+'</div>'+'<hr>'+
'</div><div class="d-land-section d-land-lighting">'+heading('LIGHTING / 照明')+'<div class="d-grid two d-lights">'+allLights.map(lightCard).join('')+'</div><hr>'+
'</div><div class="d-field d-memo">'+dlabel('備考','MEMO / 備考')+'<textarea class="d-input" data-dfield="備考" lang="ja" inputmode="text" data-noggy-japanese="1" placeholder="使用機材：&#10;カメラワーク：&#10;移動距離：&#10;その他：">'+esc(dval('備考'))+'</textarea></div>'+
'<div class="d-field d-land-capture">'+dlabel('添付画像')+'<div id="dPhotos" class="d-grid two"></div><input id="dPhotoInput" type="file" accept="image/*" multiple hidden><button class="d-photo-add" id="dPhotoAdd">▧ 画像を選択</button></div>'+
'<div class="d-grid three d-actions"><button id="transfer">'+(state.reedit?'上書き転記':'転記')+'</button><button id="saveData">画像保存</button><button id="saveDataPDF">PDF保存</button></div>'+dataSideMarkup();
p.scrollTop=y;bindWork(p);bindDataSide(p);$('keepPresets').onclick=openKeepPresets;$('clearDataChecks').onclick=clearKeepChecks;
function fitNumeric(el){if(!dNumeric(el.dataset.dfield))return;el.style.fontSize='';let size=parseFloat(getComputedStyle(el).fontSize)||16;const canvas=fitNumeric.canvas||(fitNumeric.canvas=document.createElement('canvas'));let ctx=canvas.getContext('2d'),style=getComputedStyle(el),available=el.clientWidth-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0)-2;let value=el.value||el.placeholder||'';if(available<=0)return;ctx.font=style.fontWeight+' '+size+'px '+style.fontFamily;let w=ctx.measureText(value).width;if(w>available)el.style.fontSize=Math.max(11,Math.floor(size*available/w))+'px'}
const fitAll=()=>p.querySelectorAll('input[data-dfield]').forEach(fitNumeric);p._fitNumbers=fitAll;requestAnimationFrame(fitAll);if(p._numberResize)p._numberResize.disconnect();if(typeof ResizeObserver!=='undefined'){p._numberResize=new ResizeObserver(fitAll);p._numberResize.observe(p)}
p.querySelectorAll('[data-dfield]').forEach(e=>e.oninput=()=>{let raw=e.value;if(dSigned(e.dataset.dfield)){let b=e.closest('.d-number-wrap')?.querySelector('[data-sign]');raw=raw.trim().replace(/^−/,'-').replace(/^＋/,'+');if(/^[+-]/.test(raw)&&b){b.textContent=raw[0];b.setAttribute('aria-pressed',String(raw[0]==='-'));raw=raw.slice(1)}if(e.value!==raw){let pos=e.selectionStart,diff=raw.length-e.value.length;e.value=raw;if(pos!==null)e.setSelectionRange(Math.max(0,pos+diff),Math.max(0,pos+diff))}raw=raw?(b?.textContent==='-'?'-':'+')+raw:''}state.data[e.dataset.dfield]=dStoreInput(e.dataset.dfield,raw);if(manualEditing.has(e.dataset.dfield)){let k=e.dataset.dfield,v=String(dval(k));let sel=Array.from(p.querySelectorAll('[data-dselect]')).find(x=>x.dataset.dselect===k);if(sel){let option=Array.from(sel.options).find(x=>x.value==='__manual__');if(option)option.textContent=v?dManualLabel(k,v):'手入力'}if(k.endsWith('比率')){let n=k.slice(0,-2),button=Array.from(p.querySelectorAll('[data-ratio-open]')).find(x=>x.dataset.ratioOpen===n);if(button)button.firstElementChild.textContent=v?dManualLabel(k,v):'−'}}if(isFeetField(e.dataset.dfield)){e.setCustomValidity(feetValid(raw)||/^\d+[.,'′]$/.test(raw)?'':'インチは0〜11で入力してください');}if(e.tagName==='INPUT')fitNumeric(e);if(['感度 ISO/EI','FPS','シャッター','絞り T/F','ND','コンバーター','フィルター 1','フィルター 2','フィルター 3','カメラ名'].includes(e.dataset.dfield)){clearMeasurements();for(let n of extremes){let b=p.querySelector('[data-ratio-open="'+n+'"] span');if(b)b.textContent='−';let a=p.querySelector('[data-stop="'+n+'"]');if(a)a.textContent='';let f=p.querySelector('[data-dfield="'+n+'比率"]');if(f)f.value=''}}save();updateStops();let n=allLights.find(n=>n+'比率'===e.dataset.dfield);if(n){let r=ratioNumber(e.value),d=Math.log2(r);p.querySelector('[data-stop="'+n+'"]').textContent=r>0?(d>0?'+':'')+Number(d.toFixed(2))+'段':''}});
p.querySelectorAll('input[data-dfield]').forEach(e=>{if(!isFeetField(e.dataset.dfield))return;e.setAttribute('enterkeyhint','done');e.placeholder='8.4';e.addEventListener('focus',()=>{e.value=e.value.replace(/['′]/,'.').replace(/["″]$/,'');fitNumeric(e)});const finishFeet=()=>{let v=e.value.trim();if(/^\d+[.,'′]$/.test(v))v=v.slice(0,-1);if(feetValid(v)){e.value=feetNotation(v);state.data[e.dataset.dfield]=e.value;e.setCustomValidity('');save();fitNumeric(e)}else{e.setCustomValidity('インチは0〜11で入力してください');e.reportValidity()}};e.addEventListener('blur',finishFeet);e.addEventListener('noggy-ink-commit',finishFeet);e.addEventListener('keydown',x=>{if(x.key==='Enter'){x.preventDefault();e.blur()}})});
p.querySelectorAll('[data-sign]').forEach(b=>b.onclick=()=>{let e=Array.from(p.querySelectorAll('[data-dfield]')).find(x=>x.dataset.dfield===b.dataset.sign);if(!e)return;b.textContent=b.textContent==='-'?'+':'-';b.setAttribute('aria-pressed',String(b.textContent==='-'));e.dispatchEvent(new Event('input',{bubbles:true}))});
p.querySelectorAll('[data-dkeep]').forEach(e=>e.onchange=()=>{let k=e.dataset.dkeep;state.keep[k]=e.checked;for(let x of dataGroups()[k]||[])state.keep[x]=e.checked;save()});
function beginManual(k,fromInk=false){manualOriginal.set(k,String(dval(k)));manualFields.add(k);manualEditing.add(k);save();renderData();if(fromInk)return;const input=Array.from(p.querySelectorAll('[data-dfield]')).find(x=>x.dataset.dfield===k);if(!input)return;if(dNumeric(k)){if(window.NoggyNumericInput?.open(input))return}else if(window.NoggyTextInput?.focus(input,true))return;input.focus()}
function finishManual(k,editor){if(!manualEditing.has(k))return;manualEditing.delete(k);let v=String(dval(k)).trim(),original=manualOriginal.get(k);manualOriginal.delete(k);if(k==='ND'&&/^0(?:\.0+)?$/.test(v))v='';state.data[k]=v;if(!v)manualFields.delete(k);let sel=Array.from(p.querySelectorAll('[data-dselect]')).find(x=>x.dataset.dselect===k);if(sel){let opt=Array.from(sel.options).find(x=>x.value==='__current_manual__');if(v){if(!opt){opt=document.createElement('option');opt.value='__current_manual__';sel.insertBefore(opt,Array.from(sel.options).find(x=>x.value==='__manual__'))}opt.textContent=dManualLabel(k,v);sel.value='__current_manual__'}else{opt?.remove();sel.value='__clear__'}}if(sel){let option=Array.from(sel.options).find(x=>x.value==='__manual__');if(option)option.textContent='手入力'}if(k.endsWith('比率')){let n=k.slice(0,-2),button=Array.from(p.querySelectorAll('[data-ratio-open]')).find(x=>x.dataset.ratioOpen===n);if(button)button.firstElementChild.textContent=v?dManualLabel(k,v):'−'}if(editor)editor.remove();if(k==='カメラ名'&&v!==original){changeCamera();save();renderData()}else if(cameraFormatKeys.includes(k)){if(v!==original)changeCameraFormat(k);save();renderData()}else if(k==='レンズ名'||k==='FPS'||k===mediaCapacityKey){save();renderData()}else{save();updateStops()}}
p.querySelectorAll('[data-manual-editor]').forEach(editor=>{let input=editor.querySelector('input'),k=editor.dataset.manualEditor;if(!input)return;input.setAttribute('enterkeyhint','done');input.addEventListener('blur',()=>finishManual(k,editor));input.addEventListener('noggy-ink-commit',()=>finishManual(k,editor));input.addEventListener('noggy-text-commit',()=>finishManual(k,editor));input.addEventListener('noggy-text-cancel',()=>finishManual(k,editor));input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();input.blur()}})});
$('dLensSelect').onchange=e=>{const v=e.target.value;if(v==='manual'){selectLegacyLens('');beginManual('レンズ名');return}if(v.startsWith('lens:')){const x=lensProfiles().find(x=>x.id===v.slice(5));if(x)selectLensProfile(x)}else selectLegacyLens(v==='clear'?'':e.target.selectedOptions[0]?.dataset.lensName||'');save();renderData()};
p.querySelectorAll('[data-dselect]').forEach(e=>e.onchange=event=>{let k=e.dataset.dselect;if(e.value==='__rename_format__'){renameCameraFormat(k);return}if(e.value==='__manual__'){beginManual(k,event?.detail?.noggyInk===true);return}if(e.value==='__current_manual__')return;manualEditing.delete(k);manualOriginal.delete(k);manualFields.delete(k);state.data[k]=e.value==='__clear__'?'':e.value;if(k==='カメラ名')changeCamera();if(k===cameraMediaKey){delete state.data[mediaCapacityKey];manualFields.delete(mediaCapacityKey)}if(cameraFormatKeys.includes(k))changeCameraFormat(k);if(['感度 ISO/EI','FPS','シャッター','絞り T/F','ND','コンバーター','フィルター 1','フィルター 2','フィルター 3'].includes(k)){clearMeasurements()}save();renderData()});
p.querySelectorAll('[data-dseg]').forEach(e=>e.onclick=()=>{let k=e.dataset.dseg,v=e.dataset.value;if(dval(k)===v)return;state.data[k]=v;if(['Base ISO','シャッター方式',cameraOverdriveKey].includes(k))clearMeasurements();if(k==='シャッター方式'){delete state.data['シャッター'];manualFields.delete('シャッター')}if(k==='レンズ種別'&&v==='単玉'){state.data['mm数/Z値']='mm数';state.data['mm数 mode']='FIX';delete state.data['END mm数/Z値']}if(k==='mm数/Z値'){if(!selectedLens()&&v==='Z値')state.data['レンズ種別']='Zoom';delete state.data['mm数'];delete state.data['END mm数/Z値'];manualFields.delete('mm数');manualFields.delete('END mm数/Z値')}if(k==='距離単位'){delete state.data['距離'];delete state.data['END 距離']}save();renderData()});
p.querySelectorAll('[data-dmode]').forEach(e=>e.onchange=()=>{let k=e.dataset.dmode;state.data[k+' mode']=e.value;if(k==='mm数'&&!selectedLens()&&e.value==='MOVE')state.data['レンズ種別']='Zoom';if(e.value==='FIX')delete state.data[k==='mm数'?'END mm数/Z値':'END '+k];save();renderData()});
p.querySelectorAll('[data-ratio-open]').forEach(e=>e.onclick=()=>{ratioOpen=ratioOpen===e.dataset.ratioOpen?'':e.dataset.ratioOpen;renderData();let menu=p.querySelector('[data-ratio-menu]');if(menu){let n=menu.querySelector('[data-neutral]');menu.scrollTop=n.getBoundingClientRect().top-menu.getBoundingClientRect().top+menu.scrollTop-menu.clientHeight/2+n.offsetHeight/2}});
p.querySelectorAll('[data-ratio]').forEach(e=>e.onclick=()=>{let k=e.dataset.ratio+'比率',v=e.dataset.value;ratioOpen='';if(v==='__manual__'){beginManual(k);return}manualEditing.delete(k);manualOriginal.delete(k);manualFields.delete(k);state.data[k]=v;save();renderData()});
$('presets').onclick=()=>{presetOpen=!presetOpen;lensDraft=null;cameraDraft=null;renderData()};if(presetOpen){
$('presetCategory').onchange=e=>{presetCategory=e.target.value;lensDraft=null;cameraDraft=null;renderData()};
if(presetCategory==='カメラ名'){
 $('presetCameraSave').onclick=()=>{const name=$('presetCameraName').value.trim();if(!name)return alert('カメラ名を入力してください。');const all=cameraLibrary(),old=cameraDraft;if(all.some(x=>x.id!==old?.id&&(cameraNameKey(x.name)===cameraNameKey(name)||x.source&&cameraNameKey(x.source)===cameraNameKey(name))))return alert('同じカメラ名が登録済みです。');
 const aliases=old?clone(cameraAliasEntries(old)):[];let modes;try{modes=readCameraModes($('cameraModeRows'),old,aliases)}catch(e){alert(e.message);return}const next={id:old?.id||uid(),name,...(old?.source?{source:old.source}:{}),sensor:cameraListValues(modes.map(x=>x.sensor)),s:cameraListValues(modes.flatMap(x=>x.resolutions)),r:cameraListValues([...cameraInputLines($('presetCameraCodec').value),...modes.flatMap(x=>x.codecs)]),modes};
 state.presets[cameraLibraryKey]=[...cameraLibraryEdits().filter(x=>x.id!==next.id),next];
 if(old){cameraSaveAliases(old,aliases);if(cameraNameKey(state.data['カメラ名'])===cameraNameKey(old.name)){state.data['カメラ名']=name;manualFields.delete('カメラ名');for(const k of cameraAliasKeys)if(state.data[k])state.data[k]=cameraDisplayFormat(old,k,state.data[k])}}
 cameraDraft=null;save();renderData()};
 const modeRows=$('cameraModeRows');$('addCameraMode').onclick=()=>{modeRows.insertAdjacentHTML('beforeend',cameraModeMarkup());modeRows.lastElementChild.scrollIntoView({block:'nearest'})};modeRows.onclick=e=>{const b=e.target.closest('[data-camera-mode-delete]');if(b)b.closest('.d-camera-mode').remove()};
 p.querySelectorAll('[data-camera-delete]').forEach(b=>b.onclick=()=>{const x=cameraLibrary().find(x=>x.id===b.dataset.cameraDelete);if(!x||x.source&&Object.hasOwn(cameraProfiles,x.source)||!confirm('このカメラのプリセットを削除しますか？撮影済みデータは残ります。'))return;state.presets[cameraLibraryKey]=cameraLibraryEdits().filter(y=>y.id!==x.id);if(x.source)state.presets['カメラ名']=cameraListValues(state.presets['カメラ名']).filter(n=>n!==x.source);cameraDraft=null;save();renderData()});
 if($('presetCameraCancel'))$('presetCameraCancel').onclick=()=>{cameraDraft=null;renderData()};
 p.querySelectorAll('[data-camera-edit]').forEach(b=>b.onclick=()=>{const x=cameraLibrary().find(x=>x.id===b.dataset.cameraEdit);if(x){cameraDraft=clone(x);renderData();$('presetCameraName')?.scrollIntoView({block:'nearest'})}});
}else if(presetCategory==='レンズ名'){
  $('presetAdd').onclick=()=>{const name=$('presetValue').value.trim(),min=$('presetLensMin').value.trim(),end=$('presetLensMax').value.trim(),type=end?'Zoom':'単玉',max=end||min;
    if(!name||!positiveFocal(min)||!positiveFocal(max)||type==='Zoom'&&Number(max)<=Number(min))return alert('レンズ名と正しい焦点距離を入力してください（Zoomは広角端＜望遠端）');
    const aperture=$('presetLensAperture').value.trim(),apertureEnd=$('presetLensApertureEnd').value.trim(),apertureUnit=$('presetLensApertureUnit').value==='F'?'F':'T';
    if((aperture&&!positiveFocal(aperture))||(apertureEnd&&(!positiveFocal(apertureEnd)||!aperture||type!=='Zoom')))return alert('開放値は正の数値で入力してください。望遠端の開放値はZoomで広角端の開放値を入力した場合のみ登録できます。');
    const current=lensProfiles(),next={id:lensDraft?.id||uid(),name,type,min:String(Number(min)),max:String(Number(max)),apertureUnit,openAperture:aperture?String(Number(aperture)):'',openApertureEnd:apertureEnd?String(Number(apertureEnd)):''};
    if(current.some(x=>x.id!==next.id&&x.name===next.name&&x.type===next.type&&Number(x.min)===Number(next.min)&&Number(x.max)===Number(next.max)))return alert('同じレンズ仕様が登録済みです');
    state.presets[lensKey]=[...current.filter(x=>x.id!==next.id),next];
    if(lensDraft?.legacy)state.presets['レンズ名']=(state.presets['レンズ名']||[]).filter(n=>n!==lensDraft.legacy);
    if(dval(lensIdKey)===next.id)selectLensProfile(next);
    lensDraft=null;save();renderData();
  };
  if($('presetLensCancel'))$('presetLensCancel').onclick=()=>{lensDraft=null;renderData()};
  p.querySelectorAll('[data-lens-edit]').forEach(e=>e.onclick=()=>{const x=lensProfiles().find(x=>x.id===e.dataset.lensEdit);if(x){lensDraft={...x};renderData()}});
  p.querySelectorAll('[data-lens-delete]').forEach(e=>e.onclick=()=>{const id=e.dataset.lensDelete;if(!confirm('このレンズ登録を削除しますか？'))return;state.presets[lensKey]=lensProfiles().filter(x=>x.id!==id);if(dval(lensIdKey)===id)delete state.data[lensIdKey];lensDraft=null;save();renderData()});
  p.querySelectorAll('[data-lens-legacy]').forEach(e=>e.onclick=()=>{lensDraft={name:e.dataset.lensLegacy,legacy:e.dataset.lensLegacy,type:'単玉',min:'',max:''};renderData()});
  p.querySelectorAll('[data-lens-legacy-delete]').forEach(e=>e.onclick=()=>{state.presets['レンズ名']=(state.presets['レンズ名']||[]).filter(n=>n!==e.dataset.lensLegacyDelete);lensDraft=null;save();renderData()});
}else{
const input=$('presetValue'),add=$('presetAdd');let editIndex=-1;
add.onclick=()=>{let v=input.value.trim();if(v){const values=[...(state.presets[pk]||[])];if(editIndex>=0){values[editIndex]=v;state.presets[pk]=[...new Set(values)]}else state.presets[pk]=[...new Set([...values,v])];save();renderData()}};
p.querySelectorAll('[data-preset-edit]').forEach(e=>e.onclick=()=>{editIndex=Number(e.dataset.presetEdit);input.value=state.presets[pk][editIndex]??'';add.textContent='更新';if(!window.NoggyTextInput?.focus(input,true))input.focus()});p.querySelectorAll('[data-preset-delete]').forEach(e=>e.onclick=()=>{state.presets[pk].splice(+e.dataset.presetDelete,1);save();renderData()})
}}
$('dProjectName').oninput=e=>{if(state.reedit)state.reedit.project=e.target.value;else state.project=e.target.value;save()};$('dShootDate').oninput=e=>{if(state.reedit)state.reedit.date=e.target.value;else state.date=e.target.value;save()};if($('cancelReedit'))$('cancelReedit').onclick=()=>{if(confirm('再編集内容を破棄しますか？ 元の記録は変更されません。'))endReedit(false)};$('resetData').onclick=()=>{if(!confirm('チェックを付けた項目以外を初期化しますか？'))return;let keep=new Set(Object.keys(state.keep).filter(k=>state.keep[k]));for(let [k,ks] of Object.entries(dataGroups()))if(state.keep[k])ks.forEach(x=>keep.add(x));state.data=Object.fromEntries(Object.entries(state.data).filter(([k])=>keep.has(k)));syncRegisteredLens();if(!state.keep['添付画像'])state.dataPhotos=[];manualFields=new Set([...manualFields].filter(k=>keep.has(k)));manualEditing.clear();manualOriginal.clear();ratioOpen='';save();renderData()};
$('transfer').onclick=async()=>{if(transferBusy||resetting||projectBusy)return;if(dval('距離単位','Feet')!=='cm'&&['距離',...(moving('距離')?['END 距離']:[])].some(k=>!feetValid(dval(k))))return alert('距離のインチは0〜11で入力してください');const identityError=transferIdentityError(state.data,state.records,state.reedit?.id);if(identityError)return alert(identityError);for(let k of ['mm数','Kh cm','Lh cm','Tilt °','Roll °','距離'])if((k!=='mm数'||lensFlexible)&&moving(k)&&(!String(dval(k)).trim()||!String(dval(k==='mm数'?'END mm数/Z値':'END '+k)).trim()))return alert(k+' のSTARTとENDを入力してください');if(state.reedit){await endReedit(true);return}state.records.forEach((x,i)=>{if(x.order===undefined)x.order=i});const payload=recordTransferPayload(state.data,state.project,state.date,state.dataPhotos,manualFields);const record={id:uid(),order:Math.max(-1,...state.records.map(x=>Number(x.order)||0))+1,...payload,marked:false,fold:false};state.records.push(record);transferBusy=true;const button=$('transfer');button.disabled=true;try{if(await saveCommitted())$('status').textContent='一覧へ転記済み';else{state.records=state.records.filter(x=>x.id!==record.id);save();alert('転記を保存できませんでした。入力内容は保持しています。プロジェクト保存でバックアップしてください。')}}finally{transferBusy=false;button.disabled=false}};
$('saveData').onclick=async()=>{if(dval('距離単位','Feet')!=='cm'&&['距離',...(moving('距離')?['END 距離']:[])].some(k=>!feetValid(dval(k))))return alert('距離のインチは0〜11で入力してください');save();try{await exportDataPNG()}catch(e){alert('画像保存に失敗しました。空き容量をご確認ください。')}};
$('saveDataPDF').onclick=async()=>{if(dval('距離単位','Feet')!=='cm'&&['距離',...(moving('距離')?['END 距離']:[])].some(k=>!feetValid(dval(k))))return alert('距離のインチは0〜11で入力してください');save();let b=$('saveDataPDF');if(b.disabled)return;b.disabled=true;try{await exportDataPNG('pdf')}catch(e){console.error(e);alert('PDF保存に失敗しました。')}finally{b.disabled=false}};
$('dPhotoAdd').onclick=()=>$('dPhotoInput').click();$('dPhotoInput').onchange=async e=>{let files=[...e.target.files];try{for(let f of files){let id=uid();await mediaOp('readwrite',s=>s.put(f,id));(state.dataPhotos??=[]).push({id,name:f.name});save()}renderData()}catch(err){alert('画像の保存に失敗しました。端末の空き容量を確認してください。')}};
updateStops();renderDataPhotos();
}
function dataSideMarkup(){const icons={transfer:'<path d="M4 12h15m-6-6 6 6-6 6"/><path d="M4 4v16"/>',png:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',pdf:'<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 15h8M8 18h5"/>',reset:'<path d="M4 11a8 8 0 1 1 2 6M4 4v7h7"/>',uncheck:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8"/>'};const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[k]+'</svg>';return '<div class="d-side no-print" id="dataSide"><button id="clearDataChecks" type="button" hidden aria-hidden="true"></button><button class="d-side-toggle" id="dataSideToggle" aria-expanded="false" aria-controls="dataSideMenu" aria-label="操作メニューを開く"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg><span>操作</span></button><div class="d-side-menu" id="dataSideMenu" hidden><div class="d-side-caption">撮影データ<button id="dataSideClose" aria-label="閉じる">×</button></div>'+[['transfer','transfer',state.reedit?'上書き転記':'転記'],['png','saveData','画像保存'],['pdf','saveDataPDF','PDF保存'],['reset','resetData','リセット'],['uncheck','clearDataChecks','チェック全解除']].map(([k,target,label])=>'<button type="button" data-side-action="'+target+'" class="'+(k==='reset'?'d-side-reset':'')+'">'+icon(k)+'<span>'+label+'</span></button>').join('')+'</div></div>'}
function bindDataSide(p){bindMovableSide(p,'data')}
function bindSideOrder(menu,key,layout){
  const actions=[...menu.querySelectorAll(':scope > [data-side-action]')];
  const storageKey='cine-assist-side-order-'+key+(key==='list'?(actions.some(b=>b.dataset.sideAction==='listFormatEdit')?'-single':actions.some(b=>b.dataset.sideAction==='customColumnsOpen')?'-custom':'-list'):'');
  let stored=[];
  try{const value=JSON.parse(localStorage.getItem(storageKey)||'[]');if(Array.isArray(value))stored=value}catch{}
  const rank=b=>{const i=stored.indexOf(b.dataset.sideAction);return i<0?stored.length:i};
  actions.sort((a,b)=>rank(a)-rank(b));
  const rows=actions.map(action=>{
    const row=document.createElement('div');row.className='side-action-row';
    const grip=document.createElement('button');grip.className='side-action-grip';grip.type='button';
    grip.setAttribute('aria-label',action.textContent.trim()+'の並び替え');
    grip.title='ドラッグで並び替え・上下キーで移動';
    grip.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>';
    row.append(action,grip);menu.append(row);
    return row;
  });
  let drag=null,frame=0;
  function persist(){
    rows.forEach(row=>menu.append(row));
    try{localStorage.setItem(storageKey,JSON.stringify(rows.map(row=>row.firstElementChild.dataset.sideAction)))}catch{}
    layout();
  }
  function clear(){
    rows.forEach(row=>row.classList.remove('side-dragging','side-drop-before','side-drop-after'));
  }
  function locate(){
    clear();if(!drag)return;
    drag.row.classList.add('side-dragging');drag.target=null;
    const bounds=menu.getBoundingClientRect();
    if(drag.y<bounds.top-12||drag.y>bounds.bottom+12||drag.x<bounds.left-20||drag.x>bounds.right+20)return;
    const candidates=rows.filter(row=>row!==drag.row).map(row=>({row,rect:row.getBoundingClientRect()}))
      .filter(({rect})=>rect.bottom>bounds.top&&rect.top<bounds.bottom);
    let best=null,distance=Infinity;
    for(const candidate of candidates){
      const r=candidate.rect,d=Math.max(r.top-drag.y,drag.y-r.bottom,0);
      if(d<distance){distance=d;best=candidate}
    }
    if(!best)return;
    drag.target=best.row;drag.after=drag.y>=(best.rect.top+best.rect.bottom)/2;
    best.row.classList.add(drag.after?'side-drop-after':'side-drop-before');
  }
  function scroll(){
    frame=0;if(!drag?.active)return;
    const b=menu.getBoundingClientRect(),edge=24;
    if(drag.x>=b.left-20&&drag.x<=b.right+20&&drag.y>=b.top-12&&drag.y<=b.bottom+12){
      const dy=drag.y<b.top+edge?-6:drag.y>b.bottom-edge?6:0;
      if(dy){menu.scrollTop+=dy;locate()}
    }
    frame=requestAnimationFrame(scroll);
  }
  function finish(commit){
    if(!drag)return;
    const d=drag;drag=null;
    if(frame)cancelAnimationFrame(frame);frame=0;clear();
    try{if(d.grip.hasPointerCapture(d.id))d.grip.releasePointerCapture(d.id)}catch{}
    if(commit&&d.active&&d.target){
      rows.splice(rows.indexOf(d.row),1);
      rows.splice(rows.indexOf(d.target)+(d.after?1:0),0,d.row);
      persist();
    }
  }
  rows.forEach(row=>{
    const grip=row.lastElementChild;
    grip.addEventListener('pointerdown',e=>{
      if(drag||e.button!==0||e.isPrimary===false)return;
      e.preventDefault();drag={row,grip,id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,active:false,target:null};
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      drag.x=e.clientX;drag.y=e.clientY;
      if(!drag.active){if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<5)return;drag.active=true;frame=requestAnimationFrame(scroll)}
      e.preventDefault();locate();
    });
    grip.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId){drag.y=e.clientY;drag.x=e.clientX;if(drag.active)locate();finish(true)}});
    for(const event of ['pointercancel','lostpointercapture'])grip.addEventListener(event,e=>{if(drag?.id===e.pointerId)finish(false)});
    grip.addEventListener('keydown',e=>{
      if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
      e.preventDefault();const index=rows.indexOf(row),next=index+(e.key==='ArrowUp'?-1:1);
      if(next<0||next>=rows.length)return;
      [rows[index],rows[next]]=[rows[next],rows[index]];persist();grip.focus();
    });
  });
  return ()=>finish(false);
}
function bindMovableSide(p,key){const side=$(key+'Side'),toggle=$(key+'SideToggle'),menu=$(key+'SideMenu'),close=$(key+'SideClose');let drag=null,suppress=false,stored;try{stored=JSON.parse(localStorage.getItem('cine-assist-side-'+key)||'null')}catch(e){}let location=stored&&Number.isFinite(stored.x)&&Number.isFinite(stored.y)?{x:Math.max(0,Math.min(1,stored.x)),y:Math.max(0,Math.min(1,stored.y))}:{x:1,y:.45};
const clamp=(v,a,b)=>Math.max(a,Math.min(Math.max(a,b),v));
function bounds(){let pRect=p.getBoundingClientRect(),vv=window.visualViewport,vx=vv?.offsetLeft||0,vy=vv?.offsetTop||0,vw=vv?.width||window.innerWidth,vh=vv?.height||window.innerHeight,w=toggle.offsetWidth||30,h=toggle.offsetHeight||60;let left=Math.max(pRect.left,vx)+2,right=Math.min(pRect.right,vx+vw)-w-2,top=Math.max(pRect.top,vy)+2,bottom=Math.min(pRect.bottom,vy+vh)-h-2;return {left,right:Math.max(left,right),top,bottom:Math.max(top,bottom),w,h}}
function layout(){if(p.hidden||!side.isConnected)return;let b=bounds(),x=b.left+location.x*(b.right-b.left),y=b.top+location.y*(b.bottom-b.top);side.style.left=x+'px';side.style.top=y+'px';side.style.right='auto';if(!menu.hidden){let availableRight=b.right+b.w-(x+b.w),availableLeft=x-b.left,mw=menu.offsetWidth||156,mh=menu.offsetHeight||200;let rightward=availableRight>=mw+4||(availableRight>=availableLeft&&availableLeft<mw+4);let mx=clamp(rightward?x+b.w+4:x-mw-4,b.left,b.right+b.w-mw),my=clamp(y+(b.h-mh)/2,b.top,b.bottom+b.h-mh);menu.style.left=(mx-x)+'px';menu.style.top=(my-y)+'px';menu.style.right='auto';menu.style.maxHeight=Math.max(80,b.bottom+b.h-b.top)+'px'}}
const resetOrderEditor=bindSideOrder(menu,key,layout);
const open=v=>{menu.hidden=!v;if(!v)resetOrderEditor();toggle.setAttribute('aria-expanded',String(v));toggle.setAttribute('aria-label',v?'操作メニューを閉じる（ドラッグで移動）':'操作メニューを開く（ドラッグで移動）');side.classList.toggle('opened',v);layout()};
toggle.title='タップで開閉・ドラッグで移動';toggle.onclick=()=>{if(suppress){suppress=false;return}open(menu.hidden)};close.onclick=()=>open(false);
function begin(e){if(e.button!==0||drag)return;let b=bounds();drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:b.left+location.x*(b.right-b.left),startY:b.top+location.y*(b.bottom-b.top),moved:false};suppress=false;toggle.setPointerCapture(e.pointerId)}
toggle.addEventListener('pointerdown',begin);toggle.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<5)return;drag.moved=true;side.classList.add('dragging');let b=bounds(),x=clamp(drag.startX+dx,b.left,b.right),y=clamp(drag.startY+dy,b.top,b.bottom);location={x:b.right>b.left?(x-b.left)/(b.right-b.left):0,y:b.bottom>b.top?(y-b.top)/(b.bottom-b.top):0};layout()});
function finish(e){if(!drag||drag.id!==e.pointerId)return;suppress=drag.moved;if(drag.moved){try{localStorage.setItem('cine-assist-side-'+key,JSON.stringify(location))}catch(err){}}drag=null;side.classList.remove('dragging');if(suppress)setTimeout(()=>{suppress=false},400)}
toggle.addEventListener('pointerup',finish);toggle.addEventListener('pointercancel',finish);toggle.addEventListener('lostpointercapture',finish);
side.querySelectorAll('[data-side-action]').forEach(b=>b.onclick=()=>{open(false);document.getElementById(b.dataset.sideAction)?.click()});if(p._sideOutside)p.removeEventListener('pointerdown',p._sideOutside,true);p._sideOutside=e=>{if(!menu.hidden&&!side.contains(e.target))open(false)};p.addEventListener('pointerdown',p._sideOutside,true);side.addEventListener('keydown',e=>{if(e.key==='Escape'){open(false);toggle.focus()}});
if(p._sideResize){window.removeEventListener('resize',p._sideResize);window.visualViewport?.removeEventListener('resize',p._sideResize);window.visualViewport?.removeEventListener('scroll',p._sideResize)}p._sideResize=layout;window.addEventListener('resize',layout);window.visualViewport?.addEventListener('resize',layout);window.visualViewport?.addEventListener('scroll',layout);requestAnimationFrame(layout)}
let dataPhotoURLs=[],dataPhotoRender=0,dataPhotosReleased=false;
function moveDataPhoto(photos,id,targetId,after){
 const from=photos.findIndex(p=>p.id===id),target=photos.findIndex(p=>p.id===targetId);
 if(from<0||target<0||from===target)return false;
 const to=target+(after?1:0)-(from<target?1:0);if(to===from)return false;
 const [photo]=photos.splice(from,1);photos.splice(to,0,photo);return true;
}
function bindDataPhotoDrag(host){
 let drag=null,frame=0;
 const cards=()=>[...host.querySelectorAll('[data-photo-id]')];
 function clearMarks(){cards().forEach(el=>el.classList.remove('d-photo-before','d-photo-after'))}
 function locate(){
  if(!drag)return;clearMarks();drag.target=null;
  const bounds=host.getBoundingClientRect();
  if(drag.x<bounds.left-12||drag.x>bounds.right+12||drag.y<bounds.top-12||drag.y>bounds.bottom+12)return;
  let nearest=null,dist=Infinity;
  for(const el of cards()){if(el===drag.item)continue;const b=el.getBoundingClientRect(),dx=Math.max(b.left-drag.x,0,drag.x-b.right),dy=Math.max(b.top-drag.y,0,drag.y-b.bottom),d=dx*dx+dy*dy;if(d<dist){nearest=el;dist=d}}
  if(!nearest)return;const b=nearest.getBoundingClientRect();
  drag.target=nearest.dataset.photoId;drag.after=drag.y<b.top?false:drag.y>b.bottom?true:drag.x>=b.left+b.width/2;
  nearest.classList.add(drag.after?'d-photo-after':'d-photo-before');
 }
 function scrollParent(){let p=host.parentElement;while(p){const y=getComputedStyle(p).overflowY;if(/auto|scroll/.test(y)&&p.scrollHeight>p.clientHeight+1)return p;p=p.parentElement}return document.scrollingElement}
 function autoScroll(){frame=0;if(!drag?.active)return;const p=drag.scroller;if(p){const b=p===document.scrollingElement?{top:0,bottom:window.innerHeight}:p.getBoundingClientRect(),edge=48;let dy=drag.y<b.top+edge?-Math.min(12,(b.top+edge-drag.y)/3):drag.y>b.bottom-edge?Math.min(12,(drag.y-b.bottom+edge)/3):0;if(dy){p.scrollTop+=dy;locate()}}frame=requestAnimationFrame(autoScroll)}
 function clean(){if(frame)cancelAnimationFrame(frame);frame=0;const d=drag;drag=null;clearMarks();if(d){d.item.classList.remove('d-photo-dragging');try{if(d.grip.hasPointerCapture(d.pointer))d.grip.releasePointerCapture(d.pointer)}catch{}}}
 function commit(id,target,after){if(moveDataPhoto(state.dataPhotos||[],id,target,after)){save();renderDataPhotos()}}
 function down(e){const grip=e.target.closest?.('[data-photo-grip]');if(!grip||grip.disabled||e.isPrimary===false||e.button!==0||drag)return;const item=grip.closest('[data-photo-id]');if(!item)return;if(e.cancelable)e.preventDefault();drag={grip,item,id:item.dataset.photoId,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,active:false,target:null,after:false,scroller:scrollParent()};try{grip.setPointerCapture(e.pointerId)}catch{}}
 function move(e){if(!drag||drag.pointer!==e.pointerId)return;drag.x=e.clientX;drag.y=e.clientY;if(!drag.active){if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return;drag.active=true;drag.item.classList.add('d-photo-dragging');frame=requestAnimationFrame(autoScroll)}if(e.cancelable)e.preventDefault();locate()}
 function up(e){if(!drag||drag.pointer!==e.pointerId)return;if(drag.active){drag.x=e.clientX;drag.y=e.clientY;locate()}const d=drag;clean();if(d.active&&d.target)commit(d.id,d.target,d.after)}
 function cancel(e){if(drag&&(!e||e.pointerId===undefined||drag.pointer===e.pointerId))clean()}
 function key(e){const grip=e.target.closest?.('[data-photo-grip]');if(!grip||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;const id=grip.closest('[data-photo-id]')?.dataset.photoId,photos=state.dataPhotos||[],from=photos.findIndex(p=>p.id===id),step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1,target=photos[from+step];if(from<0||!target)return;e.preventDefault();commit(id,target.id,step>0)}
 host.addEventListener('pointerdown',down);host.addEventListener('keydown',key);document.addEventListener('pointermove',move,true);document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',cancel,true);host.addEventListener('lostpointercapture',cancel,true);window.addEventListener('blur',cancel);
 host._photoDragDispose=()=>{clean();host.removeEventListener('pointerdown',down);host.removeEventListener('keydown',key);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);host.removeEventListener('lostpointercapture',cancel,true);window.removeEventListener('blur',cancel);host._photoDragDispose=null};
}
let dataPhotoDragHost=null;
function releaseDataPhotoPreviews(){++dataPhotoRender;dataPhotoDragHost?._photoDragDispose?.();dataPhotoDragHost=null;const count=dataPhotoURLs.length;dataPhotoURLs.forEach(URL.revokeObjectURL);dataPhotoURLs=[];$('dPhotos')?.replaceChildren();dataPhotosReleased=true;return count}
async function renderDataPhotos(){releaseDataPhotoPreviews();if(state.tab!==1)return;dataPhotosReleased=false;let seq=++dataPhotoRender;let host=$('dPhotos');if(!host)return;const photos=[...(state.dataPhotos||[])];for(let [index,f] of photos.entries()){try{let blob=await mediaOp('readonly',s=>s.get(f.id));if(seq!==dataPhotoRender||!host.isConnected)return;if(!blob)continue;let url=URL.createObjectURL(blob);dataPhotoURLs.push(url);let box=document.createElement('div');box.className='d-photo';box.dataset.photoId=f.id;let im=document.createElement('img');im.loading='lazy';im.decoding='async';im.src=url;im.alt=f.name;im.draggable=false;let b=document.createElement('button');b.type='button';b.textContent='×';b.setAttribute('aria-label','画像を外す');b.onclick=()=>{state.dataPhotos=state.dataPhotos.filter(x=>x.id!==f.id);save();renderData()};box.append(im,b);if(photos.length>1){const grip=document.createElement('button');grip.type='button';grip.className='d-photo-grip';grip.dataset.photoGrip='';grip.textContent='⠿ '+(index+1);grip.title='ドラッグして並び替え';grip.setAttribute('aria-label','画像 '+(index+1)+' を並び替え（矢印キーで移動）');box.append(grip)}host.append(box)}catch(e){console.warn('photo unavailable')}}if(seq===dataPhotoRender&&host.isConnected){dataPhotoDragHost=host;bindDataPhotoDrag(host)}}

function exportTimestamp(now = new Date()) {
  return [now.getFullYear(), now.getMonth()+1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(value => String(value).padStart(2, '0')).join('');
}
function exportCutTake(data) {
  const part = value => folderSafe(String(value ?? '').trim() || '未設定');
  return part(data['Cut#']) + '-' + part(data.Take);
}
function projectExportName(label, metadata = state) {
  const date = String(metadata.date || '').replace(/[-/]/g, '') || '撮影日未設定';
  return folderSafe(date) + '_' + folderSafe(String(metadata.project || '').trim() || '案件名未設定') + '_' + label;
}

async function exportDataPNG(format='png'){
 const d={...clone(state.data),'案件名':editProjectName(),'撮影日':editShootDate()},name=exportCutTake(d)+'_'+exportTimestamp()+'_データ',photos=clone(state.dataPhotos||[]),W=1200,pad=48,gap=20;
 const c=document.createElement('canvas');let ctx=c.getContext('2d');c.width=W;c.height=100;ctx.font='32px system-ui,sans-serif';
 const cmds=[],breaks=[];let y=pad;
 const value=k=>String(d[k]??'').trim()||'−';
 function wrap(s,max,font){ctx.font=font;let lines=[];for(const line of String(s).split('\n')){let part='';for(let ch of line){if(part&&ctx.measureText(part+ch).width>max){lines.push(part);part=ch}else part+=ch}lines.push(part)}return lines}
 function txt(s,x,yy,font,color='#17343e'){cmds.push(g=>{g.font=font;g.fillStyle=color;g.textBaseline='top';g.fillText(s,x,yy)})}
 function rect(x,yy,w,h,color){cmds.push(g=>{g.fillStyle=color;g.fillRect(x,yy,w,h)})}
 function title(s){txt(s,pad,y,'bold 30px system-ui','#37898b');y+=52}
 function row(items){let w=(W-2*pad-gap*(items.length-1))/items.length;let prepared=items.map(([n,v])=>({n,lines:wrap(v,w-26,'32px system-ui')}));let h=62+Math.max(...prepared.map(a=>a.lines.length))*40;prepared.forEach((a,i)=>{let x=pad+i*(w+gap);rect(x,y,w,h,'#e4f1f1');txt(a.n,x+13,y+12,'bold 24px system-ui','#45646d');a.lines.forEach((l,j)=>txt(l,x+13,y+50+j*40,'32px system-ui'))});y+=h+gap;breaks.push(y)}
 const move=(k)=>lMove(d,k,({mm数:'mm','Kh cm':'cm','Lh cm':'cm','Tilt °':'°','Roll °':'°'})[k]||'');
 txt('撮影データ',pad,y,'bold 48px system-ui');y+=62;txt('CAMERA DATA',pad,y,'26px system-ui','#45646d');y+=55;
 row(['案件名','撮影日'].map(k=>[k,value(k)]));row(['Cut#','Take','Reel'].map(k=>[k,value(k)]));
 title('CAMERA / カメラ');row(['カメラ名',cameraSensorKey,'センサーサイズ','Recフォーマット'].map(k=>[dataDisplayName(k),value(k)]));
 title('EXPOSURE / 撮影設定');row([['FPS',value('FPS')],['感度 ISO / EI',value('感度 ISO/EI')]]);row([['シャッター',lShutter(d)],['色温度 / Tint',lTint(d,'色温度 K','Tint')]]);row([['絞り T/F',lAperture(d)],['ND',value('ND')]]);row([['Filter①',value('フィルター 1')],['Filter②',value('フィルター 2')],['Filter③',value('フィルター 3')],['Converter',value('コンバーター')]]);
 title('LENS / POSITION');row([['Lens',value('レンズ名')]]);row([[d['レンズ種別']==='Zoom'&&d['mm数/Z値']==='Z値'?'Z値':'mm数',move('mm数')]]);row([['Kh / cm',move('Kh cm')],['Lh / cm',move('Lh cm')]]);row([['Tilt / °',move('Tilt °')],['Roll / °',move('Roll °')]]);row([['距離 / '+(d['距離単位']||'Feet'),move('距離')]]);
 title('LIGHTING / 照明');for(let i=0;i<lights.length;i+=2)row(lights.slice(i,i+2).map(n=>{let v=d[n+'比率'],num=ratioNumber(v);return [n,lRatio(d,n+'比率')+(num>0?'  '+Number(Math.log2(num).toFixed(2))+'段':'')+'\n'+lTint(d,n+' K',n+' Tint')]}));
 row(extremes.map(n=>[n,value(n+'比率')]));title('MEMO / 備考');row([['備考',value('備考')]]);
 if(photos.length){title('添付画像');for(let f of photos){let blob=await mediaOp('readonly',s=>s.get(f.id));if(!blob)continue;let u=URL.createObjectURL(blob);try{let im=await new Promise((resolve,reject)=>{let a=new Image();a.onload=()=>resolve(a);a.onerror=reject;a.src=u});let w=W-2*pad,h=Math.min(720,w*im.naturalHeight/im.naturalWidth),dw=Math.min(w,h*im.naturalWidth/im.naturalHeight),x=pad+(w-dw)/2;cmds.push(g=>g.drawImage(im,x,yPhoto,dw,h));let yPhoto=y;y+=h+gap;breaks.push(y)}catch(e){txt('画像を読み込めません: '+f.name,pad,y,'24px system-ui');y+=44;breaks.push(y)}finally{URL.revokeObjectURL(u)}}}
 let H=Math.ceil(y+pad),scale=Math.min(1,Math.sqrt(15000000/(W*H)),16000/H);c.width=Math.floor(W*scale);c.height=Math.floor(H*scale);ctx=c.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#f3f7f7';ctx.fillRect(0,0,W,H);for(let f of cmds)f(ctx);
 if(format==='pdf'){let blob=await dataCanvasPDF(c,breaks.map(v=>Math.floor(v*scale)));await shareGeneratedFile(blob,name+'.pdf');return}let blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('export');await shareGeneratedFile(blob,name+'.png')
}

// Native PDF download, with A4 page breaks at complete rows where possible.
async function dataCanvasPDF(canvas,breaks){const pw=595.28,ph=841.89,margin=24,width=pw-2*margin,maxHeight=ph-2*margin,pxPerPt=canvas.width/width,maxPixels=Math.floor(maxHeight*pxPerPt);if(maxPixels<1)throw Error('invalid PDF size');let pages=[],start=0;while(start<canvas.height){let limit=Math.min(canvas.height,start+maxPixels),end=limit;if(limit<canvas.height){let candidates=breaks.filter(v=>v>start&&v<=limit);if(candidates.length)end=candidates[candidates.length-1]}if(end<=start)end=limit;let image=document.createElement('canvas');image.width=canvas.width;image.height=end-start;let ctx=image.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,image.width,image.height);ctx.drawImage(canvas,0,start,canvas.width,image.height,0,0,image.width,image.height);let jpeg=await new Promise(resolve=>image.toBlob(resolve,'image/jpeg',.94));if(!jpeg)throw Error('PDF image encoding');pages.push({jpeg,w:image.width,h:image.height});start=end}return assembleDataPDF(pages,pw,ph,margin)}
function assembleDataPDF(pages,pw=595.28,ph=841.89,margin=24,fitPage=false){const parts=[],offsets=[0],enc=new TextEncoder();let pos=0;function add(s){let b=typeof s==='string'?enc.encode(s):s;parts.push(b);pos+=b.size??b.byteLength}function obj(n,s){offsets[n]=pos;add(n+' 0 obj\n');add(s);add('\nendobj\n')}add('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');pages.forEach((p,i)=>{let pw2=p.pw||pw,ph2=p.ph||ph,n=3+i*3,w=fitPage?Math.min(pw2-2*margin,(ph2-2*margin)*p.w/p.h):pw2-2*margin,h=w*p.h/p.w,x=fitPage?(pw2-w)/2:margin;obj(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw2+' '+ph2+'] /Resources << /XObject << /Im0 '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>');offsets[n+1]=pos;add((n+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+p.w+' /Height '+p.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8'+(p.rgb?(p.flate?' /Filter /FlateDecode':''):' /Filter /DCTDecode')+' /Length '+(p.rgb||p.jpeg).size+' >>\nstream\n');add(p.rgb||p.jpeg);add('\nendstream\nendobj\n');let content='q\n'+w.toFixed(3)+' 0 0 '+h.toFixed(3)+' '+x.toFixed(3)+' '+(ph2-margin-h).toFixed(3)+' cm\n/Im0 Do\nQ\n';obj(n+2,'<< /Length '+enc.encode(content).length+' >>\nstream\n'+content+'endstream')});let xref=pos;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(parts,{type:'application/pdf'})}
const customSortValues=['free','schedule','asc','desc','old','reverse'],customFilterValues=['all','unmarked','marked','0','1','2','3','4','5','6','7'];
function customSavedView(s){const v=s.customListView||{};return {sort:customSortValues.includes(v.sort)?v.sort:'free',filter:customFilterValues.includes(v.filter)?v.filter:'all',scroll:Number.isFinite(v.scroll)&&v.scroll>=0?v.scroll:0}}
let single='',filter='',sort=state.listView==='custom'?customSavedView(state).sort:'free',manage=false,recordFilter=state.listView==='custom'?customSavedView(state).filter:'all',palette='',listScroll=0,selectedRecords=new Set(),listPhotoURLs=[],listPhotoVersion=0,listPhotosReady=Promise.resolve();
let customRestoreScroll=state.listView==='custom',customScrollTimer=0;
function rememberCustomView(scroll){
 if(!customListMode()||single||manage||resetting)return;
 const old=customSavedView(state);
 state.customListView={sort,filter:recordFilter,scroll:Number.isFinite(scroll)?Math.max(0,scroll):old.scroll};
}
function flushCustomView(){
 clearTimeout(customScrollTimer);customScrollTimer=0;
 if(state.tab===2&&customListMode()&&!single&&!manage){rememberCustomView($('list').scrollTop)}
}

const listColors=[['デフォルト','#fff','#e4f1f1','#47878b','#a5b7ba'],['ブルー','#edf3fa','#d5e3f3','#a4b9d0','#a4b9d0'],['グリーン','#eef5e9','#dbe8d1','#a9bda0','#a9bda0'],['イエロー','#faf7e7','#eee6c5','#cfc39b','#cfc39b'],['オレンジ','#faf0e6','#efdbc6','#cdb39c','#cdb39c'],['ピンク','#faedf0','#efd7de','#cda9b5','#cda9b5'],['パープル','#f2edf8','#e3d9ef','#b9a9ce','#b9a9ce'],['グレー','#eeeff1','#dfe1e5','#afb4bd','#afb4bd']];
// Label tints keyed to the existing cut palette. [SETTING background/ink, POSITION background/ink].
const customLabelPalettes=[
 ['#d3e2f2','#345e8b','#d3e2f2','#345e8b'],
 ['#cadcf1','#284d75','#c2d5ed','#284a70'],
 ['#cfe1c4','#3b5732','#c7dcbb','#37542e'],
 ['#e9dfa9','#66501a','#e5d79e','#624d20'],
 ['#ebd1b8','#744025','#e7c9ae','#68422c'],
 ['#ebcbd7','#753e53','#e7c1cf','#6c394d'],
 ['#ddcfea','#594175','#d7c7e8','#503c6f'],
 ['#d2d8df','#414d5c','#ccd2da','#404b59']
];
function customLabelPaletteStyle(color){
 const p=customLabelPalettes[Number(color||0)]||customLabelPalettes[0];
 return '--custom-setting-label-bg:'+p[0]+';--custom-setting-label-ink:'+p[1]+';--custom-position-label-bg:'+p[2]+';--custom-position-label-ink:'+p[3];
}
const listCSS=document.createElement('style');listCSS.textContent=
'#list{padding:8px;max-width:850px;color:#17343e}#list .l-title{display:flex;align-items:center;gap:5px;margin-bottom:6px}#list h1{margin:0;font-size:19px;line-height:1.2}#list .l-sub{font-size:11px;color:#52676d;font-weight:650}#list .l-mode{display:grid;justify-items:center;gap:1px;padding:4px 5px;font-size:10px;min-width:34px;line-height:1.1;background:white;color:#81949b;border-color:#d4e3e4}#list .l-mode.active{background:#48a2a4;color:white}#list svg.l-icon{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vertical-align:middle}#list .l-row{display:flex;align-items:center;gap:4px;margin:4px 0;min-width:0}#list .l-row>*{min-width:0}#list .l-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin:4px 0}#list .l-input,#list .l-select{height:30px;min-height:30px;border-radius:22px;border:1px solid #c7d1d2;background:transparent;padding:3px 8px;font-size:12px}#list .l-input[type=date]{display:block;min-width:0;max-width:100%;appearance:none;-webkit-appearance:none}#list .l-control{border-radius:22px;background:transparent;font-size:11px;min-height:30px;padding:3px 8px;white-space:nowrap}#list .l-control.primary{background:#17343e;color:white}#list .l-count{font-size:11px;color:#52676d;margin:4px 0}#list .l-record{position:relative;min-width:0;flex:1;border:1px solid var(--ln);border-radius:6px;overflow:hidden;background:var(--bg);margin:0;cursor:pointer}#list .l-item{display:flex;align-items:center;gap:5px;margin:4px 0}#list .l-head{display:flex;align-items:center;gap:4px;padding:2px 4px;min-height:23px;font-size:13px;font-weight:650;line-height:1.15}#list .l-head .clip{color:#565e61;overflow-wrap:anywhere}#list .l-head button{background:transparent;border:0;padding:0 3px;min-height:23px;color:#45646d}#list input[type=checkbox]{accent-color:#47878b;width:13px;height:13px;margin:0 2px;flex:none}#list .l-table{position:relative}#list .l-cells{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));width:100%;gap:0}#list .l-cell{display:grid;grid-template-rows:auto 1fr;text-align:center;min-width:0;border-top:1px solid var(--ln);border-right:1px solid var(--ln);line-height:1.15}#list .l-cell:last-child{border-right:0}#list .l-cell small{display:block;background:var(--hd);font-size:9px;color:#45646d;padding:1px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#list .l-cell span{display:grid;align-content:center;min-height:14px;padding:1px 1px;font-size:11px;font-weight:500;white-space:pre-line;overflow-wrap:anywhere}#list .l-cut small{background:var(--ct);color:white}#list .l-cross{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}#list .l-palette{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:3px;padding:4px}#list .l-palette button{min-height:23px;padding:0;border-radius:4px}#list .l-manage{background:#e4f1f1;border-radius:8px;padding:5px;font-size:11px}#list .l-grip{touch-action:none;background:none;border:0;padding:2px;min-height:30px;color:#81949b}#list .l-item.drag-over{outline:2px solid #37898b;border-radius:5px}#list .l-item.dragging{opacity:.45}#list .l-selected{outline:2px solid #37898b;outline-offset:-2px}#list .l-export{display:flex;gap:4px;margin-top:5px}#list .l-export button{flex:1;background:#47878b;color:white;border:0;font-size:12px;min-height:30px;padding:4px}#list .l-sheet{padding:8px;background:white}#list .l-sheet h2{text-align:center;font-size:15px;margin:3px 0 12px}#list .l-sheet h3{font-size:11px;color:#47878b;margin:7px 0 3px}#list .l-sheet .l-cells{border-left:1px solid var(--ln);border-bottom:1px solid var(--ln)}#list .l-sheet .l-cell small{font-size:10px;padding:3px 1px}#list .l-sheet .l-cell span{font-size:12px;min-height:20px;padding:3px 1px}#list .l-sheet .l-cell:last-child{border-right:1px solid var(--ln)}#list .l-sheet .l-cells+.l-cells{border-top:0}#list .l-sheet .l-cells+.l-cells .l-cell{border-top:0}#list .l-sheet p{font-size:12px;white-space:pre-wrap;margin:4px 0;border:1px solid var(--ln);padding:5px}#list .l-photos{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;min-width:0}#list .l-photos .l-photo-row{display:grid;grid-template-columns:repeat(var(--photo-cols,1),minmax(0,1fr));gap:5px;align-items:center;justify-items:center;min-width:0}#list .l-photos img{display:block;width:100%;height:auto;min-width:0;max-width:100%;max-height:var(--l-photo-max,220px);object-fit:contain;object-position:center}#list .l-sheet-group{margin-bottom:5px}#list .l-position{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px;text-align:center}#list .l-position th,#list .l-position td{border:1px solid var(--ln);padding:3px 1px;font-weight:500}#list .l-position thead th{background:var(--hd)}#list .l-position tbody th{background:#f0f5f5}#list .l-delete{background:#fff3f3;border:1px solid #e5b1b1;padding:8px;border-radius:8px;font-size:12px}#list .l-delete .danger,#list .l-manage .danger{background:#a33b3b;color:white}#list .l-delete button{font-size:12px}#list .l-delete p{margin:4px 0}#list .l-marked-sheet{position:relative}@media print{#list .l-controls,#list .l-export,#list .l-manage,#list .l-grip,#list .l-select-record,#list .l-head input,#list .l-head button{display:none!important}#list .l-record{break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}#list{padding:0}}';
listCSS.textContent+=`@media print{#list.l-hide-export-converter [data-list-export-section="converter"]{display:none!important}#list.l-hide-export-converter .l-sheet .l-cells:has(>[data-list-export-section="converter"]){--cols:2!important}}`;listCSS.textContent+='#list .l-export-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px;margin:10px 0 5px;border:1px solid #c7d1d2;border-radius:8px;padding:8px;font-size:12px}#list .l-export-options legend{font-weight:650;color:#47878b}#list .l-export-options label{display:flex;align-items:center;gap:5px;min-height:24px}#list .l-export-options small{grid-column:1/-1;color:#52676d}#list .l-sheet .l-export-info .l-cell:last-child{border-right:1px solid var(--ln)}@media print{#list .l-export-options,#list .l-export-info .l-cell:last-child,#list.l-hide-export-lighting [data-list-export-section="lighting"],#list.l-hide-export-memo [data-list-export-section="memo"],#list.l-hide-export-photos [data-list-export-section="photos"],#list.l-hide-export-diagram [data-list-export-section="diagram"]{display:none!important}#list .l-export-info .l-cells{--cols:3!important}#list .l-export-info .l-cell:nth-child(3){border-right:1px solid var(--ln)}}';listCSS.textContent+='#list .l-diagram-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;break-inside:avoid}#list .l-diagram-pair.l-diagram-three{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}#list .l-diagram-pair>div{min-width:0}#list .l-diagram-three img{box-sizing:border-box;height:auto;aspect-ratio:1;object-fit:contain}#list .l-diagram-pair h3{font-size:11px;margin:4px 0}#list .l-diagram-pair img{display:block;width:100%;aspect-ratio:1;object-fit:contain;border:1px solid #a9bec1;background:white}#list .l-diagram-export-choice{display:block;font-size:12px;padding:4px 0}@media print{#list .l-diagram-export-choice{display:none!important}}';listCSS.textContent+=`
#list .l-sheet .l-lens-emphasis .l-cell small{font-size:11px}
#list .l-sheet .l-lens-emphasis .l-cell span{font-size:15px;min-height:27px;line-height:1.3;padding:4px 2px}
#list .l-sheet .l-position{font-size:14px}
#list .l-sheet .l-position th,#list .l-sheet .l-position td{padding:5px 2px;overflow-wrap:anywhere;line-height:1.3}
#list .l-sheet [data-sheet-text]{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.3}
#list .l-sheet .l-cell small[data-sheet-text]{white-space:normal;overflow:visible;text-overflow:clip}
#list .l-sheet .l-cell span[data-sheet-text]{display:block;align-content:normal}
#list .l-sheet .l-cell>small[data-sheet-text],#list .l-sheet .l-cell>span[data-sheet-text],#list .l-sheet .l-position :is(th,td)[data-sheet-text],#list .l-sheet [data-list-export-section="memo"]>p[data-sheet-text]{white-space:nowrap;overflow-wrap:normal;word-break:normal;text-overflow:clip;min-width:0;overflow:hidden}
#list .l-sheet .l-cell>small[data-sheet-text]{text-overflow:clip}
#list .l-sheet .l-format-run{white-space:inherit;overflow-wrap:normal;word-break:normal}
#list .l-sheet .l-format-run{display:inline;font-family:inherit;font-style:inherit;white-space:inherit;line-height:inherit}
#list .l-sheet.l-format-editing [data-sheet-text],#list .l-sheet.l-format-editing [data-sheet-text] *{-webkit-user-select:text!important;user-select:text!important;-webkit-touch-callout:default!important;cursor:text}
#list .l-sheet.l-format-editing [data-sheet-text]{outline:1px dashed #b6cecf;outline-offset:-1px}
#list .l-sheet.l-format-editing [data-sheet-text].l-format-selected{outline:2px solid #37898b;outline-offset:-2px}
#list .l-format-toolbar{position:sticky;top:0;z-index:50;background:#f5f9fa;border:1px solid #9dbdbf;border-radius:8px;padding:8px;margin:5px 0;box-shadow:0 3px 12px #17343e18;font-size:12px}
#list .l-format-toolbar[hidden]{display:none!important}
#list .l-format-toolbar button,#list .l-format-toolbar select{min-height:32px;font-size:12px;padding:4px 7px}
#list .l-format-toolbar .l-format-actions{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
#list .l-format-toolbar .l-format-selection{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1}
#list .l-format-toolbar input[type=color]{width:36px;height:32px;padding:2px;border:1px solid #9dbdbf;border-radius:5px;background:white}
#list .l-format-toolbar .l-format-range{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin:4px 0}
#list .l-format-toolbar .l-format-range select{min-width:0;max-width:44%}
#list .l-format-toolbar button[aria-pressed=true]{background:#37898b;color:white}
#list .l-format-toolbar button:disabled,#list .l-format-toolbar select:disabled{opacity:.45}
@media print{#list .l-format-toolbar{display:none!important}#list .l-sheet [data-sheet-text]{outline:none!important}}
`;listCSS.textContent+=`
#list .l-compact-table .l-cells{grid-template-columns:minmax(0,14fr) minmax(0,17fr) minmax(0,22fr) minmax(0,47fr)}

#list .l-record{touch-action:manipulation;-webkit-touch-callout:none}
#list .l-custom-folded .l-custom-table{display:none!important}#list .l-fold-note{font-size:10px;color:#597078;font-weight:400;white-space:nowrap}#list .l-fold-button{min-width:28px;min-height:28px!important;display:inline-flex;align-items:center;justify-content:center}#list .l-custom-folded .l-head{min-height:32px;background:var(--hd)}#list .l-batch-actions{display:flex;gap:4px;flex-wrap:wrap;margin:5px 0}#list .l-batch-actions button{display:flex;align-items:center;justify-content:center;gap:3px;min-height:32px;padding:3px 8px;border-radius:7px;background:white;border:1px solid #b6cecf;font-size:11px;color:#286f70}#list .l-batch-actions button:disabled{opacity:.45}.l-batch-dialog{width:min(88vw,360px);box-sizing:border-box;padding:14px;border:1px solid #cbdcdc;border-radius:12px;color:#17343e;background:white}.l-batch-dialog h3{margin:0 0 6px;font-size:16px}.l-batch-dialog p{font-size:12px;margin:4px 0 10px}.l-batch-palette{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.l-batch-palette button{display:flex;align-items:center;gap:6px;border:1px solid;min-height:42px;padding:6px;border-radius:8px;font-size:12px}.l-batch-palette span{width:20px;height:20px;border-radius:4px;border:1px solid #a5b7ba}.l-batch-dialog [data-cancel]{width:100%;margin-top:10px;min-height:36px}@media print{#list .l-item:has(.l-custom-folded){display:none!important}}#list .l-head .l-grip{width:32px;min-width:32px;min-height:28px;padding:2px 5px;touch-action:none;cursor:grab;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none;color:#526e78}
#list .l-head .l-grip:disabled{opacity:.28;cursor:default}
#list .l-head .l-grip.l-grip-active{color:#37898b;cursor:grabbing}
#list .l-item{position:relative}
#list .l-item.l-drop-before:before,#list .l-item.l-drop-after:after{content:'';position:absolute;left:0;right:0;height:3px;border-radius:2px;background:#37898b;z-index:4;pointer-events:none}
#list .l-item.l-drop-before:before{top:-3px}#list .l-item.l-drop-after:after{bottom:-3px}
#list .l-cut-time{font-size:13px;font-weight:650;color:#24464d;font-variant-numeric:tabular-nums;padding:0 4px}
.l-cut-menu{width:min(88vw,320px);box-sizing:border-box;border:1px solid #b8d1d1;border-radius:12px;padding:10px;background:#fff;color:#17343e;box-shadow:0 5px 20px #17343e24}
.l-cut-menu::backdrop{background:#17343e40}
.l-cut-menu-head{display:flex;align-items:center;justify-content:space-between;padding:2px 4px 6px;font-size:13px}
.l-cut-menu-head button{border:0;background:transparent;padding:3px 8px;font-size:20px;min-height:30px}
.l-cut-menu>button{display:flex;align-items:center;gap:8px;width:100%;border:0;border-top:1px solid #e2ebeb;border-radius:6px;background:#fff;text-align:left;color:#17343e;min-height:44px;padding:8px;font-size:14px}
.l-cut-menu svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.l-cut-menu h3{margin:0 0 8px;font-size:16px}.l-cut-menu-note{font-size:12px;color:#526e78;margin:4px 0 8px}
.l-cut-time-fields{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center;text-align:center;font-size:20px}.l-cut-time-fields select{width:100%;min-height:44px;box-sizing:border-box;font-size:18px;text-align:center;font-variant-numeric:tabular-nums}
.l-cut-menu-actions{display:flex;justify-content:flex-end;gap:5px;margin-top:12px}.l-cut-menu-actions button{font-size:12px;padding:5px 8px;min-height:35px}.l-cut-menu-actions .primary{background:#37898b;color:white}
.l-cut-copy-note{position:fixed;z-index:10000;bottom:80px;left:50%;transform:translateX(-50%);max-width:90vw;width:max-content;padding:10px 14px;border-radius:9px;background:#233c44;color:white;font-size:12px;pointer-events:none}
#list .l-compact-table .l-cells{width:100%}
#list .l-compact-table .l-cell{height:60px;box-sizing:border-box;grid-template-rows:15px minmax(0,1fr);overflow:hidden;min-width:0}
#list .l-compact-table .l-cell small{height:15px;padding:0;box-sizing:border-box;overflow:hidden;line-height:1.1}
#list .l-compact-table .l-compact-fit{min-width:0;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;height:100%}
#list .l-compact-table .l-compact-ink{display:inline-block;flex:none;white-space:nowrap;line-height:1.15;width:max-content;max-width:none}
#list .l-compact-table .l-cell .l-compact-text,#list .l-compact-table .l-cell .l-compact-separator{display:inline;min-height:0;padding:0;font-size:inherit;font-weight:inherit;white-space:nowrap;overflow-wrap:normal}
#list .l-compact-table .l-format-run{display:inline;font-family:inherit;line-height:inherit;white-space:nowrap}
#list .l-compact-table .l-compact-value{font-size:14px;font-weight:600}
#list .l-compact-table .l-compact-position-lines{display:grid;grid-template-rows:repeat(2,minmax(0,1fr));min-height:0}
#list .l-compact-table .l-compact-position-line{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.13fr);min-height:0;align-items:center}
#list .l-compact-table .l-compact-part{font-size:12px;font-weight:500}
#list .l-compact-table .l-compact-part .l-compact-text:first-child{color:#45646d;font-weight:600}
#list .l-compact-table .l-compact-part .l-compact-text+.l-compact-text{margin-left:2px}
@media(max-width:480px){#list .l-compact-table .l-cells{grid-template-columns:minmax(0,13fr) minmax(0,15fr) minmax(0,22fr) minmax(0,50fr)}#list .l-compact-table .l-compact-value{font-size:12px}#list .l-compact-table .l-compact-part{font-size:10px}}
#list .l-compact-table.l-compact-has-exposure .l-cells{grid-template-columns:minmax(0,11fr) minmax(0,13fr) minmax(0,18fr) minmax(0,29fr) minmax(0,29fr)}

#list .l-compact-exposure-grid{display:grid;grid-template-rows:repeat(2,minmax(0,1fr));min-width:0;min-height:0;overflow:hidden;font-size:var(--exposure-size,10px)}
#list .l-compact-exposure-line{display:flex;align-items:center;justify-content:center;min-height:0;min-width:0;overflow:hidden}
#list .l-compact-exposure-ink{display:flex;align-items:center;justify-content:space-evenly;flex:none;width:max-content;max-width:none;gap:.45em;font-size:inherit;font-weight:500;line-height:1.15;white-space:nowrap}
#list .l-compact-exposure-entry{display:flex;align-items:baseline;gap:.13em;flex:none;white-space:nowrap}
#list .l-compact-exposure-entry .l-compact-text:first-child{color:#45646d;font-weight:600}
@media(max-width:480px){#list .l-compact-table.l-compact-has-exposure .l-cells{grid-template-columns:minmax(0,10fr) minmax(0,12fr) minmax(0,16fr) minmax(0,31fr) minmax(0,31fr)}#list .l-compact-exposure-grid{font-size:var(--exposure-size,10px)}}
@media print{#list .l-record:has(.l-compact-table) .l-head{display:none!important}}

#list .l-title #modeCustom{min-width:64px;flex:none;white-space:nowrap}
#list .l-custom-panel{border:1px solid #d7e3e4;background:white;border-radius:9px;padding:7px 9px;margin:6px 0}
#list .l-custom-panel-head{display:flex;justify-content:space-between;align-items:center;gap:6px;color:#17343e;font-size:12px}
#list .l-custom-panel-head button{min-height:32px;padding:4px 9px;font-size:11px;background:#e4f1ee;color:#286f70;border:1px solid #cbdedd;border-radius:7px}
#list .l-custom-panel small{display:block;margin-top:4px;font-size:10px;color:#73878b;overflow-wrap:anywhere}
html body #list .l-custom-table .l-cells{grid-template-columns:var(--custom-tracks);gap:0}
html body #list .l-custom-table .l-cell{height:var(--custom-pdf-row-height,60px);min-height:var(--custom-pdf-row-height,60px);max-height:var(--custom-pdf-row-height,60px);grid-template-rows:15px minmax(0,1fr);padding:0}
html body #list .l-custom-table .l-cell small{font-size:var(--custom-label);padding-inline:var(--custom-pad)}
html body #list .l-custom-table .l-compact-value{font-size:var(--custom-font);padding-inline:var(--custom-pad);box-sizing:border-box}
html body #list .l-custom-table .l-compact-value .l-compact-ink,html body #list .l-custom-table .l-compact-value .l-compact-text{white-space:pre;line-height:1.15}
#list .l-custom-photo{width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center}
#list .l-custom-thumb{display:block;width:100%;height:100%;object-fit:contain}
#list .l-custom-thumb:not([src]){visibility:hidden}
.l-custom-dialog{width:min(94vw,640px);max-height:88dvh;overflow-y:auto}
.l-custom-dialog .l-custom-order{padding:8px;border-radius:8px;background:#e4f1ee;color:#286f70;font-size:12px;overflow-wrap:anywhere;max-height:90px;overflow:auto}
.l-custom-dialog .l-custom-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:5px;max-height:42dvh;overflow:auto;overscroll-behavior:contain;padding:4px 0}
.l-custom-dialog .l-custom-options label{display:flex;align-items:center;gap:6px;min-height:34px;padding:5px 6px;border:1px solid #d7e3e4;border-radius:7px;font-size:12px;background:white}
.l-custom-dialog .l-custom-options input{accent-color:#47878b;width:17px;height:17px;flex:none}
.l-custom-dialog .l-custom-options span{flex:1;min-width:0;overflow-wrap:anywhere}
.l-custom-dialog .l-custom-rank{font-size:10px;color:#286f70;font-weight:700}
.l-custom-dialog .l-custom-dialog-actions{display:flex;gap:6px}
.l-custom-dialog .l-custom-dialog-actions button{flex:1}
@media screen and (max-width:430px){html body>main>section.page#list .l-title{flex-wrap:wrap;gap:4px}html body>main>section.page#list .l-title>.grow{flex:1 0 100%}#list .l-title .l-mode{flex:1;display:flex;justify-content:center;align-items:center;gap:4px;min-height:32px}}

#list .l-custom-photo>button.l-custom-photo-edit{display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;overflow:hidden;touch-action:manipulation}
#list .l-custom-photo>button.l-custom-photo-edit:focus-visible{outline:2px solid #47878b;outline-offset:-2px}
#list .l-custom-photo>button.l-custom-photo-edit:active{background:#e4f1ee}
.l-custom-capture-current{padding:8px;border-radius:8px;background:#e4f1ee;color:#286f70;font-size:12px;overflow-wrap:anywhere}

#list .l-custom-fit{height:100%;min-height:0;min-width:0;overflow:hidden;display:flex;justify-content:center;align-items:center;padding:0 var(--custom-pad);box-sizing:border-box;color:#17343e}
#list .l-custom-fit .l-custom-inner{flex:none;width:max-content;max-width:none;line-height:1.12;text-align:center;font-size:var(--custom-font);letter-spacing:normal}
#list .l-custom-fit .l-custom-inner .l-compact-text{display:inline;white-space:inherit;font-size:inherit;font-weight:500;line-height:inherit;padding:0;min-height:0;color:#17343e}
#list .l-custom-fit .l-custom-inner .l-custom-label-ink{color:#56757c;font-weight:600}
#list .l-custom-fit[data-custom-fit="setting"] .l-custom-inner,#list .l-custom-fit[data-custom-fit="position"] .l-custom-inner{text-align:left;white-space:nowrap}
#list .l-custom-fit[data-custom-fit="setting"] .l-custom-inner{display:flex;flex-direction:column;justify-content:space-evenly;gap:0}
#list .l-custom-setting-row{display:flex;justify-content:space-between;align-items:flex-start;gap:.65em;min-width:0}
#list .l-custom-setting-item{display:flex;align-items:baseline;gap:.23em;flex:none}
#list .l-custom-resolution-split [data-setting-id="resolution"]{flex-direction:column;align-items:flex-start;gap:0}
#list .l-custom-fit[data-custom-fit="position"] .l-custom-inner{display:flex;align-items:stretch;justify-content:space-between;gap:.55em}
#list .l-custom-position-col{display:flex;flex-direction:column;justify-content:space-evenly;gap:0;flex:none}
#list .l-custom-position-block{display:flex;align-items:flex-start;gap:.22em;white-space:nowrap}
#list .l-custom-position-values{display:flex;flex-direction:column;align-items:flex-start;min-width:0}
#list .l-custom-shortline{display:flex;align-items:baseline;gap:.24em;white-space:nowrap;justify-content:center}
#list .l-custom-position-values .l-custom-shortline{justify-content:flex-start}
#list .l-custom-shortline>.l-custom-label-ink{display:inline-block;min-width:.72em;text-align:left}
#list .l-custom-fit[data-custom-fit="lens"] .l-custom-inner{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:1px}
#list .l-custom-lens-name{font-weight:500;white-space:nowrap!important;overflow:visible;max-width:100%;flex:none;text-align:center}
#list .l-custom-fit .l-custom-lens-name .l-compact-text{display:inline-block;white-space:nowrap!important;overflow-wrap:normal;word-break:normal;max-width:none;text-overflow:clip;overflow:visible;font-weight:600}
#list .l-custom-focal-values{display:flex;flex-direction:column;align-items:flex-start;width:max-content;max-width:none;flex:none;gap:0;white-space:nowrap;line-height:1.13}
#list .l-custom-fit .l-custom-focal-values .l-compact-text:not(.l-custom-label-ink){font-weight:650}
#list .l-custom-fit .l-custom-wrap{white-space:pre-wrap;overflow-wrap:anywhere}
#list .l-custom-wrap .l-custom-lens-name{white-space:nowrap!important;overflow-wrap:normal}
#list .l-custom-fit[data-custom-fit="text"] .l-custom-inner{white-space:pre-wrap;overflow-wrap:anywhere}
#list .l-custom-fit[data-custom-fit="cut"] .l-custom-inner,#list .l-custom-fit[data-custom-fit="cut"] .l-compact-text{white-space:nowrap!important;overflow-wrap:normal!important;word-break:normal!important;max-width:none;text-overflow:clip;overflow:visible}
#list .l-custom-fit[data-custom-fit="cut"] .l-compact-text{display:inline-block}
#list .l-custom-fit[data-custom-fit="exposure"]{justify-content:flex-start}#list .l-custom-fit[data-custom-fit="exposure"] .l-custom-inner{text-align:left}#list .l-custom-exposure-pair{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:0;white-space:nowrap}
#list .l-custom-exposure-stack .l-custom-exposure-pair{flex-direction:column;align-items:flex-start;gap:0}
#list .l-custom-exposure-stack .l-custom-slash{display:none!important}
#list .l-custom-tight .l-custom-setting-row,#list .l-custom-tight.l-custom-inner{gap:.3em}
#list .l-custom-tight .l-custom-position-block,#list .l-custom-tight .l-custom-setting-item{gap:.14em}
#list button.l-custom-memo-edit{width:100%;height:100%;min-width:0;min-height:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;overflow:hidden;touch-action:manipulation}
#list button.l-custom-memo-edit:focus-visible{outline:2px solid #47878b;outline-offset:-2px}
#list .l-custom-fit[data-custom-fit="memo"]{position:relative;align-items:center}
#list .l-custom-fit[data-custom-fit="memo"] .l-custom-inner{text-align:left;white-space:pre;overflow-wrap:normal;word-break:normal;line-height:1.12}
#list .l-custom-fit[data-custom-fit="memo"] .l-custom-inner .l-compact-text{white-space:pre;overflow-wrap:normal;word-break:normal}
#list .l-custom-fit.l-custom-memo-overflow{align-items:flex-start}
#list .l-custom-fit.l-custom-memo-overflow::after{content:'…';position:absolute;bottom:0;right:0;background:#f5f9fa;color:#286f70;font-size:9px;line-height:1;padding:1px 2px;pointer-events:none}
#list .l-custom-exposure-pair{column-gap:.15em}
.l-custom-part-options fieldset{border:1px solid #d7e3e4;border-radius:8px;padding:6px;margin:5px 0}
.l-custom-part-options fieldset[hidden]{display:none!important}
.l-custom-part-options legend{font-size:12px;color:#286f70;font-weight:650}
.l-custom-part-options .l-custom-options{max-height:none;overflow:visible}.l-custom-dialog .l-custom-part-grid{grid-template-columns:1fr;gap:4px}.l-custom-part-row{display:grid;grid-template-columns:minmax(0,1fr) 34px 34px;gap:4px;align-items:center}.l-custom-part-row>label{min-width:0}.l-custom-part-row>button{min-height:34px;padding:3px;line-height:1;border:1px solid #c8dada;border-radius:7px;background:#f5f9f9;color:#286f70;font-size:17px}.l-custom-part-row>button:disabled{opacity:.35}
#customMemoText{box-sizing:border-box;width:100%;min-height:100px;resize:vertical;font-size:16px;padding:8px;border:1px solid #cbdedd;border-radius:8px;background:#fff;color:#17343e}

/* Custom list only: shared slot geometry, stable labels and restrained gaps. */
#list .l-custom-fit[data-custom-fit="setting"],#list .l-custom-fit[data-custom-fit="position"]{padding-inline:clamp(2px,var(--custom-pad),3px)}
#list .l-custom-fit[data-custom-fit="setting"] .l-custom-inner.l-custom-aligned,#list .l-custom-fit[data-custom-fit="position"] .l-custom-inner.l-custom-aligned{display:grid;justify-content:start;align-items:center;align-content:center;gap:0;letter-spacing:normal}
#list .l-custom-aligned .l-custom-setting-item,#list .l-custom-aligned .l-custom-position-block{width:max-content;max-width:none;justify-self:start;align-self:center;gap:.24em}
#list .l-custom-fit[data-custom-fit="position"] .l-custom-aligned .l-custom-position-block{align-self:start;align-items:flex-start;margin-top:var(--custom-position-inset,0px);line-height:1.12}
#list .l-custom-fit[data-custom-fit="position"] .l-custom-position-values .l-custom-shortline{align-items:flex-start;line-height:inherit}
#list .l-custom-aligned .l-custom-setting-item:not([data-setting-id="resolution"])>.l-custom-label-ink{display:inline-block;min-width:2.2em;flex:none}
#list .l-custom-aligned [data-position-block="pos1"]>.l-custom-label-ink,#list .l-custom-aligned [data-position-block="pos2"]>.l-custom-label-ink{display:inline-block;min-width:1.5em;flex:none}
#list .l-custom-aligned [data-position-block="pos3"]>.l-custom-label-ink,#list .l-custom-aligned [data-position-block="pos4"]>.l-custom-label-ink{display:inline-block;min-width:2.15em;flex:none}
#list .l-custom-aligned [data-position-block="pos5"]>.l-custom-label-ink{display:inline-block;min-width:2.1em;flex:none}
#list .l-custom-fit .l-custom-aligned .l-compact-text:not(.l-custom-label-ink){font-weight:600}
#list .l-custom-fit .l-custom-aligned .l-custom-label-ink{font-weight:600}
/* Custom list: subtle, cut-palette-linked backgrounds behind field names only.
   No vertical padding or fixed font size; keep 60px rows and existing fitting. */
#list .l-custom-fit[data-custom-fit="setting"] .l-custom-setting-item>.l-custom-label-ink,
#list .l-custom-fit[data-custom-fit="position"] .l-custom-position-block>.l-custom-label-ink{display:inline-block;flex:none;box-sizing:content-box;padding:0 .14em;border-radius:.24em;font-weight:600;line-height:inherit}
#list .l-custom-fit[data-custom-fit="setting"] .l-custom-setting-item>.l-custom-label-ink{background-color:var(--custom-setting-label-bg,#cfe6df);color:var(--custom-setting-label-ink,#17655d)}
#list .l-custom-fit[data-custom-fit="position"] .l-custom-position-block>.l-custom-label-ink{background-color:var(--custom-position-label-bg,#d3e2f2);color:var(--custom-position-label-ink,#345e8b)}
#list .l-custom-fit .l-custom-aperture-ink{font-weight:700}
#list .l-custom-fit .l-custom-nd-ink{font-weight:500}

#list .l-custom-fit[data-custom-fit="filter"]{justify-content:flex-start}
#list .l-custom-fit[data-custom-fit="filter"] .l-custom-inner{display:flex;flex-direction:column;align-items:stretch;justify-content:center;white-space:nowrap;text-align:left;line-height:1.05;gap:0}
#list .l-custom-filter-group{display:flex;flex-direction:column;align-items:stretch;gap:0;width:100%;min-width:0;min-height:0}
#list .l-custom-filter-entry{display:flex;align-items:baseline;justify-content:flex-start;gap:.18em;min-height:0;min-width:0;width:100%;white-space:nowrap}
#list .l-custom-fit .l-custom-filter-entry .l-compact-text{display:inline-block;white-space:nowrap;font-weight:600;flex:none;line-height:inherit;text-align:left}
#list .l-custom-fit .l-custom-filter-entry .l-custom-label-ink{font-size:.82em;color:#526e78;font-weight:600}
#list .l-custom-converter-entry{flex-direction:column;align-items:flex-start;gap:0}
#list .l-custom-fit .l-custom-lens-name .l-custom-lens-label,#list .l-custom-fit .l-custom-filter-entry>.l-custom-label-ink{background-color:var(--custom-setting-label-bg,#cfe6df);color:var(--custom-setting-label-ink,#17655d);border-radius:.24em;box-sizing:border-box;padding:0 .14em;line-height:1.05;font-weight:600}
#list .l-custom-fit .l-custom-converter-entry>.l-custom-label-ink{background-color:var(--custom-position-label-bg,#d3e2f2);color:var(--custom-position-label-ink,#345e8b)}


/* Equal-sized mode buttons; custom list reserves vertical space for cuts. */
html body #list .l-title .l-mode{width:44px;min-width:44px;max-width:44px;height:40px;min-height:40px;flex:0 0 44px;display:grid;justify-items:center;align-content:center;gap:1px;padding:3px 2px;font-size:9px;white-space:nowrap;box-sizing:border-box}
html body #list .l-title .l-mode .l-icon{width:15px;height:15px}
html body #list.l-custom-compact-page .l-title{flex-wrap:nowrap;gap:4px;margin-bottom:3px}
html body #list.l-custom-compact-page .l-title>.grow{flex:1 1 0;min-width:0}
html body #list.l-custom-compact-page .l-title h1{font-size:17px;white-space:nowrap}
html body #list.l-custom-compact-page .l-sub{font-size:9px}
#list .l-custom-mini-controls{display:flex;align-items:center;gap:5px;margin:0 0 5px;min-height:28px;flex-wrap:wrap}
#list .l-mini-choice{display:inline-flex;align-items:center;gap:3px;min-width:0;padding:0 5px;border:1px solid #cbdedd;border-radius:7px;background:#fff;color:#45646d;font-size:11px;font-weight:600;box-sizing:border-box;height:28px}
#list .l-mini-choice svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round}
html body #list .l-mini-choice .l-select{font-size:11px;line-height:1.15;height:26px;min-height:26px;width:auto;max-width:120px;padding:0 2px;border:0;background:transparent;color:#17343e;box-shadow:none}
#list .l-mini-count{font-size:10px;color:#73878b;margin-left:auto;white-space:nowrap}
#list.l-custom-compact-page button[hidden]{display:none!important}
@media(max-width:360px){html body #list.l-custom-compact-page .l-title h1{font-size:14px}}
`;document.head.append(listCSS);
const lIcon=(kind)=>'<svg class="l-icon" viewBox="0 0 24 24" aria-hidden="true">'+({single:'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 7h8M8 11h8M8 15h8"/>',list:'<rect x="2" y="3" width="20" height="5" rx="1"/><rect x="2" y="10" width="20" height="5" rx="1"/><rect x="2" y="17" width="20" height="5" rx="1"/><path d="M9 3v5m6-5v5M9 10v5m6-5v5M9 17v5m6-5v5"/>',custom:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="white"/><circle cx="16" cy="12" r="2" fill="white"/><circle cx="10" cy="18" r="2" fill="white"/>',palette:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-1-1 0-3 2-3h2a3 3 0 0 0 3-3c0-5-4-8-9-8Z"/><circle cx="7" cy="10" r=".7"/><circle cx="10" cy="6" r=".7"/><circle cx="15" cy="7" r=".7"/><circle cx="18" cy="11" r=".7"/>',up:'<path d="m6 15 6-6 6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',grip:'<path d="M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1" stroke-width="4"/>'}[kind]||'')+'</svg>';
const lCross=()=>'<svg class="l-cross" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M1 1L99 99M99 1L1 99" stroke="#c33" stroke-width="3" vector-effect="non-scaling-stroke" opacity=".38" fill="none"/></svg>';
const lVal=(d,k)=>String(d[k]??'').trim()||'−';
const displayBlank=v=>v==='−'||v==null?'':v;
// Combine only for the transferred views; keep Sensor and Resolution as separate input/storage fields.
function lSensorResolution(d){
 const normalize=v=>v.replace(/(\d+(?:\.\d+)?K)\s+(?=\d+:\d+)/gi,'$1').replace(/\(\s*(\d+)\s*[×xX-]\s*(\d+)\s*\)/g,'($1×$2)').replace(/\s+\((?=\d+×\d+\))/g,'(');
 const s=normalize(displayBlank(lVal(d,cameraSensorKey))),r=normalize(displayBlank(lVal(d,cameraResKey)));
 if(!s||!r)return s||r||'−';
 const sm=s.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)\s*K(?=\s|\d+:\d+|$)/i);
 const rm=r.match(/^(\d+(?:\.\d+)?)\s*K\((\d+)×(\d+)\)$/i);
 if(sm&&rm&&Number(sm[1])===Number(rm[1]))return s.replace(/(\d+:\d+)\s+OG\b/i,'$1').replace(/\(\d+×\d+\)$/,'')+'('+rm[2]+'×'+rm[3]+')';
 if(s===r)return s.replace(/(\d+:\d+)\s+OG(?=\(\d+×\d+\)$)/i,'$1');
 return s+' '+r;
}
function lUnit(v,u){return v==='−'||!u||v.endsWith(u)?v:v+u}
function lTint(d,k,t){let v=lUnit(lVal(d,k),'K'),n=lVal(d,t);return v==='−'||n==='−'||n==='-'||n==='+'?v:v+signedNotation(n)}
function lAperture(d){let v=lVal(d,'絞り T/F');return v==='−'||/^T/i.test(v)?v:'T'+v}
function lRatio(d,k){let v=lVal(d,k);return v==='−'||v==='N'||v.includes('/')||/[×x]$/i.test(v)?v.replace(/x$/i,'×'):Number.isFinite(Number(v))?v+'×':v}
const lPos=[['mm数','mm数','mm'],['Kh','Kh cm','cm'],['Lh','Lh cm','cm'],['Tilt','Tilt °','°'],['Roll','Roll °','°'],['距離','距離','']];
function lPosVal(d,k,u,end=false){let key=end?(k==='mm数'?'END mm数/Z値':'END '+k):k;let v=lVal(d,key);if((k==='Tilt °'||k==='Roll °')&&v!=='−')v=v==='+'||v==='-'?'−':signedNotation(v);if(k==='mm数'&&d['mm数/Z値']==='Z値')return v==='−'||/^Z/i.test(v)?v:'Z'+v;if(k==='距離'){if(d['距離単位']==='cm')return lUnit(v,'cm');return feetNotation(v)}return lUnit(v,u)}
function lMove(d,k,u){let v=lPosVal(d,k,u),e=lPosVal(d,k,u,true);return e==='−'||d[k+' mode']==='FIX'?v:'S '+v+'\nE '+e}
function lShutter(d){let v=lVal(d,'シャッター');return v==='−'?v:d['シャッター方式']==='Speed'?(v.includes('/')?v:'1/'+v):lUnit(v,'°')}
function listCutTake(d){
 const cut=String(d['Cut#']??'').trim(),take=String(d.Take??'').trim();
 const present=v=>v&&!/^[-−–—]+$/.test(v);
 return [cut,take].filter(present).join('-')||'−'
}
function lRows(d){return [[['Cut/Take',listCutTake(d)],[d['mm数/Z値']==='Z値'?'Z値':'mm数',lMove(d,'mm数','mm')],['絞り',lAperture(d)],['ND',listND(d,true)]],lPos.slice(1).map(([n,k,u])=>[n,lMove(d,k,u)]),[['FPS',lVal(d,'FPS')],['感度',lVal(d,'感度 ISO/EI')],['シャッター',lShutter(d)],['色温度',lTint(d,'色温度 K','Tint')],['Sensor/Resolution',lSensorResolution(d)],['Codec',lVal(d,'Recフォーマット')],['Filter①',lVal(d,'フィルター 1')],['Filter②',lVal(d,'フィルター 2')],['Filter③',lVal(d,'フィルター 3')],['Converter',lVal(d,'コンバーター')]]]}
// Match the existing single-sheet field order without rewriting saved ranges.
const compactField={cut:[5,6],mm:[39,40],aperture:[31,32],nd:[33,34],Kh:[42,43],Lh:[45,46],Tilt:[48,49],Roll:[51,52],distance:[54,55]};
function compactText(text,index){return '<span class="l-compact-text" data-sheet-text="field:'+index+'">'+esc(displayBlank(text))+'</span>'}
function compactFit(content,cls=''){return '<div class="l-compact-fit '+cls+'"><div class="l-compact-ink">'+content+'</div></div>'}
// Single-sheet formatting is an inclusion flag for the compact exposure cells.
function compactFieldEdited(record,index,text){
  const saved=sheetLabelStyle(record.sheetFormats?.['field:'+index],String(text));
  return saved?.text===String(text)&&Array.isArray(saved.runs)&&saved.runs.some(run=>Number.isInteger(run.start)&&Number.isInteger(run.end)&&run.start>=0&&run.end>run.start&&run.end<=String(text).length&&(Number.isFinite(run.size)||/^#[0-9a-f]{6}$/i.test(run.color||'')||typeof run.bold==='boolean'));
}
function compactExposureItems(r){
  const d=r.data;
  const specs=[['FPS','FPS',lVal(d,'FPS'),17],['ISO','感度',lVal(d,'感度 ISO/EI'),19],['SS','シャッター',lShutter(d),21],['WB','色温度 / Tint',lTint(d,'色温度 K','Tint'),23],['Sensor','Sensor/Resolution',lSensorResolution(d),13],['F1','Filter①',lVal(d,'フィルター 1'),25],['F2','Filter②',lVal(d,'フィルター 2'),27],['F3','Filter③',lVal(d,'フィルター 3'),10001],['Codec','Codec',lVal(d,'Recフォーマット'),15]];
  const active=specs.filter(([name,label,value,index])=>compactFieldEdited(r,index,label)||compactFieldEdited(r,index+1,value)||(name==='Sensor'&&(compactFieldEdited(r,index,'Resolution')||compactFieldEdited(r,index+1,lVal(d,cameraResKey)))));
  const order=Array.isArray(r.exposureEditOrder)?r.exposureEditOrder:[];
  const savedKeys=Object.keys(r.sheetFormats||{});
  const legacyRank=([name,label,value,index])=>{
    const ranks=[(compactFieldEdited(r,index,label)||name==='Sensor'&&compactFieldEdited(r,index,'Resolution'))?savedKeys.indexOf('field:'+index):-1,(compactFieldEdited(r,index+1,value)||name==='Sensor'&&compactFieldEdited(r,index+1,lVal(d,cameraResKey)))?savedKeys.indexOf('field:'+(index+1)):-1].filter(n=>n>=0);
    return ranks.length?Math.min(...ranks):Infinity;
  };
  active.sort((a,b)=>{
    const x=order.indexOf(a[0]),y=order.indexOf(b[0]);
    if(x>=0||y>=0)return (x<0?Infinity:x)-(y<0?Infinity:y);
    return legacyRank(a)-legacyRank(b);
  });
  const items=active.map(([name,label,value])=>[name,value]);const converter=lVal(d,'コンバーター');if(converter!=='−'&&['small','span'].some(tag=>Array.isArray(r.sheetFormats?.['converter:'+tag]?.runs)&&r.sheetFormats['converter:'+tag].runs.length))items.push(['Converter',converter]);return items;
}
function syncExposureEditOrder(record,before){
  const active=compactExposureItems(record).map(([name])=>name);
  const old=before.filter(name=>active.includes(name));
  record.exposureEditOrder=[...new Set([...old,...active])];
}
function compactExposureRows(items){const split=items.length>7?4:3;return [items.slice(0,split),items.slice(split)]}
function compactExposureFontSize(count){return count<=1?14:count===2?13:count===3?12:count<=5?11:10}
function compactExposureMarkup(items){
  if(!items.length)return '';
  const rows=compactExposureRows(items.map(([key,value])=>[({Sensor:'Sensor/Resolution',F1:'Filter①',F2:'Filter②',F3:'Filter③'})[key]||key,value]));
  return '<div class="l-cell l-compact-exposure"><small>'+compactFit('<span class="l-compact-text">EXPOSURE</span>')+'</small><div class="l-compact-exposure-grid" style="--exposure-size:'+compactExposureFontSize(items.length)+'px">'+rows.map(row=>'<div class="l-compact-exposure-line" data-exposure-count="'+row.length+'"><div class="l-compact-exposure-ink">'+row.map(([label,value])=>'<div class="l-compact-exposure-entry"'+(label==='Converter'?' data-list-export-section="converter"':'')+' title="'+esc(label+' '+value)+'"><span class="l-compact-text">'+esc(label)+'</span><span class="l-compact-text">'+esc(displayBlank(value))+'</span></div>').join('')+'</div></div>').join('')+'</div></div>';
}

// Independent custom list view. IDs are stable, display names are not storage keys.
// Custom list: keep the original combined columns and allow independent START/END columns.
function customPositionValue(d,k,u,part='both'){
 const start=String(displayBlank(lPosVal(d,k,u))??''),end=String(displayBlank(lPosVal(d,k,u,true))??'');
 const moving=d[k+' mode']!=='FIX'&&(d[k+' mode']==='MOVE'||!!end);
 if(part==='start')return start;
 if(part==='end')return moving?end:'';
 if(!moving)return start;
 return [start?'START '+start:'',end?'END '+end:''].filter(Boolean).join('\n');
}

const customSettingDefs=[
 ['resolution','Sensor/Resolution',d=>lSensorResolution(d)],
 ['fps','FPS',d=>lVal(d,'FPS')],
 ['iso','ISO',d=>lVal(d,'感度 ISO/EI')],
 ['shutter','SS',d=>lShutter(d)],
 ['wb','WB',d=>lTint(d,'色温度 K','Tint')]
];
const customPositionDefs=lPos.slice(1).map(([name,key,unit],i)=>['pos'+(i+1),name,key,unit]);
const customListFields=[
 ['cut','Cut/Take',r=>listCutTake(r.data),1.05],['take','Take',r=>lVal(r.data,'Take'),.7],['reel','Reel',r=>lVal(r.data,'Reel'),.85],['time','予定時刻',r=>normalizeCutTime(r.scheduleTime),.95],['mark','バミリNo.',r=>lVal(r.data,'バミリNo.'),.85],
 ['camera','カメラ名',r=>lVal(r.data,'カメラ名'),1.4],['codec','Codec',r=>lVal(r.data,'Recフォーマット'),1.4],
 ['pos0','Lens/mm数',null,1.45],['exposure','絞り/内蔵ND',null,1.15],['setting','SETTING',null,3.15],['position','POSITION',null,3.9],
 ['filter','Filter/Converter',null,1.8],
 ...lights.map(n=>['light:'+n,n,r=>[lRatio(r.data,n+'比率'),lTint(r.data,n+' K',n+' Tint')].filter(v=>v!=='−'&&v!=='').join(' / '),1.25]),
 ['memo','MEMO',r=>customMemoValue(r),1.4],['photo','CAPTURE',null,1.3]
];
const defaultCustomColumns=['cut','photo','pos0','exposure','setting','position','filter','memo'];
const oldDefaultCustomColumns=['cut','pos0','aperture','nd','pos1','pos2','pos3','pos4','pos5'];
function customColumnKey(k){if(k==='filter1'||k==='filter2'||k==='converter')return 'filter';if(k==='lens'||/^pos0(?:start|end)?$/.test(k))return 'pos0';if(k==='aperture'||k==='nd')return 'exposure';if(k==='sensor'||customSettingDefs.some(x=>x[0]===k))return 'setting';if(/^pos[1-5](?:start|end)?$/.test(k))return 'position';return k}
function normalizedCustomColumns(keys){const allowed=new Set(customListFields.map(x=>x[0]));if(!Array.isArray(keys)||keys.join(',')===oldDefaultCustomColumns.join(','))return [...defaultCustomColumns];return [...new Set(keys.map(customColumnKey).filter(k=>allowed.has(k)))]}
function customColumns(){const keys=normalizedCustomColumns(state.customListColumns);return keys.length?keys:[...defaultCustomColumns]}
function customParts(){
 const defaults={setting:customSettingDefs.map(x=>x[0]),position:customPositionDefs.map(x=>x[0])};
 const previous=state.customListParts,raw=state.customListColumns;
 const result={};
 for(const group of ['setting','position']){
  let selected=previous?.[group];
  if(!Array.isArray(selected)&&Array.isArray(raw)&&raw.join(',')!==oldDefaultCustomColumns.join(',')&&!raw.includes(group)){
   const old=defaults[group].filter(k=>raw.some(x=>x===k||x===k+'start'||x===k+'end'||group==='setting'&&k==='resolution'&&x==='sensor'));if(old.length)selected=old
  }
  result[group]=Array.isArray(selected)?[...new Set(selected.map(k=>group==='setting'&&k==='sensor'?'resolution':k).filter(k=>defaults[group].includes(k)))]:defaults[group]
 }
 return result
}
function customListMode(){return state.listView==='custom'}
function customField(id){return customListFields.find(f=>f[0]===id)}
// Reserve more room for free-form notes even when every memo is empty.
 // Widths depend only on the selected columns, never on per-cut memo contents.
const customMemoWidths={cut:1.0,take:.65,time:.85,mark:.78,camera:1.25,codec:1.25,pos0:1.45,exposure:1.02,setting:3.0,position:3.7,filter:1.75,memo:2.15,photo:1.16};
function customColumnWeight(key,hasMemo){const standard=customField(key)[3];return hasMemo?(customMemoWidths[key]??standard*.92):standard}
function customLayout(keys){
 const count=Math.max(1,keys.length),hasMemo=keys.includes('memo');
 return {font:Math.max(8,Math.min(14,16-count*.48)),label:Math.max(7,Math.min(10,11-count*.2)),pad:Math.max(0,Math.min(4,5-count*.35)),tracks:keys.map(k=>'minmax(0,'+customColumnWeight(k,hasMemo)+'fr)').join(' ')}
}
const customBlank=v=>String(displayBlank(v)??'').trim();
function customMotion(d,key,unit){const start=customBlank(lPosVal(d,key,unit)),end=customBlank(lPosVal(d,key,unit,true));const move=key==='mm数'&&d['レンズ種別']==='単玉'?false:d[key+' mode']!=='FIX'&&(d[key+' mode']==='MOVE'||!!end);return {start,end:move?end:'',move}}
function customLensDisplayName(fullName,focal,type,move){
 // Only suppress a focal-length token already shown separately, never a zoom range.
 if(move||type==='Zoom'||!fullName||!focal)return fullName;
 const norm=v=>String(v).normalize('NFKC');
 const current=norm(focal).match(/^(\d+(?:\.\d+)?)\s*mm$/i);
 if(!current||/\d+(?:\.\d+)?\s*[-–—~〜～−]\s*\d+(?:\.\d+)?\s*mm/i.test(norm(fullName)))return fullName;
 const target=Number(current[1]);
 const name=fullName.replace(/(^|[^0-9０-９.．])([0-9０-９]+(?:[.．][0-9０-９]+)?)\s*[mｍＭM]{2}(?![a-zA-Z])/g,(all,prefix,num)=>Number(norm(num))===target?prefix:all).replace(/\s{2,}/g,' ').replace(/^[\s/|・:]+|[\s/|・:]+$/g,'').trim();
 return name;
}
function customLensValues(d){
 const fullName=customBlank(lVal(d,'レンズ名')),m=customMotion(d,'mm数','mm');
 const name=customLensDisplayName(fullName,m.start,d['レンズ種別'],m.move);
 return {name,fullName,start:m.start,end:m.end,move:m.move}
}
function customInk(v,cls=''){return '<span class="l-compact-text'+(cls?' '+cls:'')+'">'+esc(v)+'</span>'}
function customLabel(v){return customInk(v,'l-custom-label-ink')}
function customFit(kind,body){return '<div class="l-custom-fit" data-custom-fit="'+kind+'"><div class="l-custom-inner">'+body+'</div></div>'}
function customLensMarkup(d){
 const m=customLensValues(d),lines=[];
 if(m.move){if(m.start)lines.push('<div class="l-custom-shortline">'+customLabel('S')+customInk(m.start)+'</div>');if(m.end)lines.push('<div class="l-custom-shortline">'+customLabel('E')+customInk(m.end)+'</div>')}
 else if(m.start)lines.push('<div class="l-custom-shortline">'+customInk(m.start)+'</div>');
 return customFit('lens',(m.name?'<div class="l-custom-lens-name" data-full-lens="'+esc(m.name)+'" title="'+esc(m.fullName)+'">'+customInk(m.name,'l-custom-lens-label')+'</div>':'')+(lines.length?'<div class="l-custom-focal-values">'+lines.join('')+'</div>':''))
}
function listND(d,withPrefix=false){const raw=String(d.ND??'').trim(),v=raw.replace(/^ND\s*/i,'').trim();const display=!v||/^[-−–—]$/.test(v)?'-':v;return withPrefix?'ND'+display:display}
function customExposureMarkup(d){let t=customBlank(lAperture(d)),n='内蔵ND'+listND(d);return customFit('exposure','<div class="l-custom-exposure-pair">'+(t?customInk(t,'l-custom-aperture-ink'):'')+(n?customInk(n,'l-custom-nd-ink'):'')+'</div>')}
function customConverterName(value){
 const s=String(value??'').trim(),m=s.match(/(?:[×xX]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[×xX])/),factor=m?(m[1]||m[2])+'×':'';
 if(!s||!factor)return s;
 if(/\bB4\b/i.test(s))return 'B4 '+factor;
 if(/speed\s*booster|スピードブースター|スピブ/i.test(s))return 'スピブ '+factor;
 if(/extender|エクステンダー|テンダー/i.test(s))return 'テンダー '+factor;
 if(/テレモア/i.test(s))return 'テレモア'+factor;
 if(/テレコン|teleconverter/i.test(s))return 'テレコン'+factor;
 if(/ワイコン|wide\s*converter/i.test(s))return 'ワイコン'+factor;
 return s;
}
function customFilterMarkup(d){
 const f1=customBlank(lVal(d,'フィルター 1')),f2=customBlank(lVal(d,'フィルター 2')),f3=customBlank(lVal(d,'フィルター 3')),full=customBlank(lVal(d,'コンバーター')),cv=customConverterName(full);
 const filter=(label,v)=>v?'<div class="l-custom-filter-entry" title="'+esc(label+' '+v)+'">'+customLabel(label)+customInk(v)+'</div>':'';
 const filters=f1||f2||f3?'<div class="l-custom-filter-group">'+filter('Filter①',f1)+filter('Filter②',f2)+filter('Filter③',f3)+'</div>':'';
 const converter=cv?'<div class="l-custom-filter-entry l-custom-converter-entry" data-list-export-section="converter" title="'+esc(full)+'">'+customLabel('Converter')+customInk(cv)+'</div>':'';
 return customFit('filter',filters+converter)
}
function customSettingMarkup(d,keys){return customFit('setting',keys.map(k=>customSettingDefs.find(x=>x[0]===k)).filter(Boolean).map(([id,label,get])=>{const v=customBlank(get(d));return v?'<div class="l-custom-setting-item" data-setting-id="'+id+'">'+customLabel(label)+customInk(v)+'</div>':''}).join(''))}
function customPositionMarkup(d,keys){return customFit('position',keys.map(k=>customPositionDefs.find(x=>x[0]===k)).filter(Boolean).map(([id,label,key,unit])=>{const m=customMotion(d,key,unit),filled=v=>v&&!/^[-−–—]$/.test(v)?v:'-',moving=m.move&&(filled(m.start)!=='-'||filled(m.end)!=='-');const v=moving?'<div class="l-custom-shortline">'+customLabel('S')+customInk(filled(m.start))+'</div><div class="l-custom-shortline">'+customLabel('E')+customInk(filled(m.end))+'</div>':customInk(filled(m.start));return '<div class="l-custom-position-block" data-position-block="'+id+'" data-lines="'+(moving?2:1)+'">'+customLabel(label)+'<div class="l-custom-position-values">'+v+'</div></div>'}).join(''))}
function customMemoValue(r){return Object.hasOwn(r,'customMemo')?String(r.customMemo??''):customBlank(lVal(r.data,'備考'))}
function saveCustomMemo(r,value){if(!state.records.includes(r)||resetting||projectBusy)return false;const had=Object.hasOwn(r,'customMemo'),old=r.customMemo;if(value===undefined)delete r.customMemo;else r.customMemo=value;if(save())return true;if(had)r.customMemo=old;else delete r.customMemo;return false}
function openCustomMemo(id){
 if(resetting||projectBusy||document.getElementById('customMemoDialog'))return;const r=state.records.find(x=>x.id===id);if(!r)return;
 const d=document.createElement('dialog');d.id='customMemoDialog';d.className='project-dialog l-custom-dialog';
 d.innerHTML='<h2>MEMO</h2><p>'+esc(lVal(r.data,'Cut#'))+'</p><textarea id="customMemoText" lang="ja" inputmode="text" data-noggy-japanese="1" rows="5" placeholder="自由入力">'+esc(customMemoValue(r))+'</textarea><p class="note">カスタマイズ一覧専用のメモです。元の撮影データの備考は変更しません。</p><button type="button" class="primary" data-custom-memo-save>保存</button><button type="button" data-custom-memo-reset>撮影データの備考に戻す</button><button type="button" data-custom-memo-cancel>キャンセル</button><p class="note" role="status" data-custom-memo-status></p>';
 const q=s=>d.querySelector(s),commit=v=>{if(!saveCustomMemo(r,v)){q('[data-custom-memo-status]').textContent='メモを保存できませんでした。';return}d.close();renderList();$('status').textContent='MEMOを更新しました'};
 q('[data-custom-memo-save]').onclick=()=>commit(q('textarea').value);q('[data-custom-memo-reset]').onclick=()=>commit(undefined);q('[data-custom-memo-cancel]').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal()
}

// A custom capture is a per-record override. Undefined follows the original
// attachment; null intentionally leaves the custom list cell blank.
function customCapturePhoto(record){return Object.hasOwn(record,'customCapture')?record.customCapture:record.photos?.[0]||null}
function setCustomCapture(record,value){
 if(!state.records.includes(record)||resetting||projectBusy)return false;
 const existed=Object.hasOwn(record,'customCapture'),previous=record.customCapture;
 if(value===undefined)delete record.customCapture;else record.customCapture=value;
 if(save())return true;
 if(existed)record.customCapture=previous;else delete record.customCapture;return false
}
async function prepareCustomCapture(file){
 if(!file||!file.size)throw Error('画像ファイルを選択してください。');
 if(file.type&&!file.type.startsWith('image/')&&!/\.(heic|heif|jpe?g|png|webp|gif|bmp|tiff?)$/i.test(file.name||''))throw Error('画像ファイルを選択してください。');
 let source='',im=null,canvas=null;
 try{
  source=URL.createObjectURL(file);im=new Image();im.decoding='async';
  await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error('画像の読み込み時間を超過しました。')),15000);im.onload=()=>{clearTimeout(timer);ok()};im.onerror=()=>{clearTimeout(timer);no(Error('この画像形式を読み込めません。JPEGまたはPNGをお試しください。'))};im.src=source});
  if(!im.naturalWidth||!im.naturalHeight)throw Error('画像を読み込めませんでした。');
  const factor=Math.min(1,1024/Math.max(im.naturalWidth,im.naturalHeight));canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.naturalWidth*factor));canvas.height=Math.max(1,Math.round(im.naturalHeight*factor));const ctx=canvas.getContext('2d');if(!ctx)throw Error('画像を作成できません。');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);
  const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.9));if(!blob)throw Error('画像の保存用データを作成できません。');return blob
 }finally{if(im){im.onload=im.onerror=null;im.removeAttribute('src')}if(source)URL.revokeObjectURL(source);if(canvas)canvas.width=canvas.height=1}
}
function openCustomCapture(id){
 if(resetting||projectBusy||document.getElementById('customCaptureDialog'))return;
 const record=state.records.find(x=>x.id===id);if(!record)return;
 const dialog=document.createElement('dialog');dialog.id='customCaptureDialog';dialog.className='project-dialog l-custom-dialog';
 dialog.innerHTML='<h2>CAPTURE画像</h2><p>'+esc(lVal(record.data,'Cut#'))+(record.data.Take?' / Take '+esc(record.data.Take):'')+'</p><p class="note">このカットのカスタマイズ一覧専用の画像を設定します。撮影データの添付画像は変更しません。</p><p class="l-custom-capture-current"></p><button type="button" class="primary" data-capture-pick>写真・ファイルから選択</button><input type="file" accept="image/*" hidden data-capture-input><button type="button" data-capture-auto>撮影データの添付画像に戻す</button><button type="button" data-capture-clear>空欄にする</button><p class="note" data-capture-status role="status" aria-live="polite"></p><button type="button" data-capture-close>閉じる</button>';
 const q=s=>dialog.querySelector(s),input=q('[data-capture-input]'),status=q('[data-capture-status]'),buttons=[...dialog.querySelectorAll('button')];let busy=false;
 const selected=customCapturePhoto(record);q('.l-custom-capture-current').textContent=selected?(Object.hasOwn(record,'customCapture')?'設定画像：':'添付画像：')+(selected.name||'画像'):'現在：画像なし';
 const lock=on=>{busy=on;buttons.forEach(b=>b.disabled=on)};
 const finish=()=>{dialog.close();if(state.tab===2)renderList();$('status').textContent='CAPTURE画像を更新しました'};
 const change=value=>{if(busy)return;if(setCustomCapture(record,value))finish();else status.textContent='設定を保存できませんでした。'};
 q('[data-capture-pick]').onclick=()=>{if(!busy)input.click()};
 q('[data-capture-auto]').onclick=()=>change(undefined);
 q('[data-capture-clear]').onclick=()=>change(null);
 q('[data-capture-close]').onclick=()=>{if(!busy)dialog.close()};
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 input.onchange=async()=>{const file=input.files?.[0];input.value='';if(!file||busy)return;lock(true);status.textContent='画像を読み込んでいます。';let mediaId='';
  try{const blob=await prepareCustomCapture(file);if(!state.records.includes(record)||resetting||projectBusy)throw Error('対象の記録が変更されました。');
   mediaId=uid();await mediaOp('readwrite',s=>s.put(blob,mediaId));
   if(!setCustomCapture(record,{id:mediaId,name:file.name||'CAPTURE.jpg'}))throw Error('設定を保存できませんでした。');
   mediaId='';finish()
  }catch(e){if(mediaId&&!resetting&&!projectBusy)try{await mediaOp('readwrite',s=>s.delete(mediaId))}catch{}status.textContent='画像の設定に失敗しました：'+(e.message||'空き容量を確認してください。')}
  finally{lock(false)}
 };
 dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal()
}


function customListMarkup(r,keys=customColumns()){
 const layout=customLayout(keys),parts=customParts(),d=r.data;
 const cells=keys.map(k=>{const [,label,get]=customField(k),name=k==='pos0'?(d['mm数/Z値']==='Z値'?'Lens/Z値':'Lens/mm数'):label;
  const heading='<small>'+compactFit('<span class="l-compact-text">'+esc(name)+'</span>')+'</small>';
  let value;
  if(k==='photo'){const photo=customCapturePhoto(r),image=photo?.id?'<img class="l-custom-thumb" data-custom-photo="'+esc(photo.id)+'" alt="" decoding="async">':'';value='<div class="l-custom-photo">'+(manage?image:'<button type="button" class="l-custom-photo-edit" data-custom-photo-edit="'+esc(r.id)+'" aria-label="CAPTURE画像を選択・変更" title="写真・ファイルから画像を選択">'+image+'</button>')+'</div>'}
  else if(k==='pos0')value=customLensMarkup(d);
  else if(k==='exposure')value=customExposureMarkup(d);
  else if(k==='filter')value=customFilterMarkup(d);
  else if(k==='setting')value=customSettingMarkup(d,parts.setting);
  else if(k==='position')value=customPositionMarkup(d,parts.position);
  else if(k==='memo'){const memo=customFit('memo',customInk(customMemoValue(r)));value=manage?memo:'<button type="button" class="l-custom-memo-edit" data-custom-memo-edit="'+esc(r.id)+'" aria-label="MEMOを編集">'+memo+'</button>'}
  else value=customFit(k==='cut'?'cut':'text',customInk(customBlank(get(r))));
  return '<div class="l-cell'+(k==='cut'?' l-cut':'')+'" data-custom-column="'+esc(k)+'">'+heading+value+'</div>'
 }).join('');
 return '<div class="l-table l-compact-table l-custom-table" style="--custom-tracks:'+layout.tracks+';--custom-font:'+layout.font+'px;--custom-label:'+layout.label+'px;--custom-pad:'+layout.pad+'px;'+customLabelPaletteStyle(r.color)+'"><div class="l-cells">'+cells+'</div>'+(r.marked?lCross():'')+'</div>'
}
function customPanelMarkup(){return '<div class="l-custom-panel l-controls"><div class="l-custom-panel-head"><strong>カスタマイズ一覧</strong><button type="button" id="customColumnsOpen">表示項目を設定</button></div><small id="customColumnSummary">'+customColumns().map(k=>esc(customField(k)[1])).join(' → ')+'</small><small>MEMO・CAPTURE欄をタップして編集できます。</small></div>'}
function moveCustomPart(order,id,step){const next=[...order],i=next.indexOf(id),j=i+step;if(i<0||j<0||j>=next.length)return next;[next[i],next[j]]=[next[j],next[i]];return next}
function openCustomColumns(){
 if(document.getElementById('customColumnsDialog'))return;
 let draft=customColumns(),parts=customParts();const d=document.createElement('dialog');d.id='customColumnsDialog';d.className='project-dialog l-custom-dialog';
 d.innerHTML='<h2>表示項目のカスタマイズ</h2><p>チェックした順に左から並びます。SETTING・POSITIONの内訳は上下ボタンで並び替えできます。</p><div class="l-custom-order" aria-live="polite"></div><div class="l-custom-options"></div><div class="l-custom-part-options"></div><p class="note">行の高さは60px固定。関連項目をまとめ、改行と余白調整を優先します。MEMO・CAPTUREはセルをタップして編集できます。</p><div class="l-custom-dialog-actions"><button type="button" data-custom-reset>標準に戻す</button><button type="button" data-custom-clear>全解除</button></div><p role="status" class="note" data-custom-status></p><button type="button" class="primary" data-custom-apply>適用</button><button type="button" data-custom-cancel>キャンセル</button>';
 const options=d.querySelector('.l-custom-options'),sub=d.querySelector('.l-custom-part-options'),order=d.querySelector('.l-custom-order'),status=d.querySelector('[data-custom-status]');
 function checkbox(parent,id,label,change){const l=document.createElement('label'),input=document.createElement('input'),n=document.createElement('span'),rank=document.createElement('small');input.type='checkbox';input.dataset.column=id;n.textContent=label;rank.className='l-custom-rank';l.append(input,n,rank);parent.append(l);input.onchange=()=>{change(input.checked);refresh()};return l}
 for(const [id,label] of customListFields)checkbox(options,id,label,checked=>{draft=checked?[...draft,id]:draft.filter(k=>k!==id)});
 for(const [group,defs] of [['setting',customSettingDefs],['position',customPositionDefs]]){const fieldset=document.createElement('fieldset');fieldset.dataset.group=group;const legend=document.createElement('legend');legend.textContent=group.toUpperCase()+' 内訳';fieldset.append(legend);const grid=document.createElement('div');grid.className='l-custom-options';fieldset.append(grid);grid.classList.add('l-custom-part-grid');for(const [id,label] of defs){const item=document.createElement('div');item.className='l-custom-part-row';item.dataset.part=id;grid.append(item);checkbox(item,id,label,checked=>{parts[group]=checked?[...parts[group],id]:parts[group].filter(k=>k!==id)});for(const [step,icon,name] of [[-1,'↑','上へ'],[1,'↓','下へ']]){const b=document.createElement('button');b.type='button';b.dataset.partMove=String(step);b.textContent=icon;b.setAttribute('aria-label',label+'を'+name+'移動');b.onclick=()=>{parts[group]=moveCustomPart(parts[group],id,step);refresh()};item.append(b)}}sub.append(fieldset)}
 function refresh(){draft=normalizedCustomColumns(draft);for(const input of options.querySelectorAll('input')){const i=draft.indexOf(input.dataset.column);input.checked=i>=0;input.parentElement.querySelector('small').textContent=i>=0?String(i+1):''}for(const fieldset of sub.querySelectorAll('fieldset')){const group=fieldset.dataset.group;fieldset.hidden=!draft.includes(group);const grid=fieldset.querySelector('.l-custom-part-grid'),rows=[...grid.children];for(const item of rows){const input=item.querySelector('input'),i=parts[group].indexOf(input.dataset.column);input.checked=i>=0;item.querySelector('small').textContent=i>=0?String(i+1):'';item.querySelector('[data-part-move="-1"]').disabled=i<=0;item.querySelector('[data-part-move="1"]').disabled=i<0||i>=parts[group].length-1}for(const id of [...parts[group],...rows.map(x=>x.dataset.part).filter(id=>!parts[group].includes(id))]){const item=rows.find(x=>x.dataset.part===id);if(item)grid.append(item)}}order.textContent=draft.length?draft.map((id,i)=>(i+1)+'. '+customField(id)[1]).join(' → '):'項目が選択されていません';status.textContent='';d.querySelector('[data-custom-apply]').disabled=!draft.length}
 d.querySelector('[data-custom-reset]').onclick=()=>{draft=[...defaultCustomColumns];parts={setting:customSettingDefs.map(x=>x[0]),position:customPositionDefs.map(x=>x[0])};refresh()};
 d.querySelector('[data-custom-clear]').onclick=()=>{draft=[];refresh()};
 d.querySelector('[data-custom-cancel]').onclick=()=>d.close();
 d.querySelector('[data-custom-apply]').onclick=()=>{if(!draft.length)return;const previous=state.customListColumns,oldParts=state.customListParts;state.customListColumns=[...draft];state.customListParts=parts;if(!save()){state.customListColumns=previous;state.customListParts=oldParts;status.textContent='設定を保存できませんでした。';return}d.close();renderList();$('status').textContent='カスタマイズ一覧を更新しました'};
 d.onclose=()=>d.remove();document.body.append(d);refresh();d.showModal()
}

let customThumbObserver=null,customThumbTail=Promise.resolve();
function stopCustomThumbs(){customThumbObserver?.disconnect();customThumbObserver=null}
function customThumbValid(img,seq){return seq===listPhotoVersion&&img.isConnected&&state.tab===2}
function loadCustomThumb(img,seq=listPhotoVersion){
 if(img._customThumbJob)return img._customThumbJob;
 img._customThumbJob=customThumbTail.catch(()=>{}).then(async()=>{
  if(!customThumbValid(img,seq)||img.getAttribute('src'))return;
  let source='',canvas=null,im=null;
  try{
   const blob=await mediaOp('readonly',s=>s.get(img.dataset.customPhoto));if(!blob||!customThumbValid(img,seq))return;
   source=URL.createObjectURL(blob);im=new Image();im.decoding='async';
   await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error('画像の読み込み時間を超過しました')),15000);im.onload=()=>{clearTimeout(timer);ok()};im.onerror=e=>{clearTimeout(timer);no(e)};im.src=source});
   if(!customThumbValid(img,seq)||!im.naturalWidth||!im.naturalHeight)return;
   const factor=Math.min(1,192/Math.max(im.naturalWidth,im.naturalHeight));canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.naturalWidth*factor));canvas.height=Math.max(1,Math.round(im.naturalHeight*factor));const ctx=canvas.getContext('2d');if(!ctx)return;ctx.drawImage(im,0,0,canvas.width,canvas.height);
   const thumb=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.85));if(!thumb||!customThumbValid(img,seq))return;
   const url=URL.createObjectURL(thumb);listPhotoURLs.push(url);img.src=url
  }catch(e){console.warn('custom preview',e)}finally{if(im){im.onload=im.onerror=null;im.removeAttribute('src')}if(source)URL.revokeObjectURL(source);if(canvas)canvas.width=canvas.height=1}
 }).finally(()=>{img._customThumbJob=null});customThumbTail=img._customThumbJob.catch(()=>{});return img._customThumbJob
}
function bindCustomThumbs(host,seq){stopCustomThumbs();const images=[...host.querySelectorAll('img[data-custom-photo]')];if(!images.length)return;if(typeof IntersectionObserver==='undefined'){for(const im of images)loadCustomThumb(im,seq);return}
 customThumbObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){customThumbObserver?.unobserve(e.target);loadCustomThumb(e.target,seq)}},{root:host,rootMargin:'120px'});for(const im of images)customThumbObserver.observe(im)
}
async function ensureCustomThumbs(host,excludeFolded=false){const seq=listPhotoVersion;for(const img of host.querySelectorAll('img[data-custom-photo]')){if(excludeFolded&&img.closest('.l-custom-folded'))continue;if(seq!==listPhotoVersion||!host.isConnected)throw Error('撮影データが変更されました');await loadCustomThumb(img,seq)}}
function drawContainedThumb(ctx,img,x,y,w,h){if(!img.complete||!img.naturalWidth||!img.naturalHeight||w<=0||h<=0)return;const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight),dw=img.naturalWidth*scale,dh=img.naturalHeight*scale;ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh)}

function compactListMarkup(r){
  const d=r.data,field=compactField,part=(name,value,ids)=>compactFit(compactText(name,ids[0])+compactText(value,ids[1]),'l-compact-part');
  const cell=(label,value,ids,cut=false)=>'<div class="l-cell '+(cut?'l-cut':'')+'"><small>'+compactFit(compactText(label,ids[0]))+'</small>'+compactFit(compactText(value,ids[1]),'l-compact-value')+'</div>';
  const position=(n,i)=>{const [name,key,unit]=lPos[i];return part(name,lPosVal(d,key,unit),field[n])};
  const aperture=lAperture(d),nd=listND(d);
  const exposure='<div class="l-cell"><small>'+compactFit(compactText('絞り',field.aperture[0])+'<span class="l-compact-separator"> / </span>'+compactText('ND',field.nd[0]))+'</small>'+compactFit(compactText(aperture,field.aperture[1])+(aperture!=='−'?'<span class="l-compact-separator">/</span>':'')+compactText('ND',field.nd[0])+compactText(nd,field.nd[1]),'l-compact-value')+'</div>';
  const items=compactExposureItems(r);
  const extra=compactExposureMarkup(items);
  const positions='<div class="l-cell l-compact-position"><small>'+compactFit(compactText('POSITION',35))+'</small><div class="l-compact-position-lines"><div class="l-compact-position-line">'+position('Kh',1)+position('Tilt',3)+position('distance',5)+'</div><div class="l-compact-position-line">'+position('Lh',2)+position('Roll',4)+'<div></div></div></div></div>';
  return '<div class="l-table l-compact-table'+(items.length?' l-compact-has-exposure':'')+'"><div class="l-cells">'+cell('Cut/Take',listCutTake(d),field.cut,true)+cell(d['mm数/Z値']==='Z値'?'Z値':'mm数',lPosVal(d,'mm数','mm'),field.mm)+exposure+extra+positions+'</div>'+(r.marked?lCross():'')+'</div>';
}
function fitCompactExposure(host){
  // Scale all entries in a row together according to the actual available width.
  // Restore the count-based font size on every resize; never change row dimensions.
  for(const line of host.querySelectorAll('.l-compact-exposure-line')){
    const ink=line.firstElementChild;if(!ink||!line.clientWidth||!line.clientHeight)continue;
    ink.style.fontSize='';
    if(!Number(line.dataset.exposureCount))continue;
    const base=parseFloat(getComputedStyle(ink).fontSize)||10;
    for(let i=0;i<3;i++){
      const rect=ink.getBoundingClientRect(),ratio=Math.min(1,(line.clientWidth-2)/Math.max(1,rect.width),(line.clientHeight-1)/Math.max(1,rect.height));
      if(ratio>=.999)break;
      const size=parseFloat(getComputedStyle(ink).fontSize)||base;
      ink.style.fontSize=Math.max(1,size*ratio)+'px';
    }
  }
}

// Generate contiguous groups without breaking a START/END pair.
// A maximum of four internal columns, with at most four text lines each.
function customPositionPlans(lengths){
 if(!lengths.length)return [[]];const out=[];
 function walk(i,cols){if(i===lengths.length){out.push(cols);return}if(cols.length===4)return;let sum=0;for(let j=i;j<lengths.length;j++){sum+=lengths[j];if(sum>4)break;walk(j+1,[...cols,[i,j+1,sum]])}}
 walk(0,[]);return out.sort((a,b)=>a.length-b.length||Math.max(...a.map(x=>x[2]))-Math.max(...b.map(x=>x[2]))||a.reduce((n,x)=>n+x[2]**2,0)-b.reduce((n,x)=>n+x[2]**2,0)||b.reduce((n,x,i)=>n+x[2]*5**(3-i),0)-a.reduce((n,x,i)=>n+x[2]*5**(3-i),0))
}
// Fit the entire text against the actual rendered dimensions, including label padding.
function fitFullText(element,maxSize,width,height=Infinity,measureElement=element){
 let size=Math.max(.25,maxSize);
 element.style.fontSize=size+'px';
 for(let i=0;i<12;i++){
  const b=measureElement.getBoundingClientRect(),ratio=Math.min(1,Math.max(.25,width-.25)/Math.max(.01,b.width),Math.max(.25,height-.2)/Math.max(.01,b.height));
  if(ratio>=.999)break;
  const next=Math.max(.25,Math.min(size-.02,size*ratio*.985));
  if(next>=size)break;
  size=next;element.style.fontSize=size+'px'
 }
 return size
}
function fitCustomLens(area,inner,width,height,limit){
 const name=inner.querySelector('.l-custom-lens-name'),focal=inner.querySelector('.l-custom-focal-values'),label=name?.querySelector('.l-compact-text');
 inner.style.width=width+'px';inner.style.maxWidth=width+'px';inner.style.height=height+'px';inner.style.fontSize=Math.min(14,limit)+'px';inner.classList.remove('l-custom-wrap','l-custom-tight');
 let nameHeight=0;const gap=name&&focal?1:0;
 if(name&&label){
  label.textContent=name.dataset.fullLens||label.textContent;
  label.style.fontSize='';
  fitFullText(name,Math.min(focal?10:13,Math.max(7,limit)),width,focal?Math.max(1,height*.38):height,label);
  nameHeight=name.getBoundingClientRect().height;
 }
 if(focal)fitFullText(focal,Math.min(16,Math.max(9,limit+1)),width,Math.max(1,height-nameHeight-gap));
 area.title=[name?.title||name?.dataset.fullLens||'',focal?.textContent||''].filter(Boolean).join('\n');
}


const customAlignedSlots={
 setting:{resolution:[0,0],fps:[1,0],iso:[1,1],shutter:[2,0],wb:[2,1]},
 position:{pos1:[0,0],pos2:[1,0],pos3:[0,1],pos4:[1,1],pos5:[0,2]}
};
function customAlignedPlan(kind,ids,order){
 const slots=customAlignedSlots[kind],selected=(order||Object.keys(slots)).filter(id=>Object.hasOwn(slots,id)),active=selected.filter(id=>ids.includes(id));
 // Keep the original aligned arrangement for the standard order; custom orders use the same reading direction.
 if(selected.join('|')===Object.keys(slots).filter(id=>selected.includes(id)).join('|')){
  const ordinary=active.filter(id=>kind!=='setting'||id!=='resolution'),rows=[...new Set(active.map(id=>slots[id][0]))].sort((a,b)=>a-b),columns=[...new Set(ordinary.map(id=>slots[id][1]))].sort((a,b)=>a-b);if(!columns.length)columns.push(0);
  return {rows,columns,items:active.map(id=>({id,row:rows.indexOf(slots[id][0]),col:columns.indexOf(slots[id][1]),wide:kind==='setting'&&id==='resolution'}))};
 }
 let items=[],row=0,col=0;
 if(kind==='setting'){for(const id of active){if(id==='resolution'){if(col){row++;col=0}items.push({id,row,col:0,wide:true});row++}else{items.push({id,row,col,wide:false});if(++col===2){row++;col=0}}}}
 else{items=active.map((id,i)=>({id,row:i%2,col:Math.floor(i/2),wide:false}))}
 const rows=[...new Set(items.map(x=>x.row))],columns=[...new Set(items.filter(x=>!x.wide).map(x=>x.col))];if(!columns.length)columns.push(0);return {rows,columns,items};
}
function customInnerSize(area){
 const s=getComputedStyle(area);
 return {width:Math.max(1,area.clientWidth-(parseFloat(s.paddingLeft)||0)-(parseFloat(s.paddingRight)||0)),height:Math.max(1,area.clientHeight-(parseFloat(s.paddingTop)||0)-(parseFloat(s.paddingBottom)||0))};
}
// Fit these columns together across the displayed cuts, using actual text
// measurements. The longest value determines the shared size and column starts.
function customPositionRowMetrics(size,rowHeights,rows,height=0){const slot=Math.max(size*2*1.12,...rowHeights,0);return {requiredHeight:slot*rows,inset:rows?Math.max(0,(height/rows-slot)/2):0}}
function fitCustomAlignedGroup(areas,kind){
 areas=areas.filter(a=>a.clientWidth&&a.clientHeight&&a.firstElementChild);
 if(!areas.length)return;
 const first=areas[0],sizes=areas.map(customInnerSize),width=Math.min(...sizes.map(s=>s.width)),height=Math.min(...sizes.map(s=>s.height));
 const limit=parseFloat(getComputedStyle(first.closest('.l-custom-table')||first).getPropertyValue('--custom-font'))||12;
 const order=customParts()[kind];const signature=[kind,width,height,limit,areas.length,order.join(',')].join('|');
 if(first._customAlignedSignature===signature&&areas.every(a=>a._customAlignedSignature===signature))return;
 const attr=kind==='setting'?'data-setting-id':'data-position-block',selector='['+attr+']';
 const entries=areas.map(area=>({area,inner:area.firstElementChild,items:[...area.querySelectorAll(selector)]}));
 const ids=[...new Set(entries.flatMap(e=>e.items.map(x=>x.getAttribute(attr))))];
 const plan=customAlignedPlan(kind,ids,order),lookup=new Map(plan.items.map(x=>[x.id,x]));
 for(const e of entries){
  // Also accepts a clone of the old nested-column layout during image/PDF export.
  e.inner.replaceChildren(...e.items);
  e.inner.classList.add('l-custom-aligned');e.inner.classList.remove('l-custom-resolution-split','l-custom-wrap','l-custom-tight');
  for(const item of e.items){
   const slot=lookup.get(item.getAttribute(attr));if(!slot)continue;
   item.style.gridColumn=slot.wide?'1 / -1':String(slot.col+1);
   item.style.gridRow=String(slot.row+1);
  }
 }
 if(!plan.rows.length){for(const e of entries){e.inner.style.width=width+'px';e.inner.style.height=height+'px';e.area._customAlignedSignature=signature}return}
 const rows=plan.rows.length,cols=plan.columns.length;
 const memoRoom=!!first.closest('.l-custom-table')?.querySelector('[data-custom-column="memo"]');
 const base=Math.min(memoRoom?11:11.5,limit);
 const hasResolution=kind==='setting'&&ids.includes('resolution');
 // First measure at a comfortable size; compare a single-line and a split
 // Resolution. Keep one common mode for all cuts to stabilize the text baselines.
 function measure(size,split){
  for(const {inner} of entries){
   inner.style.fontSize=size+'px';inner.style.width='max-content';inner.style.maxWidth='none';inner.style.height='auto';
   inner.style.gridTemplateColumns='repeat('+cols+',max-content)';
   inner.style.gridTemplateRows='repeat('+rows+',max-content)';
   inner.style.columnGap='0px';inner.style.rowGap='0px';
   if(kind==='position')inner.style.setProperty('--custom-position-inset','0px');
   inner.classList.toggle('l-custom-resolution-split',split);
  }
  const colWidths=Array(cols).fill(0),rowHeights=Array(rows).fill(0);let resolutionWidth=0;
  for(const {items} of entries)for(const item of items){
   const slot=lookup.get(item.getAttribute(attr));if(!slot)continue;
   const b=item.getBoundingClientRect();
   if(slot.wide)resolutionWidth=Math.max(resolutionWidth,b.width);
   else colWidths[slot.col]=Math.max(colWidths[slot.col],b.width);
   rowHeights[slot.row]=Math.max(rowHeights[slot.row],b.height);
  }
  const gap=cols>1?Math.min(5,Math.max(1,size*.32)):0;
  const requiredWidth=Math.max(resolutionWidth,colWidths.reduce((a,b)=>a+b,0)+gap*(cols-1));
  // Equal vertical slots keep Kh/Tilt and Lh/Roll aligned across FIX/MOVE.
  const requiredHeight=kind==='position'?customPositionRowMetrics(size,rowHeights,rows).requiredHeight:rowHeights.reduce((a,b)=>a+b,0);
  return {size,split,colWidths,rowHeights,gap,requiredWidth,requiredHeight};
 }
 function candidate(split){
  let m=measure(base,split);
  for(let i=0;i<5;i++){
   const ratio=Math.min(1,(width-.3)/Math.max(1,m.requiredWidth),(height-.3)/Math.max(1,m.requiredHeight));
   if(ratio>=.999)break;
   const size=Math.max(.25,Math.floor(m.size*ratio*4)/4);
   if(size>=m.size)break;
   m=measure(size,split);
  }
  return m;
 }
 let chosen=candidate(false);
 if(hasResolution){const split=candidate(true);if(split.size>chosen.size+.49)chosen=split}
 // Reapply the winning mode after trying alternatives, then distribute spare
 // space in bounded gaps rather than pinning fields to opposite cell edges.
 chosen=measure(chosen.size,chosen.split);
 const natural=chosen.colWidths.reduce((a,b)=>a+b,0);
 const gap=cols>1?Math.max(0,Math.min(10,Math.max(chosen.gap,(width-natural)/(cols+1)),(width-natural)/(cols-1))):0;
 const tracks=chosen.colWidths.map(w=>w.toFixed(3)+'px').join(' ');
 for(const {area,inner} of entries){
  inner.style.width=width+'px';inner.style.maxWidth=width+'px';inner.style.height=height+'px';
  inner.style.gridTemplateColumns=tracks;
  inner.style.columnGap=gap+'px';
  if(kind==='position'){inner.style.gridTemplateRows='repeat('+rows+',minmax(0,1fr))';inner.style.setProperty('--custom-position-inset',customPositionRowMetrics(chosen.size,chosen.rowHeights,rows,height).inset+'px')}
  else{
   const extra=Math.max(0,height-chosen.rowHeights.reduce((a,b)=>a+b,0))/rows;
   inner.style.gridTemplateRows=chosen.rowHeights.map(h=>(h+extra).toFixed(3)+'px').join(' ');
  }
  // Use the natural text widths, with the same small leading padding in every row.
  area.title=[...inner.querySelectorAll(selector)].map(x=>x.textContent).join(' / ');
  area._customAlignedSignature=signature;
 }
}

// Find the largest font that fits the entire memo, without changing the cut-row height.
function largestMemoFont(max,min,fits){
 if(fits(max))return {size:max,overflow:false};
 if(!fits(min))return {size:min,overflow:true};
 let lo=Math.round(min*4),hi=Math.floor(max*4);
 while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(fits(mid/4))lo=mid;else hi=mid-1}
 return {size:lo/4,overflow:false};
}
function fitCustomMemo(area,inner,width,height,limit){
 const text=inner.textContent||'',max=Math.min(14,limit),min=Math.min(.25,max);
 // Measure the longest explicit line at its natural width; never soft-wrap MEMO.
 inner.classList.remove('l-custom-wrap');
 inner.style.width='max-content';inner.style.maxWidth='none';inner.style.height='auto';
 const fits=size=>{
  inner.style.fontSize=size+'px';
  const b=inner.getBoundingClientRect();
  // The browser measures actual line breaks (including Japanese, explicit newlines and mixed-width text).
  return b.width<=width&&b.height<=height;
 };
 const chosen=largestMemoFont(max,min,fits);
 inner.style.fontSize=chosen.size+'px';
 inner.style.width=width+'px';inner.style.maxWidth=width+'px';
 area.classList.toggle('l-custom-memo-overflow',chosen.overflow);
 area.title=text+(chosen.overflow?'\n（セルの表示上限。タップして全文を確認）':'');
 area.dataset.memoFont=String(chosen.size);
}
function fitCustomArea(area){
 const inner=area.firstElementChild;if(!inner||!area.clientWidth||!area.clientHeight)return;
 const kind=area.dataset.customFit,style=getComputedStyle(area),width=Math.max(1,area.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0)),height=Math.max(1,area.clientHeight-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0));
 const table=area.closest('.l-custom-table'),limit=parseFloat(getComputedStyle(table||area).getPropertyValue('--custom-font'))||12;
 const signature=width+'|'+height+'|'+limit+(kind==='memo'?'|'+inner.textContent:'');if(area._customFitSignature===signature)return;area._customFitSignature=signature;area.classList.remove('l-custom-memo-overflow');
 if(kind==='cut'){inner.classList.remove('l-custom-wrap','l-custom-tight');inner.style.width='max-content';inner.style.maxWidth='none';inner.style.height='auto';fitFullText(inner,Math.min(14,limit),width,height);area.title=inner.textContent||'';return}
 if(kind==='memo'){fitCustomMemo(area,inner,width,height,limit);return}
 if(kind==='lens'){fitCustomLens(area,inner,width,height,limit);return}
 if(kind==='filter'){
  const entries=[...inner.querySelectorAll('.l-custom-filter-entry')],filters=entries.filter(x=>!x.classList.contains('l-custom-converter-entry')),converter=inner.querySelector('.l-custom-converter-entry');
  const lineCount=filters.length+(converter?2:0);
  inner.style.width=width+'px';inner.style.maxWidth=width+'px';inner.style.height=height+'px';inner.style.gridTemplateRows='';
  const size=Math.min(14,limit+1,height/Math.max(1,lineCount)/1.08);
  inner.style.fontSize=size+'px';
  for(const entry of entries){entry.style.fontSize='';for(const span of entry.children){span.style.fontSize='';span.style.width=''}}
  // Filter labels share one fixed column and font size, regardless of the values.
  const labels=filters.map(x=>x.firstElementChild);
  let labelWidth=Math.max(0,...labels.map(x=>x.getBoundingClientRect().width));
  if(labelWidth>width*.56&&labels.length){const labelSize=Math.max(.25,size*.82*width*.56/labelWidth);for(const label of labels)fitFullText(label,labelSize,width*.56);labelWidth=Math.max(...labels.map(x=>x.getBoundingClientRect().width))}
  for(const label of labels)label.style.width=Math.ceil(labelWidth)+'px';
  // Fit each value independently; the left edge of every row remains fixed.
  for(const entry of entries){
   const value=entry.lastElementChild,label=entry.firstElementChild;
   if(!value||!label)continue;
   const allowed=entry===converter?width:Math.max(1,width-Math.ceil(labelWidth)-size*.18-1);
   fitFullText(value,size,allowed,height/Math.max(1,lineCount));
   if(entry===converter)fitFullText(label,size*.82,width,height/Math.max(1,lineCount));
  }
  area.title=entries.map(x=>x.title||x.textContent).join('\n');return
 }
 const memoRoom=!!table?.querySelector('[data-custom-column="memo"]');
 const base=Math.min(kind==='setting'||kind==='position'?12:memoRoom&&kind==='exposure'?12.5:memoRoom&&kind==='text'?13:14,limit),blocks=kind==='position'?[...inner.querySelectorAll('[data-position-block]')]:[],settings=kind==='setting'?[...inner.querySelectorAll('[data-setting-id]')]:[];
 const plans=kind==='position'?customPositionPlans(blocks.map(x=>Number(x.dataset.lines)||1)):[];
 function position(plan){inner.replaceChildren(...plan.map(([start,end])=>{const col=document.createElement('div');col.className='l-custom-position-col';for(const b of blocks.slice(start,end))col.append(b);return col}))}
 function setting(mode){const rows=[];const res=settings.find(x=>x.dataset.settingId==='resolution'),other=settings.filter(x=>x!==res);if(res)rows.push([res]);if(mode==='stack'){for(const x of other)rows.push([x])}else{for(let i=0;i<other.length;i+=2)rows.push(other.slice(i,i+2))}inner.replaceChildren(...rows.map(items=>{const row=document.createElement('div');row.className='l-custom-setting-row';row.append(...items);return row}));inner.classList.toggle('l-custom-resolution-split',mode==='split')}
 function prepare(size,mode){inner.style.fontSize=size+'px';inner.style.width='max-content';inner.style.maxWidth='none';inner.style.height='auto';inner.classList.toggle('l-custom-wrap',mode==='wrap');inner.classList.toggle('l-custom-exposure-stack',mode==='stack'&&kind==='exposure');inner.classList.toggle('l-custom-tight',size<9);if(kind==='position')position(mode);if(kind==='setting')setting(mode);if(mode==='wrap'){inner.style.width=width+'px';inner.style.maxWidth=width+'px'}}
 function fits(){const b=inner.getBoundingClientRect();return Math.max(b.width,inner.scrollWidth)<=width+.6&&Math.max(b.height,inner.scrollHeight)<=height+.6}
 let modes=kind==='position'?plans:kind==='setting'?['pair','split',...(settings.length<=4?['stack']:[])]:kind==='exposure'?['stack']:['line','wrap'];
 let chosen=null;const min=1;
 for(let size=base;size>=min-.01&&!chosen;size-=.5){for(const mode of modes){prepare(size,mode);if(fits()){chosen={size,mode};break}}}
 if(!chosen){const mode=kind==='position'?plans.at(-1):kind==='setting'?'split':kind==='exposure'?'stack':'wrap';prepare(min,mode);let size=min;while(!fits()&&size>.25){size=Math.max(.25,size*.75);prepare(size,mode)}chosen={size,mode}}
 // With room remaining, distribute spacing rather than stretch letter widths.
 if(kind==='setting'||kind==='position'){inner.style.width=width+'px';inner.style.height=height+'px';inner.style.maxWidth=width+'px'}
 area.title=inner.textContent||'';
}

function fitCompactList(host){
  if(!host?.isConnected)return;
  fitCompactExposure(host);
  const customAreas=[...host.querySelectorAll('.l-custom-fit')];
  for(const kind of ['setting','position'])fitCustomAlignedGroup(customAreas.filter(a=>a.dataset.customFit===kind),kind);
  for(const area of customAreas)if(!['setting','position'].includes(area.dataset.customFit))fitCustomArea(area);
  for(const area of host.querySelectorAll('.l-compact-fit')){
    const inner=area.firstElementChild;if(!inner||!area.clientWidth||!area.clientHeight)continue;
    const fonts=[...inner.querySelectorAll('.l-compact-text,.l-compact-separator,.l-format-run')];
    // Restore requested sizes before measuring, so widening the viewport restores them.
    for(const el of fonts)if(el.dataset.compactBase!==undefined)el.style.fontSize=el.dataset.compactBase;
    const original=fonts.map(el=>{if(el.dataset.compactBase===undefined)el.dataset.compactBase=el.style.fontSize||'';return parseFloat(getComputedStyle(el).fontSize)||12});
    const width=inner.getBoundingClientRect().width,height=inner.getBoundingClientRect().height;
    const scale=Math.min(1,(area.clientWidth-2)/Math.max(1,width),(area.clientHeight-1)/Math.max(1,height));
    if(scale<1)fonts.forEach((el,i)=>{el.style.fontSize=Math.max(1,original[i]*scale)+'px'});
  }
}
function bindCompactList(host,records){
  fitCompactList(host);
  if(typeof ResizeObserver!=='undefined'){
    const observer=new ResizeObserver(()=>fitCompactList(host));observer.observe(host);
    host._compactDispose=()=>observer.disconnect();
  }
}

function lCells(items,cut=false){return '<div class="l-cells" style="--cols:'+items.length+'">'+items.map(([n,v,section],i)=>'<div class="l-cell '+(cut&&i===0?'l-cut':'')+'"'+(section?' data-list-export-section="'+esc(section)+'"':'')+'><small>'+esc(n)+'</small><span>'+esc(displayBlank(v))+'</span></div>').join('')+'</div>'}
let listMapRenderEditor=null;
function sheetMapSVG(body){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1000" viewBox="0 0 540 540" font-family="Arial,sans-serif"><rect width="540" height="540" fill="white"/>'+body+'</svg>')}
function sheetOverviewMap(r,positions,records){
 const byId=new Map(records.filter(x=>!x.marked).map(x=>[x.id,x])),points=positions.filter(p=>byId.has(p.id)&&Number.isFinite(Number(p.x))&&Number.isFinite(Number(p.y))).map(p=>({...p,x:Number(p.x),y:Number(p.y)}));
 const minX=Math.min(0,...points.map(p=>p.x-12)),maxX=Math.max(400,...points.map(p=>p.x+12)),minY=Math.min(0,...points.map(p=>p.y-12)),maxY=Math.max(400,...points.map(p=>p.y+12)),span=Math.max(maxX-minX,maxY-minY),z=520/span,cx=(minX+maxX)/2,cy=(minY+maxY)/2,px=x=>270+(x-cx)*z,py=y=>270+(y-cy)*z;
 let grid='',labels='';for(let n=0;n<=9;n++){const x=px(20+n*40),y=py(20+n*40);grid+='M'+x+' '+py(20)+'V'+py(380)+'M'+px(20)+' '+y+'H'+px(380)}
 for(let n=0;n<9;n++)labels+='<text x="'+px(40+n*40)+'" y="'+py(10)+'" text-anchor="middle" dominant-baseline="central">'+(n+1)+'</text><text x="'+px(10)+'" y="'+py(40+n*40)+'" text-anchor="middle" dominant-baseline="central">'+String.fromCharCode(65+n)+'</text>';
 const groups=new Map();for(const p of points){const key=p.x+'|'+p.y;if(!groups.has(key))groups.set(key,{x:px(p.x),y:py(p.y),items:[]});groups.get(key).items.push(byId.get(p.id))}
 const markers=[...groups.values()],occupied=markers.map(g=>({x:g.x-7,y:g.y-7,w:14,h:14})),entries=[];let markSVG='',leaderSVG='',labelSVG='';
 const collides=(a,b)=>a.x<b.x+b.w+2&&a.x+a.w+2>b.x&&a.y<b.y+b.h+2&&a.y+a.h+2>b.y;
 for(const g of markers.sort((a,b)=>Number(b.items.some(x=>x.id===r.id))-Number(a.items.some(x=>x.id===r.id)))){const active=g.items.some(x=>x.id===r.id),color=active?'#c96b72':'#37898b';markSVG+='<path data-sheet-overview-marker="'+esc(g.items.map(x=>x.id).join(','))+'" d="M'+(g.x-6)+' '+g.y+'H'+(g.x+6)+'M'+g.x+' '+(g.y-6)+'V'+(g.y+6)+'" fill="none" stroke="'+color+'" stroke-width="'+(active?3:2)+'"/>';
 const vals=g.items.map(x=>({text:listCutTake(x.data),active:x.id===r.id})),cols=Math.min(4,Math.max(1,Math.ceil(vals.length/5))),cell=Math.max(31,Math.min(104,Math.max(...vals.map(v=>Array.from(v.text).length*6.5))+10)),w=cols*cell+6,h=Math.ceil(vals.length/cols)*13+5;
 let best=null,score=Infinity;for(let y=5;y+h<=535;y+=5)for(let x=5;x+w<=535;x+=5){const q={x,y,w,h};if(occupied.some(o=>collides(q,o)))continue;const dx=g.x-Math.max(x,Math.min(g.x,x+w)),dy=g.y-Math.max(y,Math.min(g.y,y+h)),d=Math.hypot(dx,dy);if(d<score){score=d;best=q}}
 if(best){occupied.push(best);entries.push({g,vals,cols,cell,box:best,active})}
 }
 for(const {g,vals,cols,cell,box,active} of entries){const path=overviewLeader(g,box,entries.map(e=>e.box),540);const color=active?'#c96b72':'#82969b';if(path)leaderSVG+=overviewLeaderSVG(path,color,.8);
 labelSVG+='<g transform="translate('+box.x+' '+box.y+')"><rect width="'+box.w+'" height="'+box.h+'" rx="3" stroke="'+color+'" stroke-width=".8" fill="white"/>'+vals.map((v,j)=>{const available=cell-4;return '<text x="'+(4+j%cols*cell)+'" y="'+(12+Math.floor(j/cols)*13)+'" font-size="10"'+(v.text.length*6>available?' textLength="'+available+'" lengthAdjust="spacingAndGlyphs"':'')+' fill="'+(v.active?'#a85b63':'#17343e')+'" font-weight="'+(v.active?'bold':'normal')+'">'+esc(v.text)+'</text>'}).join('')+'</g>'}
 return sheetMapSVG('<path d="'+grid+'" stroke="#ccd8d9" stroke-width=".75" fill="none"/><g font-size="12" fill="#17343e">'+labels+'</g>'+leaderSVG+markSVG+labelSVG)
}
function sideGroundSVG(x1,x2,y=350){return '<path data-side-ground="" d="M'+x1+' '+y+'H'+x2+'" fill="none" stroke="#000000" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>'}
function sheetFixedMap(r,side,editor){
 const xMin=-250,yMin=side?-250:-300,worldX=xMin+200,worldY=yMin+200,origin=30,span=500;
 let grid='',ticks='';for(let j=0;j<=20;j++){const p=origin+j*25,major=j%2===0;grid+='<path d="M'+origin+' '+p+'H530M'+p+' '+origin+'V530" stroke="'+(major?'#c7d4d5':'#e5ebeb')+'" stroke-width="'+(major?.75:.45)+'"/>';if(major)ticks+='<text x="'+p+'" y="20" text-anchor="middle">'+(xMin+j*25)+'</text><text x="25" y="'+p+'" text-anchor="end" dominant-baseline="central">'+(yMin+j*25)+'</text>'}
 const old=[overview,cross,diagramCut,selectedStamp,workSideView,workRecordId,state.stamps,state.diagram,listMapRenderEditor];
 let stamps='',angle=Number(editor?.diagram?.angle)||0;
 try{overview=false;cross=true;diagramCut='';selectedStamp='';workSideView=side;workRecordId=r.id;state.stamps=editor?.stamps||[];state.diagram={...(editor?.diagram||{}),angle,zoom:100};listMapRenderEditor={stamps:state.stamps,diagram:state.diagram};stamps=state.stamps.slice().sort((a,b)=>stampLayer(a)-stampLayer(b)).map(i=>stampSVG(i,false,null,false)).join('')}
 finally{[overview,cross,diagramCut,selectedStamp,workSideView,workRecordId,state.stamps,state.diagram,listMapRenderEditor]=old}
 return sheetMapSVG('<defs><clipPath id="sheet-map-clip"><rect x="'+origin+'" y="'+origin+'" width="'+span+'" height="'+span+'"/></clipPath></defs>'+grid+'<g font-size="10" fill="#526970">'+ticks+'</g><g clip-path="url(#sheet-map-clip)">'+(side?sideGroundSVG(origin,origin+span,origin+150-yMin):'')+'<g transform="translate('+(origin-worldX)+' '+(origin-worldY)+') rotate('+angle+' 200 200)">'+stamps+'</g></g><rect x="'+origin+'" y="'+origin+'" width="'+span+'" height="'+span+'" fill="none" stroke="#a9bec1" stroke-width=".8"/>')
}
function listDiagramMarkup(r){
 const work=projectWorkMap(),tabs=diagramTabs(),matches=i=>linked(i).some(x=>x.id===r.id);
 const ranked=tabs.map(t=>({t,count:t.stamps.filter(i=>diagramCameraStamp(i)&&matches(i)).length,other:t.stamps.filter(matches).length})).filter(x=>x.count||x.other).sort((a,b)=>b.count-a.count||b.other-a.other);
 const plan=ranked[0]?.t,planEditor={diagram:plan?.diagram||{},stamps:(plan?.stamps||[]).filter(i=>i.cat!=='側面機材'&&(matches(i)||(!diagramCameraStamp(i)&&!isPerson(i)&&!diagramMarkNos(i.no).length))&&diagramLayerVisible(i,plan.diagram||{}))};
 const side=work.sideEditors?.[r.id],sideEditor={diagram:side?.diagram||{},stamps:(side?.stamps||[]).filter(i=>diagramLayerVisible(i,side?.diagram||{}))};
 if(!side&&work.workSideInk?.[r.id])sideEditor.stamps=work.workSideInk[r.id].filter(p=>p.length).map((p,j)=>({...dflt,id:'sheet-ink-'+j,n:'フリーハンド',cat:'作図',size:100,x:p[0][0],y:p[0][1],points:p.map(v=>[v[0]-p[0][0],v[1]-p[0][1]]),color:'#17343e',thick:2}));
 const images=[['全体図',sheetOverviewMap(r,work.overviewPositions||[],state.records)],['平面図',sheetFixedMap(r,false,planEditor)],['側面図',sheetFixedMap(r,true,sideEditor)]];
 return '<div class="l-diagram-pair l-diagram-three">'+images.map(([name,url])=>'<div><h3>'+name+'</h3><img alt="'+name+'" src="'+esc(url)+'"></div>').join('')+'</div>'
}

function lSheet(r){let d=r.data;let project=d['案件名']??state.project,date=d['撮影日']??state.date;const line=ks=>lCells(ks.map(k=>[sheetDisplayName(k),lVal(d,k)]));const group=html=>'<div class="l-sheet-group">'+html+'</div>';return '<div class="l-sheet l-marked-sheet"><h2>撮影データシート</h2>'+group(lCells([['案件名',project||'−'],['撮影日',date||'−']]))+group('<div class="l-export-info">'+lCells([['Cut#',lVal(d,'Cut#')],['Take',lVal(d,'Take')],['Reel',lVal(d,'Reel'),'reel'],['バミリNo.',lVal(d,'バミリNo.')]])+'</div>')+'<div class="l-land-section l-land-setting"><h3 data-setting-heading>SETTING</h3>'+group(lCells([['カメラ名',lVal(d,'カメラ名')],['Sensor/Resolution',lSensorResolution(d)],['Codec',lVal(d,'Recフォーマット')]])+lCells([['FPS',lVal(d,'FPS')],['感度',lVal(d,'感度 ISO/EI')],['シャッター',lShutter(d)],['色温度 / Tint',lTint(d,'色温度 K','Tint')]])+lCells([['Filter①',lVal(d,'フィルター 1')],['Filter②',lVal(d,'フィルター 2')],['Filter③',lVal(d,'フィルター 3'),'filter3'],['Converter',lVal(d,'コンバーター'),'converter']])+'<div class="l-lens-emphasis">'+lCells([['Lens',lVal(d,'レンズ名')],['絞り',lAperture(d)],['内蔵ND',listND(d,true)]])+'</div>')+'</div><div class="l-land-section l-land-position"><h3>POSITION</h3>'+group('<table class="l-position"><thead><tr><th>項目</th><th>FIX / START</th><th>END</th></tr></thead><tbody>'+lPos.map(([n,k,u])=>'<tr><th>'+esc(k==='mm数'&&d['mm数/Z値']==='Z値'?'Z値':n)+'</th><td>'+esc(displayBlank(lPosVal(d,k,u)))+'</td><td>'+esc(displayBlank(lPosVal(d,k,u,true)))+'</td></tr>').join('')+'</tbody></table>')+'</div><div data-list-export-section="lighting"><h3>LIGHTING</h3>'+group(Array.from({length:5},(_,i)=>lCells(lights.slice(i*2,i*2+2).map(n=>[n,[lRatio(d,n+'比率'),lTint(d,n+' K',n+' Tint')].filter(x=>x!=='−').join(' / ')||'−']))).join(''))+'</div><div data-list-export-section="memo"><h3>MEMO</h3><p>'+esc(displayBlank(lVal(d,'備考')))+'</p></div><div data-list-export-section="photos"><h3>CAPTURE</h3><div class="l-photos" id="listPhotos"></div></div><div class="l-internal-diagram" data-list-export-section="diagram"><h3>MAP</h3>'+listDiagramMarkup(r)+'</div>'+(r.marked?lCross():'')+'</div>'}
const listExportSections=[['converter','Converter','listIncludeConverter',true],['lighting','LIGHTING','listIncludeLighting',true],['memo','MEMO','listIncludeMemo',true],['photos','CAPTURE','listIncludePhotos',true],['diagram','MAP','listIncludeDiagram',false]];
function listSectionIncluded(key){const option=listExportSections.find(x=>x[0]===key);return option?state[option[2]]??option[3]:true}
function listExportChoices(){return '<fieldset class="l-export-options no-print"><legend>保存に含める項目</legend>'+listExportSections.map(([key,label,id])=>'<label><input type="checkbox" id="'+id+'" '+(listSectionIncluded(key)?'checked':'')+'> '+label+'</label>').join('')+'</fieldset>'}
function applyListExportOptions(host){
  if(!host.querySelector('.l-sheet'))return;
  if(!listSectionIncluded('converter')){
    for(const el of host.querySelectorAll('[data-list-export-section="converter"]')){const parent=el.parentElement;el.remove();if(parent?.classList.contains('l-cells'))parent.style.setProperty('--cols',String(parent.children.length));}
    for(const el of host.querySelectorAll('[data-custom-column="filter"] > small .l-compact-text'))el.textContent='Filter';
    for(const row of host.querySelectorAll('.l-compact-exposure-line'))row.dataset.exposureCount=String(row.querySelectorAll('.l-compact-exposure-entry').length);
  }
  if(!host.querySelector('.l-sheet'))return;
  for(const row of host.querySelectorAll('.l-export-info .l-cells')){row.lastElementChild?.remove();row.style.setProperty('--cols',String(row.children.length))}
  for(const el of host.querySelectorAll('[data-list-export-section]'))if(!listSectionIncluded(el.dataset.listExportSection))el.remove();
}
function normalizeCutTime(value){
  const m=String(value??'').trim().match(/^(\d{1,2}):([0-5]\d)$/);
  return m&&Number(m[1])<=47?String(Number(m[1])).padStart(2,'0')+':'+m[2]:'';
}
function cutTimeMinutes(r){const t=normalizeCutTime(r.scheduleTime);return t?Number(t.slice(0,2))*60+Number(t.slice(3)):Infinity}
function editCutTime(r){
  const dialog=document.createElement('dialog');dialog.className='l-cut-menu';
  const saved=normalizeCutTime(r.scheduleTime);
  const options=(max,selected)=>Array.from({length:max+1},(_,i)=>{const v=String(i).padStart(2,'0');return '<option value="'+v+'" '+(v===selected?'selected':'')+'>'+v+'</option>'}).join('');
  dialog.innerHTML='<h3>時間を入力</h3><p class="l-cut-menu-note">香盤表の予定時刻（48時間表記）</p><div class="l-cut-time-fields"><select aria-label="時" data-cut-hour>'+options(47,saved?saved.slice(0,2):'00')+'</select><span>:</span><select aria-label="分" data-cut-minute>'+options(59,saved?saved.slice(3):'00')+'</select></div><div class="l-cut-menu-actions"><button type="button" data-clear-time>消去</button><button type="button" data-cancel>キャンセル</button><button type="button" class="primary" data-save-time>確定</button></div>';
  function commit(value){if(value)r.scheduleTime=value;else delete r.scheduleTime;save();dialog.close();renderList()}
  dialog.querySelector('[data-clear-time]').onclick=()=>commit('');
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
  dialog.querySelector('[data-save-time]').onclick=()=>{const value=normalizeCutTime(dialog.querySelector('[data-cut-hour]').value+':'+dialog.querySelector('[data-cut-minute]').value);if(value)commit(value)};
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
}
// Copy the rendered table, not its text. Reuse the actual DOM layout and
// canvas text-range renderer so columns, colors and line breaks survive.
async function copyCutTable(card,r){
  const table=card.querySelector('.l-compact-table');if(!table?.isConnected)throw Error('一覧のテーブルが表示されていません');
  await ensureCustomThumbs(table);await Promise.all([...table.querySelectorAll('img[src]')].map(im=>im.decode?.().catch(()=>{})||Promise.resolve()));fitCompactList(card.closest('#listRecords')||card);
  const box=table.getBoundingClientRect();if(!box.width||!box.height)throw Error('テーブルの寸法が取得できません');
  const scale=Math.max(3,Math.min(6,1800/box.width)),canvas=document.createElement('canvas');
  canvas.width=Math.ceil(box.width*scale);canvas.height=Math.ceil(box.height*scale);
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('画像を作成できません');
  ctx.scale(scale,scale);ctx.fillStyle=getComputedStyle(card).backgroundColor;ctx.fillRect(0,0,box.width,box.height);
  for(const el of table.querySelectorAll('.l-cell,.l-cell small')){
    const z=el.getBoundingClientRect(),st=getComputedStyle(el),x=z.left-box.left,y=z.top-box.top;
    if(st.backgroundColor!=='rgba(0, 0, 0, 0)'){ctx.fillStyle=st.backgroundColor;ctx.fillRect(x,y,z.width,z.height)}
    ctx.strokeStyle=getComputedStyle(card).borderTopColor;ctx.lineWidth=.6;ctx.strokeRect(x,y,z.width,z.height);
  }
  for(const el of table.querySelectorAll('.l-compact-text,.l-compact-separator'))drawSheetText(ctx,el,box);for(const im of table.querySelectorAll('.l-custom-thumb')){const z=im.getBoundingClientRect();drawContainedThumb(ctx,im,z.left-box.left,z.top-box.top,z.width,z.height)}
  if(r.marked){ctx.strokeStyle='rgba(204,51,51,.38)';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(box.width,box.height);ctx.moveTo(box.width,0);ctx.lineTo(0,box.height);ctx.stroke()}
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!png)throw Error('テーブルの画像生成に失敗しました');
  const blobId=uid(),w=600,h=w*box.height/box.width,name='Cut_'+String(r.data['Cut#']||'未設定').replace(/[\\/:*?"<>|]/g,'_')+'.png';
  await mediaOp('readwrite',st=>st.put(png,blobId));
  fileClipboard=[{id:uid(),kind:'attach',x:0,y:0,w,h,name,type:'image/png',blobId,cutTable:true}];
  canvas.width=canvas.height=1;
}
function openCutMenu(card,id){
  if(manage||single||$('list').hidden||!card.isConnected||document.querySelector('dialog[open]'))return;
  const r=state.records.find(x=>x.id===id);if(!r)return;
  const dialog=document.createElement('dialog');dialog.className='l-cut-menu';
  dialog.innerHTML='<div class="l-cut-menu-head"><strong>'+esc(lVal(r.data,'Cut#'))+'</strong><button type="button" data-close-cut aria-label="閉じる">×</button></div><button type="button" data-cut-time><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>時間を入力</button><button type="button" data-cut-copy><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>コピー</button><button type="button" data-cut-reedit><svg viewBox="0 0 24 24"><path d="m4 16 12-12 4 4-12 12H4zM13 7l4 4"/></svg>再編集</button>'+(customListMode()?'<button type="button" data-cut-capture><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></svg>CAPTURE画像</button>':'');
  dialog.querySelector('[data-close-cut]').onclick=()=>dialog.close();
  dialog.querySelector('[data-cut-time]').onclick=()=>{dialog.close();editCutTime(r)};
  dialog.querySelector('[data-cut-reedit]').onclick=()=>{dialog.close();reeditRecord(r.id)};
  const capture=dialog.querySelector('[data-cut-capture]');if(capture)capture.onclick=()=>{dialog.close();openCustomCapture(r.id)};
  dialog.querySelector('[data-cut-copy]').onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;button.textContent='コピー中…';
    try{await copyCutTable(card,r);dialog.close();const note=document.createElement('div');note.className='l-cut-copy-note';note.textContent='テーブルをコピーしました。ファイルで長押し → ペースト';document.body.append(note);setTimeout(()=>note.remove(),2800)}
    catch(err){button.disabled=false;button.textContent='コピー';alert('コピーに失敗しました：'+(err.message||''))}
  };
  dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}});
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
}

function applySelectedListRecords(records,ids,key,value){if(key!=='color'&&key!=='fold')return 0;let count=0;for(const r of records)if(ids.has(r.id)){r[key]=value;count++}return count}
function applyListBatch(key,value){if(key==='color'&&(!Number.isInteger(value)||value<0||value>=listColors.length))return;if(applySelectedListRecords(state.records,selectedRecords,key,value)){save();renderList()}}
function openListBatchPalette(){if(!selectedRecords.size)return;const d=document.createElement('dialog');d.className='l-batch-dialog';d.setAttribute('aria-label','パレットを一括変更');d.innerHTML='<h3>パレットを一括変更</h3><p>'+selectedRecords.size+'件のカットに適用</p><div class="l-batch-palette">'+listColors.map((c,i)=>'<button type="button" data-batch-color="'+i+'" style="background:'+c[1]+';border-color:'+c[4]+'"><span style="background:'+c[2]+'"></span>'+c[0]+'</button>').join('')+'</div><button type="button" data-cancel>キャンセル</button>';d.querySelectorAll('[data-batch-color]').forEach(b=>b.onclick=()=>{const color=Number(b.dataset.batchColor);d.close();applyListBatch('color',color)});d.querySelector('[data-cancel]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal()}
function listOrder(){const search=customListMode()?'':filter;let a=state.records.filter(r=>[r.data['Cut#'],r.data.Take,r.data.Reel,r.data.Clip,r.data['バミリNo.']].join(' ').toLowerCase().includes(search.toLowerCase())&&(recordFilter==='all'||(recordFilter==='marked'?r.marked:recordFilter==='unmarked'?!r.marked:Number(recordFilter)===Number(r.color||0))));const cmp=(a,b)=>String(a.data['Cut#']||'').localeCompare(String(b.data['Cut#']||''),undefined,{numeric:true})||String(a.data.Take||'').localeCompare(String(b.data.Take||''),undefined,{numeric:true});if(sort==='asc')a.sort(cmp);if(sort==='desc')a.sort((a,b)=>-cmp(a,b));if(sort==='schedule')a.sort((a,b)=>{const x=cutTimeMinutes(a),y=cutTimeMinutes(b);return x===y?0:x<y?-1:1});if(sort==='old'||sort==='reverse')a.sort((a,b)=>{let x=a.createdAt??a.order??state.records.indexOf(a),y=b.createdAt??b.order??state.records.indexOf(b);return sort==='old'?x-y:y-x});return a}
function lCard(r,detail=false){let c=listColors[detail?0:Number(r.color||0)]||listColors[0],id=esc(r.id),checked=selectedRecords.has(r.id),custom=!detail&&customListMode(),folded=custom&&r.fold===true;return '<div class="l-item" data-item="'+id+'">'+(manage&&!detail?'<input class="l-select-record" type="checkbox" aria-label="一括操作の対象" data-select-record="'+id+'" '+(checked?'checked':'')+'>':'')+'<article class="l-record '+(manage&&checked?'l-selected ':'')+(folded?'l-custom-folded':'')+'" data-record="'+id+'" style="--bg:'+c[1]+';--hd:'+c[2]+';--ct:'+c[3]+';--ln:'+c[4]+'"><div class="l-head">'+(!manage?'<input type="checkbox" aria-label="除外マーク" data-mark="'+id+'" '+(r.marked?'checked':'')+'>':'')+(detail||folded?'<span class="l-cut-title">'+(folded?'Cut/Take ':'')+esc(folded?listCutTake(r.data):lVal(r.data,'Cut#'))+'</span>':normalizeCutTime(r.scheduleTime)?'<span class="l-cut-time" aria-label="予定時刻">'+esc(normalizeCutTime(r.scheduleTime))+'</span>':'')+'<span class="grow"></span>'+(folded?'<span class="l-fold-note">PDF対象外</span>':'')+(custom?'<button type="button" class="l-fold-button" data-fold-cut="'+id+'" aria-expanded="'+!folded+'" aria-label="'+(folded?'展開':'折り畳む')+'" title="'+(folded?'展開':'折り畳む（PDFから除外）')+'">'+lIcon(folded?'down':'up')+'</button>':'')+(!detail&&!manage?'<button aria-label="背景色" data-palette="'+id+'">'+lIcon('palette')+'</button>':'')+(!detail?'<button type="button" class="l-grip" aria-label="ドラッグで並べ替え" title="'+(sort==='free'?'ドラッグで並べ替え':'手動順に切り替えると並べ替えできます')+'" data-grip="'+id+'" '+(sort==='free'?'':'disabled')+'>'+lIcon('grip')+'</button>':'')+'</div>'+(!detail&&palette===r.id&&!manage?'<div class="l-palette">'+listColors.map((c,i)=>'<button aria-label="'+c[0]+'" data-color="'+i+'" data-color-id="'+id+'" style="background:'+c[2]+';border-color:'+c[4]+'">'+(Number(r.color||0)===i?'✓':'')+'</button>').join('')+'</div>':'')+(detail?lSheet(r):customListMode()?customListMarkup(r):compactListMarkup(r))+'</article></div>'}
function openListRecord(id){listScroll=$('list').scrollTop;single=id;palette='';manage=false;selectedRecords.clear();renderList(0)}
function closeListRecord(){if(single){single='';renderList(listScroll)}}
function listDoubleTapMatch(first,next){
  return !!first&&first.id===next.id&&first.type===next.type&&next.time-first.time>=0&&next.time-first.time<=380&&Math.hypot(next.x-first.x,next.y-first.y)<=32;
}
// Pointer gestures, rather than synthetic click/dblclick, work with both
// Apple Pencil and fingers even when the browser suppresses double-tap zoom.
function bindSheetMapPreview(host){
 host._mapPreviewDispose?.();
 let pending=null,preview=null;
 const clear=()=>{if(pending){clearTimeout(pending.timer);pending=null}};
 const close=()=>{clear();if(preview){const box=preview;preview=null;if(box.open)box.close();box.remove()}};
 const show=img=>{
  if(preview||!img.isConnected||host.hidden||state.tab!==2)return;
  const url=img.getAttribute('src');if(!url)return;
  const box=document.createElement('dialog');box.className='l-map-preview no-print';box.setAttribute('aria-label',img.alt+' 拡大表示');
  box.style.cssText='position:fixed;inset:0;margin:auto;padding:0;border:0;background:transparent;max-width:100%;max-height:100%;width:100%;height:100%;box-sizing:border-box;overflow:hidden;touch-action:manipulation;';
  const stage=document.createElement('div');stage.style.cssText='width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px;box-sizing:border-box;background:rgba(15,25,30,.88);';
  const image=document.createElement('img');image.src=url;image.alt=img.alt;image.draggable=false;image.style.cssText='display:block;width:min(100%,calc(100dvh - 90px));height:auto;max-height:calc(100% - 48px);aspect-ratio:1;object-fit:contain;background:white;user-select:none;-webkit-touch-callout:none;';
  const title=document.createElement('div');title.textContent=img.alt;title.style.cssText='color:white;font-size:15px;font-weight:600;';const note=document.createElement('div');note.textContent='タップで閉じる';note.style.cssText='color:white;font-size:12px;';
  stage.append(title,image,note);box.append(stage);document.body.append(box);preview=box;
  // Open only on release, and ignore the compatibility click from that same press.
  let armed=false;const arm=()=>{armed=true};box.addEventListener('pointerdown',arm);box.addEventListener('click',e=>{if(armed||e.detail===0)close()});box.addEventListener('cancel',e=>{e.preventDefault();close()});box.addEventListener('close',()=>{if(preview===box){preview=null;box.remove()}});
  box.showModal();
 };
 const target=e=>e.target.closest?.('.l-sheet .l-diagram-three img');
 const down=e=>{const img=target(e);if(pending){clear();return}if(!img||!host.contains(img)||e.isPrimary===false||e.button!==0||host.querySelector('.l-format-editing'))return;pending={id:e.pointerId,img,x:e.clientX,y:e.clientY,ready:false,timer:null};pending.timer=setTimeout(()=>{if(pending)pending.ready=true},500)};
 const move=e=>{if(pending&&e.pointerId===pending.id&&Math.hypot(e.clientX-pending.x,e.clientY-pending.y)>10)clear()};
 const up=e=>{if(!pending||e.pointerId!==pending.id)return;const p=pending;clear();if(!p.ready||Math.hypot(e.clientX-p.x,e.clientY-p.y)>10||!p.img.isConnected)return;const hit=document.elementFromPoint(e.clientX,e.clientY);if(hit!==p.img)return;if(e.cancelable)e.preventDefault();e.stopPropagation();show(p.img)};
 const menu=e=>{if(target(e)){e.preventDefault();e.stopPropagation()}};
 for(const img of host.querySelectorAll('.l-sheet .l-diagram-three img')){img.draggable=false;img.style.webkitTouchCallout='none';img.style.userSelect='none';img.style.touchAction='pan-y';img.style.cursor='zoom-in';img.tabIndex=0;img.setAttribute('aria-label',img.alt+'（長押しで拡大）')}
 const key=e=>{const img=target(e);if(img&&['Enter',' '].includes(e.key)){e.preventDefault();show(img)}};
 host.addEventListener('pointerdown',down,true);document.addEventListener('pointermove',move,true);document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',clear,true);host.addEventListener('contextmenu',menu,true);host.addEventListener('scroll',clear,true);host.addEventListener('keydown',key,true);window.addEventListener('blur',clear);
 host._mapPreviewDispose=()=>{close();host.removeEventListener('pointerdown',down,true);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',clear,true);host.removeEventListener('contextmenu',menu,true);host.removeEventListener('scroll',clear,true);host.removeEventListener('keydown',key,true);window.removeEventListener('blur',clear);host._mapPreviewDispose=null}
}
function bindListDoubleTap(host,record){
  let pending=null,last=null;
  const ignored='button,input,select,textarea,a,label,video,audio,dialog,[contenteditable="true"],.l-palette,.l-format-editing,.l-format-toolbar,.d-side,.l-grip,.l-diagram-three img';
  const target=e=>{
    if(manage||host.hidden||!host.isConnected||host.querySelector('.l-sheet.l-format-editing'))return null;
    const el=e.target;if(!el?.closest||el.closest(ignored))return null;
    const card=el.closest('[data-record]');
    return card&&host.contains(card)?card:null;
  };
  const reset=()=>{pending=null;last=null};
  function down(e){
    if(pending&&pending.pointer!==e.pointerId){reset();return}
    if(e.isPrimary===false||e.button!==0){reset();return}
    const card=target(e);if(!card){reset();return}
    pending={pointer:e.pointerId,id:card.dataset.record,type:e.pointerType||'mouse',x:e.clientX,y:e.clientY,time:performance.now()};
  }
  function move(e){if(pending?.pointer===e.pointerId&&Math.hypot(e.clientX-pending.x,e.clientY-pending.y)>12)reset()}
  function up(e){
    if(pending?.pointer!==e.pointerId)return;
    const start=pending;pending=null;
    const card=target(e),time=performance.now();
    if(!card||card.dataset.record!==start.id||Math.hypot(e.clientX-start.x,e.clientY-start.y)>12){last=null;return}
    const hit=document.elementFromPoint(e.clientX,e.clientY);
    if(!hit||!card.contains(hit)||hit.closest(ignored)){last=null;return}
    const next={id:start.id,type:start.type,x:e.clientX,y:e.clientY,time};
    const held=time-start.time>=500;
    if(held){last=null;if(record)return}
    else{if(time-start.time>450){last=null;return}if(!listDoubleTapMatch(last,next)){last=next;return}}
    last=null;
    if(e.cancelable)e.preventDefault();
    e.stopPropagation();
    // Do not let the compatibility click from this completed gesture act on
    // controls in the screen that replaces the tapped record.
    let timer;
    const clear=()=>{clearTimeout(timer);document.removeEventListener('click',swallow,true);document.removeEventListener('pointerdown',clear,true)};
    const swallow=click=>{if(Math.hypot(click.clientX-next.x,click.clientY-next.y)<=32){click.preventDefault();click.stopImmediatePropagation()}clear()};
    document.addEventListener('click',swallow,true);
    document.addEventListener('pointerdown',clear,true);
    timer=setTimeout(clear,450);
    if(held)openCutMenu(card,next.id);else if(record)closeListRecord();else openListRecord(next.id);
  }
  const cancel=e=>{if(!pending||pending.pointer===e.pointerId)reset()};
  document.addEventListener('pointerdown',down,true);
  document.addEventListener('pointermove',move,true);
  document.addEventListener('pointerup',up,true);
  document.addEventListener('pointercancel',cancel,true);
  host.addEventListener('scroll',reset,{capture:true,passive:true});
  window.addEventListener('blur',reset);
  host._doubleTapDispose=()=>{document.removeEventListener('pointerdown',down,true);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);host.removeEventListener('scroll',reset,true);window.removeEventListener('blur',reset);reset();host._doubleTapDispose=null};
}
function listSideMarkup(r){const icon=k=>k==='single'||k==='list'||k==='custom'?lIcon(k):'<svg viewBox="0 0 24 24" aria-hidden="true">'+({edit:'<path d="m4 16 12-12 4 4-12 12H4zM13 7l4 4"/>',png:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',pdf:'<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 15h8M8 18h5"/>',fold:'<path d="m7 8 5-5 5 5m-10 8 5 5 5-5"/>'}[k]||'')+'</svg>';let actions=[['list','modeList','一覧',!r&&!customListMode()],['single','modeSingle','単独',!!r],['custom','modeCustom','カスタム',!r&&customListMode()],['edit',r?'listFormatEdit':'manage',!r&&manage?'編集完了':'編集',!r&&manage],['png','listPNG','画像保存',false],['pdf','listPDF','PDF保存',false]];if(!r&&customListMode()){actions.splice(3,0,['custom','customColumnsOpen','表示項目を設定',false]);actions.splice(actions.length-1,1,['pdf','listPDFPortrait','PDF保存（A4縦）',false],['pdf','listPDFLandscape','PDF保存（A4横）',false])}return '<div class="d-side no-print" id="listSide"><button class="d-side-toggle" id="listSideToggle" aria-expanded="false" aria-controls="listSideMenu" aria-label="操作メニューを開く"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg><span>操作</span></button><div class="d-side-menu" id="listSideMenu" hidden><div class="d-side-caption">'+(r?'撮影データ単独':'撮影データ一覧')+'<button id="listSideClose" aria-label="閉じる">×</button></div>'+actions.map(([k,target,label,active])=>'<button type="button" data-side-action="'+target+'" '+(!r&&manage&&['listPNG','listPDF','listPDFPortrait','listPDFLandscape'].includes(target)?'disabled':'')+' class="'+(active?'l-side-current':'')+(target==='deleteRecords'?' d-side-reset':'')+'">'+icon(k)+'<span>'+label+'</span></button>').join('')+'</div></div>'}
function bindListSide(p){bindMovableSide(p,'list')}

// Formatting is metadata, never editable text. Ranges are UTF-16 offsets into
// the exact original displayed string. Old ranges are ignored if text changes.
function sheetStyleRuns(text,old,from,to,patch){
  const valid=(old?.text===text&&Array.isArray(old.runs))?old.runs:[];
  const a=Math.max(0,Math.min(text.length,from)),b=Math.max(a,Math.min(text.length,to));
  const bounds=[...new Set([0,text.length,a,b,...valid.flatMap(r=>[Math.max(0,Math.min(text.length,r.start)),Math.max(0,Math.min(text.length,r.end))])])].sort((x,y)=>x-y);
  const runs=[];
  for(let i=1;i<bounds.length;i++){
    const start=bounds[i-1],end=bounds[i];if(end<=start)continue;
    const prev=valid.find(r=>r.start<=start&&r.end>=end)||{};
    let f={};if(Number.isFinite(prev.size))f.size=prev.size;if(/^#[0-9a-f]{6}$/i.test(prev.color||''))f.color=prev.color;if(typeof prev.bold==='boolean')f.bold=prev.bold;
    if(start>=a&&end<=b){for(const k of ['size','color','bold'])if(Object.hasOwn(patch,k)){if(patch[k]===null)delete f[k];else f[k]=patch[k]}}
    if(!Object.keys(f).length)continue;
    const last=runs.at(-1);
    if(last&&last.end===start&&last.size===f.size&&last.color===f.color&&last.bold===f.bold)last.end=end;
    else runs.push({start,end,...f});
  }
  return {text,runs};
}
function paintSheetText(el,record){
  const text=el.textContent,style=sheetLabelStyle(record.sheetFormats?.[el.dataset.sheetText],text);
  if(!style||style.text!==text||!Array.isArray(style.runs)||!style.runs.length){if(el.children.length)el.textContent=text;return}
  const frag=document.createDocumentFragment();let pos=0;
  for(const r of style.runs){
    if(!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<pos||r.end>text.length||r.start>=r.end)continue;
    if(r.start>pos)frag.append(document.createTextNode(text.slice(pos,r.start)));
    const span=document.createElement('b');span.className='l-format-run';span.textContent=text.slice(r.start,r.end);
    span.style.fontWeight=typeof r.bold==='boolean'?(r.bold?'700':'400'):'inherit';
    if(Number.isFinite(r.size)){span.dataset.sheetSize=String(Math.max(8,Math.min(36,r.size)));span.style.fontSize=span.dataset.sheetSize+'px'}
    if(/^#[0-9a-f]{6}$/i.test(r.color||''))span.style.color=r.color;
    frag.append(span);pos=r.end;
  }
  if(pos<text.length)frag.append(document.createTextNode(text.slice(pos)));el.replaceChildren(frag);
}
function fitSingleSheet(host){
 const sheet=host.querySelector('.l-sheet');if(!sheet||!sheet.getBoundingClientRect().width)return;
 for(const el of sheet.querySelectorAll('.l-cell>small[data-sheet-text],.l-cell>span[data-sheet-text],.l-position th[data-sheet-text],.l-position td[data-sheet-text],[data-list-export-section="memo"]>p[data-sheet-text]')){
  // Remove previous fitting before measuring the configured typography.
  el.style.removeProperty('font-size');
  const runs=[...el.querySelectorAll('.l-format-run[data-sheet-size]')];
  for(const run of runs)run.style.fontSize=run.dataset.sheetSize+'px';
  const st=getComputedStyle(el),base=parseFloat(st.fontSize)||12,available=el.clientWidth-(parseFloat(st.paddingLeft)||0)-(parseFloat(st.paddingRight)||0)-2;
  if(available<=0||!el.textContent.trim())continue;
  const range=document.createRange();range.selectNodeContents(el);
  const width=()=>range.getBoundingClientRect().width;
  let scale=1;
  for(let n=0;n<6;n++){
   const w=width();if(!Number.isFinite(w)||w<=available+.05)break;
   scale*=Math.min(.99,available/Math.max(1,w)*.99);
   el.style.fontSize=Math.max(.25,base*scale)+'px';
   for(const run of runs)run.style.fontSize=Math.max(.25,Number(run.dataset.sheetSize)*scale)+'px';
  }
 }
}
function bindSheetFormatting(host,record){
  const sheet=host.querySelector('.l-sheet'),edit=document.getElementById('listFormatEdit');if(!sheet||!edit)return;
  const fields=[...sheet.querySelectorAll('.l-cell small,.l-cell span,.l-position th,.l-position td,h2,h3,p')];
  // The inserted SETTING heading has its own key, preserving all existing field IDs and EXPOSURE flags.
  let legacyIndex=0;
  fields.forEach(el=>{el.dataset.sheetText=el.hasAttribute('data-setting-heading')?'heading:setting':el.closest('[data-sensor-sheet]')?'sensor:'+el.tagName.toLowerCase():el.closest('[data-list-export-section="converter"]')?'converter:'+el.tagName.toLowerCase():el.closest('[data-list-export-section="reel"]')?'reel:'+el.tagName.toLowerCase():el.closest('[data-list-export-section="filter3"]')?'field:'+(el.tagName.toLowerCase()==='small'?10001:10002):'field:'+(legacyIndex++);el.setAttribute('contenteditable','false');el.setAttribute('draggable','false');paintSheetText(el,record)});
  const bar=document.createElement('div');bar.className='l-format-toolbar no-print';bar.hidden=true;
  bar.innerHTML='<div class="l-format-actions"><strong>書式編集</strong><span style="flex:1"></span><button type="button" data-format-done>完了</button></div><div class="l-format-actions"><span class="l-format-selection">文字をタップ、または長押しで範囲選択</span></div><div class="l-format-range"><span>範囲</span><select aria-label="開始文字" data-format-from></select><span>〜</span><select aria-label="終了文字" data-format-to></select><button type="button" data-format-all>全体</button></div><div class="l-format-actions"><span>サイズ</span><button type="button" data-format-size="-1">−</button><output data-format-size-display>—</output><button type="button" data-format-size="1">＋</button><label>色 <input type="color" data-format-color value="#17343e"></label><button type="button" data-format-bold="0">普通</button><button type="button" data-format-bold="1">太字</button><button type="button" data-format-reset>書式リセット</button></div>';
  host.insertBefore(bar,host.firstChild);
  let active=false,chosen=null,from=0,to=0,selecting=false;
  const q=x=>bar.querySelector(x),selection=q('.l-format-selection'),start=q('[data-format-from]'),end=q('[data-format-to]');
  const controls=[...bar.querySelectorAll('button:not([data-format-done]),select,input')];
  const getStyle=()=>{
    if(!chosen)return {size:12,color:'#17343e',bold:false};
    let node=chosen,offset=0;const walker=document.createTreeWalker(chosen,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){const n=walker.currentNode;if(from<offset+n.length){node=n.parentElement;break}offset+=n.length}
    const st=getComputedStyle(node),rgb=st.color.match(/\d+(?:\.\d+)?/g);
    const color=rgb?.length>=3?'#'+rgb.slice(0,3).map(x=>Math.max(0,Math.min(255,Math.round(+x))).toString(16).padStart(2,'0')).join(''):'#17343e';
    return {size:Math.round(parseFloat(st.fontSize)||12),color,bold:parseInt(st.fontWeight)>=600||st.fontWeight==='bold'};
  };
  function refresh(rebuild=false){
    controls.forEach(c=>c.disabled=!chosen||to<=from);if(!chosen){selection.textContent='文字をタップ、または長押しで範囲選択';return}
    const text=chosen.textContent;selection.textContent='選択：'+text.slice(from,to);
    if(rebuild){
      start.replaceChildren();end.replaceChildren();
      let pos=0,i=0;for(const ch of text){const a=document.createElement('option'),b=document.createElement('option');a.value='p'+pos;a.textContent=(i+1)+': '+(ch==='\n'?'改行':ch);pos+=ch.length;b.value='p'+pos;b.textContent=a.textContent;start.append(a);end.append(b);i++}
    }
    start.value='p'+from;end.value='p'+to;
    const st=getStyle();q('[data-format-size-display]').textContent=st.size+'px';q('[data-format-color]').value=st.color;
    q('[data-format-bold="0"]').setAttribute('aria-pressed',String(!st.bold));q('[data-format-bold="1"]').setAttribute('aria-pressed',String(st.bold));
  }
  function choose(el,a=0,b=el.textContent.length){
    const changed=chosen!==el;chosen?.classList.remove('l-format-selected');chosen=el;chosen.classList.add('l-format-selected');from=a;to=b;refresh(changed);
  }
  function readSelection(){
    if(!active)return false;
    const sel=window.getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount)return false;
    const rg=sel.getRangeAt(0),field=n=>(n.nodeType===1?n:n.parentElement)?.closest('[data-sheet-text]');
    const a=field(rg.startContainer),b=field(rg.endContainer);
    if(!a||a!==b||!sheet.contains(a))return false;
    try{const prefix=document.createRange();prefix.selectNodeContents(a);prefix.setEnd(rg.startContainer,rg.startOffset);const i=prefix.toString().length,j=i+rg.toString().length;if(j>i){choose(a,i,j);return true}}catch{}
    return false;
  }
  function visualSelect(){
    if(!chosen||to<=from)return;
    try{let a=null,b=null,offset=0;const walker=document.createTreeWalker(chosen,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode;if(!a&&from>=offset&&from<offset+n.length)a=[n,from-offset];if(to>offset&&to<=offset+n.length){b=[n,to-offset];break}offset+=n.length}if(a&&b){const range=document.createRange();range.setStart(...a);range.setEnd(...b);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range)}}catch{}
  }
  function apply(patch){
    if(!active||!chosen||to<=from)return;
    const key=chosen.dataset.sheetText,text=chosen.textContent;
    const exposureBefore=compactExposureItems(record).map(([name])=>name);
    record.sheetFormats??={};const result=sheetStyleRuns(text,sheetLabelStyle(record.sheetFormats[key],text),from,to,patch);
    if(result.runs.length)record.sheetFormats[key]=result;else delete record.sheetFormats[key];
    syncExposureEditOrder(record,exposureBefore);
    // Keep the stored selection across repaint and controls; never modify source text.
    paintSheetText(chosen,record);fitSingleSheet(host);refresh();save();
  }
  function setActive(v){
    active=v;bar.hidden=!v;sheet.classList.toggle('l-format-editing',v);edit.setAttribute('aria-pressed',String(v));
    if(v){bar.scrollIntoView({block:'nearest'});refresh()}
    else{chosen?.classList.remove('l-format-selected');chosen=null;window.getSelection()?.removeAllRanges()}
  }
  function clickField(e){if(!active)return;const el=e.target.closest('[data-sheet-text]');if(el&&sheet.contains(el)&&!readSelection())choose(el)}
  function onSelection(){if(active)readSelection()}
  edit.onclick=()=>setActive(!active);
  q('[data-format-done]').onclick=()=>setActive(false);
  const blockMutation=e=>{if(active)e.preventDefault()};sheet.addEventListener('click',clickField);for(const type of ['beforeinput','cut','paste','dragstart','drop'])sheet.addEventListener(type,blockMutation);document.addEventListener('selectionchange',onSelection);
  start.onchange=()=>{if(!chosen)return;from=Number(start.value.slice(1));if(from>=to)to=chosen.textContent.length;refresh();visualSelect()};
  end.onchange=()=>{if(!chosen)return;to=Number(end.value.slice(1));if(to<=from)from=0;refresh();visualSelect()};
  q('[data-format-all]').onclick=()=>{if(chosen){choose(chosen);visualSelect()}};
  bar.querySelectorAll('[data-format-size]').forEach(b=>b.onclick=()=>apply({size:Math.max(8,Math.min(36,getStyle().size+Number(b.dataset.formatSize)))}));
  q('[data-format-color]').onchange=e=>apply({color:e.target.value});
  bar.querySelectorAll('[data-format-bold]').forEach(b=>b.onclick=()=>apply({bold:b.dataset.formatBold==='1'}));
  q('[data-format-reset]').onclick=()=>apply({size:null,color:null,bold:null});
  // Formatting controls can be focused without discarding the stored range.
  bar.addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault()});
  fitSingleSheet(host);let lastFitWidth=sheet.clientWidth;const resize=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>{const width=sheet.clientWidth;if(width!==lastFitWidth){lastFitWidth=width;fitSingleSheet(host)}}):null;resize?.observe(sheet);document.fonts?.ready?.then(()=>{if(sheet.isConnected)fitSingleSheet(host)}).catch(()=>{});
  host._formatDispose=()=>{resize?.disconnect();document.removeEventListener('selectionchange',onSelection);sheet.removeEventListener('click',clickField);for(const type of ['beforeinput','cut','paste','dragstart','drop'])sheet.removeEventListener(type,blockMutation);if(active)window.getSelection()?.removeAllRanges();host._formatDispose=null};
  refresh();
}
// Use actual DOM text ranges for mixed styles and wrapped lines in both export formats.
function drawSheetText(ctx,el,root){
  const custom=el.closest('.l-custom-fit');if(custom){const b=custom.getBoundingClientRect();ctx.save();ctx.beginPath();ctx.rect(b.left-root.left,b.top-root.top,b.width,b.height);ctx.clip()}
  // Canvas exports must paint the same label background as the DOM.
  if(custom&&el.matches('.l-custom-setting-item>.l-custom-label-ink,.l-custom-position-block>.l-custom-label-ink,.l-custom-lens-label,.l-custom-filter-entry>.l-custom-label-ink')){
    const st=getComputedStyle(el),b=el.getBoundingClientRect(),x=b.left-root.left,y=b.top-root.top,r=Math.min(parseFloat(st.borderTopLeftRadius)||0,b.width/2,b.height/2);
    if(b.width>0&&b.height>0&&st.backgroundColor!=='transparent'&&st.backgroundColor!=='rgba(0, 0, 0, 0)'){
      ctx.fillStyle=st.backgroundColor;ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,b.width,b.height,r);else ctx.rect(x,y,b.width,b.height);ctx.fill();
    }
  }
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
  while(walker.nextNode()){
    const n=walker.currentNode,st=getComputedStyle(n.parentElement),size=parseFloat(st.fontSize)||12;
    ctx.font=st.fontWeight+' '+st.fontSize+' '+st.fontFamily;ctx.fillStyle=st.color;
    let run=null,offset=0;
    const flush=()=>{if(!run)return;const m=ctx.measureText(run.text),ascent=m.fontBoundingBoxAscent??size*.8,descent=m.fontBoundingBoxDescent??size*.2;ctx.fillText(run.text,run.left-root.left,run.top-root.top+(run.height-ascent-descent)/2+ascent);run=null};
    for(const char of n.data){
      const next=offset+char.length;
      if(char==='\n'||char==='\r'){flush();offset=next;continue}
      const range=document.createRange();range.setStart(n,offset);range.setEnd(n,next);const rect=range.getBoundingClientRect();offset=next;
      if(!rect.height||!rect.width){continue}
      if(run&&Math.abs(rect.top-run.top)<.5&&Math.abs(rect.left-run.right)<2){run.text+=char;run.right=rect.right}
      else{flush();run={text:char,left:rect.left,right:rect.right,top:rect.top,height:rect.height}}
    }
    flush();
  }
  if(custom)ctx.restore();
}

function moveListRecord(records,id,targetId,after){
  const from=records.findIndex(r=>r.id===id),target=records.findIndex(r=>r.id===targetId);
  if(from<0||target<0||from===target)return false;
  const to=target+(after?1:0)-(from<target?1:0);
  if(to===from)return false;
  records.forEach((r,i)=>{if(r.order===undefined)r.order=i});
  const [record]=records.splice(from,1);records.splice(to,0,record);return true;
}
function bindListDrag(host){
  let drag=null,frame=0;
  const marker=document.createElement('div');
  marker.className='l-reorder-marker';
  marker.hidden=true;document.body.append(marker);
  const gripSelector='[data-grip]';
  function clearMarkers(){marker.hidden=true;}
  function locate(){
    if(!drag)return;
    clearMarkers();drag.target=null;
    const b=host.getBoundingClientRect();
    if(drag.x<b.left-10||drag.x>b.right+10||drag.y<b.top-10||drag.y>b.bottom+10)return;
    const cards=[...host.querySelectorAll('#listRecords > [data-item]')].filter(el=>el.dataset.item!==drag.id);
    let nearest=null,dist=Infinity;
    for(const el of cards){
      const rect=el.getBoundingClientRect();
      if(rect.bottom<b.top||rect.top>b.bottom)continue;
      const dy=drag.y<rect.top?rect.top-drag.y:drag.y>rect.bottom?drag.y-rect.bottom:0;
      if(dy<dist){nearest=el;dist=dy}
    }
    if(!nearest)return;
    const rect=nearest.getBoundingClientRect();drag.target=nearest.dataset.item;drag.after=drag.y>=rect.top+rect.height/2;
    const y=Math.max(b.top+3,Math.min(b.bottom-3,drag.after?rect.bottom:rect.top));
    Object.assign(marker.style,{left:Math.max(b.left,rect.left)+'px',width:Math.max(0,Math.min(b.right,rect.right)-Math.max(b.left,rect.left))+'px',top:y+'px'});
    marker.hidden=false;
  }
  function autoScroll(){
    frame=0;if(!drag?.active)return;
    const b=host.getBoundingClientRect(),edge=Math.min(54,b.height/4);
    if(drag.x>=b.left-10&&drag.x<=b.right+10){
      let dy=0;if(drag.y<b.top+edge)dy=-Math.min(15,Math.max(0,(b.top+edge-drag.y)/3));else if(drag.y>b.bottom-edge)dy=Math.min(15,Math.max(0,(drag.y-b.bottom+edge)/3));
      if(dy){host.scrollTop+=dy;locate()}
    }
    frame=requestAnimationFrame(autoScroll);
  }
  function clean(){
    if(frame)cancelAnimationFrame(frame);frame=0;
    if(drag){drag.item.classList.remove('dragging');drag.grip.classList.remove('l-grip-active');try{if(drag.grip.hasPointerCapture(drag.pointer))drag.grip.releasePointerCapture(drag.pointer)}catch{}}
    drag=null;clearMarkers();
  }
  function down(e){
    const grip=e.target.closest?.(gripSelector);
    if(!grip||grip.disabled||sort!=='free'||host.hidden||e.isPrimary===false||e.button!==0||drag)return;
    const item=grip.closest('[data-item]');if(!item)return;
    if(e.cancelable)e.preventDefault();
    drag={grip,item,id:item.dataset.item,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,active:false,target:null,after:false};
    try{grip.setPointerCapture(e.pointerId)}catch{}
  }
  function move(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    drag.x=e.clientX;drag.y=e.clientY;
    if(!drag.active){
      if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return;
      drag.active=true;drag.item.classList.add('dragging');drag.grip.classList.add('l-grip-active');frame=requestAnimationFrame(autoScroll);
    }
    if(e.cancelable)e.preventDefault();locate();
  }
  function up(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    if(drag.active){drag.x=e.clientX;drag.y=e.clientY;locate()}
    const d=drag;clean();
    if(d.active&&d.target&&sort==='free'&&moveListRecord(state.records,d.id,d.target,d.after)){save();renderList(host.scrollTop)}
  }
  function cancel(e){if(drag&&(!e||e.pointerId===undefined||drag.pointer===e.pointerId))clean()}
  host.addEventListener('pointerdown',down);
  document.addEventListener('pointermove',move,true);
  document.addEventListener('pointerup',up,true);
  document.addEventListener('pointercancel',cancel,true);
  host.addEventListener('lostpointercapture',cancel,true);
  window.addEventListener('blur',cancel);
  host._listDragDispose=()=>{clean();marker.remove();host.removeEventListener('pointerdown',down);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);host.removeEventListener('lostpointercapture',cancel,true);window.removeEventListener('blur',cancel);host._listDragDispose=null};
}

function listCaptureRows(count){if(!Number.isInteger(count)||count<1)return [];const rows=count<=2?1:count===4?2:Math.ceil(count/3),base=Math.floor(count/rows),extra=count%rows;return Array.from({length:rows},(_,i)=>base+(i<extra?1:0))}
function layoutListCapture(host){if(!host)return;const images=[...host.querySelectorAll('img')],rows=listCaptureRows(images.length);let offset=0;host.replaceChildren(...rows.map(n=>{const row=document.createElement('div');row.className='l-photo-row';row.style.setProperty('--photo-cols',String(n));row.style.setProperty('--l-photo-max',(images.length===1?340:n===2?220:180)+'px');row.append(...images.slice(offset,offset+n));offset+=n;return row}));}
function releaseListPreviews(){stopCustomThumbs();const host=$('list');host._mapPreviewDispose?.();host._formatDispose?.();host._doubleTapDispose?.();host._listDragDispose?.();host._compactDispose?.();host._compactDispose=null;++listPhotoVersion;const count=listPhotoURLs.length;listPhotoURLs.forEach(URL.revokeObjectURL);listPhotoURLs=[];host.querySelectorAll('img').forEach(im=>im.removeAttribute('src'));listPhotosReady=Promise.resolve();return count}
function renderList(scroll){stopCustomThumbs();let host=$('list');host._mapPreviewDispose?.();host._formatDispose?.();host._doubleTapDispose?.();host._listDragDispose?.();host._compactDispose?.();host._compactDispose=null;let previous=typeof scroll==='number'?scroll:host.scrollTop,a=listOrder(),r=state.records.find(x=>x.id===single);if(!r)single='';const compactCustom=!r&&customListMode();if(compactCustom&&customRestoreScroll){previous=customSavedView(state).scroll;customRestoreScroll=false}host.onscroll=null;host.classList.toggle('l-custom-compact-page',compactCustom);let navRecords=a.some(x=>x.id===single)?a:state.records,idx=navRecords.findIndex(x=>x.id===single);listPhotoURLs.forEach(URL.revokeObjectURL);listPhotoURLs=[];let seq=++listPhotoVersion;listPhotosReady=Promise.resolve();
host.innerHTML='<div class="l-title l-controls"><div class="grow"><h1>DATA LIST</h1></div><button id="modeSingle" class="l-mode '+(r?'active':'')+'">'+lIcon('single')+'単独</button><button id="modeList" class="l-mode '+(!r&&!customListMode()?'active':'')+'">'+lIcon('list')+'一覧</button><button id="modeCustom" class="l-mode '+(!r&&customListMode()?'active':'')+'" aria-label="カスタマイズ" title="カスタマイズ">'+lIcon('custom')+'カスタム</button></div>'+(compactCustom?'':'<div class="l-grid"><input class="l-input" id="projectName" aria-label="作品名" placeholder="作品名" value="'+esc(state.project)+'"><input class="l-input" aria-label="撮影日" type="date" id="date" value="'+esc(state.date)+'"></div>')+
(r?'<div class="l-row l-controls"><select class="l-select grow" id="recordNav">'+navRecords.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===single?'selected':'')+'>'+esc(lVal(x.data,'Cut#')+' / Take '+lVal(x.data,'Take'))+'</option>').join('')+'</select><button class="l-control" id="prevRecord" '+(idx<=0?'disabled':'')+'>〈</button><span class="l-count">'+(idx+1)+'/'+navRecords.length+'</span><button class="l-control" id="nextRecord" '+(idx>=navRecords.length-1?'disabled':'')+'>〉</button></div>':(compactCustom?'<button type="button" hidden id="manage">'+(manage?'完了':'編集')+'</button>':'<div class="l-row l-controls"><input class="l-input grow" id="search" placeholder="Cut# / Take / Reel / バミリNo." value="'+esc(filter)+'"><button class="l-control '+(manage?'primary':'')+'" id="manage">'+(manage?'完了':'編集')+'</button></div>')+'<div class="'+(compactCustom?'l-custom-mini-controls l-controls':'l-grid l-controls')+'">'+(compactCustom?'<label class="l-mini-choice"><span aria-hidden="true">⇅</span>':'')+'<select aria-label="並び替え" class="l-select" id="sort"><option value="free">手動順</option><option value="schedule">香盤順（時刻）</option><option value="asc">Cut# 昇順</option><option value="desc">Cut# 降順</option><option value="old">転記順</option><option value="reverse">転記順（逆順）</option></select>'+(compactCustom?'</label><label class="l-mini-choice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>':'')+'<select aria-label="絞り込み" class="l-select" id="recordFilter"><option value="all">すべて表示</option><option value="unmarked">マークなし</option><option value="marked">マークあり</option>'+listColors.map((c,i)=>'<option value="'+i+'">'+c[0]+'のみ</option>').join('')+'</select>'+(compactCustom?'</label><span class="l-mini-count">'+a.length+'/'+state.records.length+'件</span>':'')+'</div>'+
(manage?'<div class="l-manage"><div class="l-row"><label><input type="checkbox" id="selectAll" '+(a.length&&a.every(x=>selectedRecords.has(x.id))?'checked':'')+'>全選択</label><span class="grow">'+selectedRecords.size+'件選択中</span><button class="l-control" id="unselect">選択解除</button><button class="l-control danger" id="deleteRecords" '+(!selectedRecords.size?'disabled':'')+'>削除</button></div>'+(compactCustom?'<div class="l-batch-actions"><button type="button" id="batchPalette" '+(!selectedRecords.size?'disabled':'')+'>'+lIcon('palette')+' 色を一括変更</button><button type="button" id="batchFold" '+(!selectedRecords.size?'disabled':'')+'>折り畳む</button><button type="button" id="batchExpand" '+(!selectedRecords.size?'disabled':'')+'>展開</button></div>':'')+'<span>右端の持ち手をドラッグして並べ替え（手動順）</span></div>':compactCustom?'':'<div class="l-count">'+a.length+'/'+state.records.length+'件表示中</div>'))+
(compactCustom?'<button type="button" hidden id="customColumnsOpen">表示項目を設定</button>':'')+'<div id="listRecords">'+(r?lCard(r,true):a.map(x=>lCard(x)).join('')||'<p>該当する撮影データはありません。</p>')+'</div>'+(!manage?(r?listExportChoices():'')+(r?'<button id="listFormatEdit" hidden type="button">編集</button>':'')+'<div class="l-export"><button id="listPNG">画像保存</button><button id="listPDF">PDF保存</button>'+(compactCustom?'<button type="button" hidden id="listPDFPortrait">PDF保存（A4縦）</button><button type="button" hidden id="listPDFLandscape">PDF保存（A4横）</button>':'')+'</div>':'')+listSideMarkup(r);bindListSide(host);
if($('projectName'))$('projectName').oninput=e=>{state.project=e.target.value;save()};if($('date'))$('date').oninput=e=>{state.date=e.target.value;save()};
$('modeSingle').onclick=()=>{if(!r&&a.length)openListRecord(a[0].id)};$('modeList').onclick=()=>{flushCustomView();state.listView='list';if(r)closeListRecord();else renderList();save()};$('modeCustom').onclick=()=>{const first=!Array.isArray(state.customListColumns);if(!customListMode()&&state.customListView){const v=customSavedView(state);sort=v.sort;recordFilter=v.filter}state.listView='custom';single='';manage=false;palette='';selectedRecords.clear();renderList(0);rememberCustomView($('list').scrollTop);save();if(first)openCustomColumns()};if($('customColumnsOpen'))$('customColumnsOpen').onclick=openCustomColumns;
if(r){$('recordNav').onchange=e=>{single=e.target.value;renderList(0)};$('prevRecord').onclick=()=>{if(idx>0){single=navRecords[idx-1].id;renderList(0)}};$('nextRecord').onclick=()=>{if(idx<navRecords.length-1){single=navRecords[idx+1].id;renderList(0)}};listPhotosReady=(async()=>{let h=$('listPhotos');for(let p of r.photos||[]){try{let blob=await mediaOp('readonly',s=>s.get(p.id));if(seq!==listPhotoVersion||!h.isConnected)return;if(!blob)continue;let url=URL.createObjectURL(blob);listPhotoURLs.push(url);let im=document.createElement('img');im.loading='lazy';im.decoding='async';im.src=url;im.alt=p.name||'添付画像';h.append(im)}catch(e){console.warn(e)}}if(seq===listPhotoVersion&&h.isConnected)layoutListCapture(h)})()}
else{if($('search'))$('search').oninput=e=>{filter=e.target.value;selectedRecords.clear();let pos=e.target.selectionStart;renderList(previous);$('search').focus();$('search').setSelectionRange(pos,pos)};$('sort').value=sort;$('sort').onchange=e=>{sort=e.target.value;renderList();if(compactCustom){rememberCustomView(host.scrollTop);save()}};$('recordFilter').value=recordFilter;$('recordFilter').onchange=e=>{recordFilter=e.target.value;selectedRecords.clear();renderList();if(compactCustom){rememberCustomView(host.scrollTop);save()}};$('manage').onclick=()=>{manage=!manage;palette='';selectedRecords.clear();renderList()};if(manage){if(compactCustom){$('batchPalette').onclick=openListBatchPalette;$('batchFold').onclick=()=>applyListBatch('fold',true);$('batchExpand').onclick=()=>applyListBatch('fold',false)}$('selectAll').onchange=e=>{selectedRecords=new Set(e.target.checked?a.map(x=>x.id):[]);renderList()};$('unselect').onclick=()=>{selectedRecords.clear();renderList()};$('deleteRecords').onclick=()=>{let targets=state.records.filter(x=>selectedRecords.has(x.id));let box=document.createElement('dialog');box.className='l-delete';box.innerHTML='<h2>'+targets.length+'件の撮影データを削除</h2>'+targets.map(x=>'<p>'+esc(lVal(x.data,'Cut#')+' / Take '+lVal(x.data,'Take')+' / '+lVal(x.data,'Clip'))+'</p>').join('')+'<p>撮影データ・備考・添付画像の関連付けを削除します。元に戻せません。</p><label><input type="checkbox">削除するデータと件数を確認しました。</label><div class="l-row"><button data-cancel>キャンセル</button><button class="danger" data-confirm disabled>完全に削除</button></div>';host.append(box);box.querySelector('input').onchange=e=>box.querySelector('[data-confirm]').disabled=!e.target.checked;box.querySelector('[data-cancel]').onclick=()=>box.close();box.querySelector('[data-confirm]').onclick=()=>{state.records=state.records.filter(x=>!selectedRecords.has(x.id));selectedRecords.clear();save();box.close();renderList()};box.onclose=()=>box.remove();box.showModal()}}}
host.querySelectorAll('[data-record]').forEach(el=>el.onclick=e=>{if(e.target.closest('button,input,.l-palette')||r||!manage)return;let id=el.dataset.record;selectedRecords.has(id)?selectedRecords.delete(id):selectedRecords.add(id);renderList()});
bindListDoubleTap(host,r);if(r)bindSheetMapPreview(host);
for(let k of ['mark','palette','select-record'])host.querySelectorAll('[data-'+k+']').forEach(el=>el.onclick=e=>{e.stopPropagation();let id=el.getAttribute('data-'+k),x=state.records.find(v=>v.id===id);if(!x)return;if(k==='mark')x.marked=el.checked;if(k==='palette')palette=palette===id?'':id;if(k==='select-record')el.checked?selectedRecords.add(id):selectedRecords.delete(id);save();renderList()});
host.querySelectorAll('[data-fold-cut]').forEach(el=>el.onclick=e=>{e.stopPropagation();const item=state.records.find(v=>v.id===el.dataset.foldCut);if(item){item.fold=item.fold!==true;save();renderList()}});
host.querySelectorAll('[data-color]').forEach(el=>el.onclick=e=>{e.stopPropagation();let x=state.records.find(v=>v.id===el.dataset.colorId);if(x)x.color=Number(el.dataset.color);palette='';save();renderList()});
if(!r)bindListDrag(host);
for(const [key,label,id] of listExportSections){host.classList.toggle('l-hide-export-'+key,!!r&&!listSectionIncluded(key));const control=$(id);if(control)control.onchange=e=>{state[id]=e.target.checked;host.classList.toggle('l-hide-export-'+key,!listSectionIncluded(key));save()}};if(!manage){$('listPDF').onclick=()=>runListExport('pdf');$('listPNG').onclick=()=>runListExport('png');if($('listPDFPortrait'))$('listPDFPortrait').onclick=()=>runListExport('pdf','portrait');if($('listPDFLandscape'))$('listPDFLandscape').onclick=()=>runListExport('pdf','landscape')}
if(r)bindSheetFormatting(host,r);else{bindCompactList(host,a);if(customListMode()){bindCustomThumbs(host,seq);host.querySelectorAll('[data-custom-photo-edit]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCustomCapture(b.dataset.customPhotoEdit)});host.querySelectorAll('[data-custom-memo-edit]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCustomMemo(b.dataset.customMemoEdit)})}}host.scrollTop=previous;
if(compactCustom){host.onscroll=()=>{if(state.tab!==2||!customListMode()||single||manage)return;rememberCustomView(host.scrollTop);clearTimeout(customScrollTimer);customScrollTimer=setTimeout(()=>{customScrollTimer=0;save()},250)}}
}

/* Custom-list PDF: A4 portrait, repeated compact header, no footer.
   Render computed screen colours and preserve RGB without JPEG compression. */
const customPDFCutsPerPage=15,customPDFLayoutWidth=760;
const customPDFPageWidth=595.28,customPDFPageHeight=841.89,customPDFMargin=28.35,customPDFBottom=8.5,customPDFHeader=23,customPDFSafety=1;
function customPDFPageSpec(orientation='portrait'){const landscape=orientation==='landscape',pw=landscape?customPDFPageHeight:customPDFPageWidth,ph=landscape?customPDFPageWidth:customPDFPageHeight;return {pw,ph,layoutWidth:Math.round(customPDFLayoutWidth*(pw-2*customPDFMargin)/(customPDFPageWidth-2*customPDFMargin))}}
function customPDFCapacity(width,orientation='portrait'){
 const {pw,ph}=customPDFPageSpec(orientation),unit=width/(pw-2*customPDFMargin);
 return (ph-customPDFMargin-customPDFBottom-customPDFHeader-customPDFSafety)*unit;
}
function customPDFRowHeight(rows,capacity){
 // Account for real row borders and gaps; never stretch the final partial page.
 const groups=customPDFPageGroups(rows);
 const heights=rows.map(r=>r.bottom-r.top);
 const overhead=Math.max(2,...heights.map(h=>h-60));
 let gap=4;
 for(let i=1;i<rows.length;i++)gap=Math.max(gap,rows[i].top-rows[i-1].bottom);
 const fullSpan=Math.max(customPDFCutsPerPage*(60+overhead)+(customPDFCutsPerPage-1)*gap,...groups.filter(g=>g.length===customPDFCutsPerPage).map(g=>g.at(-1).bottom-g[0].top));
 return Math.max(20,Math.floor((60+(capacity-fullSpan)/customPDFCutsPerPage)*100)/100);
}
function customPDFPrepareLayout(host,orientation='portrait'){
 const root=host.getBoundingClientRect();
 if(!root.width)return;
 const rows=[...host.querySelectorAll('.l-item')].map(el=>{const b=el.getBoundingClientRect();return {top:b.top-root.top,bottom:b.bottom-root.top}}).filter(r=>r.bottom>r.top);
 host.style.setProperty('--custom-pdf-row-height',customPDFRowHeight(rows,customPDFCapacity(root.width,orientation))+'px');
}
function customPDFPageGroups(rows){
 const groups=[];
 for(let i=0;i<rows.length;i+=customPDFCutsPerPage)groups.push(rows.slice(i,i+customPDFCutsPerPage));
 return groups.length?groups:[[]];
}
// All pages share the same uniform table scale, including a partial final page.
// Use the actual measured row span so borders/margins cannot force a cut off-page.
function customPDFTableScale(groups,capacity){
 const largest=Math.max(0,...groups.map(g=>g.length?g.at(-1).bottom-g[0].top:0));
 return largest>0?Math.min(1,capacity/largest):1;
}
async function customPDFRGB(canvas){
 const {width:w,height:h}=canvas;
 if(typeof CompressionStream==='function')try{const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3);for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}const raw=new Blob([rgb]);let timer;try{const compressed=await Promise.race([new Response(raw.stream().pipeThrough(new CompressionStream('deflate'))).blob(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('PDF圧縮タイムアウト')),8000)})]);if(compressed.size)return {rgb:compressed,flate:true,w,h}}finally{clearTimeout(timer)}}catch(e){console.warn('PDF lossless compression unavailable',e)}
 return {jpeg:await listExportEncode(canvas,'image/jpeg',.97),w,h};
}
async function customListPDF(host,metadata,orientation='portrait'){
 const {pw,ph}=customPDFPageSpec(orientation),margin=customPDFMargin,root=host.getBoundingClientRect(),width=root.width;
 if(!width)throw Error('PDF width');
 const unit=width/(pw-2*margin),header=customPDFHeader*unit,capacity=customPDFCapacity(width,orientation);
 const rows=[...host.querySelectorAll('.l-item')].map(el=>{const b=el.getBoundingClientRect();return {el,top:b.top-root.top,bottom:b.bottom-root.top}}).filter(row=>row.bottom>row.top);
 const groups=customPDFPageGroups(rows),tableScale=customPDFTableScale(groups,capacity),pages=[];
 const font=getComputedStyle(host).fontFamily||'sans-serif';
 const project=String(metadata.project||'').trim()||'−',date=String(metadata.date||'').trim().replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$1/$2/$3')||'−';
 const scale=Math.min(1800/width,Math.sqrt(4500000/(width*(header+capacity))),4096/width,4096/(header+capacity));
 function box(el){const z=el.getBoundingClientRect();return {x:z.left-root.left,y:z.top-root.top,w:z.width,h:z.height}}
 function visible(el){const s=getComputedStyle(el),b=box(el);return s.display!=='none'&&s.visibility!=='hidden'&&b.w>0&&b.h>0}
 function paint(ctx,el){if(!visible(el))return;const {x,y,w,h}=box(el),s=getComputedStyle(el);if(s.backgroundColor!=='transparent'&&s.backgroundColor!=='rgba(0, 0, 0, 0)'){ctx.fillStyle=s.backgroundColor;ctx.fillRect(x,y,w,h)}}
 function borders(ctx,el){if(!visible(el))return;const {x,y,w,h}=box(el),s=getComputedStyle(el);for(const [side,rect] of [['Top',[x,y,w,parseFloat(s.borderTopWidth)]],['Bottom',[x,y+h-parseFloat(s.borderBottomWidth),w,parseFloat(s.borderBottomWidth)]],['Left',[x,y,parseFloat(s.borderLeftWidth),h]],['Right',[x+w-parseFloat(s.borderRightWidth),y,parseFloat(s.borderRightWidth),h]]]){if(s['border'+side+'Style']==='none'||!rect[2]||!rect[3])continue;ctx.fillStyle=s['border'+side+'Color'];ctx.fillRect(...rect)}}
 function record(ctx,row){
  const el=row.el.querySelector('.l-record');if(!el)return;
  const b=box(el),s=getComputedStyle(el),radius=parseFloat(s.borderTopLeftRadius)||0;
  ctx.save();ctx.beginPath();if(ctx.roundRect)ctx.roundRect(b.x,b.y,b.w,b.h,radius);else ctx.rect(b.x,b.y,b.w,b.h);ctx.clip();
  paint(ctx,el);
  for(const cell of el.querySelectorAll('.l-cell')){
   paint(ctx,cell);
   for(const small of cell.querySelectorAll('small'))paint(ctx,small);
   for(const ink of cell.querySelectorAll('.l-compact-text,.l-compact-separator'))if(visible(ink))drawSheetText(ctx,ink,root);
   for(const img of cell.querySelectorAll('.l-custom-thumb'))if(visible(img)){const z=box(img);drawContainedThumb(ctx,img,z.x,z.y,z.w,z.h)}
   borders(ctx,cell);
  }
  for(const cross of el.querySelectorAll('.l-cross')){
   const z=box(cross),p=cross.querySelector('path');if(!p||!visible(cross))continue;
   const cs=getComputedStyle(p);ctx.save();ctx.strokeStyle=cs.stroke;ctx.globalAlpha=Number(cs.opacity)*Number(cs.strokeOpacity);ctx.lineWidth=parseFloat(cs.strokeWidth)||3;ctx.beginPath();ctx.moveTo(z.x+z.w*.01,z.y+z.h*.01);ctx.lineTo(z.x+z.w*.99,z.y+z.h*.99);ctx.moveTo(z.x+z.w*.99,z.y+z.h*.01);ctx.lineTo(z.x+z.w*.01,z.y+z.h*.99);ctx.stroke();ctx.restore();
  }
  const bw=parseFloat(s.borderTopWidth)||0;if(bw){ctx.strokeStyle=s.borderTopColor;ctx.lineWidth=bw;ctx.beginPath();if(ctx.roundRect)ctx.roundRect(b.x+bw/2,b.y+bw/2,b.w-bw,b.h-bw,Math.max(0,radius-bw/2));else ctx.rect(b.x+bw/2,b.y+bw/2,b.w-bw,b.h-bw);ctx.stroke()}
  ctx.restore();
 }
 for(const group of groups){
  const start=group[0]?.top||0,end=group.at(-1)?.bottom||start;
  const canvas=document.createElement('canvas');canvas.width=Math.round(width*scale);canvas.height=Math.max(1,Math.ceil((header+(end-start)*tableScale)*scale));
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('PDF canvas');
  ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,width,canvas.height/scale);
  const ink='#17343e',muted='#56757c',accent=listColors[0][3];
  function label(text,x,y,size,weight,color,align='left',maxWidth=width){ctx.font=weight+' '+(size*unit)+'px '+font;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillText(text,x*unit,y*unit,Math.max(1,maxWidth))}
  const W=width/unit;
  // Single baseline: title | project | date. The project shrinks within its own slot.
  label('撮影データシート',0,12,12.5,700,ink,'left',115*unit);
  label(date,W,12,10,650,ink,'right',82*unit);
  const left=125,right=W-92,available=(right-left)*unit,projectText='案件名：'+project.replace(/\s+/g,' ');
  let size=11;
  ctx.font='650 '+(size*unit)+'px '+font;
  while(size>8&&ctx.measureText(projectText).width>available){size=Math.max(8,size-.5);ctx.font='650 '+(size*unit)+'px '+font}
  label(projectText,(left+right)/2,12,size,650,ink,'center',available);
  ctx.strokeStyle=accent;ctx.lineWidth=.8*unit;ctx.beginPath();ctx.moveTo(0,17*unit);ctx.lineTo(width,17*unit);ctx.stroke();
  ctx.save();ctx.translate((width-width*tableScale)/2,header);ctx.scale(tableScale,tableScale);ctx.translate(0,-start);for(const row of group)record(ctx,row);ctx.restore();
  try{const page=await customPDFRGB(canvas);pages.push({...page,pw,ph})}finally{canvas.width=canvas.height=1}
 }
 return assembleDataPDF(pages,pw,ph,margin);
}

function chooseCustomPDFOrientation(){return new Promise(resolve=>{const d=document.createElement('dialog');d.setAttribute('aria-label','PDFの用紙方向');d.style.cssText='width:min(86vw,340px);box-sizing:border-box;border:1px solid #cbdcdc;border-radius:12px;padding:16px;background:white;color:#17343e';d.innerHTML='<h3 style="margin:0 0 6px;font-size:17px">PDFの用紙方向</h3><p style="margin:0 0 12px;font-size:12px;color:#597078">A4・1ページ最大15カット</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" data-orientation="portrait" style="display:grid;justify-items:center;gap:6px;align-content:center;min-height:100px;border:1px solid #bcd3d5;border-radius:8px;background:#f4f8f8;color:#216d72;font-size:14px"><svg width="55" height="48" viewBox="0 0 55 48" aria-hidden="true"><rect x="12" y="3" width="30" height="42" rx="2" fill="white" stroke="currentColor" stroke-width="1.4"/><path d="M17 12h20M17 18h20M17 24h20M17 30h20M17 36h20" stroke="currentColor" opacity=".65"/></svg>A4 縦</button><button type="button" data-orientation="landscape" style="display:grid;justify-items:center;gap:6px;align-content:center;min-height:100px;border:1px solid #bcd3d5;border-radius:8px;background:#f4f8f8;color:#216d72;font-size:14px"><svg width="55" height="48" viewBox="0 0 55 48" aria-hidden="true"><rect x="3" y="9" width="49" height="30" rx="2" fill="white" stroke="currentColor" stroke-width="1.4"/><path d="M8 16h39M8 22h39M8 28h39M8 34h39" stroke="currentColor" opacity=".65"/></svg>A4 横</button></div><button type="button" data-cancel style="width:100%;min-height:40px;margin-top:10px;border:1px solid #dce6e7;border-radius:8px;background:white;color:#52666b">キャンセル</button>';let result=null;d.querySelectorAll('[data-orientation]').forEach(b=>b.onclick=()=>{result=b.dataset.orientation;d.close()});d.querySelector('[data-cancel]').onclick=()=>d.close();d.addEventListener('close',()=>{d.remove();resolve(result)},{once:true});document.body.append(d);try{d.showModal()}catch(e){d.remove();resolve(null)}})}
let listExportBusy=false;
async function runListExport(format,requestedOrientation=null){if(listExportBusy)return;listExportBusy=true;const label=format==='pdf'?'PDF':'画像';const controls=[$('listPDF'),$('listPNG'),$('listPDFPortrait'),$('listPDFLandscape'),...$('list').querySelectorAll('[data-side-action="listPDF"],[data-side-action="listPNG"],[data-side-action="listPDFPortrait"],[data-side-action="listPDFLandscape"]')].filter(Boolean);controls.forEach(b=>b.disabled=true);const status=document.createElement('div');status.setAttribute('role','status');status.textContent=label+'を作成中…';status.style.cssText='position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 58px);transform:translateX(-50%);z-index:99999;padding:8px 14px;border-radius:9px;background:#17343e;color:white;font-size:13px;pointer-events:none';try{let orientation=requestedOrientation||'portrait';if(!requestedOrientation&&format==='pdf'&&customListMode()&&!$('listRecords')?.querySelector('.l-sheet')){orientation=await chooseCustomPDFOrientation();if(!orientation)return}document.body.append(status);await exportListPNG(format,orientation)}catch(e){console.error('List export',e);alert(label+'保存に失敗しました。\n'+(e?.message||String(e)))}finally{status.remove();controls.forEach(b=>b.disabled=false);listExportBusy=false}}
function listExportImageReady(im){return new Promise((resolve,reject)=>{let timer;const finish=err=>{clearTimeout(timer);im.removeEventListener('load',loaded);im.removeEventListener('error',failed);err?reject(err):resolve()};const loaded=()=>im.naturalWidth&&im.naturalHeight?finish():failed();const failed=()=>finish(Error('画像を読み込めませんでした：'+(im.alt||'添付画像')));im.loading='eager';im.addEventListener('load',loaded);im.addEventListener('error',failed);timer=setTimeout(()=>finish(Error('画像の読み込みが完了しませんでした：'+(im.alt||'添付画像'))),12000);if(im.complete){if(im.naturalWidth&&im.naturalHeight)finish();else if(im.getAttribute('src'))failed();else finish()}})}
function listExportCanvasScale(w,h,single){if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('保存する撮影データのサイズを取得できませんでした。');return single?Math.min(3,Math.sqrt(8000000/(w*h)),4096/w,4096/h):Math.min(3,Math.sqrt(15000000/(w*h)),16000/h,8192/w)}
async function listExportEncode(c,type,quality){let blob=await new Promise((resolve,reject)=>{let timer=setTimeout(()=>reject(Error('画像の書き出しが完了しませんでした。')),20000);try{c.toBlob(b=>{clearTimeout(timer);resolve(b)},type,quality)}catch(e){clearTimeout(timer);reject(e)}});if(!blob)throw Error('画像の書き出しに必要なメモリを確保できませんでした。');return blob}
async function exportListPNG(format='png',orientation='portrait'){const original=$('listRecords');if(!original)throw Error('保存する撮影データがありません。');const customPDF=format==='pdf'&&!original.querySelector('.l-sheet')&&customListMode(),metadata={project:state.project,date:state.date};
 const record=state.records.find(r=>r.id===single);
 const name=original.querySelector('.l-sheet')&&record?exportCutTake(record.data)+'_撮影データ':projectExportName('撮影データ',metadata);
 const isSingleSheet=!!original.querySelector('.l-sheet');if(isSingleSheet&&listSectionIncluded('photos'))await listPhotosReady;if(customPDF&&!original.querySelector('.l-item:not(:has(.l-custom-folded))'))throw Error('PDF出力対象のカットがありません。折り畳みを解除してください。');if(!isSingleSheet)await ensureCustomThumbs(original,customPDF);if(!original.isConnected)throw Error('撮影データが変更されました');const host=original.cloneNode(true);if(customPDF){host.querySelectorAll('.l-item:has(.l-custom-folded)').forEach(el=>el.remove());if(!host.querySelector('.l-item'))throw Error('PDF出力対象のカットがありません。折り畳みを解除してください。')}else if(!isSingleSheet&&customListMode()){host.querySelectorAll('.l-custom-folded').forEach(el=>el.classList.remove('l-custom-folded'))}applyListExportOptions(host);host.removeAttribute('id');host.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));host.classList.add('l-output');host.querySelectorAll('.l-head').forEach(el=>el.remove());if(format==='pdf'&&!customPDF)host.querySelectorAll('.l-record,.l-sheet,.l-item').forEach(el=>{el.style.border='0';el.style.boxShadow='none'});Object.assign(host.style,{position:'fixed',left:'-20000px',top:'0',width:(customPDF?customPDFPageSpec(orientation).layoutWidth:original.getBoundingClientRect().width)+'px',pointerEvents:'none'});if(customPDF){host.style.maxWidth='none';host.style.boxSizing='border-box';host.style.margin='0'}host.querySelectorAll('img').forEach(im=>{im.loading='eager';im.decoding='sync'});$('list').append(host);let c=null;try{if(customPDF)customPDFPrepareLayout(host,orientation);fitCompactList(host);if(isSingleSheet)fitSingleSheet(host);await Promise.all([...host.querySelectorAll('img')].filter(im=>im.getAttribute('src')).map(listExportImageReady));if(customPDF){const pdf=await customListPDF(host,metadata,orientation);host.remove();await shareGeneratedFile(pdf,name+(orientation==='landscape'?'_A4横':'_A4縦')+'.pdf');return}let b=host.getBoundingClientRect();let scale=listExportCanvasScale(b.width,b.height,isSingleSheet);c=document.createElement('canvas');c.width=Math.max(1,Math.floor(b.width*scale));c.height=Math.max(1,Math.floor(b.height*scale));let ctx=c.getContext('2d');if(!ctx)throw Error('描画用メモリを確保できませんでした。');ctx.scale(c.width/b.width,c.height/b.height);ctx.fillStyle='#fff';ctx.fillRect(0,0,b.width,b.height);function box(el){let z=el.getBoundingClientRect();return [z.left-b.left,z.top-b.top,z.width,z.height]}let pdfLines=[];for(let el of host.querySelectorAll('.l-record,.l-head,.l-sheet,.l-cell,.l-cell small,.l-cell span,.l-sheet h2,.l-sheet h3,.l-sheet p,.l-position th,.l-position td,.l-photos img,.l-diagram-pair img,.l-custom-thumb')){let [x,y,w,h]=box(el),s=getComputedStyle(el);if(!w||!h||s.display==='none')continue;if(s.backgroundColor!=='rgba(0, 0, 0, 0)'){ctx.fillStyle=s.backgroundColor;ctx.fillRect(x,y,w,h)}if(el.matches('.l-record,.l-cell,.l-position th,.l-position td')){if(format==='pdf'){if(el.matches('.l-cell,.l-position th,.l-position td')&&!el.closest('.l-internal-diagram'))pdfLines.push([x,y,w,h])}else{ctx.strokeStyle=s.borderTopColor;ctx.lineWidth=.5;ctx.strokeRect(x,y,w,h)}}if(el.tagName==='IMG'){if(el.matches('.l-custom-thumb,.l-photos img')){drawContainedThumb(ctx,el,x,y,w,h);continue}if(el.complete&&el.naturalWidth){if(el.matches('.l-diagram-pair img')){let pad=1,iw=w-2*pad,ih=h-2*pad;ctx.drawImage(el,x+pad,y+pad,iw,ih);ctx.strokeStyle='#a9bec1';ctx.lineWidth=.65;ctx.strokeRect(x+pad/2,y+pad/2,w-pad,h-pad)}else ctx.drawImage(el,x,y,w,h)}continue}if(el.hasAttribute('data-sheet-text')||el.matches('.l-compact-text,.l-compact-separator')){drawSheetText(ctx,el,b);continue}if(el.closest('.l-compact-table')&&el.matches('.l-cell small,.l-cell span'))continue;if(el.matches('.l-cell small,.l-cell span,.l-head,.l-sheet h2,.l-sheet h3,.l-sheet p,.l-position th,.l-position td')){let str=el.matches('.l-head')?[...el.querySelectorAll('span:not(.grow)')].map(x=>x.textContent).join(' '):el.textContent;ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;ctx.fillStyle=s.color;ctx.textBaseline='middle';let center=el.matches('.l-cell small,.l-cell span,.l-sheet h2,.l-position th,.l-position td');ctx.textAlign=center?'center':'left';let lines=str.split('\n'),lh=parseFloat(s.lineHeight)||parseFloat(s.fontSize)*1.2;lines.forEach((line,i)=>ctx.fillText(line,center?x+w/2:x+4,y+h/2+(i-(lines.length-1)/2)*lh,Math.max(1,w-4)))}}if(format==='pdf'){ctx.strokeStyle='#becdd0';ctx.lineWidth=.45;ctx.beginPath();for(let [x,y,w,h] of pdfLines){ctx.rect(x,y,w,h)}ctx.stroke()}for(let el of host.querySelectorAll('.l-cross')){let [x,y,w,h]=box(el);ctx.strokeStyle='rgba(204,51,51,.38)';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+w,y+h);ctx.moveTo(x+w,y);ctx.lineTo(x,y+h);ctx.stroke()}if(format==='pdf'){const isSingle=!!original.querySelector('.l-sheet');let jpeg=isSingle?await listExportEncode(c,'image/jpeg',.96):null;if(isSingle&&!jpeg)throw Error('PDF image encoding');const pdfBlob=isSingle?assembleDataPDF([{jpeg,w:c.width,h:c.height}],595.28,841.89,24,true):await dataCanvasPDF(c,[...host.querySelectorAll('.l-item')].map(el=>Math.min(c.height,Math.ceil((el.getBoundingClientRect().bottom-b.top)*scale))));c.width=c.height=1;await shareGeneratedFile(pdfBlob,name+'.pdf')}else{let blob=await listExportEncode(c,'image/png');c.width=c.height=1;await shareGeneratedFile(blob,name+'.png')}}finally{if(c)c.width=c.height=1;host.remove()}}
let diagramLastTap=null,diagramCycle=null,diagramBlankTap=null;
function diagramTapChoice(stack,selected,last,cycle,x,y,t){let near=p=>p&&Math.hypot(p.x-x,p.y-y)<=24&&p.stack===stack.join('|'),double=near(last)&&t-last.t<=380,keep=near(cycle)&&stack.includes(selected),base=double&&stack.includes(last.base)?last.base:keep?selected:stack[0],id=double?stack[(stack.indexOf(base)+1)%stack.length]:base;return {id,last:double?null:{x,y,t,stack:stack.join('|'),base:id},cycle:double?{x,y,stack:stack.join('|')}:keep?cycle:null}}
function diagramHitStack(map,x,y){let ids=[];for(let el of document.elementsFromPoint(x,y)){let g=el.closest?.('[data-stamp]');if(g&&map.contains(g)&&!ids.includes(g.dataset.stamp))ids.push(g.dataset.stamp)}return ids}
let selectedStamp='',overview=false,subject=true,cross=true,diagramDataMode=false,diagramRecordId='',catalogCategory='撮影部',diagramCut='',drawMode=false,diagramEraseMode=false;const cats={'側面機材':[...rigNames.slice(0,3),'曲線レール',...rigNames.slice(3)],'撮影部':['三脚','ステディ','ジンバル','ハンディ','イージーリグ','パンサー','スライダー','直線レール','曲線レール','円形レール','ジブ'],'照明部':['照明','トップライト','カポック'],'人物':['人物','人物（座り）','人物（椅子）'],'商品':['直方体','円柱','球体','多角柱','多角錐'],'環境':['壁','窓','ドア','建物','道路','電柱','木','水辺','ガードレール','信号','街灯','歩道','車','駐車場','芝生','鏡'],'作図':['直線','曲線','矢印','多角形','円','L型','コの字型','四角形','テキストボックス']};const dflt={x:200,y:200,a:0,rx:0,ry:0,size:65,label:'',w:70,h:40,f:45,len:100,no:'',n:'',bend:0,bend2:0,sides:5,thick:3,fontSize:16,boxOpacity:90,boxStroke:1,boxBorder:false,boxFill:false,arc:90,planTilt:0,planTiltS:0,planTiltE:0,planRollS:0,planRollE:0,planHeightS:0,planHeightE:0,jElevationS:0,jElevationE:0,jaS:0,jaE:60,jrS:80,jrE:80,jbase:25,jarm:5,jprogress:0,sp:0,ep:100,sa:0,ea:0,sf:45,ef:45,sl:100,el:100};const CUSTOM_KEY='cine-assist-custom-stamps-v1';let customStamps=[];try{let v=JSON.parse(localStorage.getItem(CUSTOM_KEY)||'[]');if(Array.isArray(v))customStamps=v}catch(e){}
const BUILTIN_STAMP_KEY='noggy.map.hidden-builtins.v1';
function builtinStampId(cat,name){return JSON.stringify([cat,name])}
function validHiddenBuiltins(values){const valid=new Set(Object.entries(cats).flatMap(([cat,names])=>names.map(name=>builtinStampId(cat,name))));return Array.isArray(values)?[...new Set(values.filter(id=>valid.has(id)))]:[]}
function hiddenBuiltins(){try{let values=validHiddenBuiltins(JSON.parse(localStorage.getItem(BUILTIN_STAMP_KEY)||'[]'));const key='noggy-plan-stamps-restored-v1';if(!localStorage.getItem(key)){const oldPlan=new Set(cats['撮影部'].map(n=>builtinStampId('撮影部',n)));values=values.filter(id=>!oldPlan.has(id));localStorage.setItem(BUILTIN_STAMP_KEY,JSON.stringify(values));localStorage.setItem(key,'1')}return new Set(values)}catch{return new Set()}}
function saveHiddenBuiltins(hidden){try{localStorage.setItem(BUILTIN_STAMP_KEY,JSON.stringify(validHiddenBuiltins([...hidden])));return true}catch{alert('スタンプの管理設定を保存できませんでした。');return false}}
const BUILTIN_ORDER_KEY='noggy.map.builtin-order.v1';
function normalizeBuiltinOrder(cat,order){const valid=cats[cat]||[],result=Array.isArray(order)?[...new Set(order.filter(n=>valid.includes(n)))]:[];return [...result,...valid.filter(n=>!result.includes(n))]}
function readBuiltinOrder(){try{const o=JSON.parse(localStorage.getItem(BUILTIN_ORDER_KEY)||'{}');return o&&typeof o==='object'&&!Array.isArray(o)?o:{}}catch{return {}}}
function orderedBuiltinStamps(cat){return normalizeBuiltinOrder(cat,readBuiltinOrder()[cat])}
function saveBuiltinOrder(cat,names){try{const order=readBuiltinOrder();order[cat]=normalizeBuiltinOrder(cat,names);localStorage.setItem(BUILTIN_ORDER_KEY,JSON.stringify(order));return true}catch{alert('スタンプの並び順を保存できませんでした。');return false}}
function movedBuiltinOrder(cat,name,target){const names=orderedBuiltinStamps(cat),from=names.indexOf(name);if(from<0||target<0||target>=names.length||from===target)return null;names.splice(from,1);names.splice(target,0,name);return names}
function availableBuiltinStamps(cat){const hidden=hiddenBuiltins();return orderedBuiltinStamps(cat).filter(name=>!hidden.has(builtinStampId(cat,name)))}
function diagramBuiltinCategories(side=workSideView){return side?['側面機材','照明部','人物','商品']:['撮影部','照明部','人物','商品']}
function diagramCatalogCategories(side=workSideView){return [...diagramBuiltinCategories(side),'オリジナル']}
function diagramCategoryTitle(cat){return cat==='側面機材'?'撮影部':cat}
function openBuiltinStampManager(refresh){
 const dialog=document.createElement('dialog');dialog.className='custom-stamp-dialog builtin-stamp-dialog';dialog.setAttribute('aria-label','標準スタンプ管理');
 dialog.innerHTML='<div class="builtin-stamp-head"><h3>標準スタンプ管理</h3><button data-builtin-close>閉じる</button></div><p class="note">≡ をドラッグ、または ↑ ↓ でカテゴリー内の順番を変更できます。削除はカタログから非表示にするだけで、配置済みスタンプは残ります。</p><div class="builtin-stamp-filter"><select aria-label="カテゴリー" data-builtin-cat></select><button data-builtin-all>すべて復元</button></div><p class="builtin-stamp-count" data-builtin-count></p><div class="builtin-stamp-list" data-builtin-list></div>';
 const q=sel=>dialog.querySelector(sel),select=q('[data-builtin-cat]'),list=q('[data-builtin-list]');
 const categories=diagramBuiltinCategories();
 select.innerHTML='<option value="">全カテゴリー</option>'+categories.map(cat=>'<option value="'+esc(cat)+'">'+esc(diagramCategoryTitle(cat))+'</option>').join('');select.value=categories.includes(catalogCategory)?catalogCategory:'';
 const update=()=>{const y=list.scrollTop;render();list.scrollTop=y;refresh()};
 const move=(cat,name,to)=>{const next=movedBuiltinOrder(cat,name,to);if(next&&saveBuiltinOrder(cat,next))update()};
 let drag=null,scrollRAF=0;
 const clearDrag=()=>{if(scrollRAF)cancelAnimationFrame(scrollRAF);scrollRAF=0;list.querySelectorAll('[data-builtin-dragging],[data-builtin-drop]').forEach(el=>{el.removeAttribute('data-builtin-dragging');el.removeAttribute('data-builtin-drop')});drag=null};
 const findDrop=()=>{if(!drag)return;const rows=[...list.querySelectorAll('[data-builtin-row]')].filter(el=>el.dataset.cat===drag.cat);let best=-1,dist=Infinity;for(let j=0;j<rows.length;j++){const r=rows[j].getBoundingClientRect(),d=Math.abs(drag.y-(r.top+r.bottom)/2);if(d<dist){best=j;dist=d}}drag.to=best;rows.forEach((row,j)=>{if(j===best&&j!==drag.from)row.setAttribute('data-builtin-drop',j<drag.from?'before':'after');else row.removeAttribute('data-builtin-drop')})};
 const autoScroll=()=>{if(!drag||!drag.active){scrollRAF=0;return}const r=list.getBoundingClientRect(),edge=32,dy=drag.y<r.top+edge?-Math.min(12,(r.top+edge-drag.y)/3):drag.y>r.bottom-edge?Math.min(12,(drag.y-r.bottom+edge)/3):0;if(dy){list.scrollTop+=dy;findDrop()}scrollRAF=requestAnimationFrame(autoScroll)};
 function render(){
   const hidden=hiddenBuiltins(),groups=categories.filter(cat=>!select.value||select.value===cat),ids=categories.flatMap(cat=>cats[cat].map(name=>builtinStampId(cat,name))),hiddenCount=ids.filter(id=>hidden.has(id)).length;
   q('[data-builtin-count]').textContent='非表示：'+hiddenCount+' / '+ids.length+' 種類';q('[data-builtin-all]').disabled=!hiddenCount;
   list.innerHTML=groups.map(cat=>{const names=orderedBuiltinStamps(cat);return '<section><h4>'+esc(diagramCategoryTitle(cat))+'</h4>'+names.map((name,j)=>{const id=builtinStampId(cat,name),removed=hidden.has(id),only=names.length<2;return '<div class="builtin-stamp-row" data-builtin-row="" data-cat="'+esc(cat)+'" data-name="'+esc(name)+'" style="grid-template-columns:30px minmax(0,1fr) 64px 44px 52px;gap:4px"><button type="button" data-builtin-handle="" '+(only?'disabled':'')+' aria-label="'+esc(name)+'をドラッグして並び替え" style="touch-action:none;user-select:none;cursor:grab;padding:3px;font-size:18px">≡</button><span>'+esc(stampDisplayTitle(name))+'</span><div style="display:flex;gap:2px"><button type="button" data-builtin-move="-1" '+(j===0?'disabled':'')+' aria-label="'+esc(name)+'を上へ" style="padding:2px;flex:1;width:0">↑</button><button type="button" data-builtin-move="1" '+(j===names.length-1?'disabled':'')+' aria-label="'+esc(name)+'を下へ" style="padding:2px;flex:1;width:0">↓</button></div><small>'+(removed?'非表示':'表示中')+'</small><button type="button" class="'+(removed?'':'builtin-stamp-delete')+'" data-builtin-toggle="'+esc(id)+'" aria-label="'+esc(name+(removed?'を復元':'を削除'))+'" style="padding:4px">'+(removed?'復元':'削除')+'</button></div>'}).join('')+'</section>'}).join('');
   list.querySelectorAll('[data-builtin-toggle]').forEach(b=>b.onclick=()=>{const next=hiddenBuiltins(),id=b.dataset.builtinToggle;if(next.has(id))next.delete(id);else next.add(id);if(saveHiddenBuiltins(next))update()});
   list.querySelectorAll('[data-builtin-move]').forEach(b=>b.onclick=()=>{const row=b.closest('[data-builtin-row]'),cat=row.dataset.cat,name=row.dataset.name;move(cat,name,orderedBuiltinStamps(cat).indexOf(name)+Number(b.dataset.builtinMove))});
   list.querySelectorAll('[data-builtin-handle]').forEach(handle=>{
     handle.onpointerdown=e=>{if(handle.disabled||drag||e.button!==0)return;const row=handle.closest('[data-builtin-row]'),cat=row.dataset.cat,name=row.dataset.name,from=orderedBuiltinStamps(cat).indexOf(name);drag={id:e.pointerId,cat,name,from,to:from,y:e.clientY,start:e.clientY,active:false};handle.setPointerCapture(e.pointerId);e.preventDefault()};
     handle.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;drag.y=e.clientY;if(!drag.active&&Math.abs(drag.y-drag.start)>=5){drag.active=true;handle.closest('[data-builtin-row]').setAttribute('data-builtin-dragging','');scrollRAF=requestAnimationFrame(autoScroll)}if(drag.active){findDrop();e.preventDefault()}};
     handle.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;const d=drag;clearDrag();if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);if(d.active)move(d.cat,d.name,d.to);e.preventDefault()};
     handle.onpointercancel=()=>clearDrag();handle.onlostpointercapture=()=>clearDrag();
   });
 }
 select.onchange=()=>{clearDrag();render();list.scrollTop=0};q('[data-builtin-all]').onclick=()=>{if(confirm('表示中の図面の標準スタンプをすべてカタログに復元しますか？')){const next=hiddenBuiltins();for(const cat of categories)for(const name of cats[cat])next.delete(builtinStampId(cat,name));if(saveHiddenBuiltins(next))update()}};q('[data-builtin-close]').onclick=()=>dialog.close();dialog.onclose=()=>{clearDrag();dialog.remove()};document.body.append(dialog);render();dialog.showModal()
}

function isCustomModel(i){return !!(i&&i.customModel&&Array.isArray(i.customModel.vertices)&&Array.isArray(i.customModel.faces)&&Array.isArray(i.customModel.edges))}
function isCustomStamp(i){return !!(i&&(i.customImage||isCustomModel(i)))}
function validateNoggy3d(raw){
 if(!raw||raw.format!=='noggy3d'||raw.version!==1)throw Error('Noggy 3D v1形式のJSONファイルを選択してください。');
 const v=raw.vertices,f=raw.faces??[],e=raw.edges??[];
 if(!Array.isArray(v)||v.length<2||v.length>1500||!Array.isArray(f)||f.length>1800||!Array.isArray(e)||e.length>2400||!f.length&&!e.length)throw Error('頂点・面・線の数が対応範囲外です。');
 const vertices=v.map(p=>{if(!Array.isArray(p)||p.length!==3||p.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e6))throw Error('頂点座標が不正です。');return p.slice()});
 const indices=(p,min,max)=>{if(!Array.isArray(p)||p.length<min||p.length>max||p.some(n=>!Number.isInteger(n)||n<0||n>=vertices.length)||new Set(p).size!==p.length)throw Error('面または線の頂点番号が不正です。');return p.slice()};
 const faces=f.map(p=>indices(p,3,64)),edges=e.map(p=>indices(p,2,2));
 const bounds=[0,1,2].map(k=>[Math.min(...vertices.map(p=>p[k])),Math.max(...vertices.map(p=>p[k]))]),span=Math.max(...bounds.map(b=>b[1]-b[0]));
 if(span<=1e-8)throw Error('立体の寸法が不正です。');
 const name=typeof raw.name==='string'?raw.name.trim().slice(0,60):'',stroke=/^#[0-9a-f]{6}$/i.test(raw.stroke||'')?raw.stroke:'#29333d';
 return {format:'noggy3d',version:1,name,stroke,vertices,faces,edges};
}
function modelControls(i){return [['x','左右位置',-400,800,200],['y','上下位置',-400,800,200],['size','サイズ (%)',10,400,100],['modelPan','パン回転 (°)',0,360,i.a??0],['modelTilt','チルト回転 (°)',0,360,0],['modelRoll','ロール回転 (°)',0,360,0]]}
function modelValue(i,k){const r=modelControls(i).find(v=>v[0]===k);if(!r)return undefined;const n=Number(i[k]??r[4]);return Math.max(r[2],Math.min(r[3],Number.isFinite(n)?n:r[4]))}
function modelStroke(i){return /^#[0-9a-f]{6}$/i.test(i.color||'')?i.color:(/^#[0-9a-f]{6}$/i.test(i.customModel?.stroke||'')?i.customModel.stroke:'#29333d')}
function modelProjection(i,side){
 const m=i.customModel,rad=n=>n*Math.PI/180,pan=rad(modelValue(i,'modelPan')),tilt=rad(modelValue(i,'modelTilt')),roll=rad(modelValue(i,'modelRoll')),az=rad(side?30:0),el=rad(side?15:75);
 const bounds=[0,1,2].map(k=>[Math.min(...m.vertices.map(p=>p[k])),Math.max(...m.vertices.map(p=>p[k]))]),center=bounds.map(b=>(b[0]+b[1])/2),span=Math.max(...bounds.map(b=>b[1]-b[0]))||1,scale=(Number(i.modelBaseSize)||80)/span;
 return m.vertices.map(p=>{let [x,y,z]=p.map((v,k)=>(v-center[k])*scale),c=Math.cos(roll),s=Math.sin(roll);[x,y]=[x*c-y*s,x*s+y*c];c=Math.cos(tilt);s=Math.sin(tilt);[y,z]=[y*c-z*s,y*s+z*c];c=Math.cos(pan);s=Math.sin(pan);[x,z]=[x*c+z*s,-x*s+z*c];const u=x*Math.cos(az)-z*Math.sin(az),v=x*Math.sin(az)+z*Math.cos(az);return [u,-y*Math.cos(el)+v*Math.sin(el),y*Math.sin(el)+v*Math.cos(el)]});
}
function modelLineSVG(i,side){
 const points=modelProjection(i,side),m=i.customModel,stroke=modelStroke(i),num=n=>Math.round(n*1000)/1000,pt=p=>p.slice(0,2).map(num).join(','),items=[];
 for(const face of m.faces){const q=face.map(k=>points[k]),area=q.reduce((a,p,k)=>a+p[0]*q[(k+1)%q.length][1]-p[1]*q[(k+1)%q.length][0],0);if(Math.abs(area)<1e-5)continue;items.push({depth:q.reduce((a,p)=>a+p[2],0)/q.length,svg:'<polygon points="'+q.map(pt).join(' ')+'" fill="white" stroke="'+stroke+'"/>'})}
 for(const edge of m.edges){const a=points[edge[0]],b=points[edge[1]];items.push({depth:(a[2]+b[2])/2+.0001,svg:'<path d="M'+pt(a)+' L'+pt(b)+'" fill="none" stroke="'+stroke+'"/>'})}
 return '<g data-model-line3d="" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">'+items.sort((a,b)=>a.depth-b.depth).map(v=>v.svg).join('')+'</g>';
}
function modelStampSVG(i,preview=false){
 const side=!!(i.sideStamp||workSideView),sc=modelValue(i,'size')/100,stroke=modelStroke(i),label=i.label||'',angle=Number(state.diagram.angle)||0,selected=!preview&&selectedStamp===i.id&&!overview;
 return '<g data-stamp="'+esc(i.id)+'" transform="translate('+i.x+' '+i.y+')"><g transform="scale('+(i.flipX?-sc:sc)+' '+sc+')">'+modelLineSVG(i,side)+'</g><circle r="22" fill="transparent" stroke="'+(selected?'#37898b':'none')+'" stroke-dasharray="3 2"/>'+(!preview&&label?'<g transform="rotate('+(-angle)+')"><text y="'+((i.modelBaseSize||80)*sc*.7+8)+'" text-anchor="middle" font-size="11" fill="'+stroke+'" stroke="white" stroke-width="3" paint-order="stroke">'+esc(label)+'</text></g>':'')+'</g>';
}
function customLibraryPreview(i){if(isCustomModel(i))return '<svg viewBox="-65 -65 130 130" aria-hidden="true">'+modelLineSVG({...i,modelBaseSize:75},!!workSideView)+'</svg>';return '<img src="'+esc(i.customImage||'')+'" alt="">'}

function saveCustomLibrary(next){try{localStorage.setItem(CUSTOM_KEY,JSON.stringify(next));customStamps=next;return true}catch(e){alert('スタンプ登録に失敗しました。端末の保存容量を確認してください。');return false}}
function customStampSVG(i,preview=false,labelRecords=null,mapView=false){let w=i.w??100,h=i.h??100,sc=(i.size??100)/100,a=i.a??0,c=stampColor(i),camera=i.cat==='撮影部',simple=overview&&camera,txt=i.label??'',rad=(a+state.diagram.angle)*Math.PI/180,dist=(simple?15:h*sc/2)+10,near=mapView&&simple&&cross?overviewCrossLabelPosition(i,state.diagram.angle):null,dx=near?near.x:-Math.sin(rad)*dist,dy=near?near.y:Math.cos(rad)*dist,src=/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(i.customImage||'')?i.customImage:'',f=i.f??45,l=i.len??100,fan=!overview&&(preview||state.diagram.showRanges!==false)&&camera?'<g stroke="'+c+'">'+planFrustumSVG(f,l,i.planTilt??0)+'</g>':!overview&&(preview||state.diagram.showRanges!==false)&&i.cat==='照明部'?'<path d="M0 0 L'+(-l*Math.sin(f*Math.PI/360))+' '+(-l*Math.cos(f*Math.PI/360))+' L'+(l*Math.sin(f*Math.PI/360))+' '+(-l*Math.cos(f*Math.PI/360))+' Z" fill="'+c+'" fill-opacity=".08" stroke="'+c+'" stroke-dasharray="4 3"/>':'';
return '<g data-stamp="'+esc(i.id)+'" transform="translate('+i.x+' '+i.y+')"><g transform="rotate('+a+') scale('+sc+')">'+fan+(simple&&cross?'<path d="M-11 0H11M0 -11V11" fill="none" stroke="'+c+'" stroke-width="2.5"/>':'<image href="'+esc(src)+'" xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="'+esc(src)+'" x="'+(-w/2)+'" y="'+(-h/2)+'" width="'+w+'" height="'+h+'" preserveAspectRatio="none"/><rect x="'+(-w/2)+'" y="'+(-h/2)+'" width="'+w+'" height="'+h+'" fill="transparent" stroke="'+(!preview&&selectedStamp===i.id&&!overview?'#37898b':'none')+'" stroke-dasharray="3 2"/>')+'</g>'+(!preview?'<g transform="rotate('+(-state.diagram.angle)+')"><text x="'+dx+'" y="'+dy+'" text-anchor="'+(near?near.anchor:dx>5?'start':dx< -5?'end':'middle')+'" dominant-baseline="'+(near?near.baseline:'central')+'" font-size="11" fill="'+c+'" stroke="white" stroke-width="3" paint-order="stroke">'+esc(txt)+'</text></g>':'')+'</g>'}
function rasterCustomImage(src){return new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>{try{let ratio=Math.min(1,384/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*ratio));c.height=Math.max(1,Math.round(im.naturalHeight*ratio));c.getContext('2d').drawImage(im,0,0,c.width,c.height);resolve({image:c.toDataURL('image/png'),w:c.width,h:c.height})}catch(e){reject(e)}};im.onerror=reject;im.src=src})}
async function captureCustomStamps(items){let map=$('map'),layer=map.querySelector('[data-sun-layer]').parentNode,ns='http://www.w3.org/2000/svg',g=document.createElementNS(ns,'g'),old=[overview,selectedStamp];try{overview=false;selectedStamp='';g.innerHTML=items.slice().sort((a,b)=>stampLayer(a)-stampLayer(b)).map(i=>stampSVG(i,true)).join('')}finally{[overview,selectedStamp]=old}layer.append(g);let box;try{box=g.getBBox();let pad=6,w=Math.max(1,box.width+2*pad),h=Math.max(1,box.height+2*pad),scale=384/Math.max(w,h),svg=document.createElementNS(ns,'svg');svg.setAttribute('width',String(Math.max(1,Math.round(w*scale))));svg.setAttribute('height',String(Math.max(1,Math.round(h*scale))));svg.setAttribute('viewBox',[box.x-pad,box.y-pad,w,h].join(' '));svg.append(g.cloneNode(true));let url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));try{return await rasterCustomImage(url)}finally{URL.revokeObjectURL(url)}}finally{g.remove()}}
function openCustomLibrary(refresh){let dialog=document.createElement('dialog');dialog.className='custom-stamp-dialog';let items=activeDiagramEditor().stamps.slice();dialog.innerHTML='<h3>オリジナルスタンプ登録</h3><p class="note">平面図・側面図共通のライブラリです。画像や手描きは2D、Noggy 3Dファイルは回転可能な立体として登録されます。</p><label class="field">作成方法<select id="customMethod"><option value="model">3Dファイルから登録（Noggy 3D）</option><option value="image" selected>画像から登録</option><option value="ink">手描きから登録</option><option value="group">既存スタンプを組み合わせる</option></select></label><div id="customSource"></div><label class="field">名称<input id="customName" lang="ja" inputmode="text" data-noggy-japanese="1" maxlength="60" placeholder="スタンプ名"></label><label class="field">カテゴリー<select id="customCategory">'+diagramBuiltinCategories().map(n=>'<option value="'+esc(n)+'">'+esc(diagramCategoryTitle(n))+'</option>').join('')+'</select></label><label class="field">補足説明<input id="customHint" lang="ja" inputmode="text" data-noggy-japanese="1" maxlength="120"></label><div class="row"><label class="field grow">正面方向 (°)<input id="customAngle" type="number" min="-360" max="360" value="0"></label><label class="field grow">初期サイズ<input id="customSize" type="number" min="10" max="200" value="80"></label></div><p class="note" id="customStatus"></p><div class="row"><button id="customCancel">閉じる</button><button id="customSave" class="primary">登録</button></div><h3>登録済みスタンプ</h3><div id="customLibraryItems"></div>';document.body.append(dialog);let q=id=>dialog.querySelector('#'+id),method=q('customMethod');function sources(){q('customSource').innerHTML=method.value==='model'?'<label class="field">3Dファイル（.noggy3d.json）<input id="customModelFile" type="file" accept=".json,application/json"></label><p class="note">ChatGPT等で作成したNoggy 3D v1形式のJSONを読み込みます。名称はファイル内の名称から自動入力できます。</p>':method.value==='image'?'<label class="field">画像（PNG / JPEG / SVG / WebP）<input id="customFile" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp"></label>':'<p class="note">図面に配置済みの'+(method.value==='ink'?'フリーハンド':'スタンプ')+'を選択してください。</p><div class="custom-source-list">'+items.filter(i=>method.value!=='ink'||i.n==='フリーハンド').map((i,j)=>'<label><input type="checkbox" data-custom-source="'+esc(i.id)+'" '+(i.id===selectedStamp?'checked':'')+'><span>'+esc(i.label||i.text||stampDisplayTitle(i.n))+' ('+(j+1)+')'+(i.no?' / No.'+esc(i.no):'')+'</span></label>').join('')+'</div>';const file=q('customModelFile');if(file)file.onchange=async()=>{try{const f=file.files[0];if(!f)return;if(f.size>524288)throw Error('3Dファイルは512KB以下にしてください。');const m=validateNoggy3d(JSON.parse(await f.text()));if(!q('customName').value.trim())q('customName').value=m.name||f.name.replace(/\.noggy3d\.json$|\.json$/i,'');q('customStatus').textContent='3Dファイルを確認しました。'}catch(e){q('customStatus').textContent=e.message||'3Dファイルを読み込めませんでした。'}}}function library(){q('customLibraryItems').innerHTML=customStamps.map(i=>'<div class="row"><div style="width:42px;height:42px;flex:none">'+customLibraryPreview(i).replace('<svg ','<svg width="42" height="42" ').replace('<img ','<img width="42" height="42" style="object-fit:contain" ')+'</div><span class="grow">'+esc(i.label)+' / '+esc(diagramCategoryTitle(i.cat))+(isCustomModel(i)?' / 3D':'')+'</span><button data-custom-delete="'+esc(i.id)+'">削除</button></div>').join('')||'<p class="note">登録なし</p>';q('customLibraryItems').querySelectorAll('[data-custom-delete]').forEach(b=>b.onclick=()=>{if(confirm('ライブラリから削除しますか？配置済みのスタンプは残ります。')&&saveCustomLibrary(customStamps.filter(i=>i.id!==b.dataset.customDelete))){library();refresh()}})}method.onchange=sources;sources();library();q('customCancel').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();q('customSave').onclick=async()=>{let name=q('customName').value.trim();if(!name){q('customStatus').textContent='名称を入力してください。';return}let btn=q('customSave');btn.disabled=true;try{let result,model;if(method.value==='model'){const file=q('customModelFile')?.files[0];if(!file)throw Error('3Dファイルを選択してください。');if(file.size>524288)throw Error('3Dファイルは512KB以下にしてください。');model=validateNoggy3d(JSON.parse(await file.text()))}else if(method.value==='image'){let file=q('customFile')?.files[0];if(!file)throw Error('画像を選択してください。');if(file.size>10000000)throw Error('画像は10MB以下にしてください。');let url=URL.createObjectURL(file);try{result=await rasterCustomImage(url)}finally{URL.revokeObjectURL(url)}}else{let ids=[...dialog.querySelectorAll('[data-custom-source]:checked')].map(e=>e.dataset.customSource),selected=items.filter(i=>ids.includes(i.id));if(!selected.length)throw Error('スタンプを選択してください。');result=await captureCustomStamps(selected)}let size=Math.max(10,Math.min(200,Number(q('customSize').value)||80)),a=Math.max(-360,Math.min(360,Number(q('customAngle').value)||0)),entry={id:uid(),label:name,cat:q('customCategory').value,hint:q('customHint').value.trim(),...(model?{customModel:model,modelBaseSize:size,modelPan:(a+360)%360,modelTilt:0,modelRoll:0}:{customImage:result.image,w:Math.max(5,Math.round(size*result.w/Math.max(result.w,result.h))),h:Math.max(5,Math.round(size*result.h/Math.max(result.w,result.h)))}),a:(a+360)%360};if(saveCustomLibrary([...customStamps,entry])){library();refresh();q('customStatus').textContent='登録しました。追加メニューから配置できます。'}}catch(e){q('customStatus').textContent=e.message||'画像を読み込めませんでした。'}finally{btn.disabled=false}};dialog.showModal()}

const shapeHoldMS=1000,shapeDist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function shapeBounds(p){return [Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))]}
function shapeSegmentDist(p,a,b){let x=b[0]-a[0],y=b[1]-a[1],d=x*x+y*y,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/d)):0;return Math.hypot(p[0]-a[0]-x*t,p[1]-a[1]-y*t)}
function shapeSimplify(p,tol){if(p.length<3)return p.slice();let m=0,idx=0;for(let i=1;i<p.length-1;i++){let d=shapeSegmentDist(p[i],p[0],p.at(-1));if(d>m){m=d;idx=i}}return m>tol?shapeSimplify(p.slice(0,idx+1),tol).slice(0,-1).concat(shapeSimplify(p.slice(idx),tol)):[p[0],p.at(-1)]}
function shapeResample(p,count=80){let lengths=[0];for(let i=1;i<p.length;i++)lengths.push(lengths[i-1]+shapeDist(p[i-1],p[i]));let total=lengths.at(-1);if(!total)return [p[0]];let j=1;return Array.from({length:count+1},(_,i)=>{let d=total*i/count;while(j<lengths.length-1&&lengths[j]<d)j++;let t=(d-lengths[j-1])/Math.max(1e-9,lengths[j]-lengths[j-1]);return [p[j-1][0]+(p[j][0]-p[j-1][0])*t,p[j-1][1]+(p[j][1]-p[j-1][1])*t]})}
function shapeAngle(a,b,c){let x=a[0]-b[0],y=a[1]-b[1],u=c[0]-b[0],v=c[1]-b[1];return Math.acos(Math.max(-1,Math.min(1,(x*u+y*v)/Math.max(1e-9,Math.hypot(x,y)*Math.hypot(u,v)))))*180/Math.PI}
const shapeClose=p=>[...p,p[0].slice()];
function shapeFit(raw,minSize=8){
 if(raw.length<3)return null;
 const p=shapeResample(raw,80),b=shapeBounds(p),w=b[2]-b[0],h=b[3]-b[1],D=Math.hypot(w,h);
 if(!Number.isFinite(D)||D<minSize)return null;
 const first=p[0],last=p.at(-1),gap=shapeDist(first,last),length=p.slice(1).reduce((n,v,i)=>n+shapeDist(v,p[i]),0);
 const mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
 const lineErr=mean(p.map(v=>shapeSegmentDist(v,first,last)))/D;
 if(gap>D*.65&&length<gap*1.22&&lineErr<.045)return {name:'直線',points:[first,last]};
 // Closed strokes: compare only triangle, rectangle and ellipse templates.
 if(gap<D*.34&&length>D*1.65){
 const ring=p.slice(0,-1),C=[mean(ring.map(v=>v[0])),mean(ring.map(v=>v[1]))],candidates=[];
 const score=pts=>{const a=shapeResample(pts,80);const dist=(x,y)=>mean(x.map(v=>Math.min(...y.slice(1).map((q,i)=>shapeSegmentDist(v,y[i],q)))));return (dist(p,a)+dist(a,p))/(2*D)};
 const add=(name,pts,penalty=0)=>candidates.push({name,points:pts,score:score(pts)+penalty});
 // Rotation search preserves tilted rectangles and ellipses.
 for(let k=0;k<18;k++){
 const t=k*Math.PI/36,co=Math.cos(t),si=Math.sin(t),uv=ring.map(v=>[(v[0]-C[0])*co+(v[1]-C[1])*si,-(v[0]-C[0])*si+(v[1]-C[1])*co]),bb=shapeBounds(uv),x=(bb[0]+bb[2])/2,y=(bb[1]+bb[3])/2,rx=(bb[2]-bb[0])/2,ry=(bb[3]-bb[1])/2;
 if(Math.min(rx,ry)<D*.045)continue;
 const back=v=>[C[0]+v[0]*co-v[1]*si,C[1]+v[0]*si+v[1]*co];
 const circle=Math.abs(rx-ry)/Math.max(rx,ry)<.23,R=(rx+ry)/2;
 add(circle?'円':'楕円',Array.from({length:97},(_,j)=>back([x+(circle?R:rx)*Math.cos(j*Math.PI/48),y+(circle?R:ry)*Math.sin(j*Math.PI/48)])));
 add('四角形',shapeClose([[-rx,-ry],[rx,-ry],[rx,ry],[-rx,ry]].map(v=>back([x+v[0],y+v[1]]))),.007);
 }
 // Find the three strongest separated corners, with no arbitrary polygon output.
 let bestTri=null;
 for(let i=0;i<ring.length;i+=4)for(let j=i+12;j<ring.length-10;j+=4)for(let k=j+12;k<Math.min(ring.length,i+ring.length-10);k+=4){
 const a=ring[i],b=ring[j],c=ring[k],area=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
 if(!bestTri||area>bestTri.area)bestTri={area,pts:[a,b,c]};
 }
 if(bestTri&&bestTri.area>D*D*.10)add('三角形',shapeClose(bestTri.pts),.007);
 candidates.sort((a,b)=>a.score-b.score);
 if(candidates.length){const {name,points}=candidates[0];return {name,points}}
 }
 // Open strokes: fit an actual quadratic or cubic Bezier, not a polyline.
 const chord=Math.max(gap,D*.08),ux=(last[0]-first[0])/chord,uy=(last[1]-first[1])/chord;
 const sides=p.map(v=>(v[0]-first[0])*(-uy)+(v[1]-first[1])*ux);
 const pos=Math.max(...sides),neg=-Math.min(...sides);
 let corner=0,cornerErr=Infinity;
 for(let i=8;i<73;i++){let e=mean(p.map((v,j)=>shapeSegmentDist(v,j<=i?first:p[i],j<=i?p[i]:last)))/D;if(e<cornerErr){cornerErr=e;corner=i}}
 const isS=pos>D*.045&&neg>D*.045;
 if(!isS&&corner&&cornerErr<.027&&shapeAngle(first,p[corner],last)<100&&shapeDist(first,p[corner])>D*.17&&shapeDist(last,p[corner])>D*.17)return {name:'鋭角',points:[first,p[corner],last]};
 if(!isS&&lineErr<.045)return {name:'直線',points:[first,last]};
 // Least-squares cubic fit with endpoints fixed; S curves require opposite control offsets.
 let aa=0,ab=0,bb=0,ax=0,ay=0,bx=0,by=0;
 for(let i=1;i<p.length-1;i++){let t=i/(p.length-1),u=1-t,A=3*u*u*t,B=3*u*t*t,x=p[i][0]-u*u*u*first[0]-t*t*t*last[0],y=p[i][1]-u*u*u*first[1]-t*t*t*last[1];aa+=A*A;ab+=A*B;bb+=B*B;ax+=A*x;ay+=A*y;bx+=B*x;by+=B*y}
 const det=aa*bb-ab*ab;
 let c1=[(ax*bb-bx*ab)/det,(ay*bb-by*ab)/det],c2=[(bx*aa-ax*ab)/det,(by*aa-ay*ab)/det];
 if(isS){
 const direction=sides.slice(1,40).reduce((n,v)=>n+v,0)>=0?1:-1;
 const a=Math.max(D*.09,pos)*2.8,b=Math.max(D*.09,neg)*2.8;
 c1=[first[0]+(last[0]-first[0])*.24-uy*a*direction,first[1]+(last[1]-first[1])*.24+ux*a*direction];
 c2=[first[0]+(last[0]-first[0])*.76+uy*b*direction,first[1]+(last[1]-first[1])*.76-ux*b*direction];
 }else{
 // Single smooth bend: use one quadratic control point.
 let den=0,x=0,y=0;for(let i=1;i<p.length-1;i++){let t=i/(p.length-1),u=1-t,A=2*u*t;den+=A*A;x+=A*(p[i][0]-u*u*first[0]-t*t*last[0]);y+=A*(p[i][1]-u*u*first[1]-t*t*last[1])}
 const q=[x/den,y/den];c1=[first[0]+(q[0]-first[0])*2/3,first[1]+(q[1]-first[1])*2/3];c2=[last[0]+(q[0]-last[0])*2/3,last[1]+(q[1]-last[1])*2/3];
 }
 return {name:isS?'S字':'曲線',points:Array.from({length:97},(_,i)=>{let t=i/96,u=1-t;return [0,1].map(k=>u*u*u*first[k]+3*u*u*t*c1[k]+3*u*t*t*c2[k]+t*t*t*last[k])})};
}
function shapeArm(st,client,minSize,preview,alive){if(!st||st.fitted)return;clearTimeout(st.shapeTimer);st.holdAt=client;st.shapeTimer=setTimeout(()=>{if(!alive())return;let fit=shapeFit(st.points,minSize);if(fit){st.fitted=fit;preview()}},shapeHoldMS)}
function shapeStop(st){if(st)clearTimeout(st.shapeTimer)}
function shapeRotate(p,c,a){let x=p[0]-c[0],y=p[1]-c[1];return [c[0]+x*Math.cos(a)-y*Math.sin(a),c[1]+x*Math.sin(a)+y*Math.cos(a)]}
function shapeHandle(x,y,r,type){let col=type==='delete'?'#b94d4d':'#37898b',path=type==='delete'?'M-4 -4L4 4M4 -4L-4 4':type==='rotate'?'M4 -3A5 5 0 1 0 5 2M4 -7V-3H0':'M-4 -4L4 4M0 4H4V0';return '<g data-shape-handle="'+type+'" transform="translate('+x+' '+y+') scale('+r/12+')"><circle r="12" fill="'+col+'" stroke="white" stroke-width="1.5"/><path d="'+path+'" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/></g>'}
function shapeFrame(b,r,limit=null){let pad=r*.42,w=Math.max(r*2.4,b[2]-b[0]+pad*2),h=Math.max(r*2.4,b[3]-b[1]+pad*2),x=(b[0]+b[2]-w)/2,y=(b[1]+b[3]-h)/2,cx=x+w/2,clamp=(v,max)=>limit?Math.max(r,Math.min(max-r,v)):v,hx=limit?clamp(x+w,limit[0]):x+w,hy=limit?clamp(y,limit[1]):y,ry=limit?clamp(y-r*1.7,limit[1]):y-r*1.7,rx=limit?clamp(cx,limit[0]):cx,sy=limit?clamp(y+h,limit[1]):y+h;return '<g data-smart-frame=""><rect data-shape-handle="move" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#37898b" fill-opacity=".035" stroke="#37898b" stroke-width="'+r*.12+'" stroke-dasharray="'+r*.4+' '+r*.3+'"/><path d="M'+cx+' '+y+'V'+(y-r*1.7)+'" stroke="#37898b" stroke-width="'+r*.12+'" pointer-events="none"/>'+shapeHandle(rx,ry,r,'rotate')+shapeHandle(hx,hy,r,'delete')+shapeHandle(hx,sy,r,'resize')+'</g>'}

function diagramCommit(next){const editor=activeDiagramEditor();syncCameraPairChanges(editor,editor.stamps,next,workSideView&&!overview);cameraPairWrite(editor,next);save();renderDiagram()}function stampLayer(i){return Number.isFinite(i.layerOrder)?i.layerOrder:defaultStampLayer(i)}function defaultStampLayer(i){return isCameraStamp(i)||i.cat==='撮影部'?5:i.cat==='照明部'?4:isPerson(i)||i.cat==='商品'||i.n==='商品'?3:i.cat==='作図'?2:i.cat==='環境'?1:1}function diagramDataPanel(i){if(!i)return '<fieldset><legend>撮影データ</legend><p class="note">図面上のスタンプを選択してください。</p></fieldset>';let records=diagramCutRecords(i);if(!records.length)return '<fieldset><legend>'+esc(i.label??i.n)+' 撮影データ</legend><p class="note">バミリNo. '+esc(i.no||'未設定')+' に対応する撮影データがありません。</p></fieldset>';let r=records.find(r=>r.id===diagramRecordId)||records[0],idx=records.indexOf(r),d=r.data;diagramRecordId=r.id;let cell=(k,v)=>'<div class="diagram-data-cell"><small>'+esc(k)+'</small><strong>'+esc(v||'−')+'</strong></div>',grid=items=>'<div class="diagram-data-grid">'+items.map(([k,v])=>cell(k,v)).join('')+'</div>',line=keys=>grid(keys.map(k=>[k,lVal(d,k)]));return '<fieldset><legend>'+esc(i.label??i.n)+' 撮影データ</legend><div class="row"><select id="diagramRecord" class="grow" aria-label="撮影データ選択">'+records.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===r.id?'selected':'')+'>'+esc(listCutTake(x.data))+'</option>').join('')+'</select><button id="diagramPrev" '+(idx===0?'disabled':'')+'>〈</button><small>'+(idx+1)+'/'+records.length+'</small><button id="diagramNext" '+(idx===records.length-1?'disabled':'')+'>〉</button></div>'+line(['Cut#','Take','Reel','Clip','バミリNo.'])+'<h3>カメラ・露出</h3>'+line(['カメラ名',cameraSensorKey,'センサーサイズ','Recフォーマット','FPS','感度 ISO/EI'])+grid([['シャッター',lShutter(d)],['色温度 / Tint',lTint(d,'色温度 K','Tint')],['絞り T/F',lAperture(d)],['ND',lVal(d,'ND')]])+line(['フィルター 1','フィルター 2','フィルター 3','コンバーター'])+'<h3>レンズ・位置</h3>'+line(['レンズ名','レンズ種別'])+'<table class="diagram-data-pos"><thead><tr><th>項目</th><th>FIX / START</th><th>END</th></tr></thead><tbody>'+lPos.map(([n,k,u])=>'<tr><th>'+esc(k==='mm数'&&d['mm数/Z値']==='Z値'?'Z値':n)+'</th><td>'+esc(lPosVal(d,k,u))+'</td><td>'+esc(lPosVal(d,k,u,true))+'</td></tr>').join('')+'</tbody></table><h3>照明</h3>'+grid(lights.map(n=>[n,[lRatio(d,n+'比率'),lTint(d,n+' K',n+' Tint')].filter(x=>x!=='−').join(' / ')||'−']))+'<h3>備考</h3><p>'+esc(lVal(d,'備考'))+'</p></fieldset>'}
function catalogPreview(n,cat){let prev=overview;overview=false;try{return '<svg viewBox="-125 -125 250 250" aria-hidden="true">'+stampSVG({...applyStampDefault({...dflt,id:'preview-'+n,n,cat,...planRailDefaults(n,cat),x:0,y:0,len:35,sl:30,el:30,jrS:40,jrE:40}),x:0,y:0},true)+'</svg>'}finally{overview=prev}}
function diagramCutRecords(i){return linked(i).filter(r=>!diagramCut||String(r.data['Cut#']??'').trim()===diagramCut)}const diagramLayers=[['camera','カメラ'],['light','照明'],['person','人物'],['product','商品'],['drawing','作図'],['environment','環境'],['text','テキスト'],['ink','フリーハンド']];
function diagramLayerKey(i){if(i.n==='テキストボックス')return 'text';if(i.n==='フリーハンド')return 'ink';if(isCameraStamp(i)||(i.cat==='撮影部'||i.cat==='側面機材'))return 'camera';if(i.cat==='照明部')return 'light';if(isPerson(i))return 'person';if(i.cat==='商品'||i.n==='商品')return 'product';if(i.cat==='作図')return 'drawing';return 'environment'}
function diagramLayerVisible(i,d){return d.layerVisibility?.[diagramLayerKey(i)]!==false}
function enableDiagramLayer(i){(activeDiagramEditor().diagram.layerVisibility??={})[diagramLayerKey(i)]=true}
function diagramStampVisible(i,cut,ov,showSubject){const matches=()=>linked(i).some(r=>String(r.data['Cut#']??'').trim()===cut);if(ov&&isCameraStamp(i))return !cut||matches();if(ov&&isPerson(i))return showSubject&&(!cut||matches());if(cut)return matches();return !ov||(showSubject&&(i.cat==='商品'||i.n==='商品'))}function standardSideMarkup(key,title,actions){return '<div class="d-side no-print" id="'+key+'Side"><button class="d-side-toggle" id="'+key+'SideToggle" aria-expanded="false" aria-controls="'+key+'SideMenu" aria-label="操作メニューを開く"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg><span>操作</span></button><div class="d-side-menu" id="'+key+'SideMenu" hidden><div class="d-side-caption">'+esc(title)+'<button id="'+key+'SideClose" aria-label="閉じる">×</button></div>'+actions.map(([id,label,icon,disabled=false])=>'<button type="button" data-side-action="'+id+'" '+(disabled?'disabled':'')+' class="'+(id==='resetDiagram'?'d-side-reset':'')+'">'+icon+'<span>'+esc(label)+'</span></button>').join('')+'</div></div>'}
function diagramSideMarkup(){const icon=p=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg>';return standardSideMarkup('diagram','撮影配置図',[
['resetDiagram','リセット',icon('<path d="M4 11a8 8 0 1 1 2 6M4 4v7h7"/>')],
['pngDiagram','画像保存',icon('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m3 17 6-6 4 4 3-3 5 5"/>')],
['pdfDiagram','PDF保存',icon('<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 15h8"/>')]])}
function fileSideMarkup(m){return standardSideMarkup('file','ファイル',[
['addFiles','追加',fileToolIcons.add],['libraryToggle','一覧',fileToolIcons.library],['subOpen','小窓',fileToolIcons.sub],['fileCheckpoint','途中保存',fileToolIcons.save,!m],['fileExport','PDF保存',fileToolIcons.export,!m||!(m.type.startsWith('image/')||m.type==='application/pdf'||/\.pdf$/i.test(m.name))]])}
function diagramRulerTicks(start,end,pxPerUnit){let target=40/Math.max(.0001,pxPerUnit),power=10**Math.floor(Math.log10(target)),major=([1,2,5,10].find(n=>n*power>=target)||10)*power,minor=major/5,result=[];for(let n=Math.ceil(start/minor-1e-7);n<=Math.floor(end/minor+1e-7)&&result.length<2000;n++)result.push({v:n*minor,major:n%5===0});return result}
function diagramRulerRange(offset,scale,pixels){const a=-offset/scale-200,b=(pixels-offset)/scale-200;return [Math.min(a,b),Math.max(a,b)]}
function updateDiagramRulers(map){
  const wrap=map.parentElement,top=wrap.querySelector('.diagram-ruler-top'),left=wrap.querySelector('.diagram-ruler-left');
  if(!top||!left||!map.isConnected)return;
  const m=map.getScreenCTM(),r=map.getBoundingClientRect();
  if(!m||r.width<=0||r.height<=0||!m.a||!m.d)return;
  const x0=m.e-r.left,y0=m.f-r.top,w=r.width,h=r.height,lw=left.getBoundingClientRect().width||36;
  top.setAttribute('viewBox','0 0 '+w+' 20');left.setAttribute('viewBox','0 0 '+lw+' '+h);
  // Use the actual visible viewport, including the extra area outside the square viewBox.
  const tx=diagramRulerTicks(...diagramRulerRange(x0,m.a,w),Math.abs(m.a)),
        ty=diagramRulerTicks(...diagramRulerRange(y0,m.d,h),Math.abs(m.d)),
        fmt=v=>String(Number(v.toFixed(5)));
  top.innerHTML='<path d="M0 19.5H'+w+'" stroke="#a5b7ba"/>'+tx.map(t=>{
    const x=x0+(t.v+200)*m.a,label=fmt(t.v),half=label.length*2.8;
    const show=t.major&&x>=half&&x<=w-half;
    return '<path d="M'+x+' 20V'+(t.major?11:15)+'" stroke="#71858b" stroke-width=".75"/>'+(show?'<text x="'+x+'" y="9" text-anchor="middle" font-size="9" fill="#45616a">'+label+'</text>':'');
  }).join('');
  left.innerHTML='<path d="M'+(lw-.5)+' 0V'+h+'" stroke="#a5b7ba"/>'+ty.map(t=>{
    const y=y0+(t.v+200)*m.d,label=fmt(t.v),show=t.major&&y>=5&&y<=h-5;
    return '<path d="M'+lw+' '+y+'H'+(lw-(t.major?9:5))+'" stroke="#71858b" stroke-width=".75"/>'+(show?'<text x="'+(lw-11)+'" y="'+y+'" text-anchor="end" dominant-baseline="central" font-size="'+(label.length>5?8:9)+'" fill="#45616a">'+label+'</text>':'');
  }).join('');
}
let diagramRulerObserver=null;
let diagramLayersOpen=false,diagramSettingsCollapsed=false,diagramSettingsContext='';
function ensureDiagramTabs(){if(!state.diagramTabId)state.diagramTabId=uid();if(!state.diagramTabName)state.diagramTabName='図面 1';if(!Array.isArray(state.diagramArchive))state.diagramArchive=[];if(!Number.isInteger(state.diagramTabSerial))state.diagramTabSerial=1}
function currentDiagramTab(){ensureDiagramTabs();return {id:state.diagramTabId,name:state.diagramTabName,stamps:state.stamps,diagram:state.diagram,undo:state.undo,redo:state.redo}}
function diagramTabs(){let current=currentDiagramTab();return [...state.diagramArchive,current].sort((a,b)=>(a.order??(a.id===current.id?state.diagramTabOrder:0)??0)-(b.order??(b.id===current.id?state.diagramTabOrder:0)??0))}
function activateDiagramTab(t){diagramSettingsCollapsed=false;diagramSettingsContext='';state.diagramTabId=t.id;state.diagramTabName=t.name;state.diagramTabOrder=t.order??0;state.stamps=t.stamps;state.diagram=t.diagram;state.undo=t.undo||[];state.redo=t.redo||[];selectedStamp='';diagramRecordId='';diagramCut='';overview=false;drawMode=false;diagramEraseMode=false;diagramDataMode=false;diagramLastTap=diagramCycle=diagramBlankTap=null;save();renderDiagram()}
function switchDiagramTab(id){if(id===state.diagramTabId)return;let i=state.diagramArchive.findIndex(t=>t.id===id);if(i<0)return;let t=state.diagramArchive.splice(i,1)[0];state.diagramArchive.push({...currentDiagramTab(),order:state.diagramTabOrder??0});activateDiagramTab(t)}
function newDiagramTab(){let current=currentDiagramTab();state.diagramArchive.push({...current,order:state.diagramTabOrder??0});let n=++state.diagramTabSerial;activateDiagramTab({id:uid(),name:'図面 '+n,order:n,stamps:[],undo:[],redo:[],diagram:{grid:true,scene:'屋内',zoom:100,angle:0,panX:200,panY:200}})}

function nativeTextPrompt(title,value='',multiline=false){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.dataset.noggyTextDialog='1';
    dialog.style.cssText='width:min(92vw,480px);max-width:100%;max-height:85dvh;padding:16px;border:1px solid #9dbdbf;border-radius:12px;background:#f5f9fa;color:#17343e;box-sizing:border-box;overflow:auto';
    const heading=document.createElement('h3');heading.textContent=title;heading.style.margin='0 0 10px';
    const input=document.createElement(multiline?'textarea':'input');input.lang='ja';input.inputMode=window.NoggyFlick?'none':'text';input.dataset.noggyJapanese='1';if(window.NoggyFlick){input.readOnly=true;input.dataset.noggyIdle='1'}else input.autofocus=true;input.value=value??'';input.setAttribute('aria-label',title);
    if(multiline)input.rows=4;else input.type='text';
    input.style.cssText='display:block;width:100%;box-sizing:border-box;font-size:16px;padding:10px;border:1px solid #9dbdbf;border-radius:7px;background:white;color:#17343e;touch-action:manipulation';
    const row=document.createElement('div');row.style.cssText='display:flex;gap:8px;justify-content:flex-end;margin-top:12px';
    const cancel=document.createElement('button'),ok=document.createElement('button');cancel.type=ok.type='button';cancel.textContent='キャンセル';ok.textContent='確定';ok.className='primary';row.append(cancel,ok);dialog.append(heading,input,row);
    let result=null;cancel.onclick=()=>dialog.close();ok.onclick=()=>{result=input.value;dialog.close()};input.addEventListener('noggy-text-commit',()=>ok.click());input.addEventListener('noggy-text-cancel',()=>cancel.click());
    input.addEventListener('keydown',e=>{if(!multiline&&e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();ok.click()}});
    dialog.addEventListener('close',()=>{dialog.remove();resolve(result)},{once:true});
    document.body.append(dialog);dialog.showModal();if(!window.NoggyTextInput?.focus(input,true))input.focus();
  });
}

async function renameDiagramTab(id){let t=diagramTabs().find(t=>t.id===id);if(!t)return;let name=await nativeTextPrompt('図面の名前',t.name);if(name===null||!name.trim())return;if(id===state.diagramTabId)state.diagramTabName=name.trim().slice(0,60);else t.name=name.trim().slice(0,60);save();renderDiagram()}
function deleteDiagramTab(id){let t=diagramTabs().find(t=>t.id===id);if(!t)return;if(!confirm('「'+t.name+'」を削除しますか？ 図面内のスタンプも削除されます。'))return;if(id!==state.diagramTabId){state.diagramArchive=state.diagramArchive.filter(x=>x.id!==id);save();renderDiagram();return}let next=state.diagramArchive.pop();if(next)activateDiagramTab(next);else activateDiagramTab({id:uid(),name:'図面 '+(++state.diagramTabSerial),order:state.diagramTabSerial,stamps:[],undo:[],redo:[],diagram:{grid:true,scene:'屋内',zoom:100,angle:0,panX:200,panY:200}})}

const diagramUIIcon=p=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';const diagramUIIcons={add:diagramUIIcon('<path d="M12 4v16M4 12h16"/>'),text:diagramUIIcon('<path d="M5 6V4h14v2M12 4v16M8 20h8"/>'),pen:diagramUIIcon('<path d="m4 20 4-1 12-12-4-4L4 15zM13 6l4 4"/>'),layers:diagramUIIcon('<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>'),reset:diagramUIIcon('<path d="M4 11a8 8 0 1 1 2 6M4 4v7h7"/>'),save:diagramUIIcon('<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>')};
function ghostCameraSVG(d){if(!d.ghostCameras)return '';let out=[];for(let t of diagramTabs()){if(t.id===state.diagramTabId)continue;for(let i of t.stamps){if(!isCameraStamp(i)&&i.cat!=='撮影部')continue;if(diagramCut&&!linked(i).some(r=>String(r.data['Cut#']??'').trim()===diagramCut))continue;let moving=!isCustomStamp(i)&&!isPlanSingleCamera(i)&&isCameraStamp(i),points=isPlanSingleCamera(i)?(stampHasEnd(i)?[planSinglePoint(i,'S'),planSinglePoint(i,'E')]:[planSinglePoint(i,'S')]):moving?[gripPoint(i,isJib(i)?0:i.sp??0)]:[[0,0]],a=(isJib(i)?0:i.a??0)*Math.PI/180,sc=(i.size??100)/100,used=new Set();for(let p of points){let x=Number(i.x)+sc*(p[0]*Math.cos(a)-p[1]*Math.sin(a)),y=Number(i.y)+sc*(p[0]*Math.sin(a)+p[1]*Math.cos(a));if(!Number.isFinite(x)||!Number.isFinite(y))continue;let key=x.toFixed(3)+','+y.toFixed(3);if(used.has(key))continue;used.add(key);out.push('<g transform="translate('+x+' '+y+')"><circle r="10" fill="none" stroke-dasharray="3 2" stroke-width="1.3"/><path d="M-7 0H7M0 -7V7" stroke-width="2.1"/></g>')}}}return '<g data-ghost-cameras="" pointer-events="none" stroke="#687e9c" fill="none" opacity=".38">'+out.join('')+'</g>'}
function sideGhostCameraSVG(d){if(!d.ghostCameras)return '';const all=projectWorkMap().sideEditors||{},key=workRecordId||'_blank';let out='';for(const [id,editor] of Object.entries(all)){if(id===key)continue;for(const i of editor.stamps||[]){if(i.cat!=='側面機材')continue;const x=Number(i.x),y=Number(i.y),sc=(i.size??100)/100,a=Number(i.a)||0;if(!Number.isFinite(x)||!Number.isFinite(y))continue;out+='<g transform="translate('+x+' '+y+') rotate('+a+') scale('+(i.flipX?-sc:sc)+' '+sc+')" stroke="#687e9c" fill="#687e9c">'+sideRigShape({...i,color:'#687e9c'})+'</g>'}}return '<g data-side-ghost-cameras="" pointer-events="none" opacity=".22">'+out+'</g>'}
function mapStampSVG(i){return stampSVG(i,false,null,true)}
function projectWorkMap(){if(!state.workMap||typeof state.workMap!=='object'){const sheets=[state.diagram,...(state.diagramArchive||[]).map(t=>t.diagram)].filter(Boolean);const positions=[],seen=new Set();for(const s of sheets)for(const p of s.overviewPositions||[])if(!seen.has(p.id)){seen.add(p.id);positions.push({...p})}state.workMap={overviewPositions:positions,overviewViewport:state.diagram.overviewViewport||{x:200,y:200,z:1},workMeasures:Object.assign({},...sheets.map(s=>s.workMeasures||{})),workSideInk:Object.assign({},...sheets.map(s=>s.workSideInk||{})),workMoveUnit:state.diagram.workMoveUnit||'cm'}}return state.workMap}
async function exportWorkMap(svg,format,name){let url;try{const copy=svg.cloneNode(true);copy.setAttribute('xmlns','http://www.w3.org/2000/svg');const vb=svg.viewBox.baseVal,w=2400,h=Math.round(w*vb.height/vb.width);copy.setAttribute('width',w);copy.setAttribute('height',h);copy.removeAttribute('style');url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);const blob=await new Promise(ok=>canvas.toBlob(ok,format==='pdf'?'image/jpeg':'image/png',.98));if(!blob)throw Error('画像生成失敗');await shareGeneratedFile(format==='pdf'?assembleDataPDF([{w,h,jpeg:blob}],595.28,841.89,24,true):blob,name+'.'+format)}catch(e){alert('図面の保存に失敗しました。')}finally{if(url)URL.revokeObjectURL(url)}}
function overviewGridSVG(v){
 const z=v.z,px=x=>200+(x-v.x)*z,py=y=>200+(y-v.y)*z;
 const left=px(20),right=px(380),top=py(20),bottom=py(380);
 if(right<0||left>400||bottom<0||top>400)return '';
 const font=Math.min(11,40*z*.55),offset=10*Math.min(1,z);
 let paths='',labels='';
 // Nine fixed cells in each direction. Zoom changes their screen coordinates, not their count.
 for(let n=0;n<=9;n++){
  const x=px(20+n*40),y=py(20+n*40);
  if(x>=0&&x<=400)paths+='M'+x+' '+Math.max(0,top)+'V'+Math.min(400,bottom);
  if(y>=0&&y<=400)paths+='M'+Math.max(0,left)+' '+y+'H'+Math.min(400,right);
 }
 const labelY=Math.max(font/2+1,top-offset),labelX=Math.max(font/2+1,left-offset);
 for(let n=0;n<9;n++){
  const x=px(40+n*40),y=py(40+n*40);
  if(x>=font/2&&x<=400-font/2)labels+='<text x="'+x+'" y="'+labelY+'" text-anchor="middle" dominant-baseline="central">'+(n+1)+'</text>';
  if(y>=font/2&&y<=400-font/2)labels+='<text x="'+labelX+'" y="'+y+'" text-anchor="middle" dominant-baseline="central">'+String.fromCharCode(65+n)+'</text>';
 }
 return '<g data-overview-grid="" pointer-events="none"><path d="'+paths+'" stroke="#dce6e8" stroke-width="0.75" fill="none"/><g font-size="'+font+'" fill="#17343e">'+labels+'</g></g>';
}
function overviewSensorLabel(d){
 const value=lSensorResolution(d);
 // Keep distinct recording resolutions and other sensor qualifiers when they carry information.
 return value.replace(/(\d+(?:\.\d+)?K)\s+(?=\d+(?:\.\d+)?:\d+)/gi,'$1').replace(/(\d+(?:\.\d+)?:\d+)\s+OG\b/gi,'$1').replace(/\(\s*(\d+)\s*[×xX-]\s*(\d+)\s*\)/g,'($1×$2)').replace(/\s+\((?=\d+×\d+\))/g,'(')
}
function overviewDataRows(d){
 const clean=v=>{const t=String(v??'').trim();return !t||/^[-−–—]+$/.test(t)?'':t},val=k=>clean(d[k]),show=v=>clean(v)||'-';
 const start=clean(lPosVal(d,'mm数','mm')),end=clean(lPosVal(d,'mm数','mm',true)),zoom=d['レンズ種別']==='Zoom'||(d['レンズ種別']!=='単玉'&&(d['mm数/Z値']==='Z値'||d['mm数 mode']==='MOVE'||!!end));
 const name=customLensDisplayName(val('レンズ名'),start,zoom?'Zoom':'単玉',zoom),focal=zoom?'S '+show(start)+' / E '+show(end):start;
 const wb=clean(lUnit(lVal(d,'色温度 K'),'K')),tint=val('Tint'),signed=tint&&tint!=='+'&&tint!=='-'?signedNotation(tint):'';
 const rows=[['sensor',show(overviewSensorLabel(d))],['FPS',show(val('FPS'))],['ISO',show(val('感度 ISO/EI'))],['shutter',show(lShutter(d))],['WB',(wb+signed)||'-'],['Lens',[name,focal].filter(Boolean).join(' ')||'-'],['絞り',show(lAperture(d))],['内蔵ND',listND(d,true)]];
 for(const [label,k] of [['Filter①','フィルター 1'],['Filter②','フィルター 2'],['Filter③','フィルター 3'],['Converter','コンバーター']])if(val(k))rows.push([label,val(k)]);
 for(const [label,k,u] of lPos.slice(1))rows.push([label,show(lPosVal(d,k,u))]);
 return rows
}
function overviewExpandedBox(b,p){return {x:b.x-p,y:b.y-p,w:b.w+p*2,h:b.h+p*2}}
function overviewBoxesOverlap(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y}
function overviewDetailPosition(g,occupied,width,h){
 // Keep the detail card entirely within the original 400 × 400 map.
 const maxX=395-width,maxY=395-h;if(maxX<5||maxY<5)return null;
 const bound=(x,max)=>Math.max(5,Math.min(max,x));
 const candidates=[[g.x+20,g.y-h/2],[g.x-width-20,g.y-h/2],[g.x-width/2,g.y+20],[g.x-width/2,g.y-h-20],[5,5],[maxX,5],[5,maxY],[maxX,maxY]];
 // Include exact obstacle boundaries as well as a coarse scan, to find free spaces missed by the old eight-position search.
 const xs=new Set([5,maxX]),ys=new Set([5,maxY]);
 for(const o of occupied){xs.add(bound(o.x-width-8,maxX));xs.add(bound(o.x+o.w+8,maxX));ys.add(bound(o.y-h-8,maxY));ys.add(bound(o.y+o.h+8,maxY))}
 for(let x=5;x<=maxX;x+=6)xs.add(x);for(let y=5;y<=maxY;y+=6)ys.add(y);
 for(const x of xs)for(const y of ys)candidates.push([x,y]);
 let best=null,score=Infinity;
 for(const [xx,yy] of candidates){const b={x:bound(xx,maxX),y:bound(yy,maxY),w:width,h,detail:true};
  if(occupied.some(o=>overviewBoxesOverlap(overviewExpandedBox(b,8),o)))continue;
  const ex=Math.max(b.x,Math.min(g.x,b.x+b.w)),ey=Math.max(b.y,Math.min(g.y,b.y+b.h)),d=Math.hypot(g.x-ex,g.y-ey);
  if(d<score){score=d;best=b}
 }
 return best
}
function overviewLeader(g,box,boxes,limit=400){
 const start={x:g.x,y:g.y},clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),right=box.x+box.w,bottom=box.y+box.h;
 const ends=[{x:box.x,y:clamp(g.y,box.y+4,bottom-4)},{x:right,y:clamp(g.y,box.y+4,bottom-4)},{x:clamp(g.x,box.x+4,right-4),y:box.y},{x:clamp(g.x,box.x+4,right-4),y:bottom}];
 const obstacles=boxes.filter(b=>b!==box).map(b=>overviewExpandedBox(b,b.detail?8:2));
 // An enclosed source cannot be routed without crossing an unrelated box. Never discard that obstacle.
 if(obstacles.some(b=>start.x>b.x&&start.x<b.x+b.w&&start.y>b.y&&start.y<b.y+b.h))return null;
 obstacles.push(box);
 const intersects=(a,b,r)=>{
  let lo=0,hi=1;
  for(const [p,d,min,max] of [[a.x,b.x-a.x,r.x+.001,r.x+r.w-.001],[a.y,b.y-a.y,r.y+.001,r.y+r.h-.001]]){
   if(Math.abs(d)<1e-9){if(p<=min||p>=max)return false;continue}
   const t1=(min-p)/d,t2=(max-p)/d;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));if(lo>=hi)return false;
  }return hi>lo
 };
 const clear=(a,b)=>!obstacles.some(r=>intersects(a,b,r)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 ends.sort((a,b)=>dist(start,a)-dist(start,b));
 const direct=ends.find(e=>clear(start,e));if(direct)return [start,direct];
 const nodes=[start,...ends];for(const r of obstacles){for(const x of [r.x-.15,r.x+r.w+.15])for(const y of [r.y-.15,r.y+r.h+.15])if(x>=0&&x<=limit&&y>=0&&y<=limit&&!obstacles.some(o=>x>o.x&&x<o.x+o.w&&y>o.y&&y<o.y+o.h))nodes.push({x,y})}
 const n=nodes.length,cost=Array(n).fill(Infinity),prev=Array(n).fill(-1),done=Array(n).fill(false);cost[0]=0;
 for(let k=0;k<n;k++){let u=-1;for(let i=0;i<n;i++)if(!done[i]&&(u<0||cost[i]<cost[u]))u=i;if(u<0||!Number.isFinite(cost[u]))break;if(u>=1&&u<=ends.length){const path=[];for(let i=u;i>=0;i=prev[i])path.unshift(nodes[i]);return path}done[u]=true;
  for(let j=1;j<n;j++)if(!done[j]){const c=cost[u]+dist(nodes[u],nodes[j])+.8;if(c<cost[j]&&clear(nodes[u],nodes[j])){cost[j]=c;prev[j]=u}}
 }
 return null
}
function overviewLeaderSVG(path,color,width){
 return path?'<path d="'+path.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ')+'" stroke="'+color+'" stroke-width="'+width+'" stroke-linejoin="round" stroke-linecap="round" fill="none" pointer-events="none"/>':''
}
function overviewTextStyle(size,weight=400){return 'font-family:system-ui,-apple-system,sans-serif;font-size:'+size+'px;font-weight:'+weight+';letter-spacing:normal;word-spacing:normal;-webkit-text-size-adjust:none;text-size-adjust:none'}
function overviewTextMeasurer(svg){
 const node=document.createElementNS('http://www.w3.org/2000/svg','text');
 node.setAttribute('visibility','hidden');node.setAttribute('pointer-events','none');node.setAttribute('x','0');node.setAttribute('y','0');
 const cache=new Map();
 return (value,size=10,weight=400)=>{
  const key=JSON.stringify([value,size,weight]);if(cache.has(key))return cache.get(key);
  node.setAttribute('style',overviewTextStyle(size,weight));node.textContent=value;svg.appendChild(node);
  let result;
  try{const b=node.getBBox(),advance=node.getComputedTextLength();result={x:Math.min(0,b.x),y:b.y,w:Math.max(b.x+b.width,advance)-Math.min(0,b.x),h:b.height};if(!Number.isFinite(result.w)||(!result.w&&value)||!Number.isFinite(result.h)||(!result.h&&value))throw Error('SVG measurement unavailable')}
  catch{const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=weight+' '+size+'px system-ui, sans-serif';const m=ctx.measureText(value);result={x:0,y:-size,w:Math.max(m.width*1.25,Array.from(value).length*size*.7),h:size*1.4}}
  finally{node.remove()}
  cache.set(key,result);return result
 }
}
const OVERVIEW_SOFT_RED='#c96b72',OVERVIEW_SOFT_RED_TEXT='#a85b63';
function overviewDetailCard(r,g,occupied,measure){
 const rows=overviewDataRows(r.data),pad=7,labelWidth=57,sectionGap=9,dividerTopGap=6;
 const font=10,spacing=13,body=rows.map(([k,v])=>[k,String(v).replace(/\s+/g,' ').trim()||'-']),h=25+body.length*spacing+pad+sectionGap+dividerTopGap;
 let box=null;for(let w=220;w>=170&&!box;w-=5)box=overviewDetailPosition(g,occupied,w,h);if(!box)return null;const {x,y,w:width}=box,valueWidth=width-labelWidth-pad*2;
 const title='Cut '+String(r.data['Cut#']??'')+(r.data.Take?' / T'+r.data.Take:'');
 const fit=(v,f,max,weight=400)=>{const available=max-2,measured=measure(v,f,weight).w;const size=Math.max(6,Math.min(f,f*available/Math.max(1,measured)));return ' style="'+overviewTextStyle(size,weight)+'"'+(measure(v,size,weight).w>available?' textLength="'+available+'" lengthAdjust="spacingAndGlyphs"':'')};
 let svg='<g data-overview-id="'+esc(r.id)+'" data-overview-detail="" transform="translate('+x+' '+y+')" font-family="sans-serif"><rect width="'+width+'" height="'+h+'" rx="4" fill="white" stroke="'+OVERVIEW_SOFT_RED+'" stroke-width="1.15"/><path d="M4 0H'+(width-4)+'Q'+width+' 0 '+width+' 4V20H0V4Q0 0 4 0" fill="#f7e8ea"/><text x="'+pad+'" y="14"'+fit(title,11,width-pad*2-4,700)+' font-weight="bold" fill="'+OVERVIEW_SOFT_RED_TEXT+'">'+esc(title)+'</text>';
 let yy=25+font;for(const [k,value] of body){if(k==='Lens'){const lineY=yy-font+dividerTopGap;svg+='<path data-overview-divider="" d="M'+pad+' '+lineY+'H'+(width-pad)+'" stroke="#aabdbf" stroke-width=".75" fill="none"/>';yy+=sectionGap+dividerTopGap}svg+='<text x="'+pad+'" y="'+yy+'"'+fit(k,font,labelWidth-3)+' fill="#526970">'+esc(k)+'</text><text x="'+(pad+labelWidth)+'" y="'+yy+'"'+fit(value,font,valueWidth)+' fill="#17343e">'+esc(value)+'</text>';yy+=spacing}return {box,svg:svg+'<rect width="'+width+'" height="'+h+'" rx="4" fill="none" stroke="'+OVERVIEW_SOFT_RED+'" stroke-width="1.15" pointer-events="none"/></g>'}
}
function renderIndependentOverview(){
 const host=$('diagram'),d=projectWorkMap();
 const positions=d.overviewPositions??=([]);
 const records=state.records.filter(r=>!r.marked&&String(r.data?.['バミリNo.']??'').trim());
 const label=r=>'Cut '+String(r.data['Cut#']??'')+(r.data.Take?' / T'+r.data.Take:'');
 let selected='',placing=false,detailHidden=false; const v=d.overviewViewport??={x:200,y:200,z:1}; const clamp=z=>Math.max(.1,Math.min(1000,z)); const screen=(x,y)=>({x:200+(x-v.x)*v.z,y:200+(y-v.y)*v.z}); const world=(x,y)=>({x:v.x+(x-200)/v.z,y:v.y+(y-200)/v.z});
 host.onpointerdown=null;
 host.innerHTML='<div class="row diagram-header"><h1 class="grow">MAP</h1></div><div class="split diagram-work overview-work"><div class="diagram-view"><div class="stage overview-stage"><svg id="independentOverview" style="-webkit-text-size-adjust:none;text-size-adjust:none" viewBox="0 0 400 400" data-ink-surface="" xmlns="http://www.w3.org/2000/svg"></svg></div><div class="row diagram-map-tools map-tools-compact overview-map-tools">'+compactMapViews()+'<button type="button" id="ovReset" title="中央・100%" aria-label="中央・100%">'+diagramUIIcons.reset+'</button><div class="diagram-zoom-group"><button id="ovMinus" aria-label="縮小">−</button><span id="ovZoom">100%</span><button id="ovPlus" aria-label="拡大">＋</button></div></div></div><div class="diagram-settings has-settings"><div class="diagram-inspector-head"><button id="diagramSettingsFold" aria-expanded="true"><span>配置設定</span><span>▼</span></button></div><div class="diagram-settings-scroll"><fieldset><label class="field">カット<select id="overviewRecord"><option value="">配置するカットを選択</option>'+records.map(r=>'<option value="'+esc(r.id)+'">'+esc(label(r))+'</option>').join('')+'</select></label><div id="ovOverflow" hidden></div></fieldset></div></div></div><div class="diagram-bottom-dock"><div class="row diagram-editbar overview-editbar"><button type="button" id="overviewPlace">'+diagramUIIcons.add+'<span>配置</span></button><button type="button" id="overviewRemove">'+diagramUIIcon('<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>')+'<span>配置解除</span></button><button id="diagramSaveMenuToggle" aria-label="図面の保存" aria-expanded="false">'+diagramUIIcons.save+'<span>保存</span></button></div><div class="diagram-export" id="diagramSaveMenu" hidden><button id="ovPNG">'+diagramUIIcons.save+'<span>画像保存</span></button><button id="ovPDF">'+diagramUIIcons.save+'<span>PDF保存</span></button></div></div>';
 $('diagramSettingsFold').onclick=()=>{const panel=host.querySelector('.diagram-settings'),fold=$('diagramSettingsFold'),closed=panel.classList.toggle('settings-collapsed');fold.setAttribute('aria-expanded',String(!closed));fold.lastElementChild.textContent=closed?'▲':'▼'};
 $('diagramSaveMenuToggle').onclick=()=>{const menu=$('diagramSaveMenu');menu.hidden=!menu.hidden;$('diagramSaveMenuToggle').setAttribute('aria-expanded',String(!menu.hidden))};
 host.onpointerdown=e=>{if(!e.target.closest('#diagramSaveMenu,#diagramSaveMenuToggle')){$('diagramSaveMenu').hidden=true;$('diagramSaveMenuToggle').setAttribute('aria-expanded','false')}};

 const svg=$('independentOverview'),select=$('overviewRecord'),measure=overviewTextMeasurer(svg);
 function draw(){let out='';$('ovZoom').textContent=Math.round(v.z*100)+'%';$('overviewPlace').disabled=!selected;$('overviewRemove').disabled=!positions.some(p=>p.id===selected);out+=overviewGridSVG(v);
 const focused=!!selected&&!detailHidden&&!placing&&positions.some(p=>p.id===selected)&&records.some(r=>r.id===selected);
 const groups=new Map();
 for(const p of positions){if(focused&&p.id!==selected)continue;const r=records.find(r=>r.id===p.id);if(!r)continue;const key=p.x+'|'+p.y;const q=screen(p.x,p.y);if(q.x<0||q.x>400||q.y<0||q.y>400)continue;if(!groups.has(key))groups.set(key,{...q,items:[]});groups.get(key).items.push({p,r})}
 const marks=[...groups.values()],occupied=marks.map(g=>({x:g.x-7,y:g.y-7,w:14,h:14}));
 const overlaps=(a,b)=>a.x<b.x+b.w+2&&a.x+a.w+2>b.x&&a.y<b.y+b.h+2&&a.y+a.h+2>b.y;
 const selectedGroup=marks.find(g=>g.items.some(({p})=>p.id===selected)),detailRecord=selectedGroup&&focused?selectedGroup.items.find(({p})=>p.id===selected).r:null;
 let markerSVG='';
 for(const g of marks){const active=g.items.some(({p})=>p.id===selected);markerSVG+='<g data-overview-id="'+esc(g.items.find(({p})=>p.id===selected)?.p.id||g.items[0].p.id)+'" transform="translate('+g.x+' '+g.y+')"><circle r="9" fill="transparent"/><path d="M-6 0H6 M0 -6V6" stroke="'+(active?OVERVIEW_SOFT_RED:'#37898b')+'" stroke-width="2"/></g>'}
 function layout(){
  let detail=detailRecord?overviewDetailCard(detailRecord,selectedGroup,occupied,measure):null;
  const used=[...occupied];if(detail)used.push(overviewExpandedBox(detail.box,8));
  const entries=[];let overflow=false;
  for(const g of marks)for(const {p,r} of g.items){if(p.id===selected&&detail)continue;const t=label(r).replace(/\s+/g,' '),metrics=measure(t),w=Math.min(375,Math.max(48,Math.ceil(metrics.w)+16)),h=Math.max(19,Math.ceil(metrics.h)+8);let box=null;
   const valid=q=>q.x>=5&&q.x+q.w<=395&&q.y>=5&&q.y+q.h<=395&&!used.some(o=>overlaps(q,o));
   let bestNearby=Infinity;for(let ring=0;ring<16;ring++){const dx=12+ring*14,dy=ring*12;for(const [x,y] of [[g.x+dx,g.y-h/2],[g.x-w-dx,g.y-h/2],[g.x+dx,g.y-h-8-dy],[g.x-w-dx,g.y-h-8-dy],[g.x+dx,g.y+8+dy],[g.x-w-dx,g.y+8+dy],[g.x-w/2,g.y+12+dy],[g.x-w/2,g.y-h-12-dy]]){const q={x,y,w,h};if(!valid(q))continue;const ex=Math.max(x,Math.min(g.x,x+w)),ey=Math.max(y,Math.min(g.y,y+h)),score=Math.hypot(g.x-ex,g.y-ey)+.07*Math.hypot(g.x-x-w/2,g.y-y-h/2);if(score<bestNearby){box=q;bestNearby=score}}}
   if(!box){let best=Infinity;for(let y=5;y+h<=395;y+=5)for(let x=5;x+w<=395;x+=5){const q={x,y,w,h};if(valid(q)){const score=Math.hypot(x+w/2-g.x,y+h/2-g.y);if(score<best){box=q;best=score}}}}
   if(!box){overflow=true;continue}
   used.push(box);entries.push({g,p,t,box,metrics});
  }
  const boxes=entries.map(e=>e.box);if(detail)boxes.push(detail.box);
  let labels='',leaders='';
  for(const {g,p,t,box,metrics} of entries){const {x,y,w,h}=box,color=p.id===selected?OVERVIEW_SOFT_RED:'#82969b',path=overviewLeader(g,box,boxes);
   if(!path){overflow=true;continue}
   leaders+=overviewLeaderSVG(path,color,.9);
   const fitted=Math.min(metrics.w,w-16),tx=x+(w-fitted)/2-metrics.x,ty=y+(h-metrics.h)/2-metrics.y;
   labels+='<g data-overview-id="'+esc(p.id)+'" data-overview-label=""><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="4" fill="white" stroke="'+color+'" stroke-width=".9"/><text x="'+tx+'" y="'+ty+'" style="'+overviewTextStyle(10)+'"'+(metrics.w>w-16?' textLength="'+(w-16)+'" lengthAdjust="spacingAndGlyphs"':'')+' fill="'+(p.id===selected?OVERVIEW_SOFT_RED_TEXT:'#17343e')+'">'+esc(t)+'</text></g>';
  }
  if(detail){const path=overviewLeader(selectedGroup,detail.box,boxes);if(!path)overflow=true;else leaders+=overviewLeaderSVG(path,OVERVIEW_SOFT_RED,1.15)}
  return {detail,labels,leaders,overflow}
 }
 // Focus mode keeps the map's dimensions and zoom unchanged.
 const {detail,labels,leaders,overflow}=layout();
 svg.setAttribute('viewBox','0 0 400 400');svg.innerHTML=out+leaders+markerSVG+labels+(detail?.svg||'');$('ovOverflow').hidden=!overflow;$('ovOverflow').innerHTML=overflow?marks.flatMap(g=>g.items).map(({p,r})=>'<button data-ov-list="'+esc(p.id)+'">'+esc(label(r))+'</button>').join(''):'';$('ovOverflow').querySelectorAll('button').forEach(b=>b.onclick=()=>{selected=b.dataset.ovList;detailHidden=false;select.value=selected;draw()})}
 select.onchange=()=>{selected=select.value;detailHidden=false;placing=false;$('overviewPlace').classList.remove('primary');const p=positions.find(p=>p.id===selected);if(p){const q=screen(p.x,p.y);if(q.x<0||q.x>400||q.y<0||q.y>400){v.x=p.x;v.y=p.y;save()}}draw()};
 const pts=new Map();let gesture=null,lastTap=null;
 const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
 const reset=()=>{Object.assign(v,{x:200,y:200,z:1});save();draw()};
 const exportOverview=format=>{$('diagramSaveMenu').hidden=true;$('diagramSaveMenuToggle').setAttribute('aria-expanded','false');return exportWorkMap(svg,format,exportTimestamp()+'_全体図')};$('ovPNG').onclick=()=>exportOverview('png');$('ovPDF').onclick=()=>exportOverview('pdf');$('ovReset').onclick=reset;$('ovMinus').onclick=()=>{v.z=clamp(v.z/1.5);save();draw()};$('ovPlus').onclick=()=>{v.z=clamp(v.z*1.5);save();draw()};
 $('overviewPlace').onclick=()=>{placing=!!selected;$('overviewPlace').classList.toggle('primary',placing);draw()};
 function place(x,y){const old=positions.find(p=>p.id===selected);if(old)Object.assign(old,{x,y});else positions.push({id:selected,x,y});placing=false;$('overviewPlace').classList.remove('primary');save();draw()}
 svg.onpointerdown=e=>{if(e.button!==0)return;const p=point(e);pts.set(e.pointerId,p);svg.setPointerCapture(e.pointerId);if(pts.size===1){const hit=e.target.closest('[data-overview-id]');gesture={p,x:v.x,y:v.y,id:hit?.dataset.overviewId,detail:!!hit?.hasAttribute('data-overview-detail'),mark:!!hit?.querySelector('circle'),moved:false}}else if(pts.size===2){const [a,b]=pts.values();gesture={pinch:true,z:v.z,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),anchor:world((a.x+b.x)/2,(a.y+b.y)/2)};lastTap=null}};
 svg.onpointermove=e=>{if(!pts.has(e.pointerId)||!gesture)return;const p=point(e);pts.set(e.pointerId,p);if(gesture.pinch&&pts.size===2){const [a,b]=pts.values();v.z=clamp(gesture.z*Math.hypot(a.x-b.x,a.y-b.y)/gesture.dist);v.x=gesture.anchor.x-((a.x+b.x)/2-200)/v.z;v.y=gesture.anchor.y-((a.y+b.y)/2-200)/v.z;draw();return}if(pts.size!==1||gesture.pinch)return;const dx=p.x-gesture.p.x,dy=p.y-gesture.p.y;if(Math.hypot(dx,dy)>4)gesture.moved=true;if(!gesture.moved)return;if(gesture.mark){const target=positions.find(q=>q.id===gesture.id);if(target){gesture.origin??={x:target.x,y:target.y};gesture.group??=positions.filter(q=>q.x===gesture.origin.x&&q.y===gesture.origin.y);for(const q of gesture.group){q.x=Math.max(20,Math.min(380,gesture.origin.x+dx/v.z));q.y=Math.max(20,Math.min(380,gesture.origin.y+dy/v.z))}}}else{v.x=gesture.x-dx/v.z;v.y=gesture.y-dy/v.z}draw()};
 svg.onpointerup=e=>{if(!pts.has(e.pointerId))return;const p=point(e),g=gesture;pts.delete(e.pointerId);if(pts.size)return;gesture=null;if(!g||g.pinch||g.moved){lastTap=null;save();draw();return}if(g.detail){detailHidden=true;lastTap=null;draw();return}if(g.id){const target=positions.find(q=>q.id===g.id);if(placing&&target&&selected){place(target.x,target.y);return}if(lastTap?.id===g.id&&Date.now()-lastTap.t<350){lastTap=null;openOverviewWork(g.id);return}selected=g.id;detailHidden=false;select.value=selected;lastTap={id:g.id,t:Date.now(),x:p.x,y:p.y};draw();return}if(placing&&selected){const q=world(p.x,p.y);if(q.x>=20&&q.x<=380&&q.y>=20&&q.y<=380)place(q.x,q.y);return}const now=Date.now();if(lastTap&&now-lastTap.t<350&&Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<20){lastTap=null;reset()}else{lastTap={x:p.x,y:p.y,t:now};if(selected&&!detailHidden){detailHidden=true;draw()}}};
 svg.onpointercancel=()=>{pts.clear();gesture=null;lastTap=null;save();draw()};
 $('overviewRemove').onclick=()=>{if(!selected)return;const i=positions.findIndex(p=>p.id===selected);if(i>=0){positions.splice(i,1);detailHidden=true;save();draw()}};
 $('workOverview').onclick=()=>{};$('workPlan').onclick=()=>openOverviewWork(selected);$('workSide').onclick=()=>openOverviewWork(selected,true);draw();
}
let workSideView=false,workRecordId='';
function workRecord(){return state.records.find(r=>r.id===workRecordId)||null}
function openOverviewWork(id,side=false){const r=state.records.find(r=>r.id===id);if(r){workRecordId=r.id;const nos=diagramMarkNos(r.data['バミリNo.']);const tab=diagramTabs().find(t=>t.stamps.some(i=>diagramMarkNos(i.no).some(n=>nos.includes(n))));if(tab&&tab.id!==state.diagramTabId)switchDiagramTab(tab.id);diagramCut=String(r.data['Cut#']??'');diagramRecordId=r.id;}overview=false;workSideView=!!side;selectedStamp='';diagramDataMode=false;drawMode=false;diagramEraseMode=false;renderDiagram()}
function workMeasurements(d){const q=workDraft(d),out=[];const delta=(s,e)=>s===null||e===null?null:e-s;const h=delta(q.hS,q.hE),t=delta(q.tS,q.tE),roll=delta(q.rS,q.rE);const unit=projectWorkMap().workMoveUnit==='m'?'m':'cm';const fmt=v=>String(+((unit==='m'?v/100:v).toFixed(3)))+unit;
 const extras=projectWorkMap().workMeasures?.[workRecordId]||{};
 for(const w of q.works){let value='';if(w==='クレーンアップ'||w==='クレーンダウン'){if(h!==null)value=fmt(Math.abs(h))+(h!==0&&((h>0)!==(w==='クレーンアップ'))?'（方向要確認）':'')}else if(w==='チルトアップ'||w==='チルトダウン'){if(t!==null)value=Math.abs(t)+'°'+(t!==0&&((t>0)!==(w==='チルトアップ'))?'（方向要確認）':'')}else if(['ズームイン','ズームアウト','ドリーズーム'].includes(w)){if(q.mS!==null&&q.mE!==null)value='S '+q.mS+'mm / E '+q.mE+'mm'}else if(extras[w]!==undefined)value=['パンライト','パンレフト'].includes(w)?extras[w]+'°':fmt(extras[w]);out.push(w+(value?' '+value:''))}
 if(roll!==null&&roll!==0)out.push('Roll '+(roll>0?'+':'')+roll+'°');
 const dist=k=>{const v=String(d[k]??'').trim();return v?(d['距離単位']==='cm'?v+'cm':feetNotation(v)):''};const ds=dist('距離'),de=dist('END 距離');if(ds)out.push('距離 '+(de?'S ':'')+ds+(de?' / E '+de:''));return out}
function workMeasureMarkup(){const r=workRecord();if(!r)return '';const q=workDraft(r.data),unit=projectWorkMap().workMoveUnit==='m'?'m':'cm',extras=projectWorkMap().workMeasures?.[r.id]||{};const editable=q.works.filter(w=>['トラックイン','トラックバック','右ドリー','左ドリー','追っかけ','引っ張り','並走','ドリーズーム','パンライト','パンレフト'].includes(w));return '<details><summary>計測・ワーク</summary><div class="row"><label>移動幅 <select id="workMoveUnit"><option '+(unit==='cm'?'selected':'')+'>cm</option><option '+(unit==='m'?'selected':'')+'>m</option></select></label></div>'+editable.map(w=>{const angle=w.startsWith('パン'),u=angle?'°':unit,v=extras[w];return '<label class="field">'+esc(w)+(w==='ドリーズーム'?' 移動幅':'')+' ('+u+')<input type="number" min="0" step="any" data-work-measure="'+esc(w)+'" value="'+(v===undefined?'':angle||unit==='cm'?v:v/100)+'" placeholder="未計測"></label>'}).join('')+'<p class="note">'+workMeasurements(r.data).map(esc).join('<br>')+'</p></details>'}
function bindWorkMeasures(){const r=workRecord(),u=$('workMoveUnit');if(!r||!u)return;u.onchange=()=>{projectWorkMap().workMoveUnit=u.value;save();renderDiagram()};$('diagram').querySelectorAll('[data-work-measure]').forEach(el=>el.onchange=()=>{const w=el.dataset.workMeasure,store=(projectWorkMap().workMeasures??={})[r.id]??=(({}));if(el.value==='')delete store[w];else{const n=Number(el.value);if(!Number.isFinite(n)||n<0)return;store[w]=n*(w.startsWith('パン')||u.value==='cm'?1:100)}save();renderDiagram()})}
function workEditState(){const r=workRecord();if(!r)return null;const all=projectWorkMap().draftEdits??={};return (all[r.id]??={plan:{},side:{}})[workSideView?'side':'plan']}
function workEditMarkup(){if(!workRecord())return '';const e=workEditState();return '<div class="row"><button id="workEditToggle">下書き編集・計測</button></div><div id="workEditPanel" hidden><div class="row"><select id="workEditMode"><option value="S">S CAM</option><option value="E">E CAM</option><option value="via">経由点追加</option><option value="subject">被写体</option><option value="measure">2点計測</option></select><button id="workEditClear">下書き編集を解除</button></div><label>縮尺（cm / 図面1単位）<input id="workScale" type="number" min="0.000001" step="any" value="'+(e.scale||'')+'" placeholder="未設定"></label><div class="row"><select id="workDistanceUnit"><option value="cm">cm</option><option value="ft" '+(e.distanceUnit==='ft'?'selected':'')+'>ft</option></select><button id="workCalibrate">2点で縮尺設定</button></div><p class="note">編集モードで図面をタップ。縮尺未設定では実距離を算出しません。</p><div id="workEditResult"></div></div>'}
function workEditOverlay(e){if(!e)return '';let out='';const pts=[e.S,...(e.via||[]),e.E].filter(Boolean);const path=pts.map(p=>p.join(',')).join(' ');const unit=projectWorkMap().workMoveUnit==='m'?'m':'cm';const fmt=n=>String(+((unit==='m'?n/100:n).toFixed(3)))+unit;const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);const text=(p,t)=>'<text x="'+(p[0]+8)+'" y="'+(p[1]-8)+'" font-size="10" fill="#17343e">'+esc(t)+'</text>';if(pts.length>1)out+='<polyline points="'+path+'" fill="none" stroke="#37898b" stroke-width="2"/>';for(const [tag,p] of [['S',e.S],['E',e.E],['被写体',e.subject],...(e.via||[]).map((p,i)=>[String(i+1),p])])if(p)out+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="5" fill="#37898b"/>'+text(p,tag);if(e.measure?.length===2){const [a,b]=e.measure;out+='<path d="M'+a.join(' ')+'L'+b.join(' ')+'" stroke="#d64b40" stroke-dasharray="4 3"/>'+text([(a[0]+b[0])/2,(a[1]+b[1])/2],e.scale?fmt(dist(a,b)*e.scale):'縮尺未設定')}return '<g id="workEditOverlay" pointer-events="none">'+out+'</g>'}
function bindWorkEdit(){const toggle=$('workEditToggle');if(!toggle)return;const panel=$('workEditPanel'),e=workEditState(),svg=$('workSideCanvas')||$('map');if(!svg)return;let active=false,cal=false;const result=$('workEditResult'),mode=$('workEditMode');function refresh(){svg.querySelector('#workEditOverlay')?.remove();svg.insertAdjacentHTML('beforeend',workEditOverlay(e));const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);const pts=[e.S,...(e.via||[]),e.E].filter(Boolean);const fmt=n=>projectWorkMap().workMoveUnit==='m'?(n/100).toFixed(2)+'m':n.toFixed(1)+'cm';const subject=n=>{if(e.distanceUnit!=='ft')return n.toFixed(1)+'cm';const inches=Math.round(n/2.54);return Math.floor(inches/12)+"'"+inches%12+'"'};const lines=[];if(e.scale){if(pts.length>1)lines.push('経路長 '+fmt(pts.slice(1).reduce((n,p,i)=>n+dist(pts[i],p),0)*e.scale));for(const k of ['S','E'])if(e[k]&&e.subject)lines.push(k+' 距離 '+subject(dist(e[k],e.subject)*e.scale));if(e.measure?.length===2)lines.push('2点間 '+fmt(dist(...e.measure)*e.scale))}result.textContent=lines.join(' / ')||'縮尺と計測点を設定してください。'}
 toggle.onclick=()=>{active=!active;panel.hidden=!active;toggle.classList.toggle('primary',active);refresh()};$('workScale').onchange=ev=>{const n=Number(ev.target.value);if(n>0)e.scale=n;else delete e.scale;save();refresh()};$('workDistanceUnit').onchange=ev=>{e.distanceUnit=ev.target.value;save();refresh()};$('workCalibrate').onclick=()=>{cal=true;mode.value='measure';e.measure=[];refresh()};$('workEditClear').onclick=()=>{if(!confirm('この図面の下書き編集と計測を解除しますか？'))return;for(const k of Object.keys(e))delete e[k];save();renderDiagram()};let start=null;svg.addEventListener('pointerdown',ev=>{if(!active)return;ev.stopImmediatePropagation();ev.preventDefault();start=[ev.clientX,ev.clientY];svg.setPointerCapture(ev.pointerId)},true);svg.addEventListener('pointermove',ev=>{if(active)ev.stopImmediatePropagation()},true);svg.addEventListener('pointerup',async ev=>{if(!active)return;ev.stopImmediatePropagation();if(!start||Math.hypot(ev.clientX-start[0],ev.clientY-start[1])>12){start=null;return}start=null;const p=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(svg.getScreenCTM().inverse()),a=[p.x,p.y],k=mode.value;if(k==='via')(e.via??=[]).push(a);else if(k==='measure'){if(e.measure?.length===2)e.measure=[];(e.measure??=[]).push(a);if(cal&&e.measure.length===2){cal=false;const raw=await nativeTextPrompt('2点間の実測距離（cm）','');const n=Number(raw),len=Math.hypot(e.measure[0][0]-e.measure[1][0],e.measure[0][1]-e.measure[1][1]);if(n>0&&len>0){e.scale=n/len;$('workScale').value=e.scale}}}else e[k]=a;save();refresh()},true);refresh()}
function workDraftEnabled(){return false}
function workViewControls(){return '<div class="row"><button id="workOverview">全体図</button><button id="workPlan" class="'+(!workSideView?'primary':'')+'">平面図</button><button id="workSide" class="'+(workSideView?'primary':'')+'">側面図</button></div><select id="workRecord" class="d-input" aria-label="カメラワークのカット"><option value="">カットを選択</option>'+state.records.filter(r=>!r.marked).map(r=>'<option value="'+esc(r.id)+'" '+(r.id===workRecordId?'selected':'')+'>Cut '+esc(r.data['Cut#'])+(r.data.Take?' / T'+esc(r.data.Take):'')+'</option>').join('')+'</select>'}

const compactMapToolbarStyle=document.createElement('style');compactMapToolbarStyle.textContent="\n/* One row at every viewport size: no flex wrapping, no inherited intrinsic widths. */\n#diagram .diagram-map-tools.map-tools-compact{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,3fr) minmax(0,2.1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,2.8fr) minmax(0,1fr) minmax(0,3.3fr) minmax(0,1fr);grid-template-rows:32px;align-items:stretch;justify-content:stretch;gap:2px;padding:3px;min-width:0;max-width:100%;width:100%;box-sizing:border-box;overflow:visible;flex:none;container-type:normal}\n#diagram .diagram-map-tools.map-tools-compact:has(#sunToggle){grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,3fr) minmax(0,2.1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,2.8fr) minmax(0,1fr) minmax(0,1fr) minmax(0,3.3fr) minmax(0,1fr)}\n#diagram .diagram-map-tools.map-tools-compact>*{min-width:0!important;max-width:100%;width:100%;margin:0;box-sizing:border-box}\n#diagram .diagram-map-tools.map-tools-compact .map-view-switch{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:stretch;gap:0;background:#edf3f3;border-radius:6px}\n#diagram .diagram-map-tools.map-tools-compact button{display:grid!important;place-items:center;position:relative;box-sizing:border-box;width:100%!important;min-width:0!important;max-width:100%;height:32px!important;min-height:32px!important;max-height:32px;padding:0!important;margin:0!important;font-size:15px;line-height:1;white-space:nowrap;border-radius:6px;overflow:hidden}\n#diagram .diagram-map-tools.map-tools-compact button svg{display:block;width:17px;height:17px;max-width:100%;max-height:100%;flex:none;pointer-events:none;margin:0}\n#diagram .diagram-map-tools.map-tools-compact .map-full{display:none!important}\n#diagram .diagram-map-tools.map-tools-compact .map-icon{display:grid!important;place-items:center;min-width:0;width:100%;height:100%;margin:0;padding:0;pointer-events:none}\n#diagram .diagram-map-tools.map-tools-compact select{display:block;box-sizing:border-box;appearance:none;-webkit-appearance:none;background:#f3f7f7;border:1px solid #d5e2e3;border-radius:6px;min-width:0!important;max-width:100%!important;width:100%!important;height:32px!important;min-height:32px!important;max-height:32px;font-size:11px;padding:0 2px!important;margin:0;white-space:nowrap;text-overflow:ellipsis;text-align:center}\n#diagram .diagram-map-tools.map-tools-compact #diagramRuler{background:#edf3f3;color:#36535b}\n#diagram .diagram-map-tools.map-tools-compact #diagramRuler.primary{background:#dcefee;color:#216d72}\n#diagram .diagram-map-tools.map-tools-compact .diagram-zoom-group{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.8fr) minmax(0,1fr);align-items:center;gap:0;min-width:0;overflow:hidden}\n#diagram .diagram-map-tools.map-tools-compact #mapZoomLabel{display:block;min-width:0!important;width:100%;font-size:10px;white-space:nowrap;text-align:center;font-variant-numeric:tabular-nums;letter-spacing:-.3px}\n#diagram .diagram-map-tools.map-tools-compact #minusMap,#diagram .diagram-map-tools.map-tools-compact #plusMap{font-size:16px}\n@media(min-width:700px){#diagram .diagram-map-tools.map-tools-compact{grid-template-rows:36px;gap:4px}#diagram .diagram-map-tools.map-tools-compact button,#diagram .diagram-map-tools.map-tools-compact select{height:36px!important;min-height:36px!important;max-height:36px}#diagram .diagram-map-tools.map-tools-compact button svg{width:19px;height:19px}#diagram .diagram-map-tools.map-tools-compact select{font-size:12px}#diagram .diagram-map-tools.map-tools-compact #mapZoomLabel{font-size:12px}}\nhtml[data-noggy-landscape=\"1\"] #diagram:not([hidden]):has(.map-tools-compact){grid-template-rows:auto minmax(0,1fr)}\nhtml[data-noggy-landscape=\"1\"] #diagram:has(.map-tools-compact)>.diagram-work,html[data-noggy-landscape=\"1\"] #diagram:has(.map-tools-compact)>.diagram-bottom-dock{grid-row:2}\n#diagram:has(.map-tools-compact)>.diagram-tabbar[hidden]{display:none!important}\n\n/* Overview uses the same stage, one-line toolbar, inspector and bottom dock as plan/side. */\n#diagram .diagram-map-tools.map-tools-compact.overview-map-tools{grid-template-columns:minmax(0,3fr) minmax(0,1fr) minmax(0,3.3fr);justify-content:stretch}\n#diagram .diagram-map-tools.map-tools-compact.overview-map-tools .map-view-switch{max-width:none}\n#diagram .diagram-map-tools.map-tools-compact.overview-map-tools #ovZoom{display:block;min-width:0;width:100%;font-size:11px;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}\n#diagram .diagram-view .overview-stage{display:flex;align-items:center;justify-content:center;min-width:0;min-height:0}\n#diagram .overview-stage #independentOverview{display:block;width:100%;height:100%;min-height:0;max-height:100%;touch-action:none;background:white}\n#diagram .diagram-editbar.overview-editbar{grid-template-columns:repeat(3,minmax(0,1fr))}\n#diagram .overview-editbar #overviewPlace.primary{background:#37898b;color:white}\n#diagram .overview-editbar #overviewRemove{color:#a34c4b}\n#diagram .overview-editbar button:disabled{opacity:.38}\n#diagram .overview-work #overviewRecord{display:block;width:100%;min-width:0;max-width:100%;margin:0}\n#diagram .overview-work #ovOverflow:not([hidden]){display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}\n#diagram .overview-work #ovOverflow button{font-size:11px;padding:4px 6px;min-height:28px}\n@media(max-width:749px){#diagram .diagram-work.overview-work{grid-template-rows:minmax(0,1fr) minmax(0,112px)}#diagram .diagram-work.overview-work:has(.settings-collapsed){grid-template-rows:minmax(0,1fr) 36px}}\n@media(min-width:750px){#diagram .diagram-work.overview-work{grid-template-rows:minmax(0,1fr)}}\n";document.head.append(compactMapToolbarStyle);
function compactMapViews(){return '<div class="map-view-switch" role="group" aria-label="図面の切り替え">'+[['workOverview','全体図','<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>'],['workPlan','平面図','<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="9" y="10" width="6" height="7"/><path d="m9 10-3-5h12l-3 5"/>'],['workSide','側面図','<path d="M3 21h18M12 12v9M12 12 6 21m6-9 6 9"/><rect x="5" y="5" width="11" height="7" rx="1"/><path d="m16 7 5-2v7l-5-2"/>']].map(([id,name,paths])=>'<button type="button" id="'+id+'" class="'+((overview?id==='workOverview':id==='workPlan'&&!workSideView||id==='workSide'&&workSideView)?'primary':'')+'" aria-label="'+name+'" title="'+name+'"><span class="map-full">'+name+'</span><span class="map-icon">'+diagramUIIcon(paths)+'</span></button>').join('')+'</div>'}
function compactMapCutOptions(cuts,side){if(side)return '<option value="">未指定</option>'+state.records.filter(r=>!r.marked).map(r=>'<option value="'+esc(r.id)+'" '+(r.id===workRecordId?'selected':'')+'>Cut '+esc(r.data['Cut#'])+(r.data.Take?' / T'+esc(r.data.Take):'')+'</option>').join('');return '<option value="">全カット</option>'+cuts.map(c=>'<option value="'+esc(c)+'" '+(diagramCut===c?'selected':'')+'>'+esc(c)+' のみ</option>').join('')}
function compactMapScene(d,cuts){return '<select id="scene" aria-label="屋内・屋外" title="屋内・屋外"><option>屋内</option><option>屋外</option></select><button type="button" id="diagramRuler" class="'+(d.ruler!==false?'primary':'')+'" aria-pressed="'+(d.ruler!==false)+'" aria-label="定規" title="定規">'+diagramUIIcon('<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 7v4m4-4v6m4-6v4m4-4v6"/>')+'</button><button id="ghostCameras" class="'+(d.ghostCameras?'primary':'')+'" aria-pressed="'+!!d.ghostCameras+'" aria-label="透かし" title="他の図面のカメラ位置を透かし表示"><span class="map-full">透かし</span><span class="map-icon">'+diagramUIIcon('<rect x="3" y="3" width="13" height="13" rx="2"/><rect x="8" y="8" width="13" height="13" rx="2" stroke-dasharray="3 2"/>')+'</span></button><select id="diagramCut" aria-label="'+(workSideView?'側面図のカット・Take':'表示カット')+'" title="'+(workSideView?'側面図のカット・Take':'表示カット')+'">'+compactMapCutOptions(cuts,workSideView)+'</select>'+(d.scene==='屋外'?'<button id="sunToggle" aria-label="太陽設定" title="太陽設定">'+diagramUIIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>')+'</button>':'')}
function bindWorkViews(){
 const clearSelection=()=>{selectedStamp='';diagramDataMode=false;drawMode=false;diagramEraseMode=false;diagramRecordId='';};
 $('workOverview').onclick=()=>{clearSelection();overview=true;renderDiagram()};
 $('workPlan').onclick=()=>{if(!workSideView)return;clearSelection();const r=workRecord();diagramCut=r?String(r.data['Cut#']??''):'';workSideView=false;overview=false;renderDiagram()};
 $('workSide').onclick=()=>{if(workSideView)return;clearSelection();if(diagramCut){const matches=state.records.filter(r=>!r.marked&&String(r.data['Cut#']??'').trim()===diagramCut);if(!matches.some(r=>r.id===workRecordId))workRecordId=matches.length===1?matches[0].id:'';}workSideView=true;overview=false;renderDiagram()};
 const old=$('workRecord');if(old)old.onchange=e=>{workRecordId=e.target.value;renderDiagram()};
}
function workDraft(d){
 const works=selectedWorks(d),n=k=>String(d[k]??'').trim()!==''&&Number.isFinite(Number(d[k]))?Number(d[k]):null;
 const pair=k=>{const s=n(k),e=d[k+' mode']==='FIX'?null:n(k==='mm数'?'END mm数/Z値':'END '+k);return [s,e??s]};
 const [hS,hE]=pair('Lh cm'),[tS,tE]=pair('Tilt °'),[rS,rE]=pair('Roll °'),[kS,kE]=pair('Kh cm'),[mS,mE]=d['mm数/Z値']==='Z値'?[null,null]:pair('mm数');
 const move=works.some(w=>['トラックイン','トラックバック','右ドリー','左ドリー','追っかけ','引っ張り','並走','ドリーズーム'].includes(w));
 const change=move||works.some(w=>w!=='FIX')||[[hS,hE],[tS,tE],[rS,rE],[mS,mE],[kS,kE]].some(([s,e])=>s!==e);
 let dx=0,dy=0;if(works.includes('右ドリー'))dx+=100;if(works.includes('左ドリー'))dx-=100;if(works.includes('トラックイン'))dy-=100;if(works.includes('トラックバック'))dy+=100;if(move&&!dx&&!dy)dy=-100;
 return {works,hS,hE,tS,tE,rS,rE,kS,kE,mS,mE,move,change,dx,dy};
}
function workPlanDraftSVG(d){const q=workDraft(d);if(!q.works.length)return '';const edit=workEditState()||{},[sx,sy]=edit.S||[200-q.dx/2,200-q.dy/2],[ex,ey]=edit.E||[200+q.dx/2,200+q.dy/2];
 const cam=(x,y,tag,mm)=>'<g transform="translate('+x+' '+y+')"><g stroke="#37898b" opacity="'+(tag==='E'?.55:1)+'">'+planCameraLineSVG(tag==='E'?(q.tE??0):(q.tS??0))+'</g><text x="17" y="-8" font-size="10" fill="#17343e">'+tag+(mm===null?'':' '+mm+'mm')+'</text></g>';
 let out='<g data-work-draft="" pointer-events="none"><text x="200" y="65" text-anchor="middle" font-size="12" fill="#17343e">'+esc(q.works.join(' / '))+'</text><text x="200" y="80" text-anchor="middle" font-size="9" fill="#63757a">自動下書き・位置と移動幅は模式表示</text>';
 if(q.move){out+='<path d="M'+sx+' '+sy+'L'+ex+' '+ey+'" stroke="#37898b" stroke-width="2" stroke-dasharray="5 4"/>';const a=Math.atan2(ey-sy,ex-sx);out+='<path d="M'+(ex-10*Math.cos(a-.5))+' '+(ey-10*Math.sin(a-.5))+'L'+ex+' '+ey+'L'+(ex-10*Math.cos(a+.5))+' '+(ey-10*Math.sin(a+.5))+'" stroke="#37898b" fill="none"/>';out+=cam(sx,sy,'S',q.mS)+cam(ex,ey,'E',q.mE)}else{out+=cam(sx,sy,q.change?'S / E':'FIX',q.mS);if(q.mE!==q.mS&&q.mE!==null)out+='<text x="217" y="207" font-size="10">E '+q.mE+'mm</text>'}
 if(q.works.includes('パンライト')||q.works.includes('パンレフト'))out+='<path d="M170 175 Q200 145 230 175" stroke="#37898b" stroke-dasharray="4 3" fill="none"/>';
 return out+'</g>';
}
function renderWorkSide(){
 const host=$('diagram'),r=workRecord(),d=r?.data||{},key=r?.id;
 host.onpointerdown=null;host.innerHTML=''+workViewControls()+'<svg id="workSideCanvas" viewBox="0 0 400 300" style="display:block;width:100%;height:clamp(130px,30dvh,320px);flex:none;min-height:130px;max-height:none;background:white;touch-action:none;position:sticky;top:0;z-index:2" data-ink-surface=""></svg><div class="row"><button id="sidePen">ペン</button><button id="sideUndo">元に戻す</button><button id="sidePNG">画像</button><button id="sidePDF">PDF</button></div><p class="note" id="sideNote"></p>';bindWorkViews();
 const svg=$('workSideCanvas');host.style.setProperty('--side-compact','1');const controls=$('workRecord');controls.style.cssText='flex:none;height:34px;min-height:34px;padding:3px 8px;line-height:24px';const extras=document.createElement('details');extras.style.cssText='flex:none;font-size:12px';extras.innerHTML='<summary>保存</summary>';const measure=controls.nextElementSibling;if(measure&&measure.tagName==='DETAILS')extras.append(measure);const edit=$('workEditToggle');if(edit){extras.append(edit.parentElement);const ep=$('workEditPanel');if(ep)extras.append(ep)}const toolbar=$('sidePen').parentElement;extras.append(toolbar);$('sideNote').before(extras);const num=k=>String(d[k]??'').trim()!==''&&Number.isFinite(Number(d[k]))?Number(d[k]):null;
 const q=workDraft(d),craneMode=q.works.some(w=>w==='クレーンアップ'||w==='クレーンダウン');const settings=key?((projectWorkMap().craneSettings??={})[key]??={}):{};let hS=q.hS,hE=q.change?q.hE:null,tS=q.tS,tE=q.tE,khS=q.kS,khE=q.kE;const visual=key?((projectWorkMap().craneVisual??={})[key]??={}):{};if(craneMode&&key){const panel=document.createElement('div');panel.className='card';panel.style.cssText='flex:none;padding:6px;margin:2px 0;border:1px solid #b7ced0;border-radius:8px;font-size:12px';const field=(k,min,max,step,def)=>'<input aria-label="'+k+'" style="width:100%;min-width:0" type="range" min="'+min+'" max="'+max+'" step="'+step+'" data-visual="'+k+'" value="'+(visual[k]??def)+'">';panel.innerHTML='<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;align-items:center"><strong>図面調整</strong><strong>S</strong><strong>E</strong><span>カメラ回転</span>'+field('rotS',-90,90,1,0)+field('rotE',-90,90,1,0)+'<span>アーム上下</span>'+field('angS',-90,90,1,0)+field('angE',-90,90,1,0)+'<span>アーム伸縮</span>'+field('lenS',30,160,1,100)+field('lenE',30,160,1,100)+'</div><button id="craneVisualReset">図面調整をリセット</button><p class="note">図面の見た目のみ変更。撮影データ・実測値は変更しません。</p>';svg.after(panel);panel.querySelectorAll('input').forEach(el=>{el.oninput=()=>{visual[el.dataset.visual]=Number(el.value);draw()};el.onchange=()=>save()});$('craneVisualReset').onclick=()=>{Object.keys(visual).forEach(k=>delete visual[k]);save();renderWorkSide()}}
 const store=projectWorkMap().workSideInk??={};const ink=key?(store[key]??=[]):[];let pen=false,stroke=null;
 function draw(){const crane=q.works.some(w=>w==='クレーンアップ'||w==='クレーンダウン'),track=q.works.some(w=>w==='トラックイン'||w==='トラックバック'),back=q.works.includes('トラックバック'),tilt=q.works.some(w=>w.startsWith('チルト'));const floor=260,scale=Math.min(170/Math.max(100,hS??0,hE??0,khS??0,khE??0,undefined??0),250/Math.max(1,undefined??0,undefined??0));let out='<defs><marker id="sideArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7Z" fill="#37898b"/></marker></defs><path d="M15 260H385" stroke="#82969b"/><text x="200" y="19" text-anchor="middle" font-size="13" font-weight="bold" fill="#17343e">'+esc(q.works.map(w=>crane&&hS!==null&&hE!==null&&w.startsWith('クレーン')?(hE>hS?'クレーンアップ':hE<hS?'クレーンダウン':w):w).join(' / '))+'</text>';
 let ys=floor-(hS??0)*scale,ye=floor-(hE??hS??0)*scale;let xs=track?(back?265:105):200,xe=track?(back?105:265):200;
 if(crane&&hS!==null&&hE!==null){const px=65,py=undefined===undefined?210:floor-undefined*scale,R=Math.max(185,Math.abs(ys-py)+12,Math.abs(ye-py)+12),rs=undefined===undefined?R:undefined*scale,re=undefined===undefined?R:undefined*scale;const valid=rs>=Math.abs(ys-py)&&re>=Math.abs(ye-py);if(!valid){out+='<text x="200" y="75" text-anchor="middle" font-size="11" fill="#d64b40">アーム長と高さの組み合わせを確認</text>'}xs=px+Math.sqrt(Math.max(0,rs*rs-(ys-py)**2));xe=px+Math.sqrt(Math.max(0,re*re-(ye-py)**2));const adjust=(x,y,tag)=>{const angle=Math.atan2(y-py,x-px)-(visual['ang'+tag]??0)*Math.PI/180,rad=Math.hypot(x-px,y-py)*(visual['len'+tag]??100)/100;return [px+rad*Math.cos(angle),py+rad*Math.sin(angle)]};[xs,ys]=adjust(xs,ys,'S');[xe,ye]=adjust(xe,ye,'E');out+='<rect x="38" y="244" width="54" height="16" rx="3" fill="#82969b"/><path d="M65 244V'+py+'" stroke="#82969b" stroke-width="9"/><path d="M'+px+' '+py+'L'+xs+' '+ys+'" stroke="#647b86" stroke-width="7" stroke-linecap="round"/><path d="M'+px+' '+py+'L'+xe+' '+ye+'" stroke="#a9b9be" stroke-width="7" stroke-linecap="round"/><circle cx="65" cy="'+py+'" r="7" fill="#647b86"/>';const as=Math.atan2(ys-py,xs-px),ae=Math.atan2(ye-py,xe-px);const points=Array.from({length:25},(_,i)=>{const f=.22+.56*i/24,ang=as+(ae-as)*f,rad=Math.hypot(xs-px,ys-py)+(Math.hypot(xe-px,ye-py)-Math.hypot(xs-px,ys-py))*f;return (px+rad*Math.cos(ang))+','+(py+rad*Math.sin(ang))}).join(' ');if(valid&&Math.hypot(xs-xe,ys-ye)>45)out+='<polyline points="'+points+'" fill="none" stroke="#37898b" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#sideArrow)"/>';}
 else if(track&&hS!==null&&hE!==null){out+='<path d="M'+(xs+(xe-xs)*.25)+' '+(ys+(ye-ys)*.25)+'L'+(xs+(xe-xs)*.75)+' '+(ys+(ye-ys)*.75)+'" stroke="#37898b" stroke-width="2" marker-end="url(#sideArrow)"/><path d="M70 255H300" stroke="#647b86" stroke-width="3"/>'}
 function camera(x,y,h,t,k,tag,ghost){if(h===null)return '';const angle=(t??0)+(visual['rot'+tag]??0);const color=ghost?'#9bc4c5':'#37898b';let a='<g transform="translate('+x+' '+y+') rotate('+(-angle)+')"><rect x="-14" y="-8" width="25" height="16" rx="3" fill="'+color+'"/><path d="M11 -4L20 -8V8L11 4Z" fill="'+color+'"/>';a+='</g>';return a}
 if(!crane&&!track&&hS!==null){const ky=khS===null?ys+10:floor-khS*scale;out+='<path d="M200 '+ky+'L175 260 M200 '+ky+'L225 260 M200 '+ky+'V260" stroke="#82969b" stroke-width="2"/>'}
 out+=camera(xs,ys,hS,tS,khS,'S',false);if(hE!==null)out+=camera(xe,ye,hE,tE,khE,'E',true);
 const occupied=[],segments=[];const seg=(x,y,u,v)=>segments.push([x,y,u,v]);if(crane){seg(65,210,xs,ys);seg(65,210,xe,ye);const a=Math.atan2(ys-210,xs-65),b=Math.atan2(ye-210,xe-65);let prev;for(let i=0;i<=48;i++){const f=.22+.56*i/48,ang=a+(b-a)*f,rad=Math.hypot(xs-65,ys-210)*(1-f)+Math.hypot(xe-65,ye-210)*f,p=[65+rad*Math.cos(ang),210+rad*Math.sin(ang)];if(prev)seg(...prev,...p);prev=p}}if(track)seg(xs+(xe-xs)*.25,ys+(ye-ys)*.25,xs+(xe-xs)*.75,ys+(ye-ys)*.75);seg(15,260,385,260);
 const reserve=(x,y,t,tag)=>{occupied.push([x-20,y-15,40,30]);};if(hS!==null)reserve(xs,ys,tS,'S');if(hE!==null)reserve(xe,ye,tE,'E');occupied.push([0,0,400,25]);
 const intersects=(r,p)=>{const [x,y,w,h]=r,[a,b,c,d]=p;let lo=0,hi=1;for(const [v,delta,min,max] of [[a,c-a,x-5,x+w+5],[b,d-b,y-5,y+h+5]]){if(Math.abs(delta)<1e-8){if(v<min||v>max)return false}else{const u=(min-v)/delta,z=(max-v)/delta;lo=Math.max(lo,Math.min(u,z));hi=Math.min(hi,Math.max(u,z));if(lo>hi)return false}}return true};
 const measureText=document.createElement('canvas').getContext('2d');const label=(tag,x,y,h,t,k)=>{if(h===null)return '';const lines=[(tag?tag+' ':'')+'Lh '+h+'cm',...(t===null?[]:['Tilt '+(t>0?'+':'')+t+'°']),...(k===null?[]:['Kh '+k+'cm'])],w=Math.ceil(Math.max(...lines.map((v,i)=>{measureText.font=(i===0?'bold ':'')+'10px sans-serif';return measureText.measureText(v).width})))+8,ht=lines.length*12+4;const candidates=[];for(let yy=28;yy<=292-ht;yy+=4)for(let xx=6;xx<=394-w;xx+=4){const r=[xx,yy,w,ht];if(occupied.some(o=>xx<o[0]+o[2]+4&&xx+w+4>o[0]&&yy<o[1]+o[3]+4&&yy+ht+4>o[1])||segments.some(p=>intersects(r,p)))continue;const ex=Math.max(xx,Math.min(xx+w,x)),ey=Math.max(yy,Math.min(yy+ht,y));candidates.push({r,ex,ey,score:Math.hypot(ex-x,ey-y)+Math.abs(xx+w/2-x)*.12})}candidates.sort((a,b)=>a.score-b.score);let best=candidates[0];if(!best){const yy=tag==='E'?330:300;best={r:[8,yy,w,ht],ex:120,ey:yy+ht/2};svg.setAttribute('viewBox','0 0 400 390')}const [lx,ly]=best.r;occupied.push(best.r);const dist=Math.hypot(best.ex-x,best.ey-y),startX=x+(best.ex-x)*Math.min(1,18/Math.max(1,dist)),startY=y+(best.ey-y)*Math.min(1,18/Math.max(1,dist));const leader=dist>32?[startX,startY,best.ex,best.ey]:null;const safe=leader&&!segments.some(p=>intersects([Math.min(leader[0],leader[2]),Math.min(leader[1],leader[3]),Math.abs(leader[2]-leader[0]),Math.abs(leader[3]-leader[1])],p));if(safe)seg(...leader);return (safe?'<path d="M'+startX+' '+startY+'L'+best.ex+' '+best.ey+'" stroke="#82969b" stroke-width=".7"/>':'')+lines.map((v,i)=>'<text x="'+(lx+4)+'" y="'+(ly+12+i*12)+'" font-size="10" fill="#17343e" font-weight="'+(i===0?'bold':'normal')+'">'+esc(v)+'</text>').join('')};svg.setAttribute('viewBox','0 0 400 300');out+=label(hE===null?'':'S',xs,ys,hS,tS,khS);if(hE!==null)out+=label('E',xe,ye,hE,tE,khE);
 for(const p of [...ink,...(stroke?[stroke]:[])])out+='<polyline points="'+p.map(q=>q.join(',')).join(' ')+'" fill="none" stroke="#17343e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';svg.innerHTML=out+workEditOverlay(workEditState())}
 $('sideNote').textContent=!r?'カットを選択してください。':hS===null?'Lh未入力。高さは描画していません。':'模式図です。図面調整は実測値に影響しません。';
 $('sidePNG').onclick=()=>exportWorkMap(svg,'png',exportCutTake(d)+'_'+exportTimestamp()+'_側面図');$('sidePDF').onclick=()=>exportWorkMap(svg,'pdf',exportCutTake(d)+'_'+exportTimestamp()+'_側面図');$('sidePen').disabled=!key;$('sideUndo').disabled=!key;$('sidePen').onclick=()=>{pen=!pen;$('sidePen').classList.toggle('primary',pen)};$('sideUndo').onclick=()=>{ink.pop();save();draw()};const pt=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());return [p.x,p.y]};svg.onpointerdown=e=>{if(!pen||stroke)return;svg.setPointerCapture(e.pointerId);stroke=[pt(e)]};svg.onpointermove=e=>{if(stroke){stroke.push(pt(e));draw()}};svg.onpointerup=()=>{if(stroke){ink.push(stroke);stroke=null;save();draw()}};svg.onpointercancel=()=>{stroke=null;draw()};draw()
}
function sideDiagramEditor(recordId){const w=projectWorkMap(),key=recordId||'_blank',all=w.sideEditors??={};if(!all[key]){const stamps=(w.workSideInk?.[key]||[]).filter(p=>p.length).map(p=>{const x=p[0][0],y=p[0][1];return {...dflt,id:uid(),n:'フリーハンド',cat:'作図',size:100,x,y,points:p.map(v=>[v[0]-x,v[1]-y]),color:'#17343e',thick:2}});all[key]={stamps,undo:[],redo:[],diagram:{grid:false,scene:'屋内',zoom:100,angle:0,panX:200,panY:200,ruler:false}}}return all[key]}
function activeDiagramEditor(){return listMapRenderEditor||(!workSideView||overview?state:sideDiagramEditor(workRecordId))}
function matchingCameraStamp(i,fromSide){
 if(!i||isCustomStamp(i))return null;
 const source=fromSide?'側面機材':'撮影部',cat=fromSide?'撮影部':'側面機材';
 if(i.cat!==source||!cats[source].includes(i.n))return null;
 const name=fromSide?(i.n==='ジブ（クレーン）'?'ジブ':i.n):(i.n==='ジブ'?'ジブ（クレーン）':i.n);
 return cats[cat].includes(name)?{name,cat,side:!fromSide}:null;
}
function planAdditionSideRecord(cut=diagramCut,selectedId=workRecordId){
 const records=state.records.filter(r=>!r.marked),wanted=String(cut||'').trim();
 if(!wanted)return records.some(r=>r.id===selectedId)?selectedId:'';
 const matches=records.filter(r=>String(r.data?.['Cut#']??'').trim()===wanted);
 return matches.some(r=>r.id===selectedId)?selectedId:matches.length===1?matches[0].id:'';
}
function cameraPairEditors(side){
 ensureDiagramTabs();
 return side?Object.entries(projectWorkMap().sideEditors||{}).map(([key,editor])=>({key,editor})): [{key:state.diagramTabId,editor:state},...state.diagramArchive.map(editor=>({key:editor.id,editor}))];
}
function cameraPairRegistry(){return projectWorkMap().cameraPairs??={}}
function cameraPairRef(editor,stamp,side){const entry=cameraPairEditors(side).find(v=>v.editor===editor);return entry?{key:entry.key,id:stamp.id}:null}
function cameraPairEditor(ref,side){return ref?cameraPairEditors(side).find(v=>v.key===ref.key)?.editor:null}
function findCameraPair(stamp,side){return Object.values(cameraPairRegistry()).find(p=>p[side?'side':'plan']?.id===stamp.id)||null}
function registerCameraPair(source,sourceEditor,other,otherEditor,side){
 const ref=cameraPairRef(sourceEditor,source,side),opposite=cameraPairRef(otherEditor,other,!side);
 if(!ref||!opposite)return null;
 const p=side?{side:ref,plan:opposite}:{plan:ref,side:opposite};
 cameraPairRegistry()[uid()]=p;return p;
}
function resolveCameraPair(stamp,editor,side){
 const known=findCameraPair(stamp,side);if(known)return known;
 const match=matchingCameraStamp(stamp,side);if(!match)return null;
 // Legacy stamps have no pairing IDs. Link only when there is exactly one unpaired candidate on each side.
 const candidates=cameraPairEditors(!side).flatMap(({editor})=>editor.stamps.filter(i=>i.n===match.name&&i.cat===match.cat&&!isCustomStamp(i)&&!findCameraPair(i,!side)).map(i=>({editor,stamp:i})));
 const sources=cameraPairEditors(side).flatMap(({editor})=>editor.stamps.filter(i=>i.n===stamp.n&&i.cat===stamp.cat&&!isCustomStamp(i)&&!findCameraPair(i,side)));
 return candidates.length===1&&sources.length===1?registerCameraPair(stamp,editor,candidates[0].stamp,candidates[0].editor,side):null;
}
function cameraPairWrite(editor,next){editor.undo??=[];editor.undo.push(clone(editor.stamps));if(editor.undo.length>100)editor.undo.shift();editor.redo=[];editor.stamps=next}
function syncCameraPairChanges(editor,before,next,side){
 const prev=new Set(before.map(i=>i.id)),after=new Set(next.map(i=>i.id)),mine=side?'side':'plan',theirs=side?'plan':'side',pending=new Map();
 const list=dest=>pending.get(dest)||dest.stamps;
 for(const stamp of before){if(after.has(stamp.id))continue;const pair=findCameraPair(stamp,side);if(!pair)continue;
  pair[mine].snapshot=clone(stamp);const dest=cameraPairEditor(pair[theirs],!side);if(!dest)continue;
  const other=list(dest).find(i=>i.id===pair[theirs].id);if(other){pair[theirs].snapshot=clone(other);pending.set(dest,list(dest).filter(i=>i.id!==other.id))}
 }
 for(const stamp of next){if(prev.has(stamp.id))continue;const pair=findCameraPair(stamp,side);if(!pair)continue;
  const ref=pair[theirs],dest=cameraPairEditor(ref,!side);if(dest&&ref.snapshot&&!list(dest).some(i=>i.id===ref.id)){pending.set(dest,[...list(dest),clone(ref.snapshot)]);(dest.diagram.layerVisibility??={}).camera=true}
 }
 for(const [dest,stamps] of pending)cameraPairWrite(dest,stamps);
}
function addMatchingCameraStamp(source,fromSide=workSideView,sourceEditor=activeDiagramEditor(),copyOf=null){
 if(overview)return null;
 const match=matchingCameraStamp(source,fromSide);if(!match)return null;
 const pair=copyOf?resolveCameraPair(copyOf,sourceEditor,fromSide):null,ref=pair?.[fromSide?'plan':'side'];
 const pairedEditor=cameraPairEditor(ref,!fromSide),recordId=fromSide?null:planAdditionSideRecord(),destination=pairedEditor||(fromSide?state:sideDiagramEditor(recordId));
 const original=ref&&(destination.stamps.find(i=>i.id===ref.id)||ref.snapshot);
 // A duplicate uses its own view's settings, never the source view's coordinates.
 const stamp=original?{...clone(original),id:uid(),x:original.x+10,y:original.y+10,no:'',locked:false}:applyStampDefault({...dflt,...planRailDefaults(match.name,match.cat),id:uid(),n:match.name,cat:match.cat,sideStamp:match.side,size:match.side?100:170},match.side);
 cameraPairWrite(destination,[...destination.stamps,stamp]);(destination.diagram.layerVisibility??={}).camera=true;
 registerCameraPair(source,sourceEditor,stamp,destination,fromSide);
 if(!fromSide&&!pairedEditor)workRecordId=recordId;
 return stamp;
}

let sideCraneSelected=false;
function sideDraftSVG(){const r=workRecord();if(!r)return '';const q=workDraft(r.data),visual=projectWorkMap().craneVisual?.[r.id]||{};let hS=q.hS,hE=q.change?q.hE:null,tS=q.tS,tE=q.tE,khS=q.kS,khE=q.kE;const crane=q.works.some(w=>w==='クレーンアップ'||w==='クレーンダウン'),track=q.works.some(w=>w==='トラックイン'||w==='トラックバック'),back=q.works.includes('トラックバック'),tilt=q.works.some(w=>w.startsWith('チルト'));const floor=260,scale=Math.min(170/Math.max(100,hS??0,hE??0,khS??0,khE??0,undefined??0),250/Math.max(1,undefined??0,undefined??0));let out='<defs><marker id="sideArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7Z" fill="#37898b"/></marker></defs><path d="M15 260H385" stroke="#82969b"/><text x="200" y="19" text-anchor="middle" font-size="13" font-weight="bold" fill="#17343e">'+esc(q.works.map(w=>crane&&hS!==null&&hE!==null&&w.startsWith('クレーン')?(hE>hS?'クレーンアップ':hE<hS?'クレーンダウン':w):w).join(' / '))+'</text>';
 let ys=floor-(hS??0)*scale,ye=floor-(hE??hS??0)*scale;let xs=track?(back?265:105):200,xe=track?(back?105:265):200;
 if(crane&&hS!==null&&hE!==null){const px=65,py=undefined===undefined?210:floor-undefined*scale,R=Math.max(185,Math.abs(ys-py)+12,Math.abs(ye-py)+12),rs=undefined===undefined?R:undefined*scale,re=undefined===undefined?R:undefined*scale;const valid=rs>=Math.abs(ys-py)&&re>=Math.abs(ye-py);if(!valid){out+='<text x="200" y="75" text-anchor="middle" font-size="11" fill="#d64b40">アーム長と高さの組み合わせを確認</text>'}xs=px+Math.sqrt(Math.max(0,rs*rs-(ys-py)**2));xe=px+Math.sqrt(Math.max(0,re*re-(ye-py)**2));const adjust=(x,y,tag)=>{const angle=Math.atan2(y-py,x-px)-(visual['ang'+tag]??0)*Math.PI/180,rad=Math.hypot(x-px,y-py)*(visual['len'+tag]??100)/100;return [px+rad*Math.cos(angle),py+rad*Math.sin(angle)]};[xs,ys]=adjust(xs,ys,'S');[xe,ye]=adjust(xe,ye,'E');out+='<rect x="38" y="244" width="54" height="16" rx="3" fill="#82969b"/><path d="M65 244V'+py+'" stroke="#82969b" stroke-width="9"/><path d="M'+px+' '+py+'L'+xs+' '+ys+'" stroke="#647b86" stroke-width="7" stroke-linecap="round"/><path d="M'+px+' '+py+'L'+xe+' '+ye+'" stroke="#a9b9be" stroke-width="7" stroke-linecap="round"/><circle cx="65" cy="'+py+'" r="7" fill="#647b86"/>';const as=Math.atan2(ys-py,xs-px),ae=Math.atan2(ye-py,xe-px);const points=Array.from({length:25},(_,i)=>{const f=.22+.56*i/24,ang=as+(ae-as)*f,rad=Math.hypot(xs-px,ys-py)+(Math.hypot(xe-px,ye-py)-Math.hypot(xs-px,ys-py))*f;return (px+rad*Math.cos(ang))+','+(py+rad*Math.sin(ang))}).join(' ');if(valid&&Math.hypot(xs-xe,ys-ye)>45)out+='<polyline points="'+points+'" fill="none" stroke="#37898b" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#sideArrow)"/>';}
 else if(track&&hS!==null&&hE!==null){out+='<path d="M'+(xs+(xe-xs)*.25)+' '+(ys+(ye-ys)*.25)+'L'+(xs+(xe-xs)*.75)+' '+(ys+(ye-ys)*.75)+'" stroke="#37898b" stroke-width="2" marker-end="url(#sideArrow)"/><path d="M70 255H300" stroke="#647b86" stroke-width="3"/>'}
 function camera(x,y,h,t,k,tag,ghost){if(h===null)return '';const angle=(t??0)+(visual['rot'+tag]??0);const color=ghost?'#9bc4c5':'#37898b';let a='<g transform="translate('+x+' '+y+') rotate('+(-angle)+')"><rect x="-14" y="-8" width="25" height="16" rx="3" fill="'+color+'"/><path d="M11 -4L20 -8V8L11 4Z" fill="'+color+'"/>';a+='</g>';return a}
 if(!crane&&!track&&hS!==null){const ky=khS===null?ys+10:floor-khS*scale;out+='<path d="M200 '+ky+'L175 260 M200 '+ky+'L225 260 M200 '+ky+'V260" stroke="#82969b" stroke-width="2"/>'}
 out+=camera(xs,ys,hS,tS,khS,'S',false);if(hE!==null)out+=camera(xe,ye,hE,tE,khE,'E',true);
 const occupied=[],segments=[];const seg=(x,y,u,v)=>segments.push([x,y,u,v]);if(crane){seg(65,210,xs,ys);seg(65,210,xe,ye);const a=Math.atan2(ys-210,xs-65),b=Math.atan2(ye-210,xe-65);let prev;for(let i=0;i<=48;i++){const f=.22+.56*i/48,ang=a+(b-a)*f,rad=Math.hypot(xs-65,ys-210)*(1-f)+Math.hypot(xe-65,ye-210)*f,p=[65+rad*Math.cos(ang),210+rad*Math.sin(ang)];if(prev)seg(...prev,...p);prev=p}}if(track)seg(xs+(xe-xs)*.25,ys+(ye-ys)*.25,xs+(xe-xs)*.75,ys+(ye-ys)*.75);seg(15,260,385,260);
 const reserve=(x,y,t,tag)=>{occupied.push([x-20,y-15,40,30]);};if(hS!==null)reserve(xs,ys,tS,'S');if(hE!==null)reserve(xe,ye,tE,'E');occupied.push([0,0,400,25]);
 const intersects=(r,p)=>{const [x,y,w,h]=r,[a,b,c,d]=p;let lo=0,hi=1;for(const [v,delta,min,max] of [[a,c-a,x-5,x+w+5],[b,d-b,y-5,y+h+5]]){if(Math.abs(delta)<1e-8){if(v<min||v>max)return false}else{const u=(min-v)/delta,z=(max-v)/delta;lo=Math.max(lo,Math.min(u,z));hi=Math.min(hi,Math.max(u,z));if(lo>hi)return false}}return true};
 const measureText=document.createElement('canvas').getContext('2d');const label=(tag,x,y,h,t,k)=>{if(h===null)return '';const lines=[(tag?tag+' ':'')+'Lh '+h+'cm',...(t===null?[]:['Tilt '+(t>0?'+':'')+t+'°']),...(k===null?[]:['Kh '+k+'cm'])],w=Math.ceil(Math.max(...lines.map((v,i)=>{measureText.font=(i===0?'bold ':'')+'10px sans-serif';return measureText.measureText(v).width})))+8,ht=lines.length*12+4;const candidates=[];for(let yy=28;yy<=292-ht;yy+=4)for(let xx=6;xx<=394-w;xx+=4){const r=[xx,yy,w,ht];if(occupied.some(o=>xx<o[0]+o[2]+4&&xx+w+4>o[0]&&yy<o[1]+o[3]+4&&yy+ht+4>o[1])||segments.some(p=>intersects(r,p)))continue;const ex=Math.max(xx,Math.min(xx+w,x)),ey=Math.max(yy,Math.min(yy+ht,y));candidates.push({r,ex,ey,score:Math.hypot(ex-x,ey-y)+Math.abs(xx+w/2-x)*.12})}candidates.sort((a,b)=>a.score-b.score);let best=candidates[0];if(!best){const yy=tag==='E'?330:300;best={r:[8,yy,w,ht],ex:120,ey:yy+ht/2};void 0}const [lx,ly]=best.r;occupied.push(best.r);const dist=Math.hypot(best.ex-x,best.ey-y),startX=x+(best.ex-x)*Math.min(1,18/Math.max(1,dist)),startY=y+(best.ey-y)*Math.min(1,18/Math.max(1,dist));const leader=dist>32?[startX,startY,best.ex,best.ey]:null;const safe=leader&&!segments.some(p=>intersects([Math.min(leader[0],leader[2]),Math.min(leader[1],leader[3]),Math.abs(leader[2]-leader[0]),Math.abs(leader[3]-leader[1])],p));if(safe)seg(...leader);return (safe?'<path d="M'+startX+' '+startY+'L'+best.ex+' '+best.ey+'" stroke="#82969b" stroke-width=".7"/>':'')+lines.map((v,i)=>'<text x="'+(lx+4)+'" y="'+(ly+12+i*12)+'" font-size="10" fill="#17343e" font-weight="'+(i===0?'bold':'normal')+'">'+esc(v)+'</text>').join('')};void 0;out+=label(hE===null?'':'S',xs,ys,hS,tS,khS);if(hE!==null)out+=label('E',xe,ye,hE,tE,khE);
return '<g data-side-draft="" pointer-events="visiblePainted">'+(visual.flipX?'<g transform="translate(400 0) scale(-1 1)">'+out.replace(/<text x="([^"]+)"([^>]*)>(.*?)<\/text>/g,(_,x,attrs,t)=>'<text x="'+x+'" transform="translate('+2*Number(x)+' 0) scale(-1 1)"'+attrs+'>'+t+'</text>')+'</g>':out)+'</g>'}
function bindSharedSidePanel(){const host=$('diagram'),key=workRecordId,q=workDraft(workRecord()?.data||{}),craneMode=q.works.some(w=>w==='クレーンアップ'||w==='クレーンダウン'),visual=key?((projectWorkMap().craneVisual??={})[key]??={}):{};const refresh=()=>{const layer=host.querySelector('[data-side-draft]');if(layer)layer.outerHTML=sideDraftSVG()};if(workDraftEnabled()&&craneMode&&key&&sideCraneSelected&&!selectedStamp&&!drawMode&&!diagramEraseMode&&!diagramDataMode){host.querySelector('#diagramSettingsFold span').textContent='クレーン（ジブ）の編集';const panel=document.createElement('div');panel.className='card';panel.style.cssText='flex:none;padding:6px;margin:2px 0;border:1px solid #b7ced0;border-radius:8px;font-size:12px';const field=(k,min,max,step,def)=>'<input aria-label="'+k+'" style="width:100%;min-width:0" type="range" min="'+min+'" max="'+max+'" step="'+step+'" data-visual="'+k+'" value="'+(visual[k]??def)+'">';panel.innerHTML='<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;align-items:center"><strong>図面調整</strong><strong>S</strong><strong>E</strong><span>カメラ回転</span>'+field('rotS',-90,90,1,0)+field('rotE',-90,90,1,0)+'<span>アーム上下</span>'+field('angS',-90,90,1,0)+field('angE',-90,90,1,0)+'<span>アーム伸縮</span>'+field('lenS',30,160,1,100)+field('lenE',30,160,1,100)+'</div><button id="craneFlip">左右反転</button><button id="craneVisualReset">図面調整をリセット</button><p class="note">図面の見た目のみ変更。撮影データ・実測値は変更しません。</p>';host.querySelector('.diagram-settings-scroll').prepend(panel);host.querySelector('.diagram-settings').classList.remove('idle-settings');host.querySelector('.diagram-settings').classList.add('has-settings');panel.querySelectorAll('input').forEach(el=>{el.oninput=()=>{visual[el.dataset.visual]=Number(el.value);refresh()};el.onchange=()=>save()});$('craneFlip').onclick=()=>{visual.flipX=!visual.flipX;save();refresh()};$('craneVisualReset').onclick=()=>{Object.keys(visual).forEach(k=>delete visual[k]);save();renderDiagram()}}}
// Preserve the inspector scroll across synchronous rerenders of the same editor context.
function captureDiagramInspectorScroll(host,key){const p=host.querySelector('.diagram-settings-scroll');return p&&p.dataset.scrollContext===key?{top:p.scrollTop,left:p.scrollLeft}:null}
function restoreDiagramInspectorScroll(host,key,previous){const p=host.querySelector('.diagram-settings-scroll');if(!p)return;p.dataset.scrollContext=key;if(previous){p.scrollTop=previous.top;p.scrollLeft=previous.left}}

function stampSliderResetValue(i,k){if(k==='curveLength')return stampDefaultReset(i,k,Math.round(50*Math.PI));return stampDefaultReset(i,k,['x','y'].includes(k)?dflt[k]:k==='size'&&planCameraSize(i)?170:k==='size'&&(i.n==='フリーハンド'||i.cat==='側面機材'&&!isCustomStamp(i))?100:/^(single|planRail)/.test(k)?planSingleReset(k):(planRailDefaults(i.n,i.cat)[k]??dflt[k]))}
function stampAllSliderResetPatch(i,host){const patch={};for(const b of host.querySelectorAll('[data-reset]')){const k=b.dataset.reset;patch[k]=stampSliderResetValue(i,k)}for(const b of host.querySelectorAll('[data-side-rig-reset]')){const k=b.dataset.sideRigReset;patch[k]=stampDefaultReset(i,k,+b.dataset.default)}return patch}
function stampInspectorActions(i){
 const saved=Object.hasOwn(readStampDefaults(),stampDefaultKey(i)),disabled=i.locked?' disabled':'',btn=(id,label,paths,attrs='',showText=false)=>'<button type="button" id="'+id+'" title="'+esc(id==='resetAllStampSliders'?'全スライダーをリセット':label)+'" aria-label="'+esc(id==='resetAllStampSliders'?'全スライダーをリセット':label)+'"'+attrs+'>'+diagramUIIcon(paths)+(showText?'<span>'+esc(label)+'</span>':'')+'</button>';
 return '<div class="diagram-inspector-actions compact-stamp-actions">'+btn('saveStampDefault','デフォルト保存','<path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/>',' data-saved="'+saved+'"'+disabled)+btn('lockStamp',i.locked?'ロック解除':'ロック','<rect x="5" y="10" width="14" height="11" rx="2"/>'+(i.locked?'<path d="M8 10V7a4 4 0 0 1 8 0v3"/>':'<path d="M8 10V7a4 4 0 0 1 7-2"/>'),' aria-pressed="'+!!i.locked+'"'+(i.locked?' class="primary"':''))+btn('flipStamp','左右反転','<path d="M12 3v18M3 17V7l6 5zM21 17V7l-6 5z"/>',disabled)+btn('resetAllStampSliders','リセット','<path d="M3 12a9 9 0 1 1 3 6.7M3 4v8h8"/>',disabled+' data-reset-all="true"',true)+btn('copyStamp','複製','<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',disabled)+btn('deleteStamp','削除','<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',disabled)+btn('finishStamp','完了','<path d="m5 12 4 4L19 6"/>','',true)+'</div>';
}

function stampInspectorMetadata(i){
 const hasName=i.n!=='テキストボックス',hasEnd=(i.cat==='側面機材'||isCameraStamp(i)||isPerson(i))&&!isCustomStamp(i),rail=stampInspectorRail(i),color=stampInspectorColor(i),fields=[],columns=[];
 const add=(html,width)=>{if(html){fields.push(html);columns.push(width)}};
 if(hasName)add('<label class="field">名称<input id="stampName" lang="ja" inputmode="text" data-noggy-japanese="1" value="'+esc(i.label??'')+'"></label>','minmax(43px,1.4fr)');
 add('<label class="field">バミリNo.<input id="stampNo" value="'+esc(i.no??'')+'" placeholder="1,2"></label>','minmax(48px,1fr)');
 if(hasEnd)add('<label class="field">Eの設定<select id="stampEndSelect" aria-label="Eの設定"><option value="yes" '+(stampHasEnd(i)?'selected':'')+'>あり</option><option value="no" '+(!stampHasEnd(i)?'selected':'')+'>なし</option></select></label>','minmax(46px,1fr)');
 add(rail,'minmax(48px,1.15fr)');add(color,'56px');
 return '<div class="stamp-meta-row stamp-meta-compact" style="grid-template-columns:'+columns.join(' ')+'">'+fields.join('')+'</div><small id="stampDefaultStatus" class="stamp-default-announcement" role="status"></small>';
}
function stampInspectorRail(i){
 const side=i.cat==='側面機材'&&!isCustomStamp(i)&&!['直線レール','円形レール','曲線レール','スライダー'].includes(i.n),plan=isPlanSingleCamera(i);
 if(!side&&!plan)return '';
 const selected=side?sideRigRail(i):planRail(i),options=['なし','直線レール','円形レール','曲線レール'];
 return '<label class="field stamp-rail-field">レール<select aria-label="レール" id="'+(side?'stampRigRail':'planRailSelect')+'">'+options.map(v=>'<option value="'+v+'" '+(selected===v?'selected':'')+'>'+v.replace('レール','')+'</option>').join('')+'</select></label>';
}
function stampInspectorColor(i){
 if(i.n==='テキストボックス')return '';
 const title=isLightingStamp(i)?(lightingKind(i)==='panel'?'表裏面カラー':'発光面カラー'):'色';
 return '<div class="stamp-meta-color"><label for="stampColor" title="'+title+'">色</label><div class="stamp-meta-color-controls"><input id="stampColor" type="color" aria-label="'+title+'" title="'+title+'" value="'+stampColor(i)+'"><button type="button" id="resetStampColor" title="色をリセット" aria-label="色をリセット">↺</button></div></div>';
}
let diagramCalloutWatch=null;
function stopDiagramCallouts(){diagramCalloutWatch?.disconnect();diagramCalloutWatch=null}
function diagramCameraStamp(i){return !!i&&(i.cat==='側面機材'||i.cat==='撮影部'||isCameraStamp(i))}
function diagramSafeCallout(bounds,sources,obstacles,w,h){
 const expand=(b,n)=>({x:b.x-n,y:b.y-n,w:b.w+2*n,h:b.h+2*n}),all=[...obstacles,...sources].map(b=>expand(b,4)),overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const hit=(a,b,r)=>{let lo=0,hi=1;for(const [p,d,min,max] of [[a.x,b.x-a.x,r.x+.01,r.x+r.w-.01],[a.y,b.y-a.y,r.y+.01,r.y+r.h-.01]]){if(Math.abs(d)<1e-8){if(p<=min||p>=max)return false;continue}const t=(min-p)/d,u=(max-p)/d;lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(lo>=hi)return false}return hi>lo};
 const x0=bounds.x+5,y0=bounds.y+5,x1=bounds.x+bounds.w-w-5,y1=bounds.y+bounds.h-h-5;if(x1<x0||y1<y0||!sources.length)return null;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),xs=new Set([x0,x1]),ys=new Set([y0,y1]);
 const stride=Math.max(12,Math.ceil(Math.sqrt(Math.max(1,(x1-x0)*(y1-y0))/800)));for(let x=x0;x<=x1;x+=stride)xs.add(x);for(let y=y0;y<=y1;y+=stride)ys.add(y);
 for(const o of sources){xs.add(clamp(o.x-w-8,x0,x1));xs.add(clamp(o.x+o.w+8,x0,x1));ys.add(clamp(o.y-h-8,y0,y1));ys.add(clamp(o.y+o.h+8,y0,y1))}
 const candidates=[];for(const x of xs)for(const y of ys){const box={x,y,w,h};if(all.some(o=>overlap(box,o)))continue;const score=Math.min(...sources.map(o=>Math.hypot(clamp(o.x+o.w/2,x,x+w)-o.x-o.w/2,clamp(o.y+o.h/2,y,y+h)-o.y-o.h/2)));candidates.push({box,score})}
 candidates.sort((a,b)=>a.score-b.score);
 const blocks=sources.map((_,j)=>obstacles.concat(sources.filter((_,k)=>k!==j)).map(b=>expand(b,2)));
 for(const {box} of candidates.slice(0,100)){const routes=[];for(let j=0;j<sources.length;j++){const r=sources[j];for(const p of [{x:r.x,y:r.y+r.h/2},{x:r.x+r.w,y:r.y+r.h/2},{x:r.x+r.w/2,y:r.y},{x:r.x+r.w/2,y:r.y+r.h}]){
 if(p.x<bounds.x||p.y<bounds.y||p.x>bounds.x+bounds.w||p.y>bounds.y+bounds.h)continue;
 for(const q of [{x:box.x,y:clamp(p.y,box.y+4,box.y+h-4)},{x:box.x+w,y:clamp(p.y,box.y+4,box.y+h-4)},{x:clamp(p.x,box.x+4,box.x+w-4),y:box.y},{x:clamp(p.x,box.x+4,box.x+w-4),y:box.y+h}]){
 if(blocks[j].some(o=>hit(p,q,o))||hit(p,q,r)||hit(p,q,box))continue;routes.push({box,p,q,length:Math.hypot(p.x-q.x,p.y-q.y)})
 }}}if(routes.length)return routes.sort((a,b)=>a.length-b.length)[0]}return null
}
function diagramFallbackCallout(bounds,sources,obstacles,formats){
 const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
 const all=[...obstacles,...sources].map(b=>({x:b.x-4,y:b.y-4,w:b.w+8,h:b.h+8}));let best=null,score=Infinity;
 for(const f of formats){
  const w=Math.min(f.w,bounds.w-10),h=Math.min(f.h,bounds.h-10);if(w<45||h<35)continue;
  const x0=bounds.x+5,y0=bounds.y+5,x1=bounds.x+bounds.w-w-5,y1=bounds.y+bounds.h-h-5,xs=new Set([x0,x1]),ys=new Set([y0,y1]),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const stride=Math.max(12,Math.ceil(Math.sqrt(Math.max(1,(x1-x0)*(y1-y0))/600)));for(let x=x0;x<=x1;x+=stride)xs.add(x);for(let y=y0;y<=y1;y+=stride)ys.add(y);
  for(const x of xs)for(const y of ys){const box={x,y,w,h},covered=all.reduce((n,o)=>n+overlap(box,o),0),sourceCovered=sources.reduce((n,o)=>n+overlap(box,o),0),distance=sources.length?Math.min(...sources.map(o=>Math.hypot(x+w/2-o.x-o.w/2,y+h/2-o.y-o.h/2))):0;
   const value=sourceCovered*1e5+covered*100+distance+(f.rank||0)*12+(f.w-w+f.h-h)*10;
   if(value<score){score=value;best={box,format:f,covered,sourceCovered}}
  }
 }return best
}
function diagramCalloutRows(d){
 const rows=overviewDataRows(d).map(([k,v])=>[k==='sensor'?'Sensor/Res':k==='shutter'?'SS':k,k==='sensor'?lSensorResolution(d):v]);
 for(const [label,key,unit] of lPos.slice(1)){const row=rows.find(r=>r[0]===label),end=String(lPosVal(d,key,unit,true)??'').trim();if(row&&end&&!/^[-−–—]+$/.test(end))row[1]='S '+row[1]+' / E '+end}return rows
}
function diagramCalloutNavigation(i){
 const records=diagramCutRecords(i);if(!records.length)return '<div style="font-size:12px">撮影データなし（バミリNo. '+esc(i.no||'未設定')+'）</div>';
 const r=records.find(x=>x.id===diagramRecordId)||records[0],idx=records.indexOf(r);diagramRecordId=r.id;
 return '<div class="diagram-linked-data" style="margin:3px 0"><div class="row" style="gap:4px;align-items:center"><select id="diagramRecord" aria-label="Cut/Take" style="flex:1;min-width:0">'+records.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===r.id?'selected':'')+'>'+esc(listCutTake(x.data))+'</option>').join('')+'</select><button id="diagramPrev" '+(idx===0?'disabled':'')+'>〈</button><small>'+(idx+1)+'/'+records.length+'</small><button id="diagramNext" '+(idx===records.length-1?'disabled':'')+'>〉</button></div></div>'
}
function bindDiagramCallouts(map,editor){
 stopDiagramCallouts();if(drawMode||diagramEraseMode||overview)return;
 let pending=false,ro=null,mo=null,dead=false,timer=0,frame=0;const ctx=document.createElement('canvas').getContext('2d'),font='font-family:system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:none;text-size-adjust:none;letter-spacing:normal';
 const widthOf=(v,size=11,weight=400)=>{ctx.font=weight+' '+size+'px system-ui,sans-serif';return ctx.measureText(v).width};
 const fit=(v,max,size=11,weight=400)=>{const f=Math.min(size,size*max/Math.max(1,widthOf(v,size,weight)+3));return ' style="'+font+';font-size:'+f+'px;font-weight:'+weight+'"'+(widthOf(v,f,weight)>max?' textLength="'+max+'" lengthAdjust="spacingAndGlyphs"':'')};
 const draw=()=>{
 pending=false;if(dead||!map.isConnected||state.tab!==3||!map.getClientRects().length)return;
 map.querySelector('[data-camera-callouts]')?.remove();
 const matrix=map.getScreenCTM();if(!matrix)return;const vb=map.viewBox.baseVal,pt=(x,y,m=matrix)=>new DOMPoint(x,y).matrixTransform(m),corners=[pt(vb.x,vb.y),pt(vb.x+vb.width,vb.y+vb.height)],rect=map.getBoundingClientRect(),left=Math.max(rect.left,Math.min(corners[0].x,corners[1].x)),top=Math.max(rect.top,Math.min(corners[0].y,corners[1].y)),right=Math.min(rect.right,Math.max(corners[0].x,corners[1].x)),bottom=Math.min(rect.bottom,Math.max(corners[0].y,corners[1].y)),bounds={x:left,y:top,w:right-left,h:bottom-top};if(bounds.w<1||bounds.h<1)return;
 const boxOf=el=>{try{const b=el.getBBox(),m=el.getScreenCTM();if(!m)return null;const pts=[pt(b.x,b.y,m),pt(b.x+b.width,b.y,m),pt(b.x,b.y+b.height,m),pt(b.x+b.width,b.y+b.height,m)],xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys),sw=parseFloat(getComputedStyle(el).strokeWidth)||0,pad=Math.min(12,sw*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d))/2+1);return {x:x-pad,y:y-pad,w:Math.max(...xs)-x+pad*2,h:Math.max(...ys)-y+pad*2}}catch{return null}};
 const items=[...map.querySelectorAll('[data-stamp]')].map(el=>({el,i:editor.stamps.find(i=>i.id===el.dataset.stamp)})).filter(({i})=>diagramCameraStamp(i)),primitive='path,polygon,polyline,line,rect,circle,ellipse,text,image',geom=[];
 for(const el of map.querySelectorAll('[data-stamp] :is('+primitive+'),[data-compass],[data-ghost-cameras] :is('+primitive+'),[data-side-ghost-cameras] :is('+primitive+')')){
 const style=getComputedStyle(el);if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0||(el.tagName.toLowerCase()==='text'&&!el.textContent.trim())||(el.getAttribute('fill')==='transparent'&&['none',null].includes(el.getAttribute('stroke'))))continue;
 const b=boxOf(el);if(b&&b.x+b.w>=left&&b.x<=right&&b.y+b.h>=top&&b.y<=bottom)geom.push({el,b})}
 const used=[],group=document.createElementNS('http://www.w3.org/2000/svg','g'),inv=matrix.inverse();let markup='';
 group.setAttribute('data-camera-callouts','');group.setAttribute('pointer-events','none');group.setAttribute('transform','matrix('+[inv.a,inv.b,inv.c,inv.d,inv.e,inv.f].join(' ')+')');
 const geometry=item=>{let body=[...item.el.querySelectorAll('[data-camera-line3d]')];if(!body.length)body=[...item.el.querySelectorAll('image')];if(!body.length)body=[item.el];return {sources:body.map(boxOf).filter(Boolean),obstacles:geom.filter(g=>!body.some(b=>b.contains(g.el))).map(g=>g.b).concat(used)}};
 const add=(layout,color,body,kind)=>{const {box,p,q}=layout;used.push(box);if(p&&q)used.push({x:Math.min(p.x,q.x)-2,y:Math.min(p.y,q.y)-2,w:Math.abs(p.x-q.x)+4,h:Math.abs(p.y-q.y)+4});markup+='<g data-camera-callout-kind="'+kind+'">'+(p&&q?'<path d="M'+p.x+' '+p.y+'L'+q.x+' '+q.y+'" stroke="'+color+'" stroke-width="1.3" fill="none"/>':'')+'<g transform="translate('+box.x+' '+box.y+')"><rect width="'+box.w+'" height="'+box.h+'" rx="5" fill="white" stroke="'+color+'" stroke-width="1.1"/>'+body+'</g></g>'};
 const selected=items.find(o=>o.i.id===selectedStamp),records=selected?diagramCutRecords(selected.i):[],rec=records.find(r=>r.id===diagramRecordId)||records[0];
 if(selected&&rec){const rows=diagramCalloutRows(rec.data),{sources,obstacles}=geometry(selected);
 const formats=[];for(const step of [13,11])for(const cols of [1,2])for(const w of (cols===1?[220,195,175]:[390,350,310]))formats.push({w,h:38+Math.ceil(rows.length/cols)*step,cols,step,rank:formats.length});
 let layout=null,format=null;
 for(const f of formats){layout=diagramSafeCallout(bounds,sources,obstacles,f.w,f.h);if(layout){format=f;break}}
 if(!layout){layout=diagramFallbackCallout(bounds,sources,obstacles,formats);format=layout?.format}
 if(layout){const w=layout.box.w,h=layout.box.h,title='Cut/Take '+listCutTake(rec.data),cols=format.cols,count=Math.ceil(rows.length/cols),spacing=Math.min(format.step,Math.max(1,h-38)/Math.max(1,count)),colW=(w-14)/cols,labelW=Math.min(57,colW*.35),size=Math.max(1,Math.min(11,spacing*.85));
 let html='<rect x="1" y="1" width="'+(w-2)+'" height="20" rx="4" fill="#f7e8ea"/><text x="7" y="15" fill="#a85b63"'+fit(title,w-14,12,700)+'>'+esc(title)+'</text>';
 rows.forEach(([k,v],j)=>{v=String(v??'-').replace(/\s+/g,' ');const x=7+Math.floor(j/count)*colW,y=34+(j%count)*spacing;html+='<text x="'+x+'" y="'+y+'" fill="#526970"'+fit(k,Math.max(3,labelW-4),size)+'>'+esc(k)+'</text><text x="'+(x+labelW)+'" y="'+y+'" fill="#17343e"'+fit(v,Math.max(3,colW-labelW-5),size)+'>'+esc(v)+'</text>'});
 add(layout,'#c96b72',html,'detail')
 }
 }
 for(const item of items.sort((a,b)=>Number(b.i.id===selectedStamp)-Number(a.i.id===selectedStamp))){
 const all=diagramCutRecords(item.i);if(!all.length)continue;const values=all.map(r=>({id:r.id,text:listCutTake(r.data)})),{sources,obstacles}=geometry(item);let layout=null,cols=1,colW=0;const rowH=16;
 for(const c of [Math.min(3,Math.ceil(values.length/4)),Math.min(4,values.length),2,1].filter((v,j,a)=>v>=1&&v<=values.length&&a.indexOf(v)===j)){const cw=Math.max(46,Math.min(105,Math.ceil(Math.max(...values.map(v=>widthOf(v.text,11,500))))+12));layout=diagramSafeCallout(bounds,sources,obstacles,c*cw+8,Math.ceil(values.length/c)*rowH+21);if(layout){cols=c;colW=cw;break}}
 if(!layout)continue;let html='<text x="7" y="12" fill="#526970"'+fit('Cut/Take',layout.box.w-14,9,600)+'>Cut/Take</text>';
 values.forEach((v,j)=>{const x=8+(j%cols)*colW,y=28+Math.floor(j/cols)*rowH,active=item.i.id===selectedStamp&&v.id===diagramRecordId;html+='<text x="'+x+'" y="'+y+'" fill="'+(active?'#a85b63':'#17343e')+'"'+fit(v.text,colW-9,11,active?700:500)+'>'+esc(v.text)+'</text>'});add(layout,'#82969b',html,'labels')}
 group.innerHTML=markup;if(markup)map.appendChild(group)
 };
 const schedule=()=>{if(dead||state.tab!==3)return;clearTimeout(timer);if(frame){cancelAnimationFrame(frame);frame=0}pending=true;timer=setTimeout(()=>{timer=0;frame=requestAnimationFrame(()=>{frame=0;draw()})},100)};
 mo=new MutationObserver(changes=>{if(changes.some(c=>!c.target.closest?.('[data-camera-callouts]')&&(c.type!=='childList'||[...c.addedNodes,...c.removedNodes].some(n=>n.nodeType===1&&!n.matches?.('[data-camera-callouts]')))))schedule()});mo.observe(map,{subtree:true,childList:true,attributes:true,attributeFilter:['transform','viewBox','points','d','x','y','width','height']});
 if(typeof ResizeObserver!=='undefined'){ro=new ResizeObserver(schedule);ro.observe(map)}
 diagramCalloutWatch={disconnect(){dead=true;clearTimeout(timer);if(frame)cancelAnimationFrame(frame);mo.disconnect();ro?.disconnect();map.querySelector('[data-camera-callouts]')?.remove()}};schedule()
}
function renderDiagram(){stopDiagramCallouts();ensureDiagramTabs();if(overview){renderIndependentOverview();return;}const editor=activeDiagramEditor();let d=editor.diagram;cross=d.overviewCross!==false;let cuts=[...new Set(editor.stamps.flatMap(i=>linked(i).map(r=>String(r.data['Cut#']??'').trim())).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja',{numeric:true}));if(!workSideView&&diagramCut&&!cuts.includes(diagramCut))diagramCut='';let visible=editor.stamps.filter(i=>(workSideView?i.cat==='側面機材'||i.sideStamp||isPerson(i)||i.cat==='商品'||i.n==='商品'||['テキストボックス','フリーハンド'].includes(i.n):(i.cat!=='側面機材'||isCustomStamp(i)))&&(workSideView||diagramStampVisible(i,diagramCut,overview,subject))&&diagramLayerVisible(i,d)).sort((a,b)=>stampLayer(a)-stampLayer(b));if(selectedStamp&&!visible.some(i=>i.id===selectedStamp)){selectedStamp='';diagramRecordId=''}let s=editor.stamps.find(i=>i.id===selectedStamp);let context=diagramEraseMode?'erase':drawMode?'ink':diagramDataMode?'data:'+selectedStamp:s&&!overview?'stamp:'+s.id:d.scene==='屋外'&&d.sunPanel?'sun':'';if(context!==diagramSettingsContext){diagramSettingsCollapsed=false;diagramSettingsContext=context}const inspectorScrollKey=JSON.stringify([state.diagramTabId,workSideView?'side':'plan',workSideView?workRecordId:'',context]),inspectorScroll=captureDiagramInspectorScroll($('diagram'),inspectorScrollKey);let view=400/(d.zoom/100),cx=d.panX??200,cy=d.panY??200;$('diagram').innerHTML=`<div class="row diagram-header"><div class="grow"><h1>MAP</h1></div><button id="diagramMore" aria-label="図面の管理" aria-expanded="false">⋯</button><div id="diagramMoreMenu" hidden><button data-diagram-rename="${esc(state.diagramTabId||currentDiagramTab().id)}">図面名を変更</button><button id="resetDiagram">図面を白紙に戻す</button><button class="diagram-danger" data-diagram-delete="${esc(state.diagramTabId)}">この図面を削除</button></div></div><div class="diagram-tabbar"><div class="diagram-tabs">${diagramTabs().map(t=>`<div class="diagram-tab ${t.id===state.diagramTabId?'active':''}"><button data-diagram-tab="${esc(t.id)}">${esc(t.name)}</button></div>`).join('')}</div><button id="newDiagramTab" aria-label="白紙の図面を追加">＋</button></div><div class="diagram-layer-controls" ${diagramLayersOpen?'':'hidden'}><div class="diagram-layer-heading"><strong>表示するレイヤー</strong><button id="diagramLayersClose" aria-label="表示設定を閉じる">×</button></div><label class="diagram-grid-toggle"><input id="grid" type="checkbox" ${d.grid?'checked':''}>格子</label><label class="diagram-range-toggle" title="カメラの画角・照明の照射範囲"><input id="diagramRanges" type="checkbox" ${d.showRanges!==false?'checked':''}>画角・照射</label>${diagramLayers.map(([key,name])=>`<label class="diagram-layer-toggle"><input type="checkbox" data-diagram-layer="${key}" ${d.layerVisibility?.[key]!==false?'checked':''}>${name}</label>`).join('')}</div><div id="catalog" hidden><div class="row"><select id="cat" class="grow">${diagramCatalogCategories().map(c=>`<option value="${esc(c)}">${esc(diagramCategoryTitle(c))}</option>`).join('')}</select><button id="customLibrary">オリジナル登録</button><button id="builtinStampManager" title="標準スタンプ管理" aria-label="標準スタンプ管理">管理</button><button id="closeCatalog">閉じる</button></div><div id="stampChoices" class="stamp-choices"></div></div>${overview?`<div class="row diagram-overview-options"><label><input id="subject" type="checkbox" ${subject?'checked':''}>被写体も表示</label><div class="diagram-camera-mode" role="group" aria-label="カメラの表示形式"><button type="button" id="overviewCameraIcon" class="${!cross?'primary':''}" aria-pressed="${!cross}">カメラ</button><button type="button" id="overviewCrossIcon" class="${cross?'primary':''}" aria-pressed="${cross}">十字 ＋</button></div></div>`:''}<div class="split diagram-work"><div class="diagram-view"><div class="stage ${d.ruler!==false?'has-rulers':''}">${d.ruler!==false?'<div class="diagram-ruler-corner"></div><svg class="diagram-ruler-top" aria-hidden="true"></svg><svg class="diagram-ruler-left" aria-hidden="true"></svg>':''}<svg id="map" style="touch-action:none" viewBox="${cx-view/2} ${cy-view/2} ${view} ${view}" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="gridPattern" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#dce6e8" stroke-width=".5"/></pattern></defs><rect x="-10000" y="-10000" width="20000" height="20000" fill="${d.grid?'url(#gridPattern)':'white'}"/>${workSideView?sideGroundSVG(-10000,10000):''}<g transform="rotate(${d.angle} 200 200)"><g data-sun-layer="">${sunSVG(d,view)}</g>${workSideView?sideGhostCameraSVG(d):ghostCameraSVG(d)}${visible.map(i=>mapStampSVG(i)).join('')}<g id="liveInk"></g></g>${compassSVG(d,view)}</svg></div><div class="row diagram-map-tools map-tools-compact"><button aria-label="元に戻す" id="undoDiagram" ${editor.undo.length?'':'disabled'}>↶</button><button aria-label="やり直す" id="redoDiagram" ${editor.redo.length?'':'disabled'}>↷</button>${compactMapViews()}${compactMapScene(d,cuts)}<button id="rotateMap" aria-label="図面を90度回転" title="図面を90度回転"><span class="map-full">↻ ${d.angle}°</span><span class="map-icon">${diagramUIIcon('<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>')}</span></button><div class="diagram-zoom-group"><button id="minusMap" aria-label="縮小">−</button><span id="mapZoomLabel">${d.zoom}%</span><button id="plusMap" aria-label="拡大">＋</button></div><button id="diagramData" aria-label="${diagramDataMode?'設定':'撮影データ'}" title="${diagramDataMode?'設定':'撮影データ'}" class="${diagramDataMode?'primary':''}"><span class="map-full">${diagramDataMode?'設定':'データ'}</span><span class="map-icon">${diagramUIIcon(diagramDataMode?'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="white"/><circle cx="15" cy="12" r="2" fill="white"/><circle cx="9" cy="18" r="2" fill="white"/>':'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>')}</span></button></div></div><div class="diagram-settings ${context?'has-settings':'idle-settings'} ${diagramSettingsCollapsed?'settings-collapsed':''}"><div class="diagram-inspector-head"><button id="diagramSettingsFold" aria-expanded="${!diagramSettingsCollapsed}"><span>${diagramEraseMode?'消しゴム設定':drawMode?'ペン設定':diagramDataMode?'撮影データ':s&&!overview?esc(s.label||s.n)+'の編集':context?'太陽設定':'編集パネル'}</span><span>${diagramSettingsCollapsed?'▲':'▼'}</span></button>${s&&!overview&&!drawMode&&!diagramEraseMode&&!diagramDataMode?stampInspectorActions(s):''}</div><div class="diagram-settings-scroll">${diagramEraseMode?`<fieldset><legend>部分消去</legend><div class="row diagram-eraser-controls"><label class="grow">消しゴムの直径 <input id="diagramEraseSize" type="range" min="6" max="80" step="1" value="${d.eraseSize??18}"></label><output id="diagramEraseSizeValue">${d.eraseSize??18} px</output><button id="diagramEraseDone">完了</button></div><small>ペン・文字をなぞった部分だけ消去します。</small></fieldset>`:drawMode?`<fieldset><legend>フリーハンド</legend><small>終点で約1秒静止すると図形補正</small><div class="row"><label>色 <input id="inkColor" type="color" value="${d.inkColor||'#17343e'}"></label><label class="grow">線の太さ <input id="inkWidth" type="range" min="1" max="20" value="${d.inkWidth??3}"></label><output id="inkWidthValue">${d.inkWidth??3}</output></div>${stampDefaultButtons({n:'フリーハンド',cat:'作図'})}<label class="field">バミリNo.<input id="inkNo" value="${esc(d.inkNo??'')}" placeholder="例：1,2"></label></fieldset>`:diagramDataMode?diagramDataPanel(s):`${d.scene==="屋外"&&d.sunPanel?`<fieldset><legend>太陽設定</legend><label><input id="sunVisible" type="checkbox" ${d.sunVisible!==false?"checked":""}>太陽光</label>${[["sunAz","方位",359],["sunAlt","高度",90]].map(([k,n,max])=>`<label class="field">${n} <output id="${k}Value">${d[k]??45}°</output><div class="row"><input class="grow" id="${k}" type="range" min="0" max="${max}" step="1" value="${d[k]??45}"><button id="${k}Reset">↺</button></div></label>`).join("")}</fieldset>`:""}${s&&!overview?`${s.locked?`<p class="note diagram-locked-note">ロック中：解除すると編集できます。</p>`:""}<fieldset data-stamp-settings ${s.locked?"disabled":""}><legend>${esc(stampDisplayTitle(s.n))} 設定</legend>${stampInspectorMetadata(s)}${s.n==='テキストボックス'?`<label class="field">テキスト<textarea id="diagramTextValue" lang="ja" inputmode="text" data-noggy-japanese="1" rows="3">${esc(s.text??'')}</textarea></label><div class="row"><label><input type="checkbox" id="textBorder" ${s.boxBorder!==false?'checked':''}>枠線</label><label><input type="checkbox" id="textFill" ${s.boxFill!==false?'checked':''}>塗りつぶし</label></div><div class="text-box-colors"><label class="field">文字色<input id="stampColor" type="color" value="${stampColor(s)}"></label>${s.boxBorder!==false?`<label class="field grow">枠線色<input type="color" id="textBorderColor" value="${/^#[0-9a-f]{6}$/i.test(s.boxBorderColor||'')?s.boxBorderColor:stampColor(s)}"></label>`:''}${s.boxFill!==false?`<label class="field grow">塗りつぶし色<input type="color" id="textFillColor" value="${/^#[0-9a-f]{6}$/i.test(s.boxFillColor||'')?s.boxFillColor:'#ffffff'}"></label>`:''}</div>`:''}${isPerson(s)&&!isCustomStamp(s)?personColorSettings(s)+personChairSettings(s)+personEndSettings(s):''}${isBuiltinProduct(s)?productSettings(s):''}${isLightingStamp(s)?lightingSettings(s):''}${stampCommonRows(s)}${s.cat==='側面機材'&&!isCustomStamp(s)?'<div id="sideRigPanelMount"></div>':''}${isCameraStamp(s)&&!isCustomStamp(s)?planEndpointPanel(s):''}</fieldset>`:'<div class="diagram-inspector-empty"><strong>図面上のスタンプを選択</strong><span>位置・角度・サイズなどをここで調整できます。</span><small>ダブルタップで重なったスタンプを選択</small></div>'}`}</div></div></div><div class="diagram-bottom-dock"><div class="row diagram-editbar"><button id="addStamp">${diagramUIIcons.add}<span>スタンプ</span></button><button id="addDiagramText">${diagramUIIcons.text}<span>文字</span></button><button id="drawDiagram" class="${drawMode?'primary':''}">${diagramUIIcons.pen}<span>${drawMode?'描画終了':'ペン'}</span></button><button id="eraseDiagram" aria-label="消しゴム" class="${diagramEraseMode?'primary':''}">${diagramUIIcon('<path d="m4 13 9-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-8 8H9zM9 8l8 8M13 20h8"/>')}<span>消しゴム</span></button><button id="diagramLayerToggle" class="${diagramLayersOpen?'primary':''}" aria-expanded="${diagramLayersOpen}">${diagramUIIcons.layers}<span>表示</span></button><button id="diagramSaveMenuToggle" aria-label="図面の保存" aria-expanded="false">${diagramUIIcons.save}<span>保存</span></button></div><div class="diagram-export" id="diagramSaveMenu" hidden><button id="pngDiagram">${diagramUIIcons.save}<span>画像保存</span></button><button id="pdfDiagram">${diagramUIIcons.save}<span>PDF保存</span></button></div></div>${diagramSideMarkup()}`;bindWorkViews();if(workSideView){$('diagram').querySelector('.diagram-tabbar').hidden=true;$('diagramMore').hidden=true;}bindMovableSide($('diagram'),'diagram');$('diagramSettingsFold').onclick=()=>{diagramSettingsCollapsed=!diagramSettingsCollapsed;let p=$('diagram').querySelector('.diagram-settings');p.classList.toggle('settings-collapsed',diagramSettingsCollapsed);let b=$('diagramSettingsFold');b.setAttribute('aria-expanded',String(!diagramSettingsCollapsed));b.lastElementChild.textContent=diagramSettingsCollapsed?'▲':'▼'};$('newDiagramTab').onclick=newDiagramTab;let more=$('diagramMore'),moreMenu=$('diagramMoreMenu');more.onclick=()=>{moreMenu.hidden=!moreMenu.hidden;more.setAttribute('aria-expanded',String(!moreMenu.hidden));$('catalog').hidden=true};$('diagram').onpointerdown=e=>{if(!moreMenu.hidden&&!e.target.closest('#diagramMore,#diagramMoreMenu')){moreMenu.hidden=true;more.setAttribute('aria-expanded','false')}};$('diagram').querySelectorAll('[data-diagram-tab]').forEach(b=>b.onclick=()=>switchDiagramTab(b.dataset.diagramTab));$('diagram').querySelectorAll('[data-diagram-rename]').forEach(b=>b.onclick=()=>renameDiagramTab(b.dataset.diagramRename));$('diagram').querySelectorAll('[data-diagram-delete]').forEach(b=>b.onclick=()=>deleteDiagramTab(b.dataset.diagramDelete));{let tabs=$('diagram').querySelector('.diagram-tabs'),active=tabs.querySelector('.diagram-tab.active');if(active){let a=active.getBoundingClientRect(),b=tabs.getBoundingClientRect();if(a.left<b.left)tabs.scrollLeft+=a.left-b.left;else if(a.right>b.right)tabs.scrollLeft+=a.right-b.right}}$('diagramSaveMenuToggle').onclick=()=>{let m=$('diagramSaveMenu');m.hidden=!m.hidden;$('diagramSaveMenuToggle').setAttribute('aria-expanded',String(!m.hidden));$('diagramSaveMenuToggle').classList.toggle('primary',!m.hidden);$('catalog').hidden=true;if(!m.hidden&&diagramLayersOpen)$('diagramLayerToggle').click()};$('diagramLayersClose').onclick=()=>{if(diagramLayersOpen)$('diagramLayerToggle').click()};$('diagramLayerToggle').onclick=()=>{diagramLayersOpen=!diagramLayersOpen;if(diagramLayersOpen){$('catalog').hidden=true;$('diagramSaveMenu').hidden=true;$('diagramSaveMenuToggle').classList.remove('primary');$('diagramSaveMenuToggle').setAttribute('aria-expanded','false')}let el=$('diagram').querySelector('.diagram-layer-controls');el.hidden=!diagramLayersOpen;$('diagramLayerToggle').classList.toggle('primary',diagramLayersOpen);$('diagramLayerToggle').setAttribute('aria-expanded',String(diagramLayersOpen));requestAnimationFrame(()=>updateDiagramRulers($('map')))};$('addDiagramText').onclick=()=>{let i={...dflt,id:uid(),n:'テキストボックス',cat:'作図',text:'',x:d.panX??200,y:d.panY??200,w:120,h:40,color:'#17343e',no:diagramCut?(state.records.find(r=>String(r.data['Cut#']??'').trim()===diagramCut)?.data['バミリNo.']??''):''};i=applyStampDefault(i);drawMode=false;diagramEraseMode=false;diagramDataMode=false;overview=false;enableDiagramLayer(i);selectedStamp=i.id;diagramCommit([...editor.stamps,i]);const input=$('diagramTextValue');if(input&&!window.NoggyTextInput?.focus(input,true))input.focus()};$('eraseDiagram').onclick=()=>{diagramEraseMode=!diagramEraseMode;drawMode=false;selectedStamp='';diagramDataMode=false;overview=false;renderDiagram()};if(diagramEraseMode){$('diagramEraseSize').oninput=e=>{d.eraseSize=+e.target.value;$('diagramEraseSizeValue').textContent=d.eraseSize+' px';save();let p=$('map')?.querySelector('[data-eraser-pointer]');if(p)p.remove()};$('diagramEraseDone').onclick=()=>{diagramEraseMode=false;renderDiagram()}}$('drawDiagram').onclick=()=>{diagramEraseMode=false;drawMode=!drawMode;if(drawMode){const p=savedStampDefault({n:'フリーハンド',cat:'作図'});if(p.color!==undefined)d.inkColor=p.color;if(p.thick!==undefined)d.inkWidth=p.thick;(d.layerVisibility??={}).ink=true;save();overview=false;diagramDataMode=false;selectedStamp='';if(diagramCut)d.inkNo=String(state.records.find(r=>String(r.data['Cut#']??'').trim()===diagramCut)?.data['バミリNo.']??'')}renderDiagram()};if(drawMode){const pen={n:'フリーハンド',cat:'作図'};$('saveStampDefault').onclick=()=>{if(writeStampDefault({...pen,color:d.inkColor||'#17343e',thick:d.inkWidth??3})){ $('stampDefaultStatus').textContent='保存済み：次回のペン使用から適用';}};$('inkColor').oninput=e=>{d.inkColor=e.target.value;save()};$('inkWidth').oninput=e=>{d.inkWidth=+e.target.value;$('inkWidthValue').textContent=e.target.value;save()};$('inkNo').oninput=e=>{d.inkNo=e.target.value;save()}}$('ghostCameras').onclick=()=>{d.ghostCameras=!d.ghostCameras;save();renderDiagram()};$('diagramCut').onchange=e=>{if(workSideView){workRecordId=e.target.value;selectedStamp='';diagramDataMode=false;diagramRecordId=workRecordId;diagramCut=String(workRecord()?.data?.['Cut#']??'');}else{diagramCut=e.target.value;diagramRecordId='';const matches=state.records.filter(r=>!r.marked&&diagramCut&&String(r.data['Cut#']??'').trim()===diagramCut);if(!matches.some(r=>r.id===workRecordId))workRecordId=matches.length===1?matches[0].id:'';}renderDiagram()};$('diagramRuler').onclick=()=>{d.ruler=d.ruler===false;save();renderDiagram()};$('scene').value=d.scene;$('scene').onchange=e=>{d.scene=e.target.value;save();renderDiagram()};if($('sunToggle'))$('sunToggle').onclick=()=>{d.sunPanel=!d.sunPanel;save();renderDiagram()};for(const [id,k,max] of [['sunAz','sunAz',359],['sunAlt','sunAlt',90]])if($(id)){let input=$(id),refreshSun=()=>{d[k]=Math.max(0,Math.min(max,Number(input.value)||0));$(id+'Value').textContent=d[k]+'°';let layer=$('map').querySelector('[data-sun-layer]');if(layer)layer.innerHTML=sunSVG(d,view)};input.oninput=refreshSun;input.onchange=()=>{refreshSun();save()};$(id+'Reset').onclick=()=>{input.value=45;refreshSun();save()}}if($('sunVisible'))$('sunVisible').onchange=e=>{d.sunVisible=e.target.checked;save();renderDiagram()};$('grid').onchange=e=>{d.grid=e.target.checked;save();renderDiagram()};$('diagramRanges').onchange=e=>{d.showRanges=e.target.checked;save();renderDiagram()};$('diagram').querySelectorAll('[data-diagram-layer]').forEach(el=>el.onchange=()=>{(d.layerVisibility??={})[el.dataset.diagramLayer]=el.checked;save();renderDiagram()});$('addStamp').onclick=()=>{$('catalog').hidden=!$('catalog').hidden};$('cat').value=diagramCatalogCategories().includes(catalogCategory)?catalogCategory:diagramBuiltinCategories()[0];$('closeCatalog').onclick=()=>{$('catalog').hidden=true};const refresh=()=>{catalogCategory=$('cat').value;let host=$('stampChoices');host.innerHTML=availableBuiltinStamps(catalogCategory).map(n=>'<button data-stamp-choice="'+esc(n)+'">'+catalogPreview(n,catalogCategory)+'<span>'+esc(stampDisplayTitle(n))+'</span>'+'</button>').join('')||'<p class="note">表示するスタンプがありません。管理から復元できます。</p>';host.querySelectorAll('[data-stamp-choice]').forEach(b=>b.onclick=()=>{let i={...dflt,id:uid(),n:b.dataset.stampChoice,cat:catalogCategory,...planRailDefaults(b.dataset.stampChoice,catalogCategory),sideStamp:workSideView,...(catalogCategory==='側面機材'?{size:100}:catalogCategory==='撮影部'?{size:170}:{})};i=applyStampDefault(i);enableDiagramLayer(i);addMatchingCameraStamp(i,workSideView);selectedStamp=i.id;drawMode=false;diagramEraseMode=false;diagramDataMode=false;diagramRecordId='';diagramCut='';overview=false;diagramCommit([...editor.stamps,i])});if(catalogCategory==='オリジナル'){host.innerHTML=customStamps.map(i=>'<button data-custom-choice="'+esc(i.id)+'">'+customLibraryPreview(i)+'<span>'+esc(i.label)+(isCustomModel(i)?' (3D)':'')+'</span></button>').join('')||'<p class="note">オリジナル登録から追加できます。</p>';host.querySelectorAll('[data-custom-choice]').forEach(b=>b.onclick=()=>{let c=customStamps.find(i=>i.id===b.dataset.customChoice);if(!c)return;let i={...dflt,...clone(c),id:uid(),n:'オリジナル',customSourceId:c.id,sideStamp:workSideView,label:'',size:isCustomModel(c)?100:planCameraSize(c)?170:65,locked:false,x:d.panX??200,y:d.panY??200,no:''};i=applyStampDefault(i);enableDiagramLayer(i);selectedStamp=i.id;drawMode=false;diagramEraseMode=false;diagramDataMode=false;diagramRecordId='';diagramCut='';overview=false;diagramCommit([...editor.stamps,i])})}if(!$('catalog').hidden)fitCatalog()};$('builtinStampManager').onclick=()=>openBuiltinStampManager(refresh);$('customLibrary').onclick=()=>openCustomLibrary(()=>{$('cat').value='オリジナル';refresh()});function fitCatalog(){$('stampChoices').querySelectorAll('svg').forEach(svg=>{let g=svg.firstElementChild;if(!g)return;try{let b=g.getBBox(),pad=6;if(b.width>0&&b.height>0)svg.setAttribute('viewBox',[b.x-pad,b.y-pad,b.width+pad*2,b.height+pad*2].join(' '))}catch(e){}})}$('cat').onchange=refresh;refresh();$('addStamp').onclick=()=>{let c=$('catalog'),open=c.hidden;if(open&&diagramLayersOpen)$('diagramLayerToggle').click();$('diagramSaveMenu').hidden=true;$('diagramSaveMenuToggle').classList.remove('primary');$('diagramSaveMenuToggle').setAttribute('aria-expanded','false');c.hidden=!open;if(open)fitCatalog()};$('diagramData').onclick=()=>{drawMode=false;diagramEraseMode=false;if(diagramCameraStamp(s)){diagramDataMode=false;diagramSettingsCollapsed=false}else diagramDataMode=!diagramDataMode;if(!diagramDataMode&&s&&overview)overview=false;renderDiagram()};if(s&&diagramCameraStamp(s)&&!diagramDataMode&&!drawMode&&!diagramEraseMode){const panel=$('diagram').querySelector('.diagram-settings-scroll');panel?.insertAdjacentHTML('afterbegin',diagramCalloutNavigation(s))}if($('diagramRecord')){let records=diagramCutRecords(s),idx=records.findIndex(r=>r.id===diagramRecordId);$('diagramRecord').onchange=e=>{diagramRecordId=e.target.value;renderDiagram()};$('diagramPrev').onclick=()=>{if(idx>0){diagramRecordId=records[idx-1].id;renderDiagram()}};$('diagramNext').onclick=()=>{if(idx<records.length-1){diagramRecordId=records[idx+1].id;renderDiagram()}}}$('resetDiagram').onclick=()=>{if(confirm('図面を白紙に戻しますか？')){selectedStamp='';diagramCommit([])}};$('undoDiagram').onclick=()=>{if(!editor.undo.length)return;const next=editor.undo.pop();syncCameraPairChanges(editor,editor.stamps,next,workSideView);editor.redo.push(clone(editor.stamps));editor.stamps=next;save();renderDiagram()};$('redoDiagram').onclick=()=>{if(!editor.redo.length)return;const next=editor.redo.pop();syncCameraPairChanges(editor,editor.stamps,next,workSideView);editor.undo.push(clone(editor.stamps));editor.stamps=next;save();renderDiagram()};if(overview){$('subject').onchange=e=>{subject=e.target.checked;renderDiagram()};const setOverviewCross=value=>{d.overviewCross=value;cross=value;save();renderDiagram()};$('overviewCameraIcon').onclick=()=>setOverviewCross(false);$('overviewCrossIcon').onclick=()=>setOverviewCross(true)}$('rotateMap').onclick=()=>{d.angle=(d.angle+90)%360;save();renderDiagram()};$('minusMap').onclick=()=>{d.zoom=Math.max(25,d.zoom-25);save();renderDiagram()};$('plusMap').onclick=()=>{d.zoom=Math.min(800,d.zoom+25);save();renderDiagram()};if(s&&!overview&&!diagramDataMode&&!drawMode&&!diagramEraseMode){let upd=o=>{if(!s.locked)diagramCommit(editor.stamps.map(i=>i.id===s.id?{...i,...o}:i))};$('lockStamp').onclick=()=>diagramCommit(editor.stamps.map(i=>i.id===s.id?{...i,locked:!i.locked}:i));if($('saveStampDefault'))$('saveStampDefault').onclick=()=>{if(!s.locked&&writeStampDefault(s)){ $('stampDefaultStatus').textContent='保存済み：次回の追加から適用';$('saveStampDefault').setAttribute('data-saved','true');}};if($('stampEndSelect'))$('stampEndSelect').onchange=e=>upd(isPerson(s)&&!isCustomStamp(s)?personEndEnablePatch(s,e.target.value==='yes'):{endEnabled:e.target.value==='yes'});if($('personPoseChange'))$('personPoseChange').onchange=e=>upd(personPoseEnablePatch(s,e.target.checked));if($('personChairColor')){$('personChairColor').oninput=e=>{if(s.locked)return;const g=$('map').querySelector('[data-stamp="'+s.id+'"]');if(g)g.outerHTML=mapStampSVG({...s,personChairColor:e.target.value})};$('personChairColor').onchange=e=>upd({personChairColor:e.target.value})}if($('resetPersonChairColor'))$('resetPersonChairColor').onclick=()=>upd({personChairColor:personChairColor(savedStampDefault(s))});if($('personColorPreset'))$('personColorPreset').onchange=e=>{if(e.target.value)upd({color:e.target.value})};if($('lightingColorPreset'))$('lightingColorPreset').onchange=e=>{if(e.target.value)upd({color:e.target.value})};if($('productShapeSelect'))$('productShapeSelect').onchange=e=>upd({productShape:e.target.value});if($('productFaceLabels'))$('productFaceLabels').onchange=e=>upd({productFaceLabels:e.target.checked});if($('planRailSelect'))$('planRailSelect').onchange=e=>upd({planRail:e.target.value});if(s.cat==='側面機材'&&!isCustomStamp(s)){const panel=document.createElement('fieldset');panel.className='diagram-side-rig-controls';panel.innerHTML=sideRigControlPanel(s);panel.disabled=!!s.locked;$('sideRigPanelMount').replaceWith(panel);panel.querySelectorAll('[data-side-rig]').forEach(el=>{el.oninput=()=>{const out=panel.querySelector('[data-rig-output="'+el.dataset.sideRig+'"]');if(out)out.textContent=el.value;const g=$('map').querySelector('[data-stamp="'+s.id+'"]');if(g)g.outerHTML=mapStampSVG({...s,[el.dataset.sideRig]:+el.value})};el.onchange=()=>upd({[el.dataset.sideRig]:+el.value})});panel.querySelectorAll('[data-side-rig-reset]').forEach(b=>b.onclick=()=>upd({[b.dataset.sideRigReset]:stampDefaultReset(s,b.dataset.sideRigReset,+b.dataset.default)}));if($('stampRigRail'))$('stampRigRail').onchange=e=>upd({rigRail:e.target.value});} if($('stampNo'))$('stampNo').onchange=e=>upd({no:e.target.value});if($('diagramTextValue')){$('diagramTextValue').onchange=e=>upd({text:e.target.value,eraseCuts:[]});$('textBorder').onchange=e=>upd({boxBorder:e.target.checked});$('textFill').onchange=e=>upd({boxFill:e.target.checked});for(let [id,key] of [['textBorderColor','boxBorderColor'],['textFillColor','boxFillColor']])if($(id)){$(id).oninput=e=>{let g=$('map').querySelector('[data-stamp="'+s.id+'"]');if(g)g.outerHTML=mapStampSVG({...s,[key]:e.target.value})};$(id).onchange=e=>upd({[key]:e.target.value})}}if($('stampName'))$('stampName').onchange=e=>upd({label:e.target.value});$('stampColor').oninput=e=>{let g=$('map').querySelector('[data-stamp="'+s.id+'"]');if(g)g.outerHTML=mapStampSVG({...s,color:e.target.value})};$('stampColor').onchange=e=>upd({color:e.target.value});if($('resetStampColor'))$('resetStampColor').onclick=()=>upd({color:isCustomModel(s)||isPerson(s)||isLightingStamp(s)?stampDefaultReset(s,'color',''):''});$('diagram').querySelectorAll('[data-adjust]').forEach(e=>{let before=null;e.oninput=()=>{if(s.locked)return;if(!before)before=clone(editor.stamps);if(e.dataset.adjust==='arc'&&s.n==='曲線レール'&&s.curveLength==null)s.curveLength=planSliderValue(s,'curveLength');s[e.dataset.adjust]=e.dataset.adjust==='size'&&planCameraSize(s)?+e.value*1.7:+e.value;const out=$('diagram').querySelector('[data-value="'+e.dataset.adjust+'"]');if(out)out.textContent=e.value;const g=$('map').querySelector('[data-stamp="'+s.id+'"]');if(g)g.outerHTML=mapStampSVG(s)};e.onchange=()=>{if(before){editor.undo.push(before);if(editor.undo.length>100)editor.undo.shift();editor.redo=[];before=null;save();$('undoDiagram').disabled=false;$('redoDiagram').disabled=true}}});const stampFields=$('diagram').querySelector('[data-stamp-settings]');stampFields.querySelectorAll('[data-reset]').forEach(b=>b.onclick=()=>upd({[b.dataset.reset]:stampSliderResetValue(s,b.dataset.reset)}));$('resetAllStampSliders').onclick=()=>{if(s.locked)return;const patch=stampAllSliderResetPatch(s,stampFields);if(Object.keys(patch).length)upd(patch)};$('flipStamp').onclick=()=>{if(s.locked)return;diagramCommit(editor.stamps.map(j=>j.id===s.id?{...j,flipX:!j.flipX}:j))};$('copyStamp').onclick=()=>{if(s.locked)return;let i={...s,...personCopyPatch(s),id:uid(),x:s.x+10,y:s.y+10,no:'',locked:false};addMatchingCameraStamp(i,workSideView,editor,s);selectedStamp=i.id;diagramCommit([...editor.stamps,i])};$('deleteStamp').onclick=()=>{if(s.locked)return;resolveCameraPair(s,editor,workSideView);selectedStamp='';diagramCommit(editor.stamps.filter(i=>i.id!==s.id))};$('finishStamp').onclick=()=>{diagramLastTap=null;diagramCycle=null;selectedStamp='';renderDiagram()}}$('diagram').querySelectorAll('input[type=range]').forEach(bindSideRangeNudge);restoreDiagramInspectorScroll($('diagram'),inspectorScrollKey,inspectorScroll);let map=$('map'),drag,pan,pinch,ink,smartDrag,eraseGesture,blankGesture,points=new Map();diagramRulerObserver?.disconnect();if(d.ruler!==false){updateDiagramRulers(map);requestAnimationFrame(()=>updateDiagramRulers(map));if(typeof ResizeObserver!=='undefined'){diagramRulerObserver=new ResizeObserver(()=>updateDiagramRulers(map));diagramRulerObserver.observe(map)}}const redrawView=()=>{view=400/(d.zoom/100);map.setAttribute('viewBox',`${d.panX-view/2} ${d.panY-view/2} ${view} ${view}`);let compass=map.querySelector('[data-compass]');if(compass)compass.setAttribute('transform',`translate(${d.panX+view*.425} ${d.panY-view*.425}) scale(${view/400})`);$('mapZoomLabel').textContent=d.zoom+'%';updateDiagramRulers(map);smartFrameDraw()};const world=(x,y)=>new DOMPoint(x,y).matrixTransform(map.getScreenCTM().inverse());const beginPan=(id,p)=>{pan={id,x:p.x,y:p.y,cx:d.panX??200,cy:d.panY??200,scale:1/map.getScreenCTM().a}};const inkPoint=e=>{let p=world(e.clientX,e.clientY),a=-d.angle*Math.PI/180;return [200+(p.x-200)*Math.cos(a)-(p.y-200)*Math.sin(a),200+(p.x-200)*Math.sin(a)+(p.y-200)*Math.cos(a)]};const inkPreview=()=>{if(!ink)return;let p=ink.fitted?.points||ink.points; $('liveInk').innerHTML='<polyline points="'+p.map(v=>v.join(',')).join(' ')+'" fill="none" stroke="'+(d.inkColor||'#17343e')+'" stroke-width="'+(d.inkWidth??3)+'" stroke-linecap="round" stroke-linejoin="round"/>'};const erasePointer=e=>{let p=world(e.clientX,e.clientY),m=map.getScreenCTM(),r=(d.eraseSize??18)/2/Math.max(.001,Math.abs(m.a));map.querySelector('[data-eraser-pointer]')?.remove();map.insertAdjacentHTML('beforeend','<g data-eraser-pointer="" pointer-events="none" transform="translate('+p.x+' '+p.y+')"><circle r="'+r+'" fill="#ffffff" fill-opacity=".12" stroke="#37898b" stroke-width="'+(1.5/Math.abs(m.a))+'"/><path d="M'+(-r*.25)+' 0H'+(r*.25)+'M0 '+(-r*.25)+'V'+(r*.25)+'" stroke="#37898b" stroke-width="'+(1/Math.abs(m.a))+'"/></g>')};const eraseAt=e=>{if(!eraseGesture)return;erasePointer(e);let cur=[e.clientX,e.clientY],prev=eraseGesture.prev||cur,diam=d.eraseSize??18,n=Math.max(1,Math.ceil(shapeDist(cur,prev)/Math.max(1,diam/4))),samples=Array.from({length:n},(_,j)=>[prev[0]+(cur[0]-prev[0])*(j+1)/n,prev[1]+(cur[1]-prev[1])*(j+1)/n]);eraseGesture.prev=cur;for(let i of editor.stamps){if(i.locked||!['フリーハンド','テキストボックス'].includes(i.n)||i.customImage||!diagramLayerVisible(i,d)||!diagramStampVisible(i,diagramCut,overview,subject))continue;let g=[...map.querySelectorAll('[data-stamp]')].find(v=>v.dataset.stamp===i.id),content=g?.querySelector('[data-erasable-content]'),matrix=content?.getScreenCTM();if(!matrix)continue;let box;try{box=content.getBBox()}catch(err){continue}let scale=Math.hypot(matrix.a,matrix.b),radius=diam/2/Math.max(.001,scale),inv=matrix.inverse(),cuts=i.eraseCuts||[],added=false;for(let p of samples){let q=new DOMPoint(...p).matrixTransform(inv),x=q.x,y=q.y,dx=Math.max(box.x-x,0,x-box.x-box.width),dy=Math.max(box.y-y,0,y-box.y-box.height);if(dx*dx+dy*dy>(radius+(i.n==='フリーハンド'?(i.thick??3)/2:0))**2)continue;if(i.n==='フリーハンド'&&!(i.points||[]).slice(1).some((v,j)=>shapeSegmentDist([x,y],i.points[j],v)<=radius+(i.thick??3)/2))continue;let v=[+x.toFixed(3),+y.toFixed(3),+radius.toFixed(3)],last=cuts.at(-1);if(last&&shapeDist(last,v)<radius/5&&Math.abs(last[2]-radius)<.001)continue;cuts.push(v);added=true}if(added){i.eraseCuts=cuts;eraseGesture.changed=true;g.outerHTML=mapStampSVG(i)}}};const smartSelected=()=>editor.stamps.find(i=>i.id===selectedStamp&&i.smartShape&&!i.locked);const smartWorldPoints=i=>(i.points||[]).map(p=>{let a=(i.a||0)*Math.PI/180,k=(i.size||100)/100;return [i.x+k*(p[0]*Math.cos(a)-p[1]*Math.sin(a)),i.y+k*(p[0]*Math.sin(a)+p[1]*Math.cos(a))]});const smartFrameDraw=(item=smartSelected())=>{map.querySelector('[data-smart-frame]')?.remove();if(!item||drawMode||diagramEraseMode||overview||diagramDataMode||!map.getScreenCTM()||!Array.from(map.querySelectorAll('[data-stamp]')).some(el=>el.dataset.stamp===item.id))return;let g=map.querySelector('#liveInk')?.parentNode;if(g)g.insertAdjacentHTML('beforeend',shapeFrame(shapeBounds(smartWorldPoints(item)),12/Math.max(.001,map.getScreenCTM().a)))};smartFrameDraw();bindDiagramCallouts(map,editor);map.dataset.noggyDrawing='1';map.onpointerdown=e=>{if(window.NoggyTextInput?.drawingLocked())return;if(diagramEraseMode){if(eraseGesture)return;e.preventDefault();eraseGesture={id:e.pointerId,before:clone(editor.stamps),changed:false};map.setPointerCapture(e.pointerId);eraseAt(e);return}let handle=e.target.closest('[data-shape-handle]')?.dataset.shapeHandle,smart=smartSelected();if(handle&&smart&&!drawMode){e.preventDefault();if(handle==='delete'){selectedStamp='';drawMode=true;diagramDataMode=false;diagramRecordId='';diagramBlankTap=null;diagramCommit(editor.stamps.filter(j=>j.id!==smart.id));return}let p=inkPoint(e);smartDrag={id:e.pointerId,kind:handle,old:clone(smart),p,center:[smart.x,smart.y],next:clone(smart)};map.setPointerCapture(e.pointerId);return}if(drawMode){diagramLastTap=null;diagramCycle=null;diagramBlankTap=null;if(ink){shapeStop(ink);ink=null;inkPreview();$('liveInk').innerHTML='';return}ink={id:e.pointerId,points:[inkPoint(e)]};map.setPointerCapture(e.pointerId);inkPreview();let st=ink;shapeArm(st,[e.clientX,e.clientY],12/Math.max(.001,map.getScreenCTM().a),inkPreview,()=>ink===st&&map.isConnected&&drawMode&&state.tab===3);return}if(drag||points.size>=2)return;let g=e.target.closest('[data-stamp]');if(g)sideCraneSelected=false;if(!g||points.size){diagramLastTap=null;diagramCycle=null;if(!points.size)blankGesture={id:e.pointerId,x:e.clientX,y:e.clientY,t:Date.now(),cx:d.panX??200,cy:d.panY??200,moved:false};else{blankGesture=null;diagramBlankTap=null}points.set(e.pointerId,{x:e.clientX,y:e.clientY});map.setPointerCapture(e.pointerId);if(points.size===1)beginPan(e.pointerId,points.get(e.pointerId));else{let [a,b]=[...points.values()];pinch={dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom:d.zoom,anchor:world((a.x+b.x)/2,(a.y+b.y)/2)};pan=null;}return;}diagramBlankTap=null;let stack=diagramHitStack(map,e.clientX,e.clientY);if(!stack.includes(g.dataset.stamp))stack.unshift(g.dataset.stamp);let keep=diagramCycle&&diagramCycle.stack===stack.join('|')&&stack.includes(selectedStamp)&&Math.hypot(diagramCycle.x-e.clientX,diagramCycle.y-e.clientY)<=24;if(keep)g=[...map.querySelectorAll('[data-stamp]')].find(el=>el.dataset.stamp===selectedStamp)||g;let i=editor.stamps.find(i=>i.id===g.dataset.stamp);if(!i)return;drag={i,id:e.pointerId,x:e.clientX,y:e.clientY,t:Date.now(),g,stack,personTag:isPerson(i)&&!isCustomStamp(i)?(e.target.closest('[data-person-endpoint]')?.dataset.personEndpoint==='E'?'E':'S'):null};map.setPointerCapture(e.pointerId)};map.onpointermove=e=>{if(window.NoggyTextInput?.drawingLocked()){if(ink||eraseGesture||drag||smartDrag||points.size)map.onpointercancel();return}if(diagramEraseMode){if(eraseGesture?.id===e.pointerId)eraseAt(e);else if(!eraseGesture&&e.pointerType==='mouse')erasePointer(e);return}if(smartDrag?.id===e.pointerId){let g=smartDrag,p=inkPoint(e),o=g.old,n=clone(o);if(g.kind==='move'){n.x=o.x+p[0]-g.p[0];n.y=o.y+p[1]-g.p[1]}else if(g.kind==='rotate'){let a=Math.atan2(p[1]-g.center[1],p[0]-g.center[0])-Math.atan2(g.p[1]-g.center[1],g.p[0]-g.center[0]);n.a=((o.a||0)+a*180/Math.PI+360)%360}else n.size=Math.max(10,Math.min(800,(o.size||100)*shapeDist(p,g.center)/Math.max(1,shapeDist(g.p,g.center))));g.next=n;let el=[...map.querySelectorAll('[data-stamp]')].find(v=>v.dataset.stamp===o.id);if(el)el.outerHTML=mapStampSVG(n);smartFrameDraw(n);return}if(drawMode){if(ink?.id===e.pointerId){let p=inkPoint(e),last=ink.points.at(-1);if(ink.fitted)return;if(shapeDist(p,last)>.5&&ink.points.length<3000){ink.points.push(p);inkPreview()}if(!ink.holdAt||shapeDist([e.clientX,e.clientY],ink.holdAt)>4){let st=ink;shapeArm(st,[e.clientX,e.clientY],12/Math.max(.001,map.getScreenCTM().a),inkPreview,()=>ink===st&&map.isConnected&&drawMode&&state.tab===3)}}return}if(points.has(e.pointerId)){if(blankGesture?.id===e.pointerId&&Math.hypot(e.clientX-blankGesture.x,e.clientY-blankGesture.y)>6){blankGesture.moved=true;diagramBlankTap=null}points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&points.size===2){let [a,b]=[...points.values()],x=(a.x+b.x)/2,y=(a.y+b.y)/2;d.zoom=Math.max(25,Math.min(800,Math.round(pinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/pinch.dist)));d.panX??=200;d.panY??=200;redrawView();let p=world(x,y);d.panX=Math.max(-400,Math.min(800,d.panX+pinch.anchor.x-p.x));d.panY=Math.max(-400,Math.min(800,d.panY+pinch.anchor.y-p.y));redrawView();}else if(pan){d.panX=Math.max(-400,Math.min(800,pan.cx-(e.clientX-pan.x)*pan.scale));d.panY=Math.max(-400,Math.min(800,pan.cy-(e.clientY-pan.y)*pan.scale));redrawView();}return;}if(drag&&drag.id!==e.pointerId)return;if(!drag||overview||drag.i.locked)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;let rect=map.getBoundingClientRect(),scale=view/Math.min(rect.width,rect.height),a=-d.angle*Math.PI/180;const mx=scale*(dx*Math.cos(a)-dy*Math.sin(a)),my=scale*(dx*Math.sin(a)+dy*Math.cos(a));drag.nx=drag.i.x+mx;drag.ny=drag.i.y+my;if(drag.personTag){drag.personPatch=personMovePatch(drag.i,drag.personTag,mx,my);drag.g.outerHTML=mapStampSVG({...drag.i,...drag.personPatch});drag.g=[...map.querySelectorAll('[data-stamp]')].find(el=>el.dataset.stamp===drag.i.id)||drag.g}else drag.g.setAttribute('transform',`translate(${drag.nx} ${drag.ny})`)};map.onpointerup=e=>{if(window.NoggyTextInput?.drawingLocked()){if(ink||eraseGesture||drag||smartDrag||points.size)map.onpointercancel();return}if(diagramEraseMode){if(eraseGesture?.id!==e.pointerId)return;let g=eraseGesture;eraseGesture=null;map.querySelector('[data-eraser-pointer]')?.remove();if(g.changed){editor.undo.push(g.before);if(editor.undo.length>100)editor.undo.shift();editor.redo=[];save();$('undoDiagram').disabled=false;$('redoDiagram').disabled=true}return}if(smartDrag?.id===e.pointerId){let g=smartDrag;smartDrag=null;if(JSON.stringify(g.old)!==JSON.stringify(g.next))diagramCommit(editor.stamps.map(i=>i.id===g.old.id?g.next:i));else renderDiagram();return}if(drawMode){if(ink?.id!==e.pointerId)return;let fit=ink.fitted;shapeStop(ink);let p=fit?.points||ink.points;ink=null;if(p.length===1)p.push([p[0][0]+.1,p[0][1]]);let x=(Math.min(...p.map(v=>v[0]))+Math.max(...p.map(v=>v[0])))/2,y=(Math.min(...p.map(v=>v[1]))+Math.max(...p.map(v=>v[1])))/2;let i={...dflt,id:uid(),n:'フリーハンド',cat:'作図',size:100,x,y,points:p.map(v=>[+(v[0]-x).toFixed(2),+(v[1]-y).toFixed(2)]),w:Math.max(...p.map(v=>v[0]))-Math.min(...p.map(v=>v[0])),h:Math.max(...p.map(v=>v[1]))-Math.min(...p.map(v=>v[1])),color:d.inkColor||'#17343e',thick:d.inkWidth??3,no:d.inkNo??'',...(fit?{smartShape:fit.name,label:fit.name}:{})};if(fit){drawMode=false;selectedStamp=i.id;diagramDataMode=false;diagramRecordId=''}diagramCommit([...editor.stamps,i]);return}if(points.has(e.pointerId)){let tap=blankGesture;blankGesture=null;points.delete(e.pointerId);pinch=null;pan=null;if(points.size){diagramBlankTap=null;let [id,p]=points.entries().next().value;beginPan(id,p);}else if(tap&&tap.id===e.pointerId&&!tap.moved&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=6&&Date.now()-tap.t<=380){d.panX=tap.cx;d.panY=tap.cy;let now=Date.now(),last=diagramBlankTap;if(last&&now-last.t<=380&&Math.hypot(tap.x-last.x,tap.y-last.y)<=24){diagramBlankTap=null;diagramLastTap=null;diagramCycle=null;selectedStamp='';diagramRecordId='';diagramDataMode=false;d.panX=200;d.panY=200;d.zoom=100;save();renderDiagram();}else{diagramBlankTap={x:tap.x,y:tap.y,t:now};if(smartSelected()){selectedStamp='';drawMode=true;diagramDataMode=false;diagramRecordId='';diagramBlankTap=null;save();renderDiagram()}else{redrawView();save()}}}else{diagramBlankTap=null;save()}return;}if(!drag||drag.id!==e.pointerId)return;let {i,nx,ny,t,x,y,stack,personPatch}=drag;drag=null;if(!i.locked&&!overview&&Math.hypot(e.clientX-x,e.clientY-y)>6&&nx!==undefined){diagramLastTap=null;diagramCycle=null;if(selectedStamp!==i.id)diagramRecordId='';selectedStamp=i.id;diagramDataMode=false;diagramCommit(editor.stamps.map(j=>j.id===i.id?{...j,...(personPatch||{x:nx,y:ny})}:j));return}if(Math.hypot(e.clientX-x,e.clientY-y)<=6){let choice=diagramTapChoice(stack,selectedStamp,diagramLastTap,diagramCycle,x,y,Date.now());diagramLastTap=choice.last;diagramCycle=choice.cycle;if(selectedStamp!==choice.id)diagramRecordId='';selectedStamp=choice.id;if(diagramCameraStamp(editor.stamps.find(j=>j.id===selectedStamp)))diagramDataMode=false;if(overview&&!diagramDataMode)overview=false;renderDiagram()}else{diagramLastTap=null;diagramCycle=null}};map.onpointerleave=()=>{map.querySelector('[data-eraser-pointer]')?.remove()};map.onpointercancel=()=>{if(eraseGesture){editor.stamps=eraseGesture.before;eraseGesture=null}diagramLastTap=null;diagramCycle=null;diagramBlankTap=null;blankGesture=null;shapeStop(ink);ink=null;smartDrag=null;points.clear();pinch=null;pan=null;drag=null;save();renderDiagram()};async function exportDiagram(format){
 let data=state.records.find(r=>r.id===diagramRecordId)?.data || state.data;
 if(diagramCut && diagramCut!==String(data['Cut#']??'').trim()){
   const matches=state.records.filter(r=>String(r.data['Cut#']??'').trim()===diagramCut);
   data=matches.length===1 ? matches[0].data : {'Cut#':diagramCut};
 }
 const name=exportCutTake(data)+'_'+exportTimestamp()+(workSideView?'_側面図':'_MAP');
 let btn=$(format==='pdf'?'pdfDiagram':'pngDiagram');btn.disabled=true;let u;try{let svg=map.cloneNode(true);svg.removeAttribute('style');svg.querySelector('#liveInk')?.remove();svg.querySelector('[data-smart-frame]')?.remove();svg.querySelector('[data-eraser-pointer]')?.remove();svg.querySelector('[data-ghost-cameras]')?.remove();svg.querySelectorAll('[data-stamp-lock-ui]').forEach(el=>el.remove());svg.querySelectorAll('[data-stamp] [stroke="#37898b"][stroke-dasharray="3 2"]').forEach(el=>el.setAttribute('stroke','none'));let vb=map.viewBox.baseVal,w=2400,h=Math.max(1,Math.round(w*vb.height/vb.width));svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));u=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));let im=await new Promise((resolve,reject)=>{let image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('図面を読み込めませんでした'));image.src=u});let c=document.createElement('canvas');c.width=w;c.height=h;let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);let blob=await new Promise(resolve=>c.toBlob(resolve,format==='pdf'?'image/jpeg':'image/png',.98));if(!blob)throw Error('画像の生成に失敗しました');if(format==='pdf')await shareGeneratedFile(assembleDataPDF([{w,h,jpeg:blob}],595.28,841.89,24,true),name+'.pdf');else await shareGeneratedFile(blob,name+'.png')}catch(e){alert('図面の保存に失敗しました。'+(e.message||''))}finally{if(u)URL.revokeObjectURL(u);btn.disabled=false}}$('pngDiagram').onclick=()=>exportDiagram('png');$('pdfDiagram').onclick=()=>exportDiagram('pdf')}
function sunSVG(d,v){if(d.scene!=='屋外'||d.sunVisible===false)return '';let lines='';let altitude=d.sunAlt??45;let opacity=.18+.32*Math.cos(altitude*Math.PI/180);for(let x=-600;x<=600;x+=45)lines+='<path d="M'+x+' -600 V600" stroke="#c5a34c" stroke-opacity="'+opacity+'" stroke-dasharray="7 5" fill="none"/><path d="M'+(x-5)+' 0 l5 8 5 -8" stroke="#c5a34c" fill="none"/>';return '<g pointer-events="none" transform="translate(200 200) rotate('+((d.sunAz??45)+180)+')">'+lines+'</g>'}function compassSVG(d,v){let x=(d.panX??200)+v/2-v*.075,y=(d.panY??200)-v/2+v*.075;return '<g data-compass="" pointer-events="none" transform="translate('+x+' '+y+') scale('+v/400+')"><circle r="25" fill="white" stroke="#9bafb4"/><g transform="rotate('+d.angle+')"><path d="M0 -19 L7 5 0 1 -7 5Z" fill="#37898b"/><path d="M0 19 L7 -5 0 -1 -7 -5Z" fill="#aab9bd"/><text y="-20" text-anchor="middle" font-size="8" fill="#17343e">N</text></g></g>'}function isJib(i){return ['ジブ','クレーン・ジブ','クレーン'].includes(i.n)}
function jibPoint(i,t){let angle=((i.jaS??0)+((i.jaE??60)-(i.jaS??0))*t)*Math.PI/180,r=(i.jrS??80)+((i.jrE??80)-(i.jrS??80))*t;const elevation=((i.jElevationS??0)+((i.jElevationE??0)-(i.jElevationS??0))*t)*Math.PI/180;r*=Math.cos(elevation);return [r*Math.sin(angle),-r*Math.cos(angle)]}
function stampHasEnd(i){return isPerson(i)&&!isCustomStamp(i)?personHasEnd(i):i.endEnabled!==false}
function planRail(i){return ['直線レール','円形レール','曲線レール'].includes(i.planRail)?i.planRail:'なし'}
function planSingleValue(i,k){const v=i[k];if(v!==undefined&&v!==null&&Number.isFinite(Number(v)))return Number(v);if(/^singleTilt[SE]$/.test(k))return Number(i.planTilt)||0;if(/^singleFov[SE]$/.test(k))return Number(i.f??45);if(/^singleRange[SE]$/.test(k))return Number(i.len??100);return ({singleHeightS:0,singleHeightE:0,singleXS:0,singleXE:0,singleYS:0,singleYE:0,singlePanS:0,singlePanE:0,planRailLength:100,planRailDiameter:100,planRailWidth:20,planRailArc:180,singleRollS:0,singleRollE:0})[k]??0}
function planSinglePoint(i,tag){const rail=planRail(i),p=Math.max(0,Math.min(100,Number(i[tag==='S'?'sp':'ep']??(tag==='S'?0:100))));if(rail==='直線レール')return [0,planSingleValue(i,'planRailLength')*(.5-p/100)];if(rail==='円形レール'){const t=p/100*2*Math.PI,R=planSingleValue(i,'planRailDiameter')/2;return [R*Math.cos(t),R*Math.sin(t)]}if(rail==='曲線レール'){const angle=planSingleValue(i,'planRailArc')*Math.PI/180,R=planSingleValue(i,'planRailLength')/angle,t=-Math.PI/2+p/100*angle;return [R*Math.cos(t),R*Math.sin(t)]}return [planSingleValue(i,'singleX'+tag),planSingleValue(i,'singleY'+tag)+(i.n==='パンサー'?planSingleValue(i,'singlePancerPos'+tag)*planSingleValue(i,'planRailLength')/200:0)]}
function planSingleRailSVG(i){const rail=planRail(i),w=planSingleValue(i,'planRailWidth');if(rail==='直線レール'){const h=planSingleValue(i,'planRailLength'),n=Math.max(2,Math.ceil(h/9));return '<g fill="none" stroke-width="1.6"><path d="M'+(-w/2)+' '+(-h/2)+'V'+h/2+' M'+w/2+' '+(-h/2)+'V'+h/2+'"/>'+Array.from({length:n},(_,j)=>'<path d="M'+(-w/2-2)+' '+(-h/2+j*h/(n-1))+'H'+(w/2+2)+'"/>').join('')+'</g>'}if(rail==='円形レール'){const R=planSingleValue(i,'planRailDiameter')/2,g=Math.min(w/2,R-.5);return '<g fill="none" stroke-width="1.6"><circle r="'+(R-g)+'"/><circle r="'+(R+g)+'"/>'+Array.from({length:32},(_,j)=>{const a=j*Math.PI/16,pt=r=>[r*Math.cos(a),r*Math.sin(a)].join(' ');return '<path d="M'+pt(Math.max(0,R-g-2))+'L'+pt(R+g+2)+'"/>'}).join('')+'</g>'}if(rail==='曲線レール')return planCurvedRailSVG({...i,n:'曲線レール',h:2*planSingleValue(i,'planRailLength')/(planSingleValue(i,'planRailArc')*Math.PI/180),curveLength:planSingleValue(i,'planRailLength'),w:2*w,arc:planSingleValue(i,'planRailArc')});return ''}
function cameraProjection(pan=0,tilt=0,plan=false,roll=0){
 const rad=v=>panAngle360(v)*Math.PI/180,a=rad(pan),b=rad(tilt),r=rad(roll),ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cr=Math.cos(r),sr=Math.sin(r);
 // Roll is about the optical axis, before tilt and pan. The lens center is invariant under roll.
 return ([x,y,z])=>{const yr=y*cr-z*sr,zr=y*sr+z*cr,X=x*cb-yr*sb,Y=x*sb+yr*cb;return plan?[zr*ca+X*sa,-X*ca+zr*sa,Y]:[X*ca-zr*sa,-Y,X*sa+zr*ca]}
}
function cameraFrustumGeometry(f=45,l=100,tilt=0,pan=0,plan=true,roll=0){
 const project=cameraProjection(pan,tilt,plan,roll),a=Math.max(1,Math.min(179,Number(f)||45))*Math.PI/360,L=Math.max(1,Number(l)||100),th=Math.tan(a),tv=th*9/16,d=L/Math.hypot(1,th,tv),p=v=>project(v).slice(0,2).map(n=>n*.75);
 return {origin:p([24,0,0]),corners:[[-1,-1],[-1,1],[1,1],[1,-1]].map(([y,z])=>p([24+d,y*d*tv,z*d*th])),axis:p([24+d,0,0])}
}
function cameraFrustumSVG(f=45,l=100,tilt=0,pan=0,plan=true,roll=0){
 const {origin,corners,axis}=cameraFrustumGeometry(f,l,tilt,pan,plan,roll),pt=p=>p.map(n=>Number(n.toFixed(4))).join(' ');
 return '<g data-plan-frustum="" fill="none" stroke-width="1" stroke-linejoin="round" opacity=".72"><polygon points="'+corners.map(p=>pt(p).replace(' ',',')).join(' ')+'" stroke-dasharray="3 2"/>'+corners.map(p=>'<path d="M'+pt(origin)+'L'+pt(p)+'"/>').join('')+'<path d="M'+pt(origin)+'L'+pt(axis)+'" stroke-dasharray="2 3" opacity=".65"/></g>'
}
function planFrustumSVG(f=45,l=100,tilt=0,roll=0){return cameraFrustumSVG(f,l,tilt,0,true,roll)}
function motionSamples(point,count=96){return Array.from({length:count+1},(_,j)=>point(j/count))}
function motionSegmentObstacle(a,b,r=5){
 const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1,n=[-dy/d*r,dx/d*r],u=[dx/d*r,dy/d*r];
 return [[a[0]-u[0]+n[0],a[1]-u[1]+n[1]],[b[0]+u[0]+n[0],b[1]+u[1]+n[1]],[b[0]+u[0]-n[0],b[1]+u[1]-n[1]],[a[0]-u[0]-n[0],a[1]-u[1]-n[1]]]
}
function motionBlocked(p,polys,pad=4){
 const distance=(a,b)=>{const x=b[0]-a[0],y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y)};
 return polys.some(poly=>{let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if(distance(a,b)<pad)return true;if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside}return inside})
}
function motionOtherObstacles(i,factor=1){
 // Conservative local rectangles for other visible stamps. Use the same world/local transform as the renderer.
 if(typeof activeDiagramEditor!=='function')return [];
 const editor=activeDiagramEditor(),sc=(Number(i.size)||100)/100*factor,angle=(isJib(i)?0:Number(i.a)||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),flip=i.flipX?-1:1;
 const local=([x,y])=>{x-=Number(i.x)||0;y-=Number(i.y)||0;return [(x*c+y*s)/sc*flip,(-x*s+y*c)/sc]};
 const rect=(x,y,w,h)=>[[x-w,y-h],[x+w,y-h],[x+w,y+h],[x-w,y+h]];
 const out=[];
 for(const o of editor.stamps||[]){
  if(o.id===i.id||!diagramLayerVisible(o,editor.diagram)||(!workSideView&&!diagramStampVisible(o,diagramCut,overview,subject)))continue;
  if(workSideView?!(o.cat==='側面機材'||o.sideStamp||isPerson(o)||o.cat==='商品'||['テキストボックス','フリーハンド'].includes(o.n)):o.cat==='側面機材')continue;
  const os=(Number(o.size)||100)/100,oa=(Number(o.a)||0)*Math.PI/180,co=Math.cos(oa),si=Math.sin(oa);
  let w=Math.max(12,(Number(o.w)||40)/2),hh=Math.max(12,(Number(o.h)||40)/2);
  if(isPerson(o)){w=Math.max(w,23);hh=Math.max(hh,workSideView?65:26)}
  if(o.cat==='照明部'){w=Math.max(w,25);hh=Math.max(hh,workSideView?Math.min(220,(Number(o.lightHeight)||100)+25):25)}
  const p=rect(0,0,w,hh).map(([x,y])=>local([(Number(o.x)||0)+os*(x*co-y*si),(Number(o.y)||0)+os*(x*si+y*co)]));out.push(p);
 }
 return out
}
function motionInsetLayout(samples,dist,obstacles){
 const total=dist.at(-1),middle=total/2,mid=samples.reduce((best,p,k)=>Math.abs(dist[k]-middle)<Math.abs(dist[best]-middle)?k:best,0),m=samples[mid],S=samples[0],E=samples.at(-1);
 const dx=E[0]-S[0],dy=E[1]-S[1],len=Math.hypot(dx,dy),u=len>.001?[dx/len,dy/len]:[1,0],n=[-u[1],u[0]];
 // Prefer adjacent free space. Do not move the actual cameras or invent a trajectory.
 const directions=[n,[-n[0],-n[1]],u,[-u[0],-u[1]],...[0,1,2,3,4,5,6,7].map(j=>[Math.cos(j*Math.PI/4),Math.sin(j*Math.PI/4)])];
 for(const scale of [1,.85,.7])for(let d=25;d<=180;d+=6)for(const dir of directions){
  const p=[m[0]+dir[0]*d,m[1]+dir[1]*d],w=94*scale,h=68*scale;
  const box=[[p[0]-w/2,p[1]-h/2],[p[0]+w/2,p[1]-h/2],[p[0]+w/2,p[1]+h/2],[p[0]-w/2,p[1]+h/2]];
  // Check both directions: a small obstacle entirely inside the proposed panel must also be rejected.
  let collision=false;for(let x=-w/2;x<=w/2+.01&&!collision;x+=Math.max(1,w/12))for(let y=-h/2;y<=h/2+.01;y+=Math.max(1,h/10))if(motionBlocked([p[0]+x,p[1]+y],obstacles,4)){collision=true;break}
  if(collision||obstacles.some(poly=>poly.some(q=>Math.abs(q[0]-p[0])<=w/2+4&&Math.abs(q[1]-p[1])<=h/2+4)))continue;
  if(box.some(q=>motionBlocked(q,obstacles,4)))continue;
  return {center:p,scale,path:samples}
 }
 return null
}
function motionInsetGeometry(path){
 const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),w=maxX-minX,h=maxY-minY,cx=(minX+maxX)/2,cy=(minY+maxY)/2;
 for(const extent of [1,.85,.7,.55]){
  const scale=extent*Math.min(48/Math.max(w,.00001),24/Math.max(h,.00001)),points=path.map(p=>[(p[0]-cx)*scale,(p[1]-cy)*scale+7]),S=points[0],E=points.at(-1),lengths=[0];
  for(let k=1;k<points.length;k++)lengths.push(lengths.at(-1)+Math.hypot(points[k][0]-points[k-1][0],points[k][1]-points[k-1][1]));
  const total=lengths.at(-1),at=d=>{d=Math.max(0,Math.min(total,d));let k=1;while(k<lengths.length-1&&lengths[k]<d)k++;const t=(d-lengths[k-1])/(lengths[k]-lengths[k-1]||1);return points[k-1].map((v,i)=>v+(points[k][i]-v)*t)};
  const tipDist=total-7,tip=at(tipDist),prev=at(tipDist-6),dx=tip[0]-prev[0],dy=tip[1]-prev[1],l=Math.hypot(dx,dy)||1,u=[dx/l,dy/l],n=[-u[1],u[0]],wings=[-1,1].map(sign=>[tip[0]-u[0]*6+n[0]*sign*3,tip[1]-u[1]*6+n[1]*sign*3]),visible=[at(5),...points.filter((p,k)=>lengths[k]>5&&lengths[k]<tipDist),tip];
  if(total<17)continue;
  const segments=[...visible.slice(1).map((p,j)=>[visible[j],p]),...wings.map(p=>[p,tip])];
  const closed=Math.hypot(S[0]-E[0],S[1]-E[1])<8;
  const candidates=(p,halfW=5.5)=>{
   const halfH=6.5,valid=q=>{
    if(q[0]-halfW<-43||q[0]+halfW>43||q[1]-halfH<-15||q[1]+halfH>30)return false;
    const rectDist=z=>Math.hypot(Math.max(0,Math.abs(z[0]-q[0])-halfW),Math.max(0,Math.abs(z[1]-q[1])-halfH));
    if(rectDist(S)<5.5||rectDist(E)<6)return false;
    return !segments.some(([a,b])=>{const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])));return Array.from({length:steps+1},(_,j)=>[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]).some(z=>rectDist(z)<2.5)});
   };
   const out=[];for(let y=-8;y<=23;y+=1)for(let x=Math.ceil(-43+halfW);x<=43-halfW;x+=1){const q=[x,y];if(valid(q))out.push(q)}
   return out.sort((a,b)=>Math.hypot(a[0]-p[0],a[1]-p[1])-Math.hypot(b[0]-p[0],b[1]-p[1]));
  };
  if(closed){const label=candidates(S,12)[0];if(label)return {S,E,visible,tip,wings,labels:[{tag:'S/E',p:label}]};continue}
  const ss=candidates(S),ee=candidates(E);let best=null,score=Infinity;
  for(const a of ss.slice(0,100))for(const b of ee.slice(0,100)){if(Math.abs(a[0]-b[0])<13&&Math.abs(a[1]-b[1])<15)continue;const d=Math.hypot(a[0]-S[0],a[1]-S[1])+Math.hypot(b[0]-E[0],b[1]-E[1]);if(d<score){score=d;best=[a,b]}}
  if(best)return {S,E,visible,tip,wings,labels:[{tag:'S',p:best[0]},{tag:'E',p:best[1]}]};
 }
 return null
}
function motionInsetSVG(inset){
 const g=motionInsetGeometry(inset.path);if(!g)return '';const pt=p=>p.map(n=>Number(n.toFixed(3))).join(' '),d=g.visible.map((q,j)=>(j?'L':'M')+pt(q)).join(' '),head='M'+pt(g.wings[0])+'L'+pt(g.tip)+'L'+pt(g.wings[1]),[x,y]=inset.center;
 const textStyle='font-family:system-ui,-apple-system,sans-serif;font-size:9px;font-weight:600;-webkit-text-size-adjust:none;text-size-adjust:none;letter-spacing:normal';
 const label=({tag,p})=>'<text x="'+p[0]+'" y="'+(p[1]+3)+'" text-anchor="middle" style="'+textStyle+'" stroke="none">'+tag+'</text>';
 return '<g data-move-arrow="inset" pointer-events="none" transform="translate('+x+' '+y+') scale('+inset.scale+')"><rect x="-47" y="-34" width="94" height="68" rx="5" fill="white" stroke-width="1.1"/><text x="0" y="-22" text-anchor="middle" style="'+textStyle+'" stroke="none">移動拡大</text><path d="M-42 -17H42" stroke-width=".6" opacity=".45"/><path d="'+d+'" fill="none" stroke-width="1.9" stroke-dasharray="4 2.5"/><path d="'+head+'" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="'+g.S[0]+'" cy="'+g.S[1]+'" r="3.1" stroke="white" stroke-width=".8"/><circle cx="'+g.E[0]+'" cy="'+g.E[1]+'" r="3.6" fill="white" stroke-width="1.5"/>'+g.labels.map(label).join('')+'</g>'
}
function moveArrowGeometry(S,E,obstacles=[],trajectory=null){
 const path=trajectory?.length>1?trajectory:[S,E],samples=[path[0]],dist=[0];
 for(let j=1;j<path.length;j++){const a=path[j-1],b=path[j],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(l/1.5));if(!l)continue;for(let k=1;k<=n;k++){samples.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]);dist.push(dist.at(-1)+l/n)}}
 const total=dist.at(-1),mid=total/2,center=samples.reduce((best,p,k)=>Math.abs(dist[k]-mid)<Math.abs(dist[best]-mid)?k:best,0);
 if(total<.01)return null;
 const runs=[];let start=-1;
 for(let k=0;k<samples.length;k++){const p=samples[k],ok=dist[k]>=5&&dist[k]<=total-5&&!motionBlocked(p,obstacles,5);
  if(ok&&start<0)start=k;
  if(start>=0&&(!ok||k===samples.length-1)){const end=ok?k:k-1;if(dist[end]-dist[start]>=25)runs.push([start,end]);start=-1}
 }
 runs.sort((a,b)=>(dist[b[1]]-dist[b[0]])-(dist[a[1]]-dist[a[0]])||Math.abs((dist[a[1]]+dist[a[0]])/2-mid)-Math.abs((dist[b[1]]+dist[b[0]])/2-mid));
 for(const [a,b] of runs){for(let j=b;j>a&&dist[j]-dist[a]>=25;j--){const tip=samples[j];let k=j-1;while(k>a&&dist[j]-dist[k]<7)k--;const prev=samples[k],dx=tip[0]-prev[0],dy=tip[1]-prev[1],l=Math.hypot(dx,dy);if(l<2)continue;
  const u=[dx/l,dy/l],n=[-u[1],u[0]],wings=[-1,1].map(sign=>[tip[0]-u[0]*8+n[0]*sign*4,tip[1]-u[1]*8+n[1]*sign*4]);
  if(wings.some(w=>Array.from({length:7},(_,t)=>[w[0]+(tip[0]-w[0])*t/6,w[1]+(tip[1]-w[1])*t/6]).some(p=>motionBlocked(p,obstacles,3))))continue;
  return {points:samples.slice(a,j+1),tip,wings}
 }}
 // Show the actual movement in a separately labelled magnified inset, not a detached direction arrow.
 const inset=motionInsetLayout(samples,dist,obstacles);return inset?{inset}:null;
}
function moveArrowSVG(S,E,obstacles=[],trajectory=null){
 const p=moveArrowGeometry(S,E,obstacles,trajectory);if(!p)return '';const pt=a=>a.map(n=>Number(n.toFixed(3))).join(' ');
 if(p.inset)return motionInsetSVG(p.inset);
 if(!p.points)return '';
 const d=p.points.map((q,j)=>(j?'L':'M')+pt(q)).join(' '),head='M'+pt(p.wings[0])+'L'+pt(p.tip)+'L'+pt(p.wings[1]);
 return '<g data-move-arrow="trajectory" fill="none" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"><path d="'+d+'" stroke="white" stroke-width="4" stroke-dasharray="5 4"/><path d="'+d+'" stroke-width="1.9" stroke-dasharray="5 4"/><path d="'+head+'" stroke="white" stroke-width="4.2"/><path d="'+head+'" stroke-width="2"/></g>'
}
function cameraArrowObstacle(p,pan,tilt,roll,f,l,plan,showRanges,flip=false){
 const transform=q=>[p[0]+q[0]*(flip?-1:1),p[1]+q[1]],body=[[-20,-20],[20,-20],[20,20],[-20,20]].map(transform);
 if(!showRanges)return [body];const g=cameraFrustumGeometry(f,l,tilt,pan,plan,roll);
 // Convex hull of the frustum projection also protects its interior.
 return [body,sideCameraHull([g.origin,...g.corners].map(transform))]
}
function planSingleSVG(i,showRanges){const S=planSinglePoint(i,'S'),E=planSinglePoint(i,'E'),same=Math.hypot(S[0]-E[0],S[1]-E[1])<.01,coincident=stampHasEnd(i)&&same&&['Pan','Tilt','Roll','Fov','Range'].every(k=>planSingleValue(i,'single'+k+'S')===planSingleValue(i,'single'+k+'E'));if(overview&&cross){return '<g transform="translate('+S.join(' ')+') rotate('+(-(i.a??0)-(state.diagram.angle??0))+')"><path d="M-11 0H11M0 -11V11" stroke-width="2.5"/></g>'}let out=overview?'':planSingleRailSVG(i);if(!overview&&stampHasEnd(i)&&(!same||planRail(i)!=='なし')){const obstacles=['S','E'].flatMap(tag=>cameraArrowObstacle(tag==='S'?S:E,planSingleValue(i,'singlePan'+tag),planSingleValue(i,'singleTilt'+tag),planSingleValue(i,'singleRoll'+tag),planSingleValue(i,'singleFov'+tag),planSingleValue(i,'singleRange'+tag),true,showRanges));const path=planRail(i)==='なし'?[S,E]:motionSamples(t=>planSinglePoint({...i,sp:(i.sp??0)+((i.ep??100)-(i.sp??0))*t},'S'));out+=moveArrowSVG(S,E,[...obstacles,...motionOtherObstacles(i)],path)}for(const tag of (overview||!stampHasEnd(i)||coincident?['S']:['E','S'])){const p=tag==='S'?S:E,tilt=planSingleValue(i,'singleTilt'+tag),pan=planSingleValue(i,'singlePan'+tag),roll=planSingleValue(i,'singleRoll'+tag),label=!stampHasEnd(i)?'':coincident?'S/E':tag;out+='<g transform="translate('+p.join(' ')+')" opacity="'+(tag==='E'?.5:1)+'"><g transform="rotate('+pan+')">'+(!overview&&showRanges?planFrustumSVG(planSingleValue(i,'singleFov'+tag),planSingleValue(i,'singleRange'+tag),tilt,roll):'')+planCameraLineSVG(tilt,0,roll)+'</g>'+(!overview&&label?'<text x="'+(tag==='E'?19:-19)+'" y="'+(tag==='E'&&same?12:4)+'" text-anchor="'+(tag==='E'?'start':'end')+'" font-size="10" stroke="white" stroke-width="2" paint-order="stroke">'+label+'</text>':'')+'</g>'}return out}
function planSingleControls(i,j){const t=j?'E':'S';return [...(planRail(i)==='なし'?[[ 'singleX'+t,'左右位置',-200,200],['singleY'+t,'上下位置',-200,200],...(i.n==='パンサー'?[['singlePancerPos'+t,'位置',-100,100]]:[])]:[[j?'ep':'sp','位置',0,100]]),['singlePan'+t,'パン (°)',0,360],['singleTilt'+t,'チルト (°)',0,360],['singleRoll'+t,'ロール (°)',0,360],['singleHeight'+t,'高さ',0,500],['singleFov'+t,'画角 (°)',1,179],['singleRange'+t,'画角範囲',10,250]]}
function planSingleReset(k){return ({singleFovS:45,singleFovE:45,singleRangeS:100,singleRangeE:100,planRailLength:100,planRailDiameter:100,planRailWidth:20,planRailArc:180})[k]??0}
function planCameraSize(i){if(isCustomModel(i))return false;return i.cat==='撮影部'||i.cat==='特機部'||isCameraStamp(i)}
function planSliderValue(i,k){if(k==='curveLength')return i.curveLength??Math.round(Math.max(12,i.h/2)*planRailArc(i)*Math.PI/180);if(isCustomModel(i)&&modelValue(i,k)!==undefined)return modelValue(i,k);if(isLightingStamp(i)&&lightingValue(i,k)!==undefined)return lightingValue(i,k);if(isBuiltinProduct(i)&&productValue(i,k)!==undefined)return productValue(i,k);if(isPerson(i)&&k.startsWith('person'))return personEndValue(i,k);if(k==='size'&&planCameraSize(i))return Math.round((i.size??170)/1.7*10)/10;const v=isPlanSingleCamera(i)&&/^(single|planRail)/.test(k)?planSingleValue(i,k):i[k]??planRailDefaults(i.n,i.cat)[k]??dflt[k];return (['sa','ea','singlePanS','singlePanE','singleRollS','singleRollE','planRollS','planRollE'].includes(k)||/^(singleTilt[SE]|planTilt[SE]?)$/.test(k))?panAngle360(v):v}
function endpointControls(i,j){if(isPlanSingleCamera(i))return planSingleControls(i,j);return [...(isJib(i)?[]:[[j?'ep':'sp','位置',0,100]]),[j?'ea':'sa','パン (°)',0,360],[j?'planTiltE':'planTiltS','チルト (°)',0,360],[j?'planRollE':'planRollS','ロール (°)',0,360],...(!isJib(i)?[[j?'planHeightE':'planHeightS','高さ',0,500]]:[]),[j?'ef':'sf','画角 (°)',1,179],[j?'el':'sl','画角範囲',10,250],...(isJib(i)?[[j?'jElevationE':'jElevationS','昇降',-45,85],[j?'jrE':'jrS','伸縮',10,300],[j?'jaE':'jaS','旋回',-360,360]]:[])]}
function stampCompactRow(cells){return '<div class="stamp-slider-row" style="--stamp-cols:'+cells.length+'">'+cells.join('')+'</div>'}
function stampPlanSlider(i,field){const [k,n,min,max]=field,v=planSliderValue(i,k);return '<label class="stamp-slider-cell"><span>'+esc(n)+'</span><span class="stamp-slider-inline"><input type="range" min="'+min+'" max="'+max+'" value="'+v+'" '+(k==='size'&&planCameraSize(i)?'step="0.1"':'')+' aria-label="'+esc(n)+'" data-adjust="'+k+'"><output data-value="'+k+'">'+Math.round(v*10)/10+'</output><button type="button" data-reset="'+k+'" aria-label="'+esc(n+' リセット')+'">↺</button></span></label>'}
function stampCommonRows(i){let fields=i.cat==='側面機材'&&!isCustomStamp(i)?[['size','サイズ (%)',10,400]]:stampControls(i);const cam=isCameraStamp(i)&&!isCustomStamp(i);if(cam)fields=fields.map(v=>v[0]==='a'?[v[0],'全体回転',v[2],v[3]]:v);const rows=[],take=keys=>{const f=keys.map(k=>fields.find(v=>v[0]===k)).filter(Boolean);if(f.length){rows.push(stampCompactRow(f.map(v=>stampPlanSlider(i,v))));fields=fields.filter(v=>!f.includes(v))}};const single=cam&&!stampHasEnd(i),standalone=cam&&!isPlanSingleCamera(i)&&!isJib(i),rail=isPlanSingleCamera(i)?planRail(i):standalone?i.n:'なし';take(['size']);if(single&&standalone&&['直線レール','円形レール','スライダー'].includes(rail)){take(['x','y','h','w'])}else if(single&&isPlanSingleCamera(i)&&['直線レール','円形レール'].includes(rail)){take(['x','y',rail==='直線レール'?'planRailLength':'planRailDiameter','planRailWidth'])}else if(single&&i.n==='パンサー'&&rail==='なし'){take(['x','y','planRailLength'])}else{take(['x','y']);take(['personXE','personYE']);if(rail==='曲線レール'){take(['arc','curveLength','w']);take(['planRailArc','planRailLength','planRailWidth'])}else{take(['planRailLength','planRailWidth']);take(['planRailDiameter','planRailWidth']);if(standalone)take(['h','w'])}}for(const field of fields)rows.push(stampCompactRow([stampPlanSlider(i,field)]));return rows.join('')}
function stampSingleEndpointRows(fields,cell){let rest=fields.slice(),out='';const take=keys=>{const group=keys.map(k=>rest.find(f=>f[0]===k)).filter(Boolean);if(group.length){out+=stampCompactRow(group.map(cell));rest=rest.filter(f=>!group.includes(f))}};take(['singleXS','singleYS','singlePancerPosS','sp','rigPosS']);take(['singlePanS','singleTiltS','sa','planTiltS','rigPanS','rigTiltS',...(fields.some(f=>f[0]==='jaS'||f[0]==='rigArmS')?['planRollS','rigRollS']:[])]);take(['singleRollS','singleHeightS','planRollS','planHeightS','rigRollS','rigHeightS','rigHeight']);take(['jElevationS','jrS','rigArmS','rigArmLengthS']);take(['jaS']);take(['singleFovS','singleRangeS','sf','sl']);for(const f of rest)out+=stampCompactRow([cell(f)]);return out}
function endpointGridStart(i){return '<div class="diagram-endpoint-grid" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:4px"><b>図面調整</b><b>S</b><b>E</b>'}
function planEndpointPanel(i){const start=endpointControls(i,0);if(!stampHasEnd(i))return '<div class="stamp-single-adjust"><b>図面調整</b>'+stampSingleEndpointRows(start,f=>stampPlanSlider(i,f))+'</div>';const end=endpointControls(i,1),cell=([k,n,min,max],tag)=>'<span style="display:flex;align-items:center;gap:2px;min-width:0"><input type="range" style="flex:1;width:100%;min-width:0" min="'+min+'" max="'+max+'" step="1" aria-label="'+esc(tag+' '+n)+'" value="'+planSliderValue(i,k)+'" data-adjust="'+k+'"><output style="font-size:10px;min-width:2.5em;text-align:right" data-value="'+k+'">'+planSliderValue(i,k)+'</output><button type="button" title="初期値に戻す" aria-label="'+esc(tag+' '+n+' リセット')+'" data-reset="'+k+'" style="flex:none;padding:2px 4px;min-width:0">↺</button></span>';return endpointGridStart(i)+start.map((field,j)=>'<span>'+esc(field[1])+'</span>'+cell(field,'S')+(end.length?cell(end[j],'E'):'')).join('')+'</div>'}
// Person pose values: anatomical left/right, degrees unless stated otherwise.
function personKind(i){return i?.n==='人物（座り）'?'floor':i?.n==='人物（椅子）'?'chair':'standing'}
function personChairColor(i){return /^#[0-9a-f]{6}$/i.test(i.personChairColor||'')?i.personChairColor:'#687780'}
function personPoseControls(i){const kind=personKind(i);return [
 ['personArmHeightR','右手の高さ (°)',0,180,5],['personArmHeightL','左手の高さ (°)',0,180,5],
 ['personArmOpenR','右手の開き (°)',0,180,90],['personArmOpenL','左手の開き (°)',0,180,90],
 ['personLegOpenR','右足の開き (°)',0,60,kind==='floor'?45:4],['personLegOpenL','左足の開き (°)',0,60,kind==='floor'?45:4],
 ['personLegForwardR','右足の前後 (°)',-60,60,0],['personLegForwardL','左足の前後 (°)',-60,60,0],
 ['personFaceYaw','顔の振り (°)',-90,90,0],['personFacePitch','顔の上下 (°)',-60,60,0],
 ['personHeight','身長 (cm)',100,220,170],['personBuild','体型 (%)',60,160,100],
 ['personTilt','チルト回転 (°)',0,360,0],['personPan','パン回転 (°)',0,360,0],['personRoll','ロール回転 (°)',0,360,0],...(kind==='chair'?[['personSeatHeight','座面高 (cm)',25,65,45]]:[])
]}
function personPoseValue(i,k){const row=personPoseControls(i).find(v=>v[0]===k);if(!row)return undefined;const n=Number(i[k]??row[4]);return Math.max(row[2],Math.min(row[3],Math.round(Number.isFinite(n)?n:row[4])))}

function personHasEnd(i){return i.endEnabled===true}
function personSeparatePose(i){return personHasEnd(i)&&i.personPoseChange===true}
function personEndPosition(i){const x=Number(i.x??200),y=Number(i.y??200),fallback=x>740?x-60:x+60;return [Number.isFinite(Number(i.personXE))&&i.personXE!=null?Number(i.personXE):fallback,Number.isFinite(Number(i.personYE))&&i.personYE!=null?Number(i.personYE):y]}
function personIndependentControls(i){return [['a','平面回転',0,359],...personPoseControls(i).filter(([k])=>!['personHeight','personBuild'].includes(k)).map(v=>v.slice(0,4))]}
function personEndKey(k){return k==='a'?'personRotationEnd':k+'End'}
function personEndValue(i,k){
 if(k==='personXE'||k==='personYE')return personEndPosition(i)[k==='personXE'?0:1];
 if(k==='personRotationEnd')return panAngle360(i[k]??i.a??0)%360;
 if(k.endsWith('End')){const base=k.slice(0,-3);return personPoseValue({...i,[base]:i[k]??i[base]},base)}
 return personPoseValue(i,k)
}
function personEndEnablePatch(i,enabled){const [x,y]=personEndPosition(i);return enabled?{endEnabled:true,personXE:x,personYE:y}:{endEnabled:false}}
function personPoseEnablePatch(i,enabled){return {personPoseChange:enabled,...(enabled?Object.fromEntries(personIndependentControls(i).map(([k])=>[personEndKey(k),personEndValue(i,personEndKey(k))])):{})}}
function personEndpointPose(i,tag){if(tag!=='E'||!personSeparatePose(i))return i;return {...i,...Object.fromEntries(personIndependentControls(i).map(([k])=>[k,personEndValue(i,personEndKey(k))]))}}
function personSwapPatch(i){const [x,y]=personEndPosition(i),out={x,y,personXE:i.x,personYE:i.y};if(personSeparatePose(i))for(const [k] of personIndependentControls(i)){const e=personEndKey(k);out[k]=personEndValue(i,e);out[e]=k==='a'?i.a??0:personPoseValue(i,k)}return out}
function personMovePatch(i,tag,dx,dy){if(tag==='E'&&personHasEnd(i)){const [x,y]=personEndPosition(i);return {personXE:x+dx,personYE:y+dy}}const out={x:i.x+dx,y:i.y+dy};if(personHasEnd(i)){const [x,y]=personEndPosition(i);out.personXE=x;out.personYE=y}return out}
function personCopyPatch(i){if(!isPerson(i)||isCustomStamp(i))return {};const [x,y]=personEndPosition(i);return i.personXE!=null||i.personYE!=null||personHasEnd(i)?{personXE:x+10,personYE:y+10}:{}}
function personColorSettings(i){const color=stampColor(i).toLowerCase();return '<label class="field">人物カラー<select id="personColorPreset"><option value="">任意の色</option>'+Object.entries(personColors).map(([name,value])=>'<option value="'+value+'" '+(color===value?'selected':'')+'>'+name+'</option>').join('')+'</select></label>'}
function personChairSettings(i){return personKind(i)==='chair'?'<label class="field">椅子カラー<div class="row"><input id="personChairColor" type="color" value="'+personChairColor(i)+'"><button type="button" id="resetPersonChairColor">↺</button></div></label>':''}
function personEndSettings(i){if(!personHasEnd(i))return '';return '<label class="field"><input type="checkbox" id="personPoseChange" '+(i.personPoseChange===true?'checked':'')+'>ポーズ変更（S・E個別）</label>'}

function isBuiltinProduct(i){return !isCustomStamp(i)&&(i.n==='商品'||i.cat==='商品')}
function productShape(i){const named=({'直方体':'box','円柱':'cylinder','球体':'sphere','多角柱':'prism','多角錐':'pyramid'})[i.n];return named||(['box','cylinder','sphere','prism','pyramid'].includes(i.productShape)?i.productShape:'box')}
function productControls(i){return [
 ['w','横幅',5,300,70],['h','高さ',5,300,40],['productDepth','奥行き',5,300,40],
 ['productPan','パン回転 (°)',0,360,0],['productTilt','チルト回転 (°)',0,360,0],['productRoll','ロール回転 (°)',0,360,0],
 ...(['prism','pyramid'].includes(productShape(i))?[['productSides','角数',3,12,6]]:[])
]}
function productValue(i,k){const row=productControls(i).find(v=>v[0]===k)||(k==='productSides'?['productSides','角数',3,12,6]:null);if(!row)return undefined;const n=Number(i[k]??row[4]);return Math.max(row[2],Math.min(row[3],Math.round(Number.isFinite(n)?n:row[4])))}
function productSettings(i){
 const opts=[['box','直方体（立方体）'],['cylinder','円柱（円盤型）'],['sphere','球体（楕円体）'],['prism','多角柱'],['pyramid','多角錐']];
 return (i.n==='商品'?'<label class="field">形状<select id="productShapeSelect">'+opts.map(([v,n])=>'<option value="'+v+'" '+(productShape(i)===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>':'')+'<label class="field"><input type="checkbox" id="productFaceLabels" '+(i.productFaceLabels!==false?'checked':'')+'>商品面の名称を表示</label>'
}
function stampControls(i){if(isCustomModel(i))return modelControls(i).map(v=>v.slice(0,4));if(isLightingStamp(i))return lightingControls(i).map(v=>v.slice(0,4));let a=[['x','左右位置',-400,800],['y','上下位置',-400,800],['a','平面回転',0,359],['size','サイズ (%)',25,200]],w=['w','横幅',5,200],h=['h','奥行き',5,300],t=['thick','線の太さ',1,20],n=i.n;
if(planCameraSize(i))a=a.map(v=>v[0]==='size'?['size','サイズ (%)',5,200]:v);if(i.customImage)return [...a,w,h,...(i.cat==='撮影部'?[['planTilt','チルト (°)',0,360]]:[]),...(['撮影部','照明部'].includes(i.cat)?[['f',i.cat==='撮影部'?'画角 (°)':'照射角 (°)',1,179],['len',i.cat==='撮影部'?'画角範囲':'照射範囲',10,250]]:[])];if(n==='テキストボックス')return [...a,['w','横幅',30,300],['fontSize','文字サイズ',8,48],...(i.boxBorder!==false?[['boxStroke','枠線の太さ',1,10]]:[]),...(i.boxFill!==false?[['boxOpacity','塗りつぶしの不透明度 (%)',0,100]]:[])];if(n==='フリーハンド')return [...a.map(v=>v[0]==='size'&&i.smartShape?['size','サイズ (%)',10,800]:v),t];if(isJib(i))return [['x','支点の左右位置',-400,800],['y','支点の上下位置',-400,800],['size','全体サイズ (%)',5,200]];if(isBuiltinProduct(i))return [...a,...productControls(i).map(v=>v.slice(0,4))];if(isPerson(i)){const end=personHasEnd(i),separate=personSeparatePose(i);return [...a.slice(0,2).map(([k,n,min,max])=>[k,end?'S '+n:n,min,max]),...(end?[['personXE','E 左右位置',-400,800],['personYE','E 上下位置',-400,800]]:[]),...a.slice(2).map(([k,n,min,max])=>[k,separate&&k==='a'?'S '+n:n,min,max]),...personPoseControls(i).map(([k,n,min,max])=>[k,separate&&!['personHeight','personBuild'].includes(k)?'S '+n:n,min,max]),...(separate?personIndependentControls(i).map(([k,n,min,max])=>[personEndKey(k),'E '+n,min,max]):[])];}
if(isPlanSingleCamera(i))return [...a,...(planRail(i)==='直線レール'?[['planRailLength','レールの長さ',10,300],['planRailWidth','レール幅',2,150]]:planRail(i)==='円形レール'?[['planRailDiameter','直径',10,300],['planRailWidth','レール幅',2,150]]:planRail(i)==='曲線レール'?[['planRailArc','カーブ',10,360],['planRailLength','長さ',10,300],['planRailWidth','レール幅',2,150]]:i.n==='パンサー'?[['planRailLength','長さ',10,300]]:[])];
if(n==='照明')return [...a,['f','照射角 (°)',1,179],['len','照射範囲',10,250]];if(['トップライト','フットライト'].includes(n))return [...a,['len','照射範囲',10,250]];
if(n==='カポック')return [...a,['w','幅',5,200],['thick','厚さ',1,20]];
if(isCameraStamp(i))return [...a,['w',n.includes('レール')||n==='スライダー'?'レール幅':'幅',5,200],[n==='曲線レール'?'curveLength':'h',n.includes('円形')?'直径':'長さ',5,300],...(n==='曲線レール'?[['arc','カーブ',10,360]]:[])];
if(n==='道路'||n==='歩道')return [...a,['w','長さ',10,300],['h','道幅',5,150],['bend','カーブ（左／右）',-150,150],['bend2','S字カーブ',-150,150]];
if(n==='ガードレール')return [...a,['w','長さ',10,300],['bend','カーブ（左／右）',-150,150],['bend2','S字カーブ',-150,150]];
if(i.cat==='作図'){if(n==='円')return [...a,['w','直径',5,300],t];if(n==='多角形')return [...a,w,h,['sides','頂点数',3,12],t];if(n==='曲線')return [...a,w,['bend','曲がり具合',-150,150],t];if(['L型','コの字型','四角形'].includes(n))return [...a,w,h,t];return [...a,w,t]}
if(n==='鏡')return [...a,['w','幅',5,200],['thick','厚さ',1,20]];if(['電柱','街灯','信号','信号機'].includes(n))return a;
return [...a,w,h]}
function stampTint(color,white=.55){return '#'+[1,3,5].map(k=>Math.round(parseInt(color.slice(k,k+2),16)*(1-white)+255*white).toString(16).padStart(2,'0')).join('')}
function stampColor(i){if(isCustomModel(i))return modelStroke(i);if(/^#[0-9a-f]{6}$/i.test(i.color||''))return i.color;if(isLightingStamp(i)||i.cat==='照明部')return '#e4bc35';if(i.cat==='側面機材'||isCameraStamp(i))return '#42935a';if(isPerson(i))return '#e878a6';if(i.n==='商品'||i.cat==='商品')return '#a16b4f';if(i.cat==='環境')return ({壁:'#687780',窓:'#79b4d2',ドア:'#a07854',建物:'#89939a',道路:'#65717a',電柱:'#69747a',木:'#60974b',樹木:'#60974b',水辺:'#70b7d8',ガードレール:'#a3adb1',信号:'#525d63',街灯:'#78878d',歩道:'#aeb9bf',車:'#788894',車両:'#788894',駐車場:'#929da3',芝生:'#79ad62',鏡:'#83afc2'})[i.n]||'#87949a';return '#8956b5'}
function isPerson(i){return i.cat==='人物'||['人物','人物（座り）','人物（椅子）'].includes(i.n)}const personColors={'ピンク':'#e878a6','赤':'#d64b4b','橙':'#e88b35','黄':'#d5b72d','緑':'#42935a','青':'#3979bd','紫':'#8956b5'};function isPlanSingleCamera(i){return i.cat!=='側面機材'&&!isCustomStamp(i)&&['カメラ','三脚','ステディ','ジンバル','ハンディ','イージーリグ','パンサー'].includes(i.n)}function isCameraStamp(i){if(isCustomModel(i))return false;if(i.cat==='側面機材')return false;return (i.customImage&&i.cat==='撮影部')||isPlanSingleCamera(i)||i.cat==='特機部'||cats['撮影部'].includes(i.n)}function diagramMarkNos(value){return [...new Set(String(value??'').split(/[,，、]/).map(no=>no.trim()).filter(Boolean))]}function linked(i){const nos=new Set(diagramMarkNos(i.no));return nos.size?state.records.filter(r=>diagramMarkNos(r.data['バミリNo.']).some(no=>nos.has(no))):[]}
const STAMP_DEFAULTS_KEY='noggy.map.stamp-defaults.v1';
const stampDefaultFields=new Set(('x y a rx ry size w h f len bend bend2 sides thick fontSize boxOpacity boxStroke boxBorder boxFill boxStrokeColor boxFillColor color arc planTilt planTiltS planTiltE jaS jaE jrS jrE jbase jarm jprogress sp ep sa ea sf ef sl el flipX endEnabled planRail planRailLength planRailDiameter planRailWidth planRailArc curveLength planRollS planRollE planHeightS planHeightE jElevationS jElevationE rigWidth rigRollS rigRollE singleRollS singleRollE singlePancerPosS singlePancerPosE rigRail rigTripod rigHeight rigLength rigArc rigTilt rigPan rigArm rigArmLength rigPosS rigPosE rigFlipS rigFlipE rigHeightS rigHeightE rigTiltS rigTiltE rigPanS rigPanE rigArmS rigArmE rigArmLengthS rigArmLengthE rigFovS rigFovE rigRangeS rigRangeE singleXS singleXE singleYS singleYE singlePanS singlePanE singleTiltS singleTiltE singleHeightS singleHeightE singleFovS singleFovE singleRangeS singleRangeE personArmHeightR personArmHeightL personArmOpenR personArmOpenL personLegOpenR personLegOpenL personLegForwardR personLegForwardL personFaceYaw personFacePitch personHeight personBuild personTilt personPan personRoll personXE personYE personPoseChange personRotationEnd personArmHeightREnd personArmHeightLEnd personArmOpenREnd personArmOpenLEnd personLegOpenREnd personLegOpenLEnd personLegForwardREnd personLegForwardLEnd personFaceYawEnd personFacePitchEnd personTiltEnd personPanEnd personRollEnd personSeatHeight personSeatHeightEnd personChairColor productShape productDepth productPan productTilt productRoll productSides productFaceLabels lightHeight lightPan lightTilt lightPanelHeight modelPan modelTilt modelRoll').split(' '));
function stampDefaultKey(i,side=workSideView){const custom=isCustomStamp(i)?(i.customSourceId||customStamps.find(x=>x.customImage===i.customImage&&x.cat===i.cat)?.id):null;return JSON.stringify([side?'side':'plan',i.cat,i.n,custom||''])}
function stampDefaultValues(i){const out={};for(const k of stampDefaultFields){if(i.n==='フリーハンド'&&!['color','thick'].includes(k))continue;const v=i[k];if(k==='x'||k==='y'){if(typeof v==='number'&&Number.isFinite(v))out[k]=v;continue}if(typeof v==='boolean'||typeof v==='string'||typeof v==='number'&&Number.isFinite(v))out[k]=v}return out}
function readStampDefaults(){try{const v=JSON.parse(localStorage.getItem(STAMP_DEFAULTS_KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return {}}}
function savedStampDefault(i,side=workSideView){return stampDefaultValues({...readStampDefaults()[stampDefaultKey(i,side)],n:i.n})}
function applyStampDefault(i,side=workSideView){return {...i,...savedStampDefault(i,side)}}
function writeStampDefault(i,remove=false,side=workSideView){try{const all=readStampDefaults(),key=stampDefaultKey(i,side);if(remove)delete all[key];else all[key]=stampDefaultValues(i);localStorage.setItem(STAMP_DEFAULTS_KEY,JSON.stringify(all));return true}catch(e){alert('デフォルト設定を保存できませんでした。空き容量を確認してください。');return false}}
function stampDefaultReset(i,k,fallback){if(isCustomModel(i)&&modelValue(i,k)!==undefined)return modelValue({...i,...Object.fromEntries(modelControls(i).map(([key])=>[key,undefined])),...savedStampDefault(i)},k);if(isLightingStamp(i)&&lightingValue(i,k)!==undefined)return lightingValue({...savedStampDefault(i),cat:i.cat,n:i.n},k);if(isBuiltinProduct(i)&&productValue(i,k)!==undefined)return productValue({...savedStampDefault(i),productShape:productShape(i)},k);if(isPerson(i)&&k.startsWith('person')){const saved=savedStampDefault(i);return k==='personXE'||k==='personYE'||k.endsWith('End')?personEndValue({...i,[k]:saved[k]},k):personPoseValue({...saved,n:i.n,cat:i.cat},k);}const v=savedStampDefault(i)[k]??fallback;return i.cat==='側面機材'?(k==='rigLength'?sideRigLength({...i,rigLength:v}):k==='rigArc'?sideRigArc({...i,rigArc:v}):v):v}
function stampDefaultButtons(i){const saved=Object.hasOwn(readStampDefaults(),stampDefaultKey(i));return '<div class="row" style="gap:4px;margin:4px 0;flex-wrap:nowrap"><button type="button" id="saveStampDefault" style="flex:1;min-height:30px;font-size:11px;padding:4px">デフォルト保存</button></div><small id="stampDefaultStatus" style="display:block;font-size:10px;color:#617a80">'+(saved?'保存済み：次回の追加から適用':(i.n==='フリーハンド'?'現在の調整値を次回の追加に使用':'現在の配置位置・調整値を次回の追加に使用'))+'</small>'}
function planRailDefaults(n,cat){if(cat!=='撮影部')return {};return ['直線レール','スライダー'].includes(n)?{h:100,w:20}:n==='円形レール'?{h:110,w:20}:n==='曲線レール'?{h:100,w:20,arc:180}:{}}
function planRailArc(i){return Math.max(10,Math.min(360,Number(i.arc??180)||180))}
function planCurvedRailSVG(i){const R=i.n==='曲線レール'&&Number.isFinite(i.curveLength)?Math.max(.1,i.curveLength/(planRailArc(i)*Math.PI/180)):Math.max(12,i.h/2),g=Math.min(i.w/4,R*.4),angle=i.n==='円形レール'?360:planRailArc(i),full=angle===360,start=i.n==='円形レール'?0:-Math.PI/2,end=start+angle*Math.PI/180,pt=(r,t)=>[r*Math.cos(t),r*Math.sin(t)].join(' '),count=full?32:10;return [R-g,R+g].map(r=>full?'<circle r="'+r+'" fill="none" stroke-width="2"/>':'<path d="M'+pt(r,start)+' A'+r+' '+r+' 0 '+(angle>180?1:0)+' 1 '+pt(r,end)+'" fill="none" stroke-width="2"/>').join('')+Array.from({length:count},(_,j)=>{const t=start+(end-start)*j/(full?count:count-1);return '<path d="M'+pt(R-g-2,t)+' L'+pt(R+g+2,t)+'" stroke-width="1.5"/>'}).join('')}
function gripPoint(i,p){if(isJib(i))return jibPoint(i,p/100);let R=i.n==='曲線レール'&&Number.isFinite(i.curveLength)?Math.max(.1,i.curveLength/(planRailArc(i)*Math.PI/180)):Math.max(12,i.h/2),t=i.n==='円形レール'?p/100*Math.PI*2:-Math.PI/2+p/100*planRailArc(i)*Math.PI/180;return ['曲線レール','円形レール'].includes(i.n)?[R*Math.cos(t),R*Math.sin(t)]:[0,i.h*(.5-p/100)]}function jibShape(i){if(!stampHasEnd(i)){const S=jibPoint(i,0),r=(i.jbase??24)/2,w=i.jarm??6;return '<g><path d="M0 0L'+S.join(' ')+'" fill="none" stroke-width="'+w+'" stroke-linecap="round"/><circle r="'+r+'" fill="white" stroke-width="2"/><circle r="'+(r*.55)+'" fill-opacity=".25"/><circle r="2.5"/></g>'}let c=stampColor(i),S=jibPoint(i,0),E=jibPoint(i,1),P=jibPoint(i,(i.jprogress??0)/100),r=(i.jbase??24)/2,w=i.jarm??6;let pts=Array.from({length:97},(_,j)=>jibPoint(i,j/96));let path=pts.map((p,j)=>(j?'L':'M')+p.join(' ')).join(' '),tip=pts[96],prev=pts[94],ang=Math.atan2(tip[1]-prev[1],tip[0]-prev[0])*180/Math.PI;let arm=(p,opacity,dash)=>'<path d="M0 0 L'+p.join(' ')+'" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" opacity="'+opacity+'" '+(dash?'stroke-dasharray="5 4"':'')+'/>';return '<g>'+arm(S,.35,true)+arm(E,.35,true)+arm(P,.95,false)+'<circle r="'+r+'" fill="white" stroke-width="2"/><circle r="'+(r*.55)+'" fill="'+c+'" fill-opacity=".25"/><circle r="2.5" fill="'+c+'"/><g transform="translate('+P.join(' ')+') rotate('+((i.sa??0)+((i.ea??0)-(i.sa??0))*(i.jprogress??0)/100)+')">'+planCameraLineSVG((i.planTiltS??0)+((i.planTiltE??0)-(i.planTiltS??0))*(i.jprogress??0)/100,0,(i.planRollS??0)+((i.planRollE??0)-(i.planRollS??0))*(i.jprogress??0)/100)+'</g></g>'}
function railCameras(i,showRanges=true){let S=gripPoint(i,isJib(i)?0:i.sp??0),E=gripPoint(i,isJib(i)?100:i.ep??100),sy=S[1],ey=E[1],x=i.w/2+12,dir=Math.sign(ey-sy);let arrow=dir?'<path d="M'+x+' '+sy+' V'+ey+' l-5 '+(-dir*8)+' M'+x+' '+ey+' l5 '+(-dir*8)+'" fill="none" stroke="'+stampColor(i)+'" stroke-width="2"/>':'';const obstacles=[['s','S',S],['e','E',E]].flatMap(([p,tag,point])=>cameraArrowObstacle(point,i[p+'a']??0,i['planTilt'+tag]??0,i['planRoll'+tag]??0,i[p+'f']??45,i[p+'l']??100,true,showRanges));const path=isJib(i)?motionSamples(t=>jibPoint(i,t)):motionSamples(t=>gripPoint(i,(i.sp??0)+((i.ep??100)-(i.sp??0))*t));if(isJib(i))obstacles.push(motionSegmentObstacle([0,0],S),motionSegmentObstacle([0,0],E));return (overview||!stampHasEnd(i)?'':moveArrowSVG(S,E,[...obstacles,...motionOtherObstacles(i)],path))+(overview||!stampHasEnd(i)?['s']:['s','e']).map((p,j)=>{let f=i[p+'f']??45,l=i[p+'l']??100,w=l*Math.sin(f*Math.PI/360),h=l*Math.cos(f*Math.PI/360);if(overview&&cross)return '<g transform="translate('+(j?E:S).join(' ')+')" stroke="'+stampColor(i)+'"><path d="M-11 0H11M0 -11V11" stroke-width="2.5"/></g>';return '<g transform="translate('+(j?E:S).join(' ')+')" fill="'+stampColor(i)+'" stroke="'+stampColor(i)+'"><g transform="rotate('+(i[p+'a']??0)+')">'+(overview||!showRanges?'':planFrustumSVG(f,l,i[j?'planTiltE':'planTiltS']??0,i[j?'planRollE':'planRollS']??0))+'<g opacity="'+(j?.5:1)+'">'+planCameraLineSVG(i[j?'planTiltE':'planTiltS']??0,0,i[j?'planRollE':'planRollS']??0)+'</g></g>'+(stampHasEnd(i)?'<text x="-16" y="4" text-anchor="end" font-size="11" stroke="white" stroke-width="2" paint-order="stroke">'+(j?'E':'S')+'</text>':'')+'</g>'}).join('')}function drawingShape(i){let w=i.w/2,h=i.h/2,t=i.thick??3,b=i.bend??0,n=Math.max(3,Math.min(12,Math.round(i.sides??5))),p=Array.from({length:n},(_,j)=>{let a=-Math.PI/2+j*2*Math.PI/n;return (w*Math.cos(a))+','+(h*Math.sin(a))}).join(' ');let path=i.n==='直線'?'M'+(-w)+' 0H'+w:i.n==='曲線'?'M'+(-w)+' 0Q0 '+(-b)+' '+w+' 0':i.n==='矢印'?'M'+(-w)+' 0H'+w+' m-10 -6 10 6 -10 6':i.n==='L型'?'M'+(-w)+' '+(-h)+' V'+h+' H'+w:i.n==='コの字型'?'M'+w+' '+(-h)+' H'+(-w)+' V'+h+' H'+w:i.n==='四角形'?'M'+(-w)+' '+(-h)+' H'+w+' V'+h+' H'+(-w)+' Z':null;return '<g stroke-width="'+t+'" stroke-linecap="round" stroke-linejoin="round" fill="none">'+(path?'<path d="'+path+'"/>':i.n==='多角形'?'<polygon points="'+p+'"/>':'<circle r="'+w+'"/>')+'</g>'}
function environmentShape(i,c,fallback){let w=i.w/2,h=i.h/2,rect='<rect x="'+(-w)+'" y="'+(-h)+'" width="'+i.w+'" height="'+i.h+'"';switch(i.n){case '道路':case '歩道':{let a=i.bend??0,b=i.bend2??0,p='M'+(-w)+' 0 C'+(-w/3)+' '+(a+b)+' '+(w/3)+' '+(a-b)+' '+w+' 0';return '<path d="'+p+'" fill="none" stroke-width="'+i.h+'"/>'+(i.n==='道路'?'<path d="'+p+'" fill="none" stroke="white" stroke-opacity=".8" stroke-width="1.5" stroke-dasharray="8 6"/>':'')}
case '壁':return rect+'/>';case '窓':return rect+' fill-opacity=".25"/><path d="M'+(-w)+' 0H'+w+' M0 '+(-h)+'V'+h+'" fill="none"/>';case 'ドア':return '<path d="M'+(-w)+' '+h+' V'+(-h)+' A'+i.h+' '+i.h+' 0 0 1 '+w+' '+h+'" fill="none" stroke-dasharray="3 2"/><path d="M'+(-w)+' '+h+' V'+(-h)+'" stroke-width="3"/>';case '建物':return '<g transform="scale('+i.w/100+' '+i.h/100+')"><rect x="-50" y="-50" width="100" height="100" rx="1" fill="#48545b" stroke="none"/><rect x="-46" y="-46" width="92" height="92" fill="'+c+'" stroke="none"/><path d="M-46 -46L0 -12 46 -46 M-46 46L0 12 46 46 M0 -12V12" fill="none" stroke="#ffffff" stroke-opacity=".65" stroke-width="2"/><path d="M-46 -46L0 -12V12L-46 46Z" fill="#000000" fill-opacity=".16" stroke="none"/><rect x="-9" y="-22" width="18" height="12" fill="'+c+'" stroke="#48545b" stroke-width="1.5"/></g>';
case '木':case '樹木':return '<g transform="scale('+i.w/60+' '+i.h/60+')"><path d="M0 -27 C9 -34 20 -25 20 -18 C34 -17 34 -3 27 3 C34 16 22 27 12 25 C4 35 -10 31 -16 24 C-30 25 -35 12 -27 3 C-35 -9 -26 -22 -16 -21 C-13 -31 -5 -33 0 -27Z" fill="'+c+'" stroke="#385b31" stroke-width="1.2"/><path d="M-19 -12Q-6 -22 4 -12 M9 -17Q24 -9 18 3 M-21 7Q-12 21 0 16 M8 12Q19 18 23 8" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="2"/><circle r="3" fill="#775b42" stroke="none"/></g>';
case '電柱':return '<circle r="7" fill="'+c+'" stroke="#465158" stroke-width="1.2"/><circle cx="-1.5" cy="-1.5" r="4.7" fill="#ffffff" fill-opacity=".13" stroke="none"/>';
case '鏡':return '<g><rect x="'+(-w)+'" y="'+(-(i.thick??3)/2)+'" width="'+i.w+'" height="'+(i.thick??3)+'" fill="'+c+'" stroke="#526a76" stroke-width=".8"/><path d="M'+(-w)+' '+(-(i.thick??3)/2-2)+' H'+w+'" stroke="#b8e0f2" stroke-width="2"/>'+Array.from({length:Math.max(2,Math.floor(i.w/12))},(_,j)=>{let x=-w+4+j*(i.w-8)/Math.max(1,Math.floor(i.w/12)-1);return '<path d="M'+x+' '+(-(i.thick??3)/2-2)+' l-4 -5" stroke="'+c+'" stroke-width=".8"/>'}).join('')+'</g>';case '水辺':return '<ellipse rx="'+w+'" ry="'+h+'" fill-opacity=".35"/><path d="M-12 -4q6 -4 12 0t12 0M-12 4q6 -4 12 0t12 0" fill="none"/>';case 'ガードレール':{const a=Number(i.bend)||0,b=Number(i.bend2)||0,p='M'+(-w)+' 0 C'+(-w/3)+' '+(a+b)+' '+(w/3)+' '+(a-b)+' '+w+' 0';return '<path d="'+p+'" fill="none" stroke-width="4"/>'+Array.from({length:5},(_,j)=>{const t=j/4,u=1-t,x=-w+i.w*t,y=3*u*u*t*(a+b)+3*u*t*t*(a-b);return '<circle cx="'+x+'" cy="'+y+'" r="2" fill="white"/>'}).join('')}case '信号':case '信号機':return '<rect x="-6" y="-13" width="12" height="26" rx="3"/><circle cy="-8" r="3" fill="#d64b4b"/><circle r="3" fill="#e4bc38"/><circle cy="8" r="3" fill="#42935a"/>';case '街灯':return '<circle r="4"/><path d="M0 0V-12H8" fill="none" stroke-width="2"/><ellipse cx="8" cy="-12" rx="5" ry="3" fill-opacity=".3"/>';case '車':case '車両':return '<g transform="scale('+i.w/100+' '+i.h/50+')"><g fill="#252c32" stroke="none"><rect x="-33" y="-27" width="16" height="7" rx="2"/><rect x="23" y="-27" width="16" height="7" rx="2"/><rect x="-33" y="20" width="16" height="7" rx="2"/><rect x="23" y="20" width="16" height="7" rx="2"/></g><path d="M-49 -13 Q-49 -23 -34 -24 H34 Q48 -23 49 -12 V12 Q48 23 34 24 H-34 Q-49 23 -49 13Z" fill="'+c+'" stroke="#37434a" stroke-width="1.3"/><path d="M-24 -15 L-14 -11 V11 L-24 15Z M25 -15 L16 -11 V11 L25 15Z" fill="#344b5c" stroke="none"/><rect x="-11" y="-12" width="24" height="24" rx="3" fill="'+c+'" stroke="#37434a" stroke-width=".8"/><path d="M-11 -16H13 M-11 16H13" stroke="#344b5c" stroke-width="4"/><path d="M-42 -18v7 M-42 11v7" stroke="#fff6d1" stroke-width="3"/><path d="M42 -18v7 M42 11v7" stroke="#b83c3c" stroke-width="3"/><path d="M-37 -6H-29 M-37 6H-29" stroke="#ffffff" stroke-opacity=".45" stroke-width="1"/></g>';case '駐車場':return rect+' fill-opacity=".25"/>'+Array.from({length:5},(_,j)=>'<path d="M'+(-w+j*i.w/4)+' '+(-h)+'V'+h+'" stroke="white" stroke-width="2"/>').join('');case '芝生':return rect+' fill-opacity=".35"/>';default:return fallback}}
function overviewCrossLabelPosition(i,mapAngle){const sc=(i.size??100)/100,grip=!isCustomStamp(i)&&!isPlanSingleCamera(i),a=((i.a??0)+mapAngle)*Math.PI/180,p=isPlanSingleCamera(i)?planSinglePoint(i,'S'):grip?gripPoint(i,isJib(i)?0:i.sp??0):[0,0],extent=grip||i.customImage?11*Math.max(Math.abs(Math.sin(a)),Math.abs(Math.cos(a))):11;return {x:(Math.cos(a)*p[0]-Math.sin(a)*p[1])*sc,y:(Math.sin(a)*p[0]+Math.cos(a)*p[1])*sc+(extent+1.25)*sc+3,anchor:'middle',baseline:'hanging'}}
function stampLabelPosition(i,mapAngle,ov,mapView=false){if(mapView&&ov&&cross&&isCameraStamp(i))return overviewCrossLabelPosition(i,mapAngle);let grip=isCameraStamp(i)&&!isPlanSingleCamera(i),base=(i.a??0)+mapAngle,rad=base*Math.PI/180,scale=(i.size??100)/100,p=isPlanSingleCamera(i)?planSinglePoint(i,'S'):grip?gripPoint(i,isJib(i)?0:i.sp??0):[0,0],direction=base+(grip?(i.sa??0):isPerson(i)?180:['車','車両'].includes(i.n)?-90: i.n==='矢印'?90:0),theta=direction*Math.PI/180;let extent=grip||isPlanSingleCamera(i)? (ov&&cross?12:19):isPerson(i)?14:i.n==='照明'?12:['トップライト','フットライト'].includes(i.n)?13:['電柱','信号','信号機','街灯'].includes(i.n)?14:['カポック','鏡'].includes(i.n)?(i.thick??3)/2:['車','車両'].includes(i.n)?i.w/2:i.n==='矢印'?i.w/2:i.n==='円'?i.w/2:Math.max(3,i.h/2);let dx=-Math.sin(theta),dy=Math.cos(theta),distance=extent*scale+10;return {x:(Math.cos(rad)*p[0]-Math.sin(rad)*p[1])*scale+dx*distance,y:(Math.sin(rad)*p[0]+Math.cos(rad)*p[1])*scale+dy*distance,anchor:dx>.4?'start':dx<-.4?'end':'middle',baseline:dy>.4?'hanging':dy<-.4?'auto':'central'}}
let diagramMaskSerial=0;function annotationSVG(i,preview){let c=stampColor(i),sc=(i.size??100)/100,shape,bounds;if(i.n==='フリーハンド'){let pts=i.points||[[0,0],[20,15]],points=pts.map(p=>p.join(',')).join(' ');bounds=shapeBounds(pts);shape='<polyline points="'+points+'" fill="none" stroke="'+c+'" stroke-width="'+Math.max(12,i.thick??3)+'" stroke-opacity="0" stroke-linecap="round"/><polyline points="'+points+'" fill="none" stroke="'+c+'" stroke-width="'+(i.thick??3)+'" stroke-linecap="round" stroke-linejoin="round"/>'}else{let fs=i.fontSize??16,w=i.w??120,limit=Math.max(1,Math.floor((w-12)/fs)),lines=String(i.text??(preview?'テキスト':'')).split('\n').flatMap(line=>{let a=Array.from(line);return a.length?Array.from({length:Math.ceil(a.length/limit)},(_,j)=>a.slice(j*limit,(j+1)*limit).join('')):['']}),h=Math.max(30,lines.length*fs*1.25+12);bounds=[-w/2-fs,-h/2-fs,w/2+fs,h/2+fs];shape='<rect x="'+(-w/2)+'" y="'+(-h/2)+'" width="'+w+'" height="'+h+'" rx="3" fill="'+(i.boxFill===false?'none':/^#[0-9a-f]{6}$/i.test(i.boxFillColor||'')?i.boxFillColor:'#ffffff')+'" fill-opacity="'+((i.boxOpacity??90)/100)+'" stroke="'+(i.boxBorder===false?'none':/^#[0-9a-f]{6}$/i.test(i.boxBorderColor||'')?i.boxBorderColor:c)+'" stroke-width="'+(i.boxStroke??1)+'" pointer-events="all"/>'+'<g data-erasable-content="">'+lines.map((line,j)=>'<text x="'+(-w/2+6)+'" y="'+(-h/2+6+fs*(j*1.25+1))+'" font-size="'+fs+'" fill="'+c+'" stroke="none">'+esc(line)+'</text>').join('')+'</g>'}let cuts=i.eraseCuts||[];if(i.n==='フリーハンド')shape='<g data-erasable-content="">'+shape+'</g>';if(cuts.length){let id='diagram-mask-'+(++diagramMaskSerial),pad=Math.max(16,i.thick??3),x=bounds[0]-pad,y=bounds[1]-pad,w=bounds[2]-bounds[0]+pad*2,h=bounds[3]-bounds[1]+pad*2,area=' x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"',mask='<mask id="'+id+'" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" mask-type="luminance"'+area+'><rect'+area+' fill="white"/>'+cuts.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+p[2]+'" fill="black"/>').join('')+'</mask>';shape=mask+shape.replace('data-erasable-content=""','data-erasable-content="" mask="url(#'+id+')"')}return '<g data-stamp="'+esc(i.id)+'" transform="translate('+i.x+' '+i.y+')"><g transform="rotate('+(i.a??0)+') scale('+sc+')">'+shape+'</g></g>'}
// Preserve keyboard adjustment; pointer taps nudge one native step, drags adjust continuously.
function bindSideRangeNudge(el){
 if(el.dataset.nudgeBound)return;
 el.dataset.nudgeBound='1';
 // Keep the native input for layout, keyboard and accessibility, but never
 // let a touch or mouse pointer reach its absolute-position native track.
 const cs=getComputedStyle(el);
 const wrap=document.createElement('span'),hit=document.createElement('span');
 wrap.style.cssText='position:relative;display:inline-grid;grid-template-columns:minmax(0,1fr);min-width:0;vertical-align:middle;touch-action:pan-y;';
 wrap.style.flex=cs.flex;
 wrap.style.width='100%';
 hit.style.cssText='position:absolute;inset:0;z-index:1;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:ew-resize;';
 hit.setAttribute('aria-hidden','true');
 el.before(wrap);wrap.append(el,hit);
 el.style.pointerEvents='none';el.style.width='100%';el.style.minWidth='0';
 el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation()},true);
 wrap.addEventListener('click',e=>{if(e.target===hit){e.preventDefault();e.stopPropagation()}},true);
 let gesture=null;
 const limits=()=>[Number(el.min||0),Number(el.max||100),Math.max(Number(el.step)||1,0.000001)];
 const setValue=(value,exactTap=false)=>{
  const [lo,hi,step]=limits(),old=Number(el.value);
  const next=exactTap?value:Math.max(lo,Math.min(hi,lo+Math.round((value-lo)/step)*step));
  if(next<lo||next>hi)return false;
  el.value=String(Number(next.toFixed(8)));
  if(exactTap&&Math.abs(Math.abs(Number(el.value)-old)-1)>1e-7){el.value=String(old);return false}
  if(Number(el.value)===old)return false;
  el.dispatchEvent(new Event('input',{bubbles:true}));
  return true;
 };
 hit.addEventListener('pointerdown',e=>{
  if(el.matches(':disabled')||e.button!==0||gesture)return;
  e.stopPropagation();
  const r=el.getBoundingClientRect(),[lo,hi]=limits(),start=Number(el.value);
  const rtl=getComputedStyle(el).direction==='rtl',thumbWidth=Math.min(24,r.width),span=Math.max(1,r.width-thumbWidth);
  const fraction=(start-lo)/Math.max(0.000001,hi-lo);
  const thumb=r.left+thumbWidth/2+span*(rtl?1-fraction:fraction);
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,start,span,thumb,rtl,threshold:e.pointerType==='mouse'?5:12,drag:false,changed:false};
  try{hit.setPointerCapture(e.pointerId)}catch{}
 },{passive:false});
 const dragValue=(p,e)=>{
  const [lo,hi]=limits();
  p.changed=setValue(p.start+(e.clientX-p.x)/p.span*(hi-lo)*(p.rtl?-1:1))||p.changed;
 };
 hit.addEventListener('pointermove',e=>{
  if(!gesture||e.pointerId!==gesture.id)return;
  const p=gesture,dx=Math.abs(e.clientX-p.x),dy=Math.abs(e.clientY-p.y);
  if(!p.drag&&dy>=p.threshold&&dy>=dx){gesture=null;try{if(hit.hasPointerCapture(e.pointerId))hit.releasePointerCapture(e.pointerId)}catch{}return}
  if(!p.drag&&dx>=p.threshold&&dx>dy)p.drag=true;
  if(p.drag){if(e.cancelable)e.preventDefault();e.stopPropagation();dragValue(p,e)}
 },{passive:false});
 const finish=(e,cancel=false)=>{
  if(!gesture||e.pointerId!==gesture.id)return;
  const p=gesture;gesture=null;
  if(!cancel&&e.cancelable)e.preventDefault();
  if(!cancel)e.stopPropagation();
  if(!cancel){
   // A release alone cannot promote a tap to a drag.
   if(p.drag)dragValue(p,e);
   else if(Math.abs(e.clientY-p.y)<p.threshold){
    const dx=(p.x-p.thumb)*(p.rtl?-1:1);
    if(Math.abs(dx)>0.5)p.changed=setValue(p.start+Math.sign(dx),true)||p.changed;
   }
  }
  try{if(hit.hasPointerCapture(e.pointerId))hit.releasePointerCapture(e.pointerId)}catch{}
  if(p.changed)el.dispatchEvent(new Event('change',{bubbles:true}));
 };
 hit.addEventListener('pointerup',e=>finish(e),{passive:false});
 hit.addEventListener('pointercancel',e=>finish(e,true),{passive:false});
 hit.addEventListener('lostpointercapture',e=>finish(e,true));
}
// Shared line-art camera model: orthographic projection of a box and cylindrical lens.
// Tilt is local to the camera, followed by world-space pan. The visible lens is occluded by the body from the rear.
function panAngle360(value){const a=Number(value);return !Number.isFinite(a)?0:a===360?360:((a%360)+360)%360}
const sideCameraFaces=[
 {n:[1,0,0],v:[[14,-8,-8],[14,8,-8],[14,8,8],[14,-8,8]]},
 {n:[-1,0,0],v:[[-14,-8,8],[-14,8,8],[-14,8,-8],[-14,-8,-8]]},
 {n:[0,0,1],v:[[-14,-8,8],[14,-8,8],[14,8,8],[-14,8,8]]},
 {n:[0,0,-1],v:[[14,-8,-8],[-14,-8,-8],[-14,8,-8],[14,8,-8]]},
 {n:[0,1,0],v:[[-14,8,-8],[-14,8,8],[14,8,8],[14,8,-8]]},
 {n:[0,-1,0],v:[[-14,-8,8],[-14,-8,-8],[14,-8,-8],[14,-8,8]]}
];
const sideCameraCircle=Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]);
function sideCameraHull(p){const q=p.map(v=>v.slice(0,2)).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const chain=points=>{const h=[];for(const v of points){while(h.length>1&&cross(h[h.length-2],h[h.length-1],v)<=1e-9)h.pop();h.push(v)}return h};return [...chain(q).slice(0,-1),...chain([...q].reverse()).slice(0,-1)]}
function sideCameraLineSVG(pan=0,tilt=0,plan=false,roll=0){
 const project=cameraProjection(pan,tilt,plan,roll);
 const points=v=>v.map(p=>p.slice(0,2).map(x=>Number(x.toFixed(4))).join(',')).join(' ');
 const ring=(x,r)=>sideCameraCircle.map(([y,z])=>project([x,r*y,r*z]));
 const front=project([1,0,0])[2],outer=ring(24,7);
 const poly=(v,fill='white',extra='')=>'<polygon points="'+points(v)+'" fill="'+fill+'" '+extra+'/>';
 const lens=poly(sideCameraHull([...ring(14,5),...outer]));
 const body=sideCameraFaces.filter(f=>project(f.n)[2]>1e-7).map(f=>{const v=f.v.map(project);return {v,d:v.reduce((n,p)=>n+p[2],0)/v.length}}).sort((a,b)=>a.d-b.d).map(f=>poly(f.v)).join('');
 const rim=front>1e-7?poly(outer,'white')+poly(ring(24,4.7),'none','stroke-width="1" opacity="'+Math.min(1,front*12)+'"'):'';
 return '<g data-camera-line3d="" transform="scale(.75)" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round">'+(front<0?lens+body:body+lens+rim)+'</g>';
}
function planCameraLineSVG(tilt=0,pan=0,roll=0){return sideCameraLineSVG(pan,tilt,true,roll)}
// rigLength is the outer diameter for circular rails; a fixed side projection scales both axes.
function sideRigRail(i){return i.rigRail??(i.n.includes('レール')?i.n:'なし')}
function sideRigLengthMax(i){return ['スライダー','パンサー'].includes(i.n)||['直線レール','円形レール','曲線レール'].includes(sideRigRail(i))?300:140}
function sideRigLength(i){const n=Number(i.rigLength??85);return Math.max(30,Math.min(sideRigLengthMax(i),Number.isFinite(n)?n:85))}
// Length is the centerline arc length; angle changes radius while keeping length and side projection fixed.
function sideRigArc(i){const n=Number(i.rigArc??90);return Math.max(10,Math.min(360,Math.round(Number.isFinite(n)?n:90)))}
function sideCurvedRailPoint(length,position,offset=0,angle=90){const theta=sideRigArc({rigArc:angle})*Math.PI/180,radius=length/theta,r=radius+offset,a=Math.max(-100,Math.min(100,position))/100*theta/2,projection=10/(85/2);return [r*Math.sin(a),39+(radius-r*Math.cos(a))*projection]}
function sideCurvedRailSVG(length,stroke='',angle=90,width=8){const count=Math.max(32,Math.ceil(sideRigArc({rigArc:angle})/4));return [-width/2,width/2].map(offset=>{const points=Array.from({length:count+1},(_,j)=>sideCurvedRailPoint(length,-100+j*200/count,offset,angle));return '<polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none"'+stroke+' stroke-width="2"/>'}).join('')}
function sideCircularRailGeometry(diameter,width=8){const outerX=Number(diameter)/2,projection=10/(85/2),innerX=Math.max(1,outerX-Math.min(width,outerX-1)),centerX=(outerX+innerX)/2;return {outerX,outerY:outerX*projection,innerX,innerY:innerX*projection,centerX,centerY:centerX*projection}}
function sideCircularRailSVG(diameter,stroke='',width=8){const g=sideCircularRailGeometry(diameter,width);return '<ellipse cy="39" rx="'+g.outerX+'" ry="'+g.outerY+'" fill="none"'+stroke+' stroke-width="2"/><ellipse cy="39" rx="'+g.innerX+'" ry="'+g.innerY+'" fill="none"'+stroke+' stroke-width="2"/>'}
function stampLineBounds(svg,transform=p=>p){
 const pts=[];
 for(const m of svg.matchAll(/<polygon\b[^>]*\bpoints="([^"]+)"/g))for(const pair of m[1].trim().split(/\s+/)){const p=pair.split(',').map(Number);if(p.length===2&&p.every(Number.isFinite))pts.push(transform(p))}
 for(const m of svg.matchAll(/<circle\b[^>]*>/g)){const read=k=>Number(m[0].match(new RegExp('\\b'+k+'="([^"]+)"'))?.[1]??0),x=read('cx'),y=read('cy'),r=read('r');if([x,y,r].every(Number.isFinite))for(let j=0;j<32;j++){const a=j*Math.PI/16;pts.push(transform([x+r*Math.cos(a),y+r*Math.sin(a)]))}}
 if(!pts.length)return {left:-10,right:10,top:-10,bottom:10};
 return {left:Math.min(...pts.map(p=>p[0])),right:Math.max(...pts.map(p=>p[0])),top:Math.min(...pts.map(p=>p[1])),bottom:Math.max(...pts.map(p=>p[1]))};
}
function sideRigCameraPoint(i){
 const base=35,h=i.rigHeight??48;
 if(i.n==='スライダー')return [0,base-h-12];
 if(i.n==='ジブ（クレーン）'){const a=(i.rigArm??25)*Math.PI/180,L=i.rigArmLength??85;return [-20+L*Math.cos(a),base-20-L*Math.sin(a)]}
 return [0,base-h]
}
function sideRigOne(i,tag='',flip=false,showRanges=true){const n=i.n,h=i.rigHeight??48,w=sideRigLength(i),t=i.rigTilt??0,rail=sideRigRail(i),base=35,camY=base-h,ln=(x,y,X,Y)=>'<path d="M'+x+' '+y+'L'+X+' '+Y+'" fill="none" stroke-width="2" stroke-linecap="round"/>',box=(x,y,w,h)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="1"/>',wheel=x=>'<circle cx="'+x+'" cy="'+(base-3)+'" r="3" fill="none" stroke-width="2"/>',camera=(x,y)=>{const body=sideCameraLineSVG(i.rigPan,t,false,i.rigRoll),bounds=stampLineBounds(body,p=>p.map(v=>v*.75)),lx=(bounds.left+bounds.right)/2,ly=bounds.top-4;return '<g transform="translate('+x+' '+y+')">'+(showRanges?cameraFrustumSVG(i.rigFov??i.f??45,i.rigRange??i.len??100,t,i.rigPan??0,false,i.rigRoll??0):'')+body+(tag?'<text data-rig-end-label="'+tag+'" x="'+(flip?-lx:lx)+'" y="'+ly+'" text-anchor="middle" stroke="white" stroke-width="1.8" paint-order="stroke" font-size="10" transform="scale('+(flip?-1:1)+' 1)">'+tag+'</text>':'')+'</g>'};let s='',x=0,y=camY;if(!i.rigFixedTrack&&rail==='円形レール')s+=sideCircularRailSVG(w);else if(!i.rigFixedTrack&&rail==='曲線レール')s+=sideCurvedRailSVG(w,'',sideRigArc(i));else if(!i.rigFixedTrack&&rail==='直線レール')s+=ln(-w/2,base,w/2,base)+ln(-w/2,base+5,w/2,base+5);if(n==='スライダー'){let sy=base-h;x=0;s+=(i.rigFixedTrack?'':ln(-w/2,sy,w/2,sy)+ln(-w/2,sy,-w/2,base)+ln(w/2,sy,w/2,base))+box(-12,sy-5,24,4);y=sy-12}else if(n==='パンサー'){s+=box(-20,base-9,40,5)+wheel(-14)+wheel(14)+ln(0,base-9,0,y+6)}else if(n==='ジブ（クレーン）'){let a=(i.rigArm??25)*Math.PI/180;x=-20+(i.rigArmLength??85)*Math.cos(a);y=base-20-(i.rigArmLength??85)*Math.sin(a);s+=box(-35,base-6,30,6)+ln(-20,base-6,-20,base-20)+ln(-20,base-20,x,y)}else if(['ステディ','ジンバル','ハンディ','イージーリグ'].includes(n)){let p=-22,head=-43;s+='<circle cx="'+p+'" cy="'+head+'" r="8" fill="none" stroke-width="2"/>'+ln(p,head+10,p,5)+ln(p,5,p-10,base)+ln(p,5,p+10,base)+ln(p,-23,0,y+6);if(n==='ステディ')s+=ln(p,0,0,y+18)+ln(0,y+6,0,y+48)+box(-8,y+46,16,4);if(n==='ジンバル')s+=ln(-9,y+7,-9,y+17)+ln(-9,y+17,8,y+17);if(n==='イージーリグ')s+=ln(p-8,5,p-8,-60)+ln(p-8,-60,0,-60)+ln(0,-60,0,y-6)}else{if(rail!=='なし')s+=box(-17,base-8,34,4)+wheel(-12)+wheel(12);s+=ln(0,y+6,-17,base-8)+ln(0,y+6,17,base-8)+ln(0,y+6,0,base-8);}return s+camera(...sideRigCameraPoint(i))}
function sideRigControlPanel(i){
 const n=i.n,crane=n==='ジブ（クレーン）',slider=n==='スライダー',pancer=n==='パンサー',rail=sideRigRail(i),end=stampHasEnd(i),hasRail=rail!=='なし'||slider,hasLength=hasRail||pancer;
 const value=(k,def)=>k==='rigLength'?sideRigLength(i):k==='rigArc'?sideRigArc(i):/^(rigPan|rigTilt|rigRoll)/.test(k)?panAngle360(i[k]??def):i[k]??def;
 const range=(k,label,min,max,def)=>'<span class="stamp-slider-inline"><input type="range" data-side-rig="'+k+'" aria-label="'+esc(label)+'" min="'+min+'" max="'+max+'" step="1" value="'+value(k,def)+'"><output data-rig-output="'+k+'">'+value(k,def)+'</output><button type="button" aria-label="'+esc(label+' リセット')+'" data-side-rig-reset="'+k+'" data-default="'+def+'">↺</button></span>';
 const cell=f=>'<label class="stamp-slider-cell"><span>'+esc(f[1])+'</span>'+range(...f)+'</label>',group=fs=>stampCompactRow(fs.map(cell)),xy=[['x','左右位置',-400,800,200],['y','上下位置',-400,800,200]],length=['rigLength',rail==='円形レール'?'直径':'長さ',30,sideRigLengthMax(i),85],width=['rigWidth','幅',2,150,rail==='直線レール'||slider?20:8],arc=['rigArc','カーブ',10,360,90];
 let out='';if(!end&&hasLength&&rail!=='曲線レール'&&!crane){out+=group([...xy,length,...(hasRail?[width]:[])])}else{out+=group(xy);if(rail==='曲線レール'&&!slider)out+=group([arc,length,width]);else if(hasLength)out+=group([length,...(hasRail?[width]:[])])}
 const posLabel='位置',fields=[...(!crane||hasRail||end?[['rigPos',posLabel,-100,100,-24,24]]:[]),['rigPan','パン',0,360,0,0],['rigTilt','チルト',0,360,0,0],['rigRoll','ロール',0,360,0,0],['rigFov','画角 (°)',1,179,45,45],['rigRange','画角範囲',10,250,100,100],...(crane?[['rigArm','昇降',-45,85,25,25],['rigArmLength','伸縮',20,300,85,85]]:slider&&end?[]:[['rigHeight','高さ',15,100,48,48]])];
 if(end){out+=endpointGridStart(i)+fields.map(([k,label,min,max,ds,de])=>'<span>'+label+'</span>'+range(k+'S','S '+label,min,max,ds)+range(k+'E','E '+label,min,max,de)).join('')+'</div>';if(slider)out+=group([['rigHeight','高さ',15,100,48]])}
 else {const start=fields.map(([k,label,min,max,ds])=>[k==='rigHeight'&&slider?k:k+'S',label,min,max,k==='rigHeight'&&slider?(i.rigHeightS??ds):ds]);out+='<div class="stamp-single-adjust"><b>図面調整</b>'+stampSingleEndpointRows(start,cell)+'</div>'}
 return out
}
function sideRigMoveArrow(i,poses,obstacles,factor){
 const [s,e]=poses,S=s.center,E=e.center,rail=sideRigRail(i),slider=i.n==='スライダー',lerp=(a,b,t)=>a+(b-a)*t;
 const localS=sideRigCameraPoint(s.p),localE=sideRigCameraPoint(e.p),baseS=[S[0]-localS[0]*(s.flip?-1:1),S[1]-localS[1]],baseE=[E[0]-localE[0]*(e.flip?-1:1),E[1]-localE[1]];
 let path=[S,E];if(s.flip===e.flip&&(i.n==='ジブ（クレーン）'||(!slider&&['円形レール','曲線レール'].includes(rail)))){
  path=motionSamples(t=>{let p={...s.p};for(const [k,def] of [['rigArm',25],['rigArmLength',85],['rigHeight',48]])p[k]=lerp(Number(s.p[k]??def),Number(e.p[k]??def),t);let base=[lerp(baseS[0],baseE[0],t),lerp(baseS[1],baseE[1],t)],pos=lerp(i.rigPosS??-24,i.rigPosE??24,t);
   if(rail==='円形レール'){const g=sideCircularRailGeometry(sideRigLength(i),Math.max(2,Math.min(150,Number(i.rigWidth??8)))),a=(Math.max(-100,Math.min(100,pos))+100)*Math.PI/100-Math.PI/2;base=[g.centerX*Math.cos(a),4+g.centerY*Math.sin(a)]}
   if(rail==='曲線レール'){const q=sideCurvedRailPoint(sideRigLength(i),pos,0,sideRigArc(i));base=[q[0],q[1]-35]}
   const q=sideRigCameraPoint(p);return [base[0]+q[0]*(s.flip?-1:1),base[1]+q[1]]
  });
 }
 if(i.n==='ジブ（クレーン）')for(const [pose,base] of [[s,baseS],[e,baseE]])obstacles.push(motionSegmentObstacle([base[0]+(-20)*(pose.flip?-1:1),base[1]+15],pose.center,4));
 return moveArrowSVG(S,E,[...obstacles,...motionOtherObstacles(i,factor)],path)
}
function sideRigShape(i,showRanges=activeDiagramEditor().diagram.showRanges!==false){const color=stampColor(i),endColor=stampTint(color),free=['ステディ','ジンバル','ハンディ','イージーリグ'].includes(i.n),factor=free?1.5:2;const rail=sideRigRail(i),slider=i.n==='スライダー',fixed=slider||rail!=='なし',w=sideRigLength(i),h=i.rigHeight??i.rigHeightS??48,sy=35-h,width=Math.max(2,Math.min(150,Number(i.rigWidth??(rail==='直線レール'||slider?20:8)))),depth=width*(10/(85/2));let track='';if(slider)track='<path d="M'+(-w/2)+' 35V'+sy+'H'+(w/2)+'V35M'+(-w/2)+' '+(sy+depth)+'H'+(w/2)+'" fill="none" stroke="'+color+'" stroke-width="2"/>';else if(rail==='直線レール')track='<path d="M'+(-w/2)+' 35H'+(w/2)+'M'+(-w/2)+' '+(35+depth)+'H'+(w/2)+'" fill="none" stroke="'+color+'" stroke-width="2"/>';else if(rail==='円形レール')track=sideCircularRailSVG(w,' stroke="'+color+'"',width);else if(rail==='曲線レール')track=sideCurvedRailSVG(w,' stroke="'+color+'"',sideRigArc(i),width);const poses=[];const pose=tag=>{let p={...i};for(const k of ['rigHeight','rigTilt','rigPan','rigRoll','rigArm','rigArmLength','rigFov','rigRange'])p[k]=i[k+tag]??i[k];p.rigFixedTrack=fixed;if(slider)p.rigHeight=h;let x=i['rigPos'+tag]??(tag==='S'?-24:24),dy=0;if(rail==='円形レール'&&!slider){const a=(Math.max(-100,Math.min(100,x))+100)*Math.PI/100-Math.PI/2;const g=sideCircularRailGeometry(w,width);x=g.centerX*Math.cos(a);dy=4+g.centerY*Math.sin(a)}else if(rail==='曲線レール'&&!slider){const point=sideCurvedRailPoint(w,x,0,sideRigArc(i));x=point[0];dy=point[1]-35}else if(fixed||i.n==='パンサー')x=Math.max(-1,Math.min(1,x/100))*Math.max(0,w/2-18);let flip=!!i['rigFlip'+tag],local=sideRigCameraPoint(p),center=[x+local[0]*(flip?-1:1),dy+local[1]];poses.push({p,center,flip});return '<g transform="translate('+x+' '+dy+') scale('+(flip?-1:1)+' 1)" fill="'+(tag==='S'?color:endColor)+'" stroke="'+(tag==='S'?color:endColor)+'">'+sideRigOne(p,stampHasEnd(i)?tag:'',flip,showRanges)+'</g>'};const drawings=pose('S')+(stampHasEnd(i)?pose('E'):'');const obstacles=poses.flatMap(({p,center,flip})=>cameraArrowObstacle(center,p.rigPan??0,p.rigTilt??0,p.rigRoll??0,p.rigFov??p.f??45,p.rigRange??p.len??100,false,showRanges,flip));const arrow=poses.length===2?sideRigMoveArrow(i,poses,obstacles,factor):'';return '<g transform="scale('+factor+')">'+track+arrow+drawings+'</g>'}

 // Simple orthographic 3D subjects. Plan faces forward (+Y on the map);
 // side uses a shallow oblique view so the two limbs/faces remain distinguishable.
function subjectLineProject(side){
 const yaw=side?Math.PI/6:0,elev=side?Math.PI/12:Math.PI*5/12,ca=Math.cos(yaw),sa=Math.sin(yaw),ce=Math.cos(elev),se=Math.sin(elev);
 return ([x,y,z])=>side?[x*ca+z*sa,-y*ce+(x*sa-z*ca)*se,y*se+(-x*sa+z*ca)*ce]:[z,x*se-y*ce,x*ce+y*se];
}
function subjectLineNumber(x){return Number(x.toFixed(3))}
// Shared 3D human model, with separate head and limb joints.
// Coordinates: +X forward, +Y up, +Z anatomical left. Plan looks down.
function personLine3dSVG(i,side){
 const pose=Object.fromEntries(personPoseControls(i).map(([k])=>[k,personPoseValue(i,k)])),H=pose.personHeight,B=pose.personBuild/100,kind=personKind(i);
 const rad=v=>v*Math.PI/180,add=(a,b)=>a.map((v,j)=>v+b[j]),mul=(a,n)=>a.map(v=>v*n),sub=(a,b)=>add(a,mul(b,-1)),dot=(a,b)=>a.reduce((n,v,j)=>n+v*b[j],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/(Math.hypot(...a)||1));
 const rotate=(p,pan,tilt,roll)=>{
  let [x,y,z]=p,c=Math.cos(roll),s=Math.sin(roll);[y,z]=[y*c-z*s,y*s+z*c];
  c=Math.cos(tilt);s=Math.sin(tilt);[x,y]=[x*c-y*s,x*s+y*c];
  c=Math.cos(pan);s=Math.sin(pan);return [x*c+z*s,y,z*c-x*s];
 };
 const cameraAngle=Math.PI/6,ca=Math.cos(cameraAngle),sa=Math.sin(cameraAngle),scale=side?.36:.65;
 const project=p=>{const [x,y,z]=rotate(p,rad(pose.personPan),rad(pose.personTilt),rad(pose.personRoll));return side?[scale*(x*ca+z*sa),-scale*y,-x*sa+z*ca]:[scale*z,scale*x,y]};
 const num=subjectLineNumber,xy=p=>p.slice(0,2).map(num).join(','),parts=[];
 const put=(name,vertices,depth,stroke='')=>{const points=vertices.map(project),hull=sideCameraHull(points);if(hull.length>=3)parts.push({depth:depth??points.reduce((n,p)=>n+p[2],0)/points.length,svg:'<polygon data-person-part="'+name+'" points="'+hull.map(xy).join(' ')+'" fill="white"'+(stroke?' stroke="'+stroke+'"':'')+'/>'})};
 // Use one smooth tapered volume per limb, not individual joint ellipsoids.
 const limb=(name,a,b,r1,r2)=>{
  const axis=unit(sub(b,a)),ref=Math.abs(axis[1])<.9?[0,1,0]:[1,0,0],u=unit(cross(axis,ref)),v=cross(axis,u),points=[];
  for(const [c,r,sign] of [[a,r1,-1],[b,r2,1]]){
   for(let k=0;k<16;k++){const t=2*Math.PI*k/16;points.push(add(c,add(mul(u,r*Math.cos(t)),mul(v,r*Math.sin(t)))))}
   points.push(add(c,mul(axis,sign*r*.65)));
  }
  put(name,points,(project(a)[2]+project(b)[2])/2);
 };
 const ring=(y,rx,rz)=>Array.from({length:24},(_,k)=>{const a=2*Math.PI*k/24;return [rx*Math.cos(a),y,rz*Math.sin(a)]});
 const shoulderY=H*.30,hipY=-H*.035,shoulderW=H*.105*B,hipW=H*.082*B,torso=[
  ...ring(shoulderY,H*.050*B,shoulderW),...ring(H*.115,H*.043*B,H*.069*B),...ring(hipY,H*.049*B,hipW)
 ];
 if(kind==='chair'){
   const chairColor=personChairColor(i),seatY=hipY-H*.046,groundY=seatY-pose.personSeatHeight,depth=H*.24,width=Math.max(H*.26,hipW*2.6),x0=-H*.12,x1=x0+depth,z0=-width/2,z1=width/2,th=H*.018,post=H*.016;
   const cuboid=(name,x0,x1,y0,y1,z0,z1)=>{const vertices=[];for(const x of [x0,x1])for(const y of [y0,y1])for(const z of [z0,z1])vertices.push([x,y,z]);put('chair-'+name,vertices,undefined,chairColor)};
   for(const [j,x] of [[0,x0+post],[1,x1-post]])for(const [k,z] of [[0,z0+post],[1,z1-post]])cuboid('leg'+j+k,x-post/2,x+post/2,groundY,seatY-th,z-post/2,z+post/2);
   for(const [k,z] of [[0,z0+post],[1,z1-post]])cuboid('backpost'+k,x0-post/2,x0+post/2,seatY,seatY+H*.25,z-post/2,z+post/2);
   cuboid('seat',x0,x1,seatY-th,seatY,z0,z1);
   cuboid('backrest',x0-post/2,x0+post/2,seatY+H*.145,seatY+H*.25,z0,z1);
 }
 put('torso',torso);
 limb('neck',[0,shoulderY,0],[0,H*.385,0],H*.026*B,H*.024*B);
 for(const [tag,sign] of [['R',-1],['L',1]]){
  const armA=rad(pose['personArmHeight'+tag]),armO=rad(pose['personArmOpen'+tag]),armStart=[0,shoulderY-H*.012,sign*shoulderW],armEnd=add(armStart,mul([Math.sin(armA)*Math.cos(armO),-Math.cos(armA),sign*Math.sin(armA)*Math.sin(armO)],H*.315));
  const legO=rad(pose['personLegOpen'+tag]),legF=rad(pose['personLegForward'+tag]),legStart=[0,hipY,sign*hipW*.60],legEnd=add(legStart,mul([Math.sin(legF)*Math.cos(legO),-Math.cos(legF)*Math.cos(legO),sign*Math.sin(legO)],H*.425));
   if(kind==='standing'){
     limb('arm'+tag,armStart,armEnd,H*.024*B,H*.015*B);
     limb('leg'+tag,legStart,legEnd,H*.035*B,H*.019*B);
     limb('foot'+tag,add(legEnd,[-H*.018,-H*.012,0]),add(legEnd,[H*.054,-H*.012,0]),H*.020*B,H*.016*B);
   }else{
     const armDir=unit(sub(armEnd,armStart)),elbow=add(armStart,mul(armDir,H*.15)),straight=Math.min(1,Math.abs(pose['personArmHeight'+tag]-5)/100);
     const resting=unit([.82,-.48,-sign*.32]),foreDir=unit(add(mul(resting,1-straight),mul(armDir,straight))),wrist=add(elbow,mul(foreDir,H*.15));
     limb('upperarm'+tag,armStart,elbow,H*.024*B,H*.020*B);
     limb('forearm'+tag,elbow,wrist,H*.020*B,H*.015*B);
     let knee,ankle,footDirection=[1,0,0];
     if(kind==='floor'){
       const floorY=hipY-H*.070,open=legO,forward=legF*.42;
       knee=add(legStart,[H*(.115+.12*Math.cos(open)+.10*Math.sin(forward)),floorY-hipY+H*.027,sign*H*(.045+.22*Math.sin(open))]);
       ankle=[H*(.13+.055*Math.sin(forward))+(sign===1?H*.025:-H*.025),floorY+H*.022+(sign===1?H*.012:0),-sign*H*(.035+.035*Math.sin(open))];
       footDirection=unit([.3,0,-sign]);
     }else{
       const ground=hipY-H*.046-pose.personSeatHeight,thigh=H*.225,shin=H*.225,up=legF*.45;
       knee=add(legStart,[thigh*Math.cos(legO)*Math.cos(up),thigh*Math.sin(up),sign*thigh*Math.sin(legO)]);
       const drop=Math.max(0,Math.min(shin,knee[1]-(ground+H*.027))),reach=Math.sqrt(Math.max(0,shin*shin-drop*drop)),direction=legF<0?-1:1;
       ankle=[knee[0]+direction*reach,knee[1]-drop,knee[2]];
     }
     limb('thigh'+tag,legStart,knee,H*.035*B,H*.027*B);
     limb('shin'+tag,knee,ankle,H*.027*B,H*.019*B);
     const foot=add(ankle,[0,-H*.012,0]);
     limb('foot'+tag,add(foot,mul(footDirection,-H*.018)),add(foot,mul(footDirection,H*.054)),H*.020*B,H*.016*B);
   }
 }
 const headC=[0,H*.435,0],headR=H*.065,headP=project(headC),r=headR*scale,face=(p)=>add(headC,rotate(p,rad(pose.personFaceYaw),rad(pose.personFacePitch),0));
 const front=project(face([headR,0,0])),directionDepth=front[2]-headP[2];
 const noseBase1=project(face([headR*.90,-headR*.23,-headR*.15])),noseBase2=project(face([headR*.90,headR*.10,headR*.15])),noseTip=project(face([headR*1.65,-headR*.08,0]));
 let head='<circle data-person-head="" cx="'+num(headP[0])+'" cy="'+num(headP[1])+'" r="'+num(r)+'" fill="white"/>';
 if(directionDepth>=-headR*.18||Math.hypot(noseTip[0]-headP[0],noseTip[1]-headP[1])>r)head+='<path data-person-nose="" d="M'+xy(noseBase1)+' L'+xy(noseTip)+' L'+xy(noseBase2)+'" fill="none"/>';
 parts.push({depth:headP[2],svg:head});
 return '<g data-person-line3d="'+(side?'side':'plan')+'" data-person-kind="'+kind+'" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">'+parts.sort((a,b)=>a.depth-b.depth).map(p=>p.svg).join('')+'</g>';
}
// Product coordinate system: +X right, +Y top, +Z front.
function productProjector(i,side){
 const rad=v=>v*Math.PI/180,pan=rad(productValue(i,'productPan')),tilt=rad(productValue(i,'productTilt')),roll=rad(productValue(i,'productRoll')),az=rad(35),el=rad(side?15:55);
 return ([x,y,z])=>{
  let c=Math.cos(roll),s=Math.sin(roll);[x,y]=[x*c-y*s,x*s+y*c];
  c=Math.cos(tilt);s=Math.sin(tilt);[y,z]=[y*c-z*s,y*s+z*c];
  c=Math.cos(pan);s=Math.sin(pan);[x,z]=[x*c+z*s,-x*s+z*c];
  const u=x*Math.cos(az)-z*Math.sin(az),v=x*Math.sin(az)+z*Math.cos(az);
  return [u,-y*Math.cos(el)+v*Math.sin(el),y*Math.sin(el)+v*Math.cos(el)]
 }
}
function productDirectionName(x,z){return Math.abs(x)>Math.abs(z)?(x>0?'右側面':'左側面'):(z>=0?'正面':'裏')}
// All four padded text corners must be strictly inside the convex face.
function productLabelFits(poly,q,halfW,halfH){
 if(!poly||poly.length<3)return false;
 const area=poly.reduce((a,p,j)=>a+p[0]*poly[(j+1)%poly.length][1]-p[1]*poly[(j+1)%poly.length][0],0);
 if(Math.abs(area)<1e-7)return false;
 const sign=area>0?1:-1;
 for(const dx of [-halfW,halfW])for(const dy of [-halfH,halfH]){
  const x=q[0]+dx,y=q[1]+dy;
  for(let j=0;j<poly.length;j++){
   const a=poly[j],b=poly[(j+1)%poly.length];
   if(sign*((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))<1e-6)return false;
  }
 }
 return true
}
function productLabelLayout(labels,bounds,screen){
 const sb=bounds.map(screen),left=Math.min(0,...sb.map(p=>p[0])),right=Math.max(0,...sb.map(p=>p[0])),top=Math.min(0,...sb.map(p=>p[1])),bottom=Math.max(0,...sb.map(p=>p[1]));
 const placed=[],outside=[];
 const overlap=(a,b)=>Math.abs(a.q[0]-b.q[0])<a.halfW+b.halfW+2&&Math.abs(a.q[1]-b.q[1])<a.halfH+b.halfH+2;
 for(const label of [...labels].sort((a,b)=>b.strength-a.strength)){
  const l={...label,q:screen(label.p),fs:10,width:10*label.name.length,halfW:5*label.name.length+2,halfH:10};
  const poly=label.facePolygon?.map(screen);
  if(productLabelFits(poly,l.q,l.halfW,l.halfH)&&!placed.some(p=>overlap(p,l)))placed.push(l);else outside.push(l)
 }
 for(const side of [-1,1]){
  const group=outside.filter(l=>(l.q[0]<0?-1:1)===side).sort((a,b)=>a.q[1]-b.q[1]),edge=side>0?right:left;
  const mid=(top+bottom)/2,stride=24;
  group.forEach((l,j)=>{l.q=[edge+side*(10+l.halfW),mid+(j-(group.length-1)/2)*stride];l.side=side;l.leader=true;placed.push(l)})
 }
 return placed
}
function productLine3dSVG(i,side){
 const w=productValue(i,'w'),h=productValue(i,'h'),d=productValue(i,'productDepth'),shape=productShape(i),project=productProjector(i,side),num=subjectLineNumber,pt=p=>p.slice(0,2).map(num).join(','),P=p=>project(p),out=[],labels=[],bounds=[];
 const mean=vs=>[0,1,2].map(k=>vs.reduce((n,v)=>n+v[k],0)/vs.length),norm=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l)},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((x,k)=>x-b[k]);
 const polygon=(v,extra='')=>{bounds.push(...v);return '<polygon points="'+v.map(pt).join(' ')+'" fill="'+stampTint(stampColor(i),.85)+'" '+extra+'/>'};
 const label=(name,p,space=Infinity,strength=1,facePolygon=null)=>{if(i.productFaceLabels===false||!name)return;labels.push({name:'商品'+(name==='裏'?'裏面':name),p,strength,facePolygon})};
 const face=(verts,n,name)=>{
  const f=P(norm(n))[2];if(f<=1e-7)return;
  const v=verts.map(P),center=mean(v),area=Math.abs(v.reduce((a,p,k)=>a+p[0]*v[(k+1)%v.length][1]-p[1]*v[(k+1)%v.length][0],0))/2;
  out.push({depth:center[2],svg:polygon(v,'data-product-face="'+name+'"')});
  const space=Math.sqrt(area);label(name,center,space,f,v)
 };
 const ring=(n,y,normalize=true)=>{
  const v=Array.from({length:n},(_,k)=>{const t=(2*k-1)*Math.PI/n;return [Math.sin(t),y,Math.cos(t)]});
  if(!normalize)return v.map(([x,y,z])=>[x*w/2,y,z*d/2]);
  const xs=v.map(p=>p[0]),zs=v.map(p=>p[2]),xmin=Math.min(...xs),xmax=Math.max(...xs),zmin=Math.min(...zs),zmax=Math.max(...zs);
  return v.map(([x,y,z])=>[(x-(xmin+xmax)/2)*w/(xmax-xmin),y,(z-(zmin+zmax)/2)*d/(zmax-zmin)])
 };
 if(shape==='box'||shape==='prism'||shape==='pyramid'){
  const n=shape==='box'?4:productValue(i,'productSides'),lo=ring(n,-h/2),hi=ring(n,h/2),apex=[0,h/2,0];
  face(lo,[0,-1,0],'底面');if(shape!=='pyramid')face(hi,[0,1,0],'天面');
  const names=new Map();
  for(let k=0;k<n;k++){
   const j=(k+1)%n,edge=sub(lo[j],lo[k]),normal=norm([-edge[2],0,edge[0]]),angle=Math.atan2(normal[0],normal[2]),name=productDirectionName(normal[0],normal[2]),deviation=Math.abs(Math.sin(2*angle));
   if(!names.has(name)||deviation<names.get(name).deviation)names.set(name,{k,deviation});
  }
  for(let k=0;k<n;k++){
   const j=(k+1)%n,edge=sub(lo[j],lo[k]),normal=norm([-edge[2],0,edge[0]]),name=productDirectionName(normal[0],normal[2]),title=names.get(name).k===k?name:'側面'+(k+1);
   if(shape==='pyramid'){const nrm=cross(edge,sub(apex,lo[k]));face([lo[k],lo[j],apex],nrm,title)}else face([lo[k],lo[j],hi[j],hi[k]],normal,title)
  }
 }else if(shape==='cylinder'){
  const lo=ring(64,-h/2,false),hi=ring(64,h/2,false),all=[...lo,...hi].map(P),hull=sideCameraHull(all);
  out.push({depth:-Infinity,svg:polygon(hull,'data-product-face="曲面"')});
  face(lo,[0,-1,0],'底面');face(hi,[0,1,0],'天面');
  for(const [name,x,z] of [['正面',0,1],['裏',0,-1],['右側面',1,0],['左側面',-1,0]]){
   const f=P(norm([x/w,0,z/d]))[2];if(f>1e-7)label(name,P([x*w/2,0,z*d/2]),Math.min(w,d,h)*Math.sqrt(f),f)
  }
 }else{
  const v=[];for(let j=0;j<=24;j++){const t=Math.PI*j/24;for(let k=0;k<48;k++){const a=2*Math.PI*k/48;v.push([w/2*Math.sin(t)*Math.sin(a),h/2*Math.cos(t),d/2*Math.sin(t)*Math.cos(a)])}}
  out.push({depth:0,svg:polygon(sideCameraHull(v.map(P)),'data-product-face="曲面"')});
  // Subtle visible meridians: no artificial flat faces on an ellipsoid.
  const curve=points=>{let path='',pen=false;for(const p of points){const q=P(p),f=P(norm([p[0]/(w*w),p[1]/(h*h),p[2]/(d*d)]))[2];if(f>=-1e-7){path+=(pen?'L':'M')+pt(q);pen=true}else pen=false}return '<path d="'+path+'" fill="none" stroke-opacity=".35" stroke-width=".8"/>'};
  const t=Array.from({length:97},(_,j)=>j*2*Math.PI/96);
  out.push({depth:1,svg:curve(t.map(a=>[w/2*Math.sin(a),0,d/2*Math.cos(a)]))+curve(t.map(a=>[0,h/2*Math.sin(a),d/2*Math.cos(a)]))});
  for(const [name,x,y,z] of [['正面',0,0,1],['裏',0,0,-1],['右側面',1,0,0],['左側面',-1,0,0],['天面',0,1,0],['底面',0,-1,0]]){
   const f=P([x,y,z])[2];if(f>1e-7)label(name,P([x*w*.42,y*h*.42,z*d*.42]),Math.min(w,h,d)*Math.sqrt(f),f)
  }
 }
 // Labels stay upright; test the whole padded text rectangle against the projected face.
 const angle=((Number(i.a)||0)+(Number(side&&workSideView?activeDiagramEditor().diagram.angle:state.diagram.angle)||0))*Math.PI/180,flip=i.flipX?-1:1,ca=Math.cos(angle),sa=Math.sin(angle);
 const screen=p=>[flip*p[0]*ca-p[1]*sa,flip*p[0]*sa+p[1]*ca],local=p=>[flip*(p[0]*ca+p[1]*sa),-p[0]*sa+p[1]*ca];
 const placed=productLabelLayout(labels,bounds,screen),color=stampColor(i),counter=-angle*180/Math.PI;
 const text=placed.map(l=>{const anchor=local(l.q),tip=l.leader?local([l.q[0]-l.side*l.halfW,l.q[1]]):anchor;
  const line=l.leader?'<path data-product-label-leader="" d="M'+pt(l.p)+' L'+pt(tip)+'" fill="none" stroke="'+color+'" stroke-width=".85"/>':'';
  return line+'<g transform="translate('+pt(anchor).replace(',',' ')+') scale('+flip+' 1) rotate('+counter+')"><text data-product-face-label="'+l.name+'" data-product-label-placement="'+(l.leader?'outside':'inside')+'" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-size="'+l.fs+'" textLength="'+l.width+'" lengthAdjust="spacingAndGlyphs" fill="'+color+'" stroke="white" stroke-width="1.5" paint-order="stroke">'+l.name+'</text></g>'
 }).join('');
 return '<g data-product-line3d="'+(side?'side':'plan')+'" data-product-shape="'+shape+'" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">'+out.sort((a,b)=>a.depth-b.depth).map(v=>v.svg).join('')+text+'</g>';
}

function personStampSVG(i,preview=false){
 const side=!!(i.sideStamp||workSideView),c=stampColor(i),[ex,ey]=personEndPosition(i),end=personHasEnd(i)&&!String(i.id).startsWith('preview-'),sc=(i.size??65)/100,selected=!preview&&selectedStamp===i.id&&!overview,angle=state.diagram.angle??0;
 const endpoint=tag=>{const pose=personEndpointPose(i,tag),dx=tag==='E'?ex-i.x:0,dy=tag==='E'?ey-i.y:0;
  const drawing=personLine3dSVG(pose,side),rotation=((pose.a??0)+angle)*Math.PI/180,co=Math.cos(rotation),si=Math.sin(rotation),bounds=side?stampLineBounds(drawing,([x,y])=>{x*=i.flipX?-sc:sc;y*=sc;return [x*co-y*si,x*si+y*co]}):null;
  const label=[end?tag:'',i.label||''].filter(Boolean).join(' '),distance=(side?(personKind(pose)==='chair'?Math.max(personPoseValue(pose,'personSeatHeight')+personPoseValue(pose,'personHeight')*.081,personPoseValue(pose,'personHeight')*.17)*.36:personKind(pose)==='floor'?personPoseValue(pose,'personHeight')*.07:personPoseValue(pose,'personHeight')*.19):personKind(pose)==='standing'?personPoseValue(pose,'personHeight')*.09:personPoseValue(pose,'personHeight')*.22)*sc+9;
  return '<g data-person-endpoint="'+tag+'" transform="translate('+dx+' '+dy+')"><g opacity="'+(tag==='E'?.65:1)+'"><g transform="rotate('+(pose.a??0)+') scale('+(i.flipX?-sc:sc)+' '+sc+')" fill="'+c+'" stroke="'+c+'">'+drawing+'</g></g><circle r="22" fill="transparent" stroke="'+(selected?'#37898b':'none')+'" stroke-dasharray="3 2"/>'+(!preview&&label?'<g transform="rotate('+(-angle)+')"><text x="'+(bounds?(bounds.left+bounds.right)/2:0)+'" y="'+(bounds?bounds.top-5:distance)+'" text-anchor="middle" dominant-baseline="'+(bounds?'auto':'hanging')+'" font-size="11" fill="'+c+'" stroke="white" stroke-width="3" paint-order="stroke">'+esc(label)+'</text></g>':'')+'</g>';
 };
 return '<g data-stamp="'+esc(i.id)+'" transform="translate('+i.x+' '+i.y+')">'+(end?endpoint('E'):'')+endpoint('S')+'</g>';
}

function isLightingStamp(i){return !isCustomStamp(i)&&i.cat==='照明部'&&['照明','トップライト','フットライト','トップ／フットライト','カポック'].includes(i.n)}
function lightingKind(i){return i.n==='照明'?'lamp':i.n==='カポック'?'panel':'soft'}
function stampDisplayTitle(n){return n==='ジブ'||n==='ジブ（クレーン）'?'ジブ/クレーン':n==='トップライト'||n==='フットライト'?'トップ／フットライト':n}
function lightingPresets(i){return lightingKind(i)==='panel'?[['#e4bc35','黄色'],['#ffffff','白カポ／白レフ'],['#202124','黒カポ／黒フラ'],['#a8adb3','グレー（ビニフラ）'],['#cdd6df','銀レフ'],['#d5b35b','金レフ']]:[['#e4bc35','黄色'],['#fff0b0','暖色'],['#ffffff','白'],['#bce4ff','寒色'],['#ff7474','赤'],['#8ecfa0','緑'],['#b9a3ef','紫']]}
function lightingControls(i){const kind=lightingKind(i);return [['x','左右位置',-400,800,200],['y','上下位置',-400,800,200],['size','サイズ (%)',25,400,65],['lightHeight',kind==='lamp'?'センチュリー高さ':'設置高さ',0,400,kind==='soft'?140:100],['lightPan','パン (°)',0,360,0],['lightTilt','チルト (°)',0,360,kind==='soft'?270:0],...(kind==='lamp'?[['f','照射角 (°)',1,179,45],['len','照射範囲',10,250,100]]:[['w','横幅',5,200,70],['lightPanelHeight','縦幅',5,200,kind==='soft'?40:50],['thick','厚さ',1,20,3],...(kind==='soft'?[['len','照射範囲',10,250,100]]:[])])]}
function lightingValue(i,k){const row=lightingControls(i).find(v=>v[0]===k);if(!row)return undefined;const v=Number(i[k]??(k==='lightPan'?i.a:undefined)??row[4]);return Math.max(row[2],Math.min(row[3],Number.isFinite(v)?v:row[4]))}
function lightingSettings(i){if(lightingKind(i)==='panel')return '';const c=stampColor(i);return '<label class="field">発光面カラー<select id="lightingColorPreset"><option value="">任意の色</option>'+lightingPresets(i).map(([v,n])=>'<option value="'+v+'" '+(c.toLowerCase()===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'}
function lightingStampSVG(i,preview=false){
 const kind=lightingKind(i),side=!!(i.sideStamp||workSideView),sc=lightingValue(i,'size')/100,rad=n=>n*Math.PI/180,pan=rad(lightingValue(i,'lightPan')),tilt=rad(lightingValue(i,'lightTilt')),height=lightingValue(i,'lightHeight'),color=stampColor(i),ink='#29333d',el=rad(side?12:75),az=rad(side?35:0);
 const cp=Math.cos(pan),sp=Math.sin(pan),ct=Math.cos(tilt),st=Math.sin(tilt),ce=Math.cos(el),se=Math.sin(el),ca=Math.cos(az),sa=Math.sin(az);
 const rotate=([x,y,z])=>{const Y=y*ct+z*st,Z=z*ct-y*st;return [x*cp+Z*sp,Y,-x*sp+Z*cp]};
 const project=([x,y,z])=>{const u=x*ca-z*sa,v=x*sa+z*ca;return [side?-u:u,side?-y*ce+v*se:y*ce-v*se,y*se+v*ce]};
 const world=(p,h=0)=>project([p[0],p[1]+(side?h:0),p[2]]);
 const head=p=>world(rotate(p),height),base=p=>world(p),num=n=>Math.round(n*1000)/1000,pt=p=>p.slice(0,2).map(num).join(','),faces=[];
 const polygon=(verts,fill,proj=head,stroke=ink,sw=1.15,part='')=>{const q=verts.map(proj),area=q.reduce((a,p,k)=>a+p[0]*q[(k+1)%q.length][1]-p[1]*q[(k+1)%q.length][0],0);if(Math.abs(area)<.0001)return;faces.push({d:q.reduce((a,p)=>a+p[2],0)/q.length,svg:'<polygon'+(part?' data-panel-part="'+part+'"':'')+' points="'+q.map(pt).join(' ')+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>'})};
 const box=(x0,x1,y0,y1,z0,z1,front,back='#e2e5e8',proj=head)=>{const a=[x0,y0,z0],b=[x1,y0,z0],c=[x1,y1,z0],d=[x0,y1,z0],e=[x0,y0,z1],f=[x1,y0,z1],g=[x1,y1,z1],h=[x0,y1,z1];for(const [v,col] of [[[a,b,c,d],back],[[e,f,g,h],front],[[a,b,f,e],'#aeb5bc'],[[d,c,g,h],'#f3f4f5'],[[a,d,h,e],'#c7cdd2'],[[b,c,g,f],'#b8bec5']])polygon(v,col,proj)};
 const line=(a,b,proj=base,stroke=ink,w=1.6)=>'<path d="M'+pt(proj(a))+' L'+pt(proj(b))+'" stroke="'+stroke+'" stroke-width="'+w+'" fill="none"/>';
 const ring=(r,z)=>Array.from({length:24},(_,k)=>{const a=k*2*Math.PI/24;return [r*Math.cos(a),r*Math.sin(a),z]});
 let stand='',range='';
 if(kind==='lamp'){
   const ground=base([0,0,0]),poleTop=world([0,-8,0],height),poleBottom=base([0,3,0]);
   for(const [dx,dz] of [[-23,12],[20,15],[3,-24]])stand+=line([0,7,0],[dx,0,dz],base,ink,3)+line([0,7,0],[dx,0,dz],base,'#b9c0c7',1.5);
   if(side){stand+='<path d="M'+pt(poleBottom)+' L'+pt(poleTop)+'" stroke="'+ink+'" stroke-width="5"/><path d="M'+pt(poleBottom)+' L'+pt(poleTop)+'" stroke="#c8cdd2" stroke-width="2.8"/>';const clamp=world([0,-8,0],height*.53);stand+='<circle cx="'+num(clamp[0])+'" cy="'+num(clamp[1])+'" r="3.2" fill="#aab2bb" stroke="'+ink+'"/>'}
   else stand+='<circle cx="'+num(ground[0])+'" cy="'+num(ground[1])+'" r="3" fill="#c8cdd2" stroke="'+ink+'"/>';
   box(-10,10,-9,9,-12,7,'#d2d7dc');
   // Lens ring, visibly colored front face, and four simple barn doors.
   const lens=ring(7.6,7.3),outer=ring(9,7.1);polygon(outer,'#f4f5f6');polygon(lens,color,head,ink,.85);
   for(const v of [[[-10,9,7],[10,9,7],[15,15,18],[-15,15,18]], [[-10,-9,7],[10,-9,7],[15,-15,18],[-15,-15,18]], [[-10,-9,7],[-10,9,7],[-16,14,18],[-16,-14,18]], [[10,-9,7],[10,9,7],[16,14,18],[16,-14,18]]])polygon(v,'#e5e8eb');
   const joint=head([-10,0,-2]);stand+='<circle cx="'+num(joint[0])+'" cy="'+num(joint[1])+'" r="2.6" fill="#d1d6db" stroke="'+ink+'"/>';
 }else{
   const w=lightingValue(i,'w')/2,h=lightingValue(i,'lightPanelHeight')/2,t=lightingValue(i,'thick')/2;
   if(kind==='soft'){
     box(-w,w,-h,h,-t,t,'#dfe3e7','#dfe3e7');
     const inset=Math.min(2,w*.25,h*.25),a=-w+inset,b=w-inset,c=-h+inset,d=h-inset,z=t+.05,q=t+1.2;polygon([[a,c,q],[b,c,q],[b,d,q],[a,d,q]],color,head,ink,.8);for(const v of [[[a,c,z],[b,c,z],[b,c,q],[a,c,q]],[[a,d,z],[b,d,z],[b,d,q],[a,d,q]],[[a,c,z],[a,d,z],[a,d,q],[a,c,q]],[[b,c,z],[b,d,z],[b,d,q],[b,c,q]]])polygon(v,color,head,ink,.55)
   }else{
     // Shared capok/flag/reflector: neutral rigid frame and four corner caps.
     // Group each visible face so its trim and inset always remain above it.
     const frame='#f3f4f5',cap='#f9fafb',edge='#c2c9d0',edgeTop='#d9dee3',inset=Math.min(1.55,w*.18,h*.18),k=Math.min(5.4,w*.25,h*.25),origin=head([0,0,0]);
     const visible=n=>head(n)[2]-origin[2]>1e-7;
     const group=(normal,verts,draw)=>{if(!visible(normal))return;const start=faces.length;draw();const parts=faces.splice(start);if(parts.length)faces.push({d:verts.map(head).reduce((sum,p)=>sum+p[2],0)/verts.length,svg:'<g data-panel-surface="">'+parts.map(p=>p.svg).join('')+'</g>'})};
     for(const sign of [-1,1]){
       const z=t*sign,verts=[[-w,-h,z],[w,-h,z],[w,h,z],[-w,h,z]];
       group([0,0,sign],verts,()=>{
         polygon(verts,frame,head,ink,1.15,'frame');
         polygon([[-w+inset,-h+inset,z],[w-inset,-h+inset,z],[w-inset,h-inset,z],[-w+inset,h-inset,z]],color,head,ink,.8,sign===1?'front':'back');
         for(const sx of [-1,1])for(const sy of [-1,1]){
           const P=(u,v)=>pt(head([sx*(w-u),sy*(h-v),z])),r=Math.min(k*.24,.85);
           // Rounded L-shaped caps extend slightly past the panel corners.
           const d='M'+P(-r,k-r)+' Q'+P(-r,k)+' '+P(r,k)+' L'+P(k*.50,k)+' Q'+P(k*.66,k)+' '+P(k*.66,k*.75)+' Q'+P(k*.66,k*.60)+' '+P(k*.85,k*.57)+' Q'+P(k,k*.54)+' '+P(k,k*.40)+' L'+P(k,r)+' Q'+P(k,-r)+' '+P(k-r,-r)+' L'+P(r,-r)+' Q'+P(-r,-r)+' '+P(-r,r)+' Z';
           faces.push({d:head([sx*w,sy*h,z])[2],svg:'<path data-panel-corner="" d="'+d+'" fill="'+cap+'" stroke="'+ink+'" stroke-width="1.05"/>'});
         }
       });
     }
     // Neutral frame thickness, never tinted by the panel color.
     for(const sign of [-1,1]){
       const x=sign*w,y=sign*h;
       const vx=[[x,-h,-t],[x,h,-t],[x,h,t],[x,-h,t]];
       const vy=[[-w,y,-t],[w,y,-t],[w,y,t],[-w,y,t]];
       for(const [normal,verts,col] of [[[sign,0,0],vx,edge],[[0,sign,0],vy,edgeTop]])group(normal,verts,()=>{
         polygon(verts,col,head,ink,1,'side');
         // End sections of the thickness are the wraparound corner fittings.
         for(const end of [-1,1]){
           const capVerts=normal[0]?[[x,end*h,-t],[x,end*(h-k),-t],[x,end*(h-k),t],[x,end*h,t]]:[[end*w,y,-t],[end*(w-k),y,-t],[end*(w-k),y,t],[end*w,y,t]];
           polygon(capVerts,cap,head,ink,.75,'corner');
         }
       });
     }
   }
 }
 if(kind!=='panel'&&!overview&&(preview||activeDiagramEditor().diagram.showRanges!==false)){
   const len=lightingValue(i,'len'),f=kind==='lamp'?lightingValue(i,'f'):85,spread=Math.min(len*3,len*Math.tan(rad(f/2))),origin=head([0,0,kind==='lamp'?18:0]),far=[head([-spread,0,len]),head([spread,0,len]),head([0,-spread,len]),head([0,spread,len])];
   // A projected cone, including the footprint when the light points vertically.
   const hull=sideCameraHull([origin,...far]);if(hull.length>=3)range='<polygon points="'+hull.map(pt).join(' ')+'" fill="'+color+'" fill-opacity=".12" stroke="'+ink+'" stroke-opacity=".45" stroke-width=".8" stroke-dasharray="4 3"/>';
 }
 const shape=faces.sort((a,b)=>a.d-b.d).map(v=>v.svg).join(''),label=i.label||'',selected=!preview&&selectedStamp===i.id&&!overview,angle=Number(state.diagram.angle)||0,flip=i.flipX?-1:1;
 return '<g data-stamp="'+esc(i.id)+'" transform="translate('+i.x+' '+i.y+')"><g data-lighting-stamp="'+kind+'" transform="scale('+(flip*sc)+' '+sc+')" stroke-linejoin="round" stroke-linecap="round">'+range+stand+shape+'</g><circle r="22" fill="transparent" stroke="'+(selected?'#37898b':'none')+'" stroke-dasharray="3 2"/>'+(!preview&&label?'<g transform="rotate('+(-angle)+')"><text y="'+(kind==='lamp'?28*sc+8:12)+'" text-anchor="middle" font-size="11" fill="'+ink+'" stroke="white" stroke-width="3" paint-order="stroke">'+esc(label)+'</text></g>':'')+'</g>';
}

function stampSVG(i,preview=false,labelRecords=null,mapView=false){if(isCustomModel(i))return modelStampSVG(i,preview);if(isLightingStamp(i))return lightingStampSVG(i,preview);if(i.customImage)return customStampSVG(i,preview,labelRecords,mapView);if(isPerson(i))return personStampSVG(i,preview);if(['テキストボックス','フリーハンド'].includes(i.n))return annotationSVG(i,preview);if(isJib(i))i={...i,a:0,jbase:25,jarm:5,jprogress:0};let c=stampColor(i),a=i.a,sc=i.size/100,txt=i.label??'';let shape=isPlanSingleCamera(i)?planSingleSVG(i,preview||state.diagram.showRanges!==false):isPerson(i)?personLine3dSVG(i,!!(i.sideStamp||workSideView)):`<rect x="${-i.w/2}" y="${-i.h/2}" width="${i.w}" height="${i.h}" rx="3" fill-opacity=".22"/>`;if(i.n==='直線レール'||i.n==='曲線レール'||(i.cat==='撮影部'&&i.n==='スライダー')){let w=i.w/2,h=i.h/2;shape=i.n==='直線レール'||i.n==='スライダー'?'<path d="M'+(-w)+' '+(-h)+' V'+h+' M'+w+' '+(-h)+' V'+h+'" fill="none" stroke-width="2"/>'+Array.from({length:Math.max(2,Math.ceil(i.h/9))},(_,j)=>'<path d="M'+(-w-3)+' '+(-h+j*i.h/(Math.max(2,Math.ceil(i.h/9))-1))+' H'+(w+3)+'" stroke-width="2"/>').join(''):'<path d="M'+(-w)+' '+h+' Q'+(-w)+' '+(-h)+' '+w+' '+(-h)+' M'+(-w+8)+' '+h+' Q'+(-w+8)+' '+(-h+8)+' '+w+' '+(-h+8)+'" fill="none" stroke-width="2"/>'}else if(i.n==='樹木'||i.n==='観葉植物'){shape='<ellipse rx="'+i.w/2+'" ry="'+i.h/2+'" fill="#c6dcb9" stroke="#7b9c69"/><circle r="4" fill="#7b9c69" stroke="none"/>'}else if(i.n==='壁'){shape='<rect x="'+(-i.w/2)+'" y="'+(-i.h/2)+'" width="'+i.w+'" height="'+i.h+'" fill="#687780"/>'}else if(i.n==='モニター'){shape='<rect x="'+(-i.w/2)+'" y="'+(-i.h/2)+'" width="'+i.w+'" height="'+i.h+'" rx="2" fill="#35464e"/><rect x="'+(-i.w/2+3)+'" y="'+(-i.h/2+3)+'" width="'+Math.max(1,i.w-6)+'" height="'+Math.max(1,i.h-6)+'" fill="#b7d5e2"/>'}else if(i.n==='L型キッチン'){shape='<path d="M'+(-i.w/2)+' '+(-i.h/2)+' H'+i.w/2+' V'+(-i.h/6)+' H'+(-i.w/6)+' V'+i.h/2+' H'+(-i.w/2)+' Z" fill-opacity=".25"/>'}if(i.n==='曲線レール'||i.n==='円形レール'){shape=planCurvedRailSVG(i)}else if(isJib(i)){shape=jibShape(i)}else if(i.n==='照明'){shape='<rect x="-10" y="-7" width="20" height="18" rx="3"/><path d="M-10 -7 L-16 -15 H16 L10 -7Z" fill-opacity=".5"/>'}else if(i.n==='カポック'){shape='<rect x="'+(-i.w/2)+'" y="'+(-(i.thick??3)/2)+'" width="'+i.w+'" height="'+(i.thick??3)+'" stroke-width="1"/>'}else if(i.n==='トップライト'){shape='<circle r="13" fill-opacity=".2" stroke-width="2"/><path d="M-9 -9L9 9M9 -9L-9 9" stroke-width="2"/>'}else if(i.cat==='作図'){let w=i.w/2,h=i.h/2;shape=i.n==='直線'?'<path d="M'+(-w)+' 0H'+w+'" fill="none" stroke-width="2"/>':i.n==='曲線'?'<path d="M'+(-w)+' '+h+' Q0 '+(-h*2)+' '+w+' '+h+'" fill="none" stroke-width="2"/>':i.n==='矢印'?'<path d="M'+(-w)+' 0H'+w+' l-10 -6 M'+w+' 0l-10 6" fill="none" stroke-width="2"/>':i.n==='多角形'?'<polygon points="0,'+(-h)+' '+w+','+(-h/3)+' '+(w*.6)+','+h+' '+(-w*.6)+','+h+' '+(-w)+','+(-h/3)+'" fill-opacity=".08" stroke-width="2"/>':['円','円・楕円'].includes(i.n)?'<circle r="'+w+'" fill="none" stroke-width="2"/>':shape}if(i.n==='商品'||i.cat==='商品')shape=productLine3dSVG(i,!!(i.sideStamp||workSideView)); if(i.cat==='側面機材')shape=sideRigShape(i,preview||activeDiagramEditor().diagram.showRanges!==false);if(i.cat==='環境')shape=environmentShape(i,c,shape);if(i.cat==='作図')shape=drawingShape(i);if((preview||state.diagram.showRanges!==false)&&(i.n==='トップライト'||i.n==='フットライト')){let radius=(i.len??100)/2;shape='<circle r="'+radius+'" fill-opacity=".1" stroke-dasharray="4 3"/>'+shape}if(overview&&isCameraStamp(i)&&!isPlanSingleCamera(i))shape='';let fan=!overview&&(preview||state.diagram.showRanges!==false)&&i.n==='照明'?`<path d="M0 -12L${-i.len*Math.sin(i.f*Math.PI/360)} ${-i.len*Math.cos(i.f*Math.PI/360)}L${i.len*Math.sin(i.f*Math.PI/360)} ${-i.len*Math.cos(i.f*Math.PI/360)}Z" fill-opacity=".1" stroke-dasharray="4 3"/>`:'';let lp=stampLabelPosition(i,state.diagram.angle,overview,mapView);return `<g data-stamp="${i.id}" transform="translate(${i.x} ${i.y})"><g transform="rotate(${a}) scale(${i.flipX?-sc:sc} ${sc})" fill="${c}" stroke="${c}">${fan}${shape}${isCameraStamp(i)&&!isPlanSingleCamera(i)?railCameras(i,preview||state.diagram.showRanges!==false):""}</g><circle r="22" fill="transparent" stroke="${!preview&&selectedStamp===i.id&&!overview&&(!(isCameraStamp(i)||i.cat==='側面機材')||stampHasEnd(i))?'#37898b':'none'}" stroke-dasharray="3 2"/><g transform="rotate(${-state.diagram.angle})" ${preview?'display="none"':''}><text x="${lp.x}" y="${lp.y}" text-anchor="${lp.anchor}" dominant-baseline="${lp.baseline}" font-size="11" fill="${c}" paint-order="stroke" stroke="white" stroke-width="3">${esc(txt)}</text></g></g>`}async function shareGeneratedFile(blob,name){
  const file=new File([blob],name,{type:blob.type||(/\.pdf$/i.test(name)?'application/pdf':'image/png')});
  let supported=false;try{supported=typeof navigator.share==='function'&&(!navigator.canShare||navigator.canShare({files:[file]}))}catch{}
  // Try the system sheet immediately. Safari may expire activation during a long export.
  if(supported){try{await navigator.share({files:[file]});return 'shared'}catch(e){if(e.name==='AbortError')return 'cancelled'}}
  const previous=document.getElementById('noggyExportShare');if(previous){if(previous.open)previous.close();else previous.remove()}
  const d=document.createElement('dialog');d.id='noggyExportShare';d.style.cssText='width:min(88vw,360px);box-sizing:border-box;max-width:100%;padding:16px;border:1px solid #cbdcdc;border-radius:12px;background:white;color:#17343e';
  const title=document.createElement('h3');title.textContent='保存するファイル';title.style.margin='0 0 8px';
  const msg=document.createElement('p');msg.style.cssText='font-size:12px;margin:8px 0;overflow-wrap:anywhere';msg.textContent=name;
  const note=document.createElement('p');note.style.cssText='font-size:12px;line-height:1.5';note.textContent=supported?'共有メニューを開いて、保存先を選択してください。':'この環境では共有メニューを利用できません。ダウンロードしてください。';
  const buttons=document.createElement('div');buttons.style.cssText='display:grid;gap:8px';
  const make=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='min-height:40px;padding:8px;border:1px solid #cbdcdc;border-radius:8px;background:#f5f9fa;color:#17343e;font-size:14px';b.onclick=fn;buttons.append(b);return b};
  let previewURL=null,result='cancelled';
  return new Promise(resolve=>{
    if(supported){const retry=make('共有メニューを開く',async()=>{retry.disabled=true;try{await navigator.share({files:[file]});result='shared';d.close()}catch(e){if(e.name==='AbortError'){d.close();return}note.textContent='共有メニューを開けませんでした。再試行するかダウンロードしてください。'}finally{retry.disabled=false}});retry.style.background='#37898b';retry.style.color='white'}
    make('ダウンロード',()=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);result='downloaded';d.close()});
    make('キャンセル',()=>d.close());d.append(title,msg,note,buttons);
    if(!supported&&file.type.startsWith('image/')){previewURL=URL.createObjectURL(blob);const img=document.createElement('img');img.src=previewURL;img.alt='保存用画像';img.style.cssText='display:block;max-width:100%;max-height:35vh;object-fit:contain;margin:10px auto;-webkit-touch-callout:default';d.append(img);note.textContent+=' 画像を長押しして保存することもできます。'}
    d.addEventListener('close',()=>{if(previewURL)URL.revokeObjectURL(previewURL);d.remove();resolve(result)},{once:true});
    document.body.append(d);d.showModal();
  });
}
window.NoggyShareExport=shareGeneratedFile;
function download(blob,name){let u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)}
let mediaURLs=[],fileRender=0,filePdfModule=null,fileWorkspaceKey='';
const fileRasterCache=new Map(),fileRasterLimit=32*1024*1024;
let fileRasterBytes=0,fileRasterDB=null,fileRasterEpoch=0;
function rasterDatabase(){
 if(!fileRasterDB)fileRasterDB=new Promise((resolve,reject)=>{const req=indexedDB.open('cine-assist-render-cache',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('pages'))req.result.createObjectStore('pages')};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('cache database blocked'))}).catch(e=>{fileRasterDB=null;throw e});
 return fileRasterDB;
}
async function rasterStorage(mode,fn){
 const db=await rasterDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction('pages',mode),store=tx.objectStore('pages');let request;try{request=fn(store)}catch(e){tx.abort();reject(e);return}tx.oncomplete=()=>resolve(request?.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('cache transaction aborted'))});
}
// Persist only rendered page pixels, never annotations, source documents or user settings.
function persistFileRaster(key,canvas){
 if(resetting||projectBusy||cleanerBusy)return;
 const epoch=fileRasterEpoch;
 try{canvas.toBlob(async blob=>{if(!blob||epoch!==fileRasterEpoch||resetting||projectBusy||cleanerBusy)return;try{await rasterDatabase();if(epoch!==fileRasterEpoch||resetting||projectBusy||cleanerBusy)return;await rasterStorage('readwrite',store=>store.put(blob,key))}catch(e){console.warn('Page cache storage unavailable',e)}},'image/png')}catch(e){console.warn('Page cache encoding unavailable',e)}
}
async function restoreFileRaster(key){
 const epoch=fileRasterEpoch;let url='',image=null;
 try{const blob=await rasterStorage('readonly',store=>store.get(key));if(!blob||epoch!==fileRasterEpoch)return null;
  url=URL.createObjectURL(blob);image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url});
  if(epoch!==fileRasterEpoch||!image.naturalWidth||!image.naturalHeight)return null;
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);return canvas
 }catch(e){return null}finally{if(image){image.onload=image.onerror=null;image.removeAttribute('src')}if(url)URL.revokeObjectURL(url)}
}
async function clearStoredFileRasters(fileId=null){
 ++fileRasterEpoch;
 if(fileId===null){let count=await rasterStorage('readonly',store=>store.count());await rasterStorage('readwrite',store=>store.clear());return count||0}
 const keys=await rasterStorage('readonly',store=>store.getAllKeys()),targets=keys.filter(key=>{try{return JSON.parse(key)[0]===fileId}catch{return false}});
 if(targets.length)await rasterStorage('readwrite',store=>{for(const key of targets)store.delete(key)});
 return targets.length;
}

function fileRasterKey(f,a){return JSON.stringify([f.id,a?.kind||'main-image',a?.key??null,a?.num??null,a?.blobId??null,a?.ratio??null])}
function takeFileRaster(key){const item=fileRasterCache.get(key);if(!item)return null;fileRasterCache.delete(key);fileRasterCache.set(key,item);return item.canvas}
function discardFileRaster(key){const item=fileRasterCache.get(key);if(!item)return;fileRasterCache.delete(key);fileRasterBytes-=item.bytes;item.canvas.width=item.canvas.height=1}
function rememberFileRaster(key,canvas){const bytes=canvas.width*canvas.height*4;if(bytes>fileRasterLimit){canvas.width=canvas.height=1;return}discardFileRaster(key);while(fileRasterBytes+bytes>fileRasterLimit&&fileRasterCache.size)discardFileRaster(fileRasterCache.keys().next().value);fileRasterCache.set(key,{canvas,bytes});fileRasterBytes+=bytes}
function clearFileRasters(fileId=null){let count=0;for(const key of [...fileRasterCache.keys()])if(fileId===null||JSON.parse(key)[0]===fileId){discardFileRaster(key);count++}return count}
function workspaceKey(){return JSON.stringify([state.active||'',state.sub||''])}
function fileWorkspaceReady(){return $('files').children.length>0&&fileWorkspaceKey===workspaceKey()&&['mainMedia','subMedia'].every(id=>{const h=$(id),needed=id==='mainMedia'?state.active:state.sub;return !needed||!!h?._fileReady?.()})}
function suspendFileWorkspace(){
 if(!fileWorkspaceReady()){releaseFileView();return}
 for(const id of ['mainMedia','subMedia']){const h=$(id);h?._saveFileView?.();h?._suspendFileView?.()}
 $('files').querySelectorAll('video,audio').forEach(m=>m.pause());
}
function showFileWorkspace(){
 if(fileWorkspaceReady()){for(const id of ['mainMedia','subMedia'])$(id)?._resumeFileView?.();$('files')._sideResize?.();return}
 renderFiles();
}
function releaseFileView(){fileWorkspaceKey='';for(const id of ['mainMedia','subMedia']){const host=$(id);host?._saveFileView?.();host?._disposeFileView?.()}++fileRender;$('files').querySelectorAll('video,audio').forEach(m=>{m.pause();m.removeAttribute('src');m.load()});mediaURLs.forEach(URL.revokeObjectURL);mediaURLs=[];$('files').replaceChildren()}
async function filePdf(){if(!filePdfModule)filePdfModule=import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs').then(p=>{p.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';return p}).catch(e=>{filePdfModule=null;throw e});return filePdfModule}
function bindEmbeddedDoubleTap(el,action){let last=null,down=null;el.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,id:e.pointerId};e.stopPropagation()});el.addEventListener('pointercancel',()=>{down=null;last=null});el.addEventListener('pointerup',e=>{e.stopPropagation();if(!down||down.id!==e.pointerId||Math.hypot(e.clientX-down.x,e.clientY-down.y)>12){down=null;last=null;return}down=null;let now=Date.now();if(last&&now-last.t<=400&&Math.hypot(e.clientX-last.x,e.clientY-last.y)<=25){last=null;e.preventDefault();action()}else last={t:now,x:e.clientX,y:e.clientY}})}
function openEmbeddedVideo(source){if(document.querySelector('.embedded-full-video'))return;source.pause();let dialog=document.createElement('dialog');dialog.className='embedded-full-video';let video=document.createElement('video');video.src=source.currentSrc||source.src;video.controls=true;video.playsInline=true;video.autoplay=false;let close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','全画面再生を閉じる');dialog.append(video,close);document.body.append(dialog);close.onclick=()=>dialog.close();dialog.onclose=()=>{video.pause();try{source.currentTime=video.currentTime}catch(e){}video.removeAttribute('src');video.load();dialog.remove()};dialog.showModal();video.play().catch(()=>{})}
function clipInkCircle(points,cx,cy,r){let out=[],run=[],changed=false;const add=p=>{let last=run[run.length-1];if(!last||Math.hypot(last[0]-p[0],last[1]-p[1])>1e-7)run.push(p)};const flush=()=>{if(run.length>1)out.push(run);run=[]};if(points.length===1)return Math.hypot(points[0][0]-cx,points[0][1]-cy)<=r?[]:[points];for(let i=1;i<points.length;i++){let a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],ax=a[0]-cx,ay=a[1]-cy,A=dx*dx+dy*dy,B=2*(ax*dx+ay*dy),C=ax*ax+ay*ay-r*r,disc=B*B-4*A*C,ts=[0,1];if(A>1e-12&&disc>0){let d=Math.sqrt(disc);for(let t of [(-B-d)/(2*A),(-B+d)/(2*A)])if(t>0&&t<1)ts.push(t)}ts.sort((a,b)=>a-b);for(let j=1;j<ts.length;j++){let lo=ts[j-1],hi=ts[j],m=(lo+hi)/2,inside=(ax+dx*m)**2+(ay+dy*m)**2<=r*r;if(inside){changed=true;flush()}else{add([a[0]+dx*lo,a[1]+dy*lo]);add([a[0]+dx*hi,a[1]+dy*hi])}}}flush();return changed?out:[points]}
function restoreFileMarkDrag(g){if(!g?.movable)return;if(g.originalPoints)g.movable.points=g.originalPoints.map(p=>p.slice());else{g.movable.x=g.originalX;g.movable.y=g.originalY}}
function moveFileMark(g,dx,dy,W,H){let a=g.movable;if(g.originalPoints){let xs=g.originalPoints.map(p=>p[0]),ys=g.originalPoints.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);dx=Math.max(-minX,Math.min(W-maxX,dx));dy=Math.max(-minY,Math.min(H-maxY,dy));a.points=g.originalPoints.map(p=>[p[0]+dx,p[1]+dy])}else{a.x=Math.max(0,Math.min(W,g.originalX+dx));a.y=Math.max(0,Math.min(H,g.originalY+dy))}}
function fileAnnotationList(f,page){state.annotations??={};state.annotations[f.id]??={};state.annotations[f.id][page]??=[];return state.annotations[f.id][page]}
let fileClipboard=[];
const fileEditHistories=new Map();
function filePointInPolygon(p,poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){let a=poly[i],b=poly[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside}return inside}
function fileMarkBounds(a){if(a.kind==='ink'){let x=a.points.map(p=>p[0]),y=a.points.map(p=>p[1]);return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]}let fs=a.fontSize||18;return [a.x,a.kind==='text'?a.y-fs:a.y,a.x+(a.kind==='text'?Math.max(10,[...a.text].length*fs*0.85):(a.w||300)),a.kind==='text'?a.y+fs*5/18:a.y+(a.h||(a.w||300)*9/16)]}
function fileGroupBounds(items){let b=items.map(fileMarkBounds);return b.length?[Math.min(...b.map(x=>x[0])),Math.min(...b.map(x=>x[1])),Math.max(...b.map(x=>x[2])),Math.max(...b.map(x=>x[3]))]:null}
function fileScaleMark(a,x,y,k){let b=clone(a);if(b.kind==='ink'){b.points=b.points.map(p=>[x+(p[0]-x)*k,y+(p[1]-y)*k]);b.width=(a.width||3)*k}else{b.x=x+(a.x-x)*k;b.y=y+(a.y-y)*k;if(b.kind==='text')b.fontSize=(a.fontSize||18)*k;else{b.w=(a.w||300)*k;b.h=(a.h||(a.w||300)*9/16)*k}}return b}
function fileTranslateMark(a,dx,dy){let b=clone(a);if(b.kind==='ink')b.points=b.points.map(p=>[p[0]+dx,p[1]+dy]);else{b.x+=dx;b.y+=dy}return b}
const fileIcon=(paths)=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';const fileToolIcons={save:fileIcon('<path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/>'),export:fileIcon('<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>'),file:fileIcon('<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h6"/>'),pages:fileIcon('<rect x="4" y="4" width="6" height="7" rx="1"/><rect x="14" y="4" width="6" height="7" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'),text:fileIcon('<path d="M5 6V4h14v2M12 4v16M8 20h8"/>'),ink:fileIcon('<path d="m4 20 4-1 12-12-4-4L4 15zM13 6l4 4"/>'),erase:fileIcon('<path d="m4 13 9-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-8 8H9zM9 8l8 8M13 20h8"/>'),attach:fileIcon('<path d="m8 13 6-6a3 3 0 0 1 4 4l-9 9a5 5 0 0 1-7-7l10-10"/>'),select:fileIcon('<path stroke-dasharray="3 3" d="M4 12c-2-8 9-11 15-5s-2 15-9 13S2 14 4 12z"/>'),redo:fileIcon('<path d="m15 5 5 5-5 5M20 10H10a6 6 0 0 0-6 6"/>'),undo:fileIcon('<path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6"/>'),sub:fileIcon('<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="11" width="6" height="6" rx="1"/>'),library:fileIcon('<path d="M3 7h7l2 2h9v11H3zM3 7V4h7l2 2h9v3"/>'),add:fileIcon('<path d="M12 4v16M4 12h16"/>')};
async function cropFileImage(blob){let url=URL.createObjectURL(blob),im=new Image();try{await new Promise((ok,no)=>{im.onload=ok;im.onerror=()=>no(Error('画像を読み込めません'));im.src=url});return await new Promise((resolve,reject)=>{let d=document.createElement('dialog');d.className='file-crop-dialog';d.innerHTML='<div class="crop-head"><strong>画像を切り抜く</strong><button data-c="cancel" aria-label="キャンセル">×</button></div><p>枠内をドラッグして移動、四隅をドラッグして範囲を調整</p><div class="crop-stage"><img draggable="false" alt=""><div class="crop-box"><div data-corner="nw"></div><div data-corner="ne"></div><div data-corner="sw"></div><div data-corner="se"></div></div></div><div class="crop-actions"><button data-c="reset">リセット</button><button data-c="original">そのまま添付</button><button data-c="apply" class="primary">切り抜いて添付</button></div>';let stage=d.querySelector('.crop-stage'),image=stage.querySelector('img'),box=stage.querySelector('.crop-box'),crop={x:0,y:0,w:1,h:1},drag=null,result=null,finished=false;image.src=url;stage.style.aspectRatio=im.naturalWidth+'/'+im.naturalHeight;stage.style.width='min(100%, '+Math.round(48*im.naturalWidth/im.naturalHeight)+'dvh)';function paint(){box.style.left=crop.x*100+'%';box.style.top=crop.y*100+'%';box.style.width=crop.w*100+'%';box.style.height=crop.h*100+'%'}function point(e){let b=stage.getBoundingClientRect();return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height]}let clamp=(n,l,h)=>Math.max(l,Math.min(h,n));stage.onpointerdown=e=>{e.preventDefault();let p=point(e),corner=e.target.dataset.corner;if(corner||box.contains(e.target)){drag={p,corner,start:{...crop}}}else{let x=clamp(p[0],0,1),y=clamp(p[1],0,1);drag={p:[x,y],corner:'new',start:{x,y,w:0,h:0}}}stage.setPointerCapture(e.pointerId)};stage.onpointermove=e=>{if(!drag)return;e.preventDefault();let p=point(e),dx=p[0]-drag.p[0],dy=p[1]-drag.p[1],a=drag.start,minX=Math.max(2/im.naturalWidth,.01),minY=Math.max(2/im.naturalHeight,.01);if(drag.corner==='new'){let x=clamp(p[0],0,1),y=clamp(p[1],0,1);crop={x:Math.min(x,a.x),y:Math.min(y,a.y),w:Math.abs(x-a.x),h:Math.abs(y-a.y)}}else if(!drag.corner){crop={...a,x:clamp(a.x+dx,0,1-a.w),y:clamp(a.y+dy,0,1-a.h)}}else{let l=a.x,r=a.x+a.w,t=a.y,b=a.y+a.h;if(drag.corner.includes('w'))l=clamp(l+dx,0,r-minX);else r=clamp(r+dx,l+minX,1);if(drag.corner.includes('n'))t=clamp(t+dy,0,b-minY);else b=clamp(b+dy,t+minY,1);crop={x:l,y:t,w:r-l,h:b-t}}paint()};stage.onpointerup=stage.onpointercancel=()=>{if(drag&&(crop.w<.005||crop.h<.005))crop=drag.start.w?drag.start:{x:0,y:0,w:1,h:1};drag=null;paint()};d.querySelector('[data-c=reset]').onclick=()=>{crop={x:0,y:0,w:1,h:1};paint()};d.querySelector('[data-c=cancel]').onclick=()=>d.close();d.querySelector('[data-c=original]').onclick=()=>{result=blob;d.close()};d.querySelector('[data-c=apply]').onclick=async()=>{let btn=d.querySelector('[data-c=apply]');btn.disabled=true;try{let x=Math.floor(crop.x*im.naturalWidth),y=Math.floor(crop.y*im.naturalHeight),w=Math.max(1,Math.min(im.naturalWidth-x,Math.round(crop.w*im.naturalWidth))),h=Math.max(1,Math.min(im.naturalHeight-y,Math.round(crop.h*im.naturalHeight))),scale=Math.min(1,4096/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));c.getContext('2d').drawImage(im,x,y,w,h,0,0,c.width,c.height);let out=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!out)throw Error('切り抜き画像を作成できません');result=new File([out],(blob.name||'画像').replace(/\.[^.]+$/,'')+'_crop.png',{type:'image/png'});if(d.open)d.close()}catch(e){alert(e.message);btn.disabled=false}};d.onclose=()=>{if(finished)return;finished=true;d.remove();resolve(result)};document.body.append(d);d.showModal();paint()})}finally{URL.revokeObjectURL(url)}}
async function mountFileDocument(f,host,blob,seq){let pdf=null,docPage=f.page||1,zoom=1,mode='',color='#e43b32',weight=3,eraseSize=Math.max(6,Math.min(80,Number(localStorage.getItem('cine-assist-eraser-size'))||18)),renderVersion=0,points=new Map(),gesture=null,stroke=null,placement=null,baseW=1,baseH=1,panX=0,panY=0;host.innerHTML='<div class="file-doc-tools"><div class="file-nav-tools"><button data-f="pages" aria-label="ページ一覧">'+fileToolIcons.pages+'<span>ページ</span></button><div class="file-page-step"><button data-f="prev" aria-label="前のページ">‹</button><span data-f="page"></span><button data-f="next" aria-label="次のページ">›</button></div><button data-f="fit" aria-label="全体表示" title="タップで全体表示">100%</button></div><div class="file-edit-tools">'+[['text','文字'],['ink','ペン'],['erase','消しゴム'],['attach','添付'],['select','選択'],['undo','戻す'],['redo','進む']].map(([k,n])=>'<button data-f="'+k+'" aria-label="'+n+'">'+fileToolIcons[k]+'<span>'+n+'</span></button>').join('')+'</div></div><div class="file-ink-tools" hidden><label>色 <input type="color" value="#e43b32"></label><label>太さ <input type="range" min="1" max="12" value="3"></label></div><div class="file-erase-tools" hidden><span>消しゴム</span><input type="range" min="6" max="80" step="2" value="'+eraseSize+'" aria-label="消しゴムの直径"><output>'+eraseSize+' px</output><button data-f="eraseDone">完了</button></div><div class="file-doc-viewport"><div class="file-page-strip"></div><div class="file-doc-sheet"><canvas></canvas><svg class="file-doc-marks" xmlns="http://www.w3.org/2000/svg"></svg><div class="file-embedded-layer"></div></div><div class="file-erase-target" hidden></div><div class="file-context-menu" hidden></div></div><input type="file" data-f="pick" hidden><div class="file-doc-hint"></div>';let q=k=>host.querySelector('[data-f="'+k+'"]'),vp=host.querySelector('.file-doc-viewport'),sheet=host.querySelector('.file-doc-sheet'),canvas=sheet.querySelector('canvas'),marks=sheet.querySelector('svg'),hint=host.querySelector('.file-doc-hint'),inkTools=host.querySelector('.file-ink-tools');let active=()=>seq===fileRender&&host.isConnected;let embeds=sheet.querySelector('.file-embedded-layer'),embedNodes=new Map(),chosenEmbed='',selectedIds=new Set(),lasso=null,captureBounds=null,selectionPage=null,holdTimer=null,menu=vp.querySelector('.file-context-menu'),pageOrder=[],pageSizes=new Map(),pageSources=new Map(),pagePreviews=new Map(),previewJobs=new Map(),scrollY=0,pageLoading=false,strip=vp.querySelector('.file-page-strip'),manager=null,eraseTools=host.querySelector('.file-erase-tools'),eraseTarget=host.querySelector('.file-erase-target');
let fileViewportObserver=null,managerPreviewObserver=null,previewTail=Promise.resolve(),previewEpoch=0;
let scrollFrame=0,momentumFrame=0,scrollSettleTimer=0,textGuide=null,textGuideTimer=0,noteTextPending=false;
function noteTextPrompt(){
 if(!window.NoggyFlick?.open)return nativeTextPrompt('追加するテキスト','',true);
 return new Promise(resolve=>{
  const target=document.createElement('textarea');target.hidden=true;target.tabIndex=-1;target.lang='ja';target.readOnly=true;target.inputMode='none';target.dataset.noggyJapanese='1';target.dataset.noggyIdle='1';target.setAttribute('aria-label','追加するテキスト');
  let done=false;const finish=value=>{if(done)return;done=true;target.remove();resolve(value)};
  target.addEventListener('noggy-text-commit',()=>finish(target.value),{once:true});target.addEventListener('noggy-text-cancel',()=>finish(null),{once:true});
  document.body.append(target);
  try{if(window.NoggyFlick.open(target))return}catch(e){console.warn('Note keyboard',e)}
  target.remove();nativeTextPrompt('追加するテキスト','',true).then(finish,()=>finish(null))
 })
}
function stopFileMotion(){if(scrollFrame)cancelAnimationFrame(scrollFrame);if(momentumFrame)cancelAnimationFrame(momentumFrame);scrollFrame=momentumFrame=0;clearTimeout(scrollSettleTimer);scrollSettleTimer=0}
function queueFileLayout(){if(scrollFrame)return;scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;if(active()&&state.tab===4)layout()})}
function settleFileScroll(){clearTimeout(scrollSettleTimer);scrollSettleTimer=0;if(!active()||state.tab!==4)return;if(scrollFrame){cancelAnimationFrame(scrollFrame);scrollFrame=0}layout();if(pdf)updateActivePage();if(!pageLoading){storeView();save()}}
function scheduleFileSettle(){clearTimeout(scrollSettleTimer);scrollSettleTimer=setTimeout(settleFileScroll,120)}
function coastFileScroll(vx,vy){
 stopFileMotion();if(mode||!active()||Math.hypot(vx,vy)<.08){settleFileScroll();return}
 vx=Math.max(-2.8,Math.min(2.8,vx));vy=Math.max(-2.8,Math.min(2.8,vy));
 let last=performance.now(),start=last;
 function step(now){momentumFrame=0;if(!active()||state.tab!==4||mode||points.size)return;const dt=Math.min(32,Math.max(1,now-last));last=now;const decay=Math.exp(-dt/175);vx*=decay;vy*=decay;panX+=vx*dt;if(pdf)scrollY-=vy*dt;else panY+=vy*dt;layout();if(Math.hypot(vx,vy)>.035&&now-start<900)momentumFrame=requestAnimationFrame(step);else settleFileScroll()}
 momentumFrame=requestAnimationFrame(step)
}
function clearTextGuide(){clearTimeout(textGuideTimer);textGuideTimer=0;textGuide=null;marks.querySelector('[data-file-text-guide]')?.remove()}
function paintTextGuide(){
 marks.querySelector('[data-file-text-guide]')?.remove();if(!textGuide||textGuide.page!==docPage)return;
 let {x,y,id}=textGuide,bb=null;if(id){const node=[...marks.querySelectorAll('[data-mark]')].find(el=>el.dataset.mark===id);try{bb=node?.getBBox()}catch{}}
 // The actual text is translated inside its SVG group; use its own text bounds.
 let width=bb?Math.max(20,bb.width):110,height=bb?Math.max(20,bb.height):30,left=bb?x+bb.x-5:x-5,top=bb?y+bb.y-5:y-23;
 let guide=document.createElementNS('http://www.w3.org/2000/svg','g');guide.setAttribute('data-file-text-guide','');guide.setAttribute('pointer-events','none');guide.setAttribute('aria-hidden','true');
 guide.innerHTML='<rect x="'+left+'" y="'+top+'" width="'+(width+10)+'" height="'+(height+10)+'" rx="3" fill="#37898b" fill-opacity=".10" stroke="#37898b" stroke-width="1.8" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/><circle cx="'+x+'" cy="'+y+'" r="3.5" fill="#37898b" stroke="white" stroke-width="1.2"/>'+(id?'':'<text x="'+(left+5)+'" y="'+(top-5)+'" fill="#286f70" stroke="white" stroke-width="2" paint-order="stroke" font-size="13" font-weight="650">テキスト配置位置</text>');
 marks.append(guide)
}
function setTextGuide(x,y,id=null){clearTextGuide();textGuide={x,y,id,page:docPage};paintTextGuide();if(id)textGuideTimer=setTimeout(clearTextGuide,3500)}

function observeFileOrientation(){
  if(typeof ResizeObserver==='undefined')return;
  let lastWidth=vp.clientWidth,lastLandscape=document.documentElement.getAttribute('data-noggy-landscape')==='1';
  fileViewportObserver=new ResizeObserver(()=>{
    const width=vp.clientWidth,landscape=document.documentElement.getAttribute('data-noggy-landscape')==='1';
    if(!active()||state.tab!==4||!width||pageLoading||!baseW||!baseH)return;if(width===baseW){lastWidth=width;lastLandscape=landscape;return}
    if(!landscape&&!lastLandscape){lastWidth=width;return}
    if(width===lastWidth&&landscape===lastLandscape)return;
    const previousWidth=Math.max(1,lastWidth),ratio=width/previousWidth;
    lastWidth=width;lastLandscape=landscape;
    // Maintain the current page and relative viewing offset after rotation.
    if(pdf&&pageOrder.length){let previousOffset=0;for(const a of pageOrder){if(a.key===docPage)break;previousOffset+=previousWidth*(pageSizes.get(a.key)||Math.SQRT2)*zoom+PAGE_GAP}scrollY=pageOffset(docPage)+(scrollY-previousOffset)*ratio}
    else panY*=ratio;
    panX*=ratio;const aspect=baseH/baseW;baseW=width;baseH=width*aspect;
    marks.setAttribute('viewBox','0 0 1000 '+1000*aspect);layout();drawMarks();
  });fileViewportObserver.observe(vp);
}
host._trimFilePreviewCache=()=>{const count=pagePreviews.size;previewEpoch++;pagePreviews.clear();return count};
host._disposeFileView=()=>{stopFileMotion();clearTextGuide();managerPreviewObserver?.disconnect();managerPreviewObserver=null;previewEpoch++;fileViewportObserver?.disconnect();fileViewportObserver=null;++renderVersion;cancelHold();shapeStop(stroke);if(manager?.open)manager.close();for(const t of renderTasks){try{t.cancel()}catch(e){}}for(const d of new Set([pdf,...pageSources.values()])){if(d)Promise.resolve(d.destroy()).catch(()=>{})}pageSources.clear();pagePreviews.clear();previewJobs.clear();canvas.width=canvas.height=1};
function history(page=docPage){let key=f.id+':'+page;if(!fileEditHistories.has(key))fileEditHistories.set(key,{undo:[],redo:[]});return fileEditHistories.get(key)}
function refreshHistory(){let h=history();q('undo').disabled=!h.undo.length;q('redo').disabled=!h.redo.length}
function recordEdit(before,page=docPage){let arr=fileAnnotationList(f,page);if(JSON.stringify(before)===JSON.stringify(arr))return;let h=history(page);h.undo.push(before);if(h.undo.length>60)h.undo.shift();h.redo=[];refreshHistory();save()}
function replaceAnnotations(items){let arr=fileAnnotationList(f,docPage);arr.splice(0,arr.length,...clone(items));for(let node of embedNodes.values()){node.querySelector('video,audio')?.pause();node.remove()}embedNodes.clear()}
function historyStep(redo){let h=history(),from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;to.push(clone(fileAnnotationList(f,docPage)));replaceAnnotations(from.pop());selectedIds.clear();lasso=null;hideMenu();save();drawMarks();refreshHistory()}
function selectedMarks(){return fileAnnotationList(f,docPage).filter(a=>selectedIds.has(a.id))}
function clearSelection(){selectedIds.clear();lasso=null;captureBounds=null;hideMenu();vp.classList.toggle('lasso-mode',mode==='select')}
function cancelHold(){if(holdTimer!==null){clearTimeout(holdTimer);holdTimer=null}}
function hideMenu(){menu.hidden=true}
function copySelection(cut=false){let items=selectedMarks();if(!items.length)return;fileClipboard=clone(items);if(cut){let arr=fileAnnotationList(f,docPage),before=clone(arr);for(let j=arr.length-1;j>=0;j--)if(selectedIds.has(arr[j].id))arr.splice(j,1);clearSelection();recordEdit(before)}hideMenu();drawMarks();hint.textContent=cut?'選択範囲を切り取りました':'選択範囲をコピーしました'}
function pasteSelection(x,y){if(!fileClipboard.length)return;let arr=fileAnnotationList(f,docPage),before=clone(arr),b=fileGroupBounds(fileClipboard),H=1000*baseH/baseW,dx=Math.max(-b[0],Math.min(1000-b[2],x-b[0])),dy=Math.max(-b[1],Math.min(H-b[3],y-b[1]));clearSelection();for(let a of fileClipboard){let n=fileTranslateMark(a,dx,dy);n.id=uid();arr.push(n);selectedIds.add(n.id)}selectionPage=docPage;mode='';for(let k of ['text','ink','erase','attach','select'])q(k).classList.remove('primary');inkTools.hidden=true;eraseTools.hidden=true;recordEdit(before);drawMarks();vp.classList.add('lasso-mode');hint.textContent='枠内をドラッグで移動・右下の丸で拡大縮小'}
function showMenu(clientX,clientY){cancelHold();if(!active()||pageLoading)return;let rect=vp.getBoundingClientRect(),xy=coords(clientX,clientY);if(xy[0]<0||xy[0]>1000||xy[1]<0||xy[1]>1000*baseH/baseW)return;let items=selectedMarks();menu.innerHTML='';for(let [label,enabled,action] of [['カット',items.length,()=>copySelection(true)],['コピー',items.length,()=>copySelection()],['ペースト',fileClipboard.length,()=>pasteSelection(xy[0],xy[1])],['スクショ',captureBounds||items.length,()=>captureSelection()]]){let b=document.createElement('button');b.textContent=label;b.disabled=!enabled;b.onclick=action;menu.append(b)}menu.hidden=false;menu.style.left=Math.max(3,Math.min(rect.width-menu.offsetWidth-3,clientX-rect.left-menu.offsetWidth/2))+'px';menu.style.top=Math.max(3,Math.min(rect.height-menu.offsetHeight-3,clientY-rect.top-menu.offsetHeight-12))+'px'}
function selectLasso(poly){selectedIds.clear();captureBounds=null;if(poly.length<3)return;let H=1000*baseH/baseW,xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),b=[Math.max(0,Math.min(...xs)),Math.max(0,Math.min(...ys)),Math.min(1000,Math.max(...xs)),Math.min(H,Math.max(...ys))];if(b[2]-b[0]>=2&&b[3]-b[1]>=2)captureBounds=b;for(let a of fileAnnotationList(f,docPage)){let b=fileMarkBounds(a),samples=[[b[0],b[1]],[b[2],b[1]],[b[0],b[3]],[b[2],b[3]],[(b[0]+b[2])/2,(b[1]+b[3])/2]];if(a.kind==='ink')samples=a.points.concat(a.points.slice(1).map((p,i)=>[(p[0]+a.points[i][0])/2,(p[1]+a.points[i][1])/2]));if(samples.some(p=>filePointInPolygon(p,poly))||poly.some(p=>p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]&&a.kind!=='ink'))selectedIds.add(a.id)}selectionPage=docPage}
function deleteFileSelection(){let arr=fileAnnotationList(f,docPage),before=clone(arr);const resumeInk=!mode&&selectedMarks().length===1&&selectedMarks()[0].smartShape;for(let i=arr.length-1;i>=0;i--)if(selectedIds.has(arr[i].id))arr.splice(i,1);if(resumeInk)chooseMode('ink');else clearSelection();recordEdit(before);drawMarks()}
function selectionSVG(){let items=selectedMarks(),b=fileGroupBounds(items),out='';if(b&&items.length===1&&items[0].smartShape)return shapeFrame(b,12*1000/Math.max(1,sheet.getBoundingClientRect().width),[1000,1000*baseH/baseW]);if(captureBounds){let a=captureBounds;out+='<rect x="'+a[0]+'" y="'+a[1]+'" width="'+(a[2]-a[0])+'" height="'+(a[3]-a[1])+'" fill="none" stroke="#37898b" stroke-width="1.5" stroke-dasharray="3 4" pointer-events="none"/>'}if(b){let pad=5;out+='<rect data-selection="1" x="'+(b[0]-pad)+'" y="'+(b[1]-pad)+'" width="'+Math.max(10,b[2]-b[0]+2*pad)+'" height="'+Math.max(10,b[3]-b[1]+2*pad)+'" fill="#37898b" fill-opacity=".06" stroke="#37898b" stroke-width="2" stroke-dasharray="5 4"/>';let rr=12*1000/Math.max(1,sheet.getBoundingClientRect().width),xx=Math.max(rr,Math.min(1000-rr,b[2]+pad)),yy=Math.max(rr,b[1]-pad);out+='<g data-group-delete="1"><circle cx="'+xx+'" cy="'+yy+'" r="'+rr+'" fill="#b94d4d" stroke="white" stroke-width="2"/><path d="M'+(xx-rr*.35)+' '+(yy-rr*.35)+'l'+rr*.7+' '+rr*.7+'m0 -'+rr*.7+'l-'+rr*.7+' '+rr*.7+'" stroke="white" stroke-width="2" pointer-events="none"/></g>';out+='<circle data-group-resize="1" cx="'+(b[2]+pad)+'" cy="'+(b[3]+pad)+'" r="'+rr+'" fill="#37898b" stroke="white" stroke-width="2"/><path d="M'+(b[2]+pad-rr*.4)+' '+(b[3]+pad-rr*.4)+'l'+rr*.8+' '+rr*.8+'" stroke="white" stroke-width="2" pointer-events="none"/>'}if(lasso?.length)out+='<polyline points="'+lasso.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#37898b" stroke-width="2" stroke-dasharray="5 3" pointer-events="none"/>';return out}
function beginGroup(g){g.captureBounds=captureBounds?.slice();let items=selectedMarks();g.group=clone(items);g.before=clone(fileAnnotationList(f,docPage));g.bounds=fileGroupBounds(items)}
function moveGroup(g,dx,dy){let b=g.bounds,H=1000*baseH/baseW;dx=Math.max(-b[0],Math.min(1000-b[2],dx));dy=Math.max(-b[1],Math.min(H-b[3],dy));let arr=fileAnnotationList(f,docPage);for(let old of g.group){let a=arr.find(a=>a.id===old.id);if(a)Object.assign(a,fileTranslateMark(old,dx,dy))}if(g.captureBounds)captureBounds=g.captureBounds.map((v,i)=>v+(i%2?dy:dx));drawMarks()}
function resizeGroup(g,xy){let b=g.bounds,w=Math.max(1,b[2]-b[0]),h=Math.max(1,b[3]-b[1]),H=1000*baseH/baseW,dx=xy[0]-g.xy[0],dy=xy[1]-g.xy[1],k=1+(dx*w+dy*h)/(w*w+h*h);k=Math.max(.05,Math.min(8,(1000-b[0])/w,(H-b[1])/h,k));let arr=fileAnnotationList(f,docPage);for(let old of g.group){let a=arr.find(a=>a.id===old.id);if(a)Object.assign(a,fileScaleMark(old,b[0],b[1],k))}if(g.captureBounds)captureBounds=g.captureBounds.map((v,i)=>b[i%2]+(v-b[i%2])*k);drawMarks()}
function rotateSmartGroup(g,xy){let b=g.bounds,c=[(b[0]+b[2])/2,(b[1]+b[3])/2],a=Math.atan2(xy[1]-c[1],xy[0]-c[0])-Math.atan2(g.xy[1]-c[1],g.xy[0]-c[0]),arr=fileAnnotationList(f,docPage);for(let o of g.group){let v=arr.find(x=>x.id===o.id);if(v&&o.kind==='ink')v.points=o.points.map(p=>shapeRotate(p,c,a))}drawMarks()}
function cancelGroup(g){if(!g?.group)return;captureBounds=g.captureBounds||null;let arr=fileAnnotationList(f,docPage);for(let old of g.group){let a=arr.find(a=>a.id===old.id);if(a){for(let k of Object.keys(a))if(!(k in old))delete a[k];Object.assign(a,clone(old))}}}
function storeView(){if(pageLoading||!active()||!vp.clientWidth)return;f.page=docPage;f.resumeView={page:docPage,zoom,panX:panX/Math.max(1,vp.clientWidth),panY:panY/Math.max(1,vp.clientWidth),offset:pdf?(scrollY-pageOffset(docPage))/Math.max(1,vp.clientWidth):0}}
host._saveFileView=()=>{storeView();return save()};
let fileReady=false;
host._fileReady=()=>fileReady&&!pageLoading&&active();
host._suspendFileView=()=>{stopFileMotion();clearTextGuide();cancelHold();hideMenu();hideEraseTarget()};
host._resumeFileView=()=>{if(!active()||!fileReady||!vp.clientWidth)return;const width=vp.clientWidth;if(width!==baseW){const aspect=baseH/baseW;baseW=width;baseH=width*aspect;restoreView();layout();drawMarks()}};

host._checkpointFile=()=>{storeView();f.checkpointAt=new Date().toISOString();if(save()){hint.textContent='途中保存済み';return true}return false};
host._exportFile=exportEditedPDF;
function restoreView(){let v=f.resumeView;if(!v||v.page!==docPage)return;zoom=Math.max(1,Math.min(5,Number(v.zoom)||1));panX=(Number(v.panX)||0)*vp.clientWidth;panY=(Number(v.panY)||0)*vp.clientWidth;if(pdf)scrollY=pageOffset(docPage)+(Number(v.offset)||0)*vp.clientWidth;layout()}
async function exportEditedPDF(){if(pageLoading)throw Error('ページの読み込み中です');storeView();save();let entries=pdf?clone(pageOrder):[{key:docPage,kind:'currentImage'}],pages=[],annotations=clone(state.annotations?.[f.id]||{});for(let [index,a] of entries.entries()){hint.textContent='PDF書き出し '+(index+1)+'/'+entries.length;let c;if(a.kind==='currentImage'){c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;c.getContext('2d').drawImage(canvas,0,0)}else c=await drawPageCanvas(a,2400,4000);await paintFilePage(c,annotations[a.key]||[]);let H=c.height/c.width*1000;let jpeg=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.96));if(!jpeg)throw Error('PDF画像の生成に失敗しました');let p=await getPageSource(a.kind==='currentImage'?null:a),v=p?.getViewport({scale:1}),pw=v?.width||Math.min(841.89,595.28*1000/H),ph=v?.height||pw*H/1000;pages.push({w:c.width,h:c.height,jpeg,pw,ph});c.width=c.height=1}let result=assembleDataPDF(pages,595.28,841.89,0,true);const outcome=await shareGeneratedFile(result,projectExportName('ノート')+'.pdf');hint.textContent=outcome==='cancelled'?'PDF保存をキャンセルしました':'PDFの共有・保存先を確認してください'}
async function paintFilePage(c,items){let ctx=c.getContext('2d'),ratio=c.width/1000,H=c.height/ratio;ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.globalCompositeOperation='source-over';ctx.save();ctx.scale(ratio,ratio);for(let mark of items){if(mark.kind==='ink'){ctx.beginPath();for(let [j,p] of mark.points.entries())j?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]);ctx.strokeStyle=mark.color||'#e43b32';ctx.lineWidth=mark.width||3;ctx.lineCap=ctx.lineJoin='round';ctx.stroke()}else if(mark.kind==='text'){let fs=mark.fontSize||18,layer=document.createElement('canvas');layer.width=c.width;layer.height=c.height;let g=layer.getContext('2d');g.scale(ratio,ratio);g.font=fs+'px sans-serif';g.lineWidth=2;g.strokeStyle='white';g.fillStyle=mark.color||'#e43b32';g.strokeText(mark.text,mark.x,mark.y);g.fillText(mark.text,mark.x,mark.y);g.globalCompositeOperation='destination-out';for(let p of mark.eraseCuts||[]){g.beginPath();g.arc(mark.x+p[0]*fs,mark.y+p[1]*fs,p[2]*fs,0,Math.PI*2);g.fill()}ctx.drawImage(layer,0,0,1000,H);layer.width=layer.height=1}else if(mark.kind==='attach'){await paintFileAttachment(ctx,mark)}}ctx.restore();}
async function captureSelection(){let bounds=captureBounds?.slice()||fileGroupBounds(selectedMarks());if(!bounds||pageLoading)return;let page=docPage,items=clone(fileAnnotationList(f,page)),H=1000*baseH/baseW,bb=[Math.max(0,bounds[0]),Math.max(0,bounds[1]),Math.min(1000,bounds[2]),Math.min(H,bounds[3])];if(bb[2]<=bb[0]||bb[3]<=bb[1])return;hideMenu();hint.textContent='スクショ作成中…';try{let c;if(pdf)c=await drawPageCanvas(entry(page),2400,4000);else{c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;c.getContext('2d').drawImage(canvas,0,0)}await paintFilePage(c,items);let sx=Math.floor(bb[0]*c.width/1000),sy=Math.floor(bb[1]*c.height/H),ex=Math.ceil(bb[2]*c.width/1000),ey=Math.ceil(bb[3]*c.height/H),out=document.createElement('canvas');out.width=Math.max(1,ex-sx);out.height=Math.max(1,ey-sy);out.getContext('2d').drawImage(c,sx,sy,out.width,out.height,0,0,out.width,out.height);let png=await new Promise(ok=>out.toBlob(ok,'image/png'));if(!png)throw Error('画像生成に失敗しました');let id=uid(),name=projectExportName('ノート')+'.png';await mediaOp('readwrite',st=>st.put(png,id));fileClipboard=[{id:uid(),kind:'attach',x:bb[0],y:bb[1],w:bb[2]-bb[0],h:bb[3]-bb[1],name,type:'image/png',blobId:id}];await shareGeneratedFile(png,name);hint.textContent='スクショをコピーしました。長押しで貼り付けできます。';c.width=c.height=out.width=out.height=1}catch(e){alert('スクショ作成に失敗しました：'+(e.message||''));hint.textContent='スクショ作成失敗'}}
async function paintFileAttachment(ctx,a){let b=await mediaOp('readonly',st=>st.get(a.blobId));if(!b)throw Error('添付ファイルが見つかりません: '+a.name);let type=b.type||a.type||'',w=a.w||300,h=a.h||w*9/16,x=a.x,y=a.y;let u;try{if(type.startsWith('image/')||/\.(png|jpe?g|gif|webp)$/i.test(a.name)){u=URL.createObjectURL(b);let im=await new Promise((ok,no)=>{let i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=u});ctx.drawImage(im,x,y,w,h);return}if(type==='application/pdf'||/\.pdf$/i.test(a.name)){let p=await filePdf(),d=await p.getDocument(pdfOptions(new Uint8Array(await b.arrayBuffer()))).promise;try{let page=await d.getPage(1),v=page.getViewport({scale:1}),view=page.getViewport({scale:Math.min(2,1000/v.width)}),c=document.createElement('canvas');c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);await page.render({canvasContext:c.getContext('2d'),viewport:view}).promise;ctx.drawImage(c,x,y,w,h);c.width=c.height=1;return}finally{await d.destroy()}}if(type.startsWith('video/')||/\.(mp4|mov|webm)$/i.test(a.name)){u=URL.createObjectURL(b);let v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';try{await new Promise((ok,no)=>{let timer=setTimeout(()=>no(Error('動画プレビュー取得不可')),5000);v.onloadeddata=()=>{clearTimeout(timer);ok()};v.onerror=()=>{clearTimeout(timer);no(Error('動画プレビュー取得不可'))};v.src=u});ctx.drawImage(v,x,y,w,h);ctx.fillStyle='#0008';ctx.beginPath();ctx.arc(x+w/2,y+h/2,Math.min(w,h)*.12,0,Math.PI*2);ctx.fill();ctx.fillStyle='white';ctx.font=Math.max(8,Math.min(w,h)*.14)+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('▶',x+w/2,y+h/2);ctx.textAlign='start';ctx.textBaseline='alphabetic';return}catch(e){}finally{v.removeAttribute('src');v.load()}}}catch(e){if(type.startsWith('image/')||type==='application/pdf')throw e}finally{if(u)URL.revokeObjectURL(u)}ctx.fillStyle='#e4f1f1';ctx.fillRect(x,y,w,h);ctx.fillStyle='#17343e';ctx.font=Math.max(8,Math.min(14,h*.3))+'px sans-serif';ctx.fillText((type.startsWith('audio/')?'♪ ':'添付：')+a.name,x+5,y+h/2,w-10)}
function showEraseTarget(x,y){let b=vp.getBoundingClientRect();eraseTarget.style.width=eraseTarget.style.height=eraseSize+'px';eraseTarget.style.left=x-b.left+'px';eraseTarget.style.top=y-b.top+'px';eraseTarget.hidden=false}function hideEraseTarget(){eraseTarget.hidden=true}
function layout(){if(pdf&&pageOrder.length){layoutContinuous();return}let w=baseW*zoom,h=baseH*zoom;panX=Math.max(Math.min(0,vp.clientWidth-w),Math.min(Math.max(0,(vp.clientWidth-w)/2),panX));panY=Math.max(Math.min(0,vp.clientHeight-h),Math.min(0,panY));sheet.style.width=w+'px';sheet.style.height=h+'px';sheet.style.transform='translate('+panX+'px,'+panY+'px)';q('fit').textContent=Math.round(zoom*100)+'%'}
function fit(){zoom=1;panX=0;panY=0;if(pdf&&pageOrder.length)scrollY=pageOffset(docPage);layout()}
const PAGE_GAP=12;
function pdfOptions(data){return {data,isEvalSupported:false,cMapUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',cMapPacked:true,standardFontDataUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/standard_fonts/',useSystemFonts:true,disableFontFace:false}}
function entry(key){return pageOrder.find(a=>a.key===key)}
function pageHeight(key){return Math.max(1,vp.clientWidth)*(pageSizes.get(key)||Math.SQRT2)*zoom}
function pageOffset(key){let y=0;for(let a of pageOrder){if(a.key===key)return y;y+=pageHeight(a.key)+PAGE_GAP}return y}
function totalHeight(){return Math.max(0,pageOrder.reduce((n,a)=>n+pageHeight(a.key)+PAGE_GAP,0)-PAGE_GAP)}
function constrainScroll(){scrollY=Math.max(0,Math.min(Math.max(0,totalHeight()-vp.clientHeight),scrollY))}
async function getPageSource(a){if(!a||a.kind==='blank')return null;if(a.kind==='original')return pdf.getPage(a.num);if(a.kind==='image')return null;let d=pageSources.get(a.blobId);if(!d){let b=await mediaOp('readonly',st=>st.get(a.blobId));if(!b)throw Error('missing added PDF');let p=await filePdf();d=await p.getDocument(pdfOptions(new Uint8Array(await b.arrayBuffer()))).promise;if(!active()){await d.destroy();throw Error('view closed')}pageSources.set(a.blobId,d)}return d.getPage(a.num)}
const renderTasks=new Set();async function drawPageCanvas(a,maxWidth,maxHeight){if(!active())throw Error('view closed');let c=document.createElement('canvas');if(a.kind==='blank'){let h=pageSizes.get(a.key)||Math.SQRT2;c.width=maxWidth;c.height=Math.max(1,Math.round(maxWidth*h));let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);return c}if(a.kind==='image'){let b=await mediaOp('readonly',st=>st.get(a.blobId));let u=URL.createObjectURL(b);try{let im=await new Promise((ok,no)=>{let i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=u});let z=Math.min(1,maxWidth/im.naturalWidth,maxHeight/im.naturalHeight);c.width=Math.max(1,Math.round(im.naturalWidth*z));c.height=Math.max(1,Math.round(im.naturalHeight*z));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c}finally{URL.revokeObjectURL(u)}}let p=await getPageSource(a),v=p.getViewport({scale:1}),view=p.getViewport({scale:Math.min(3,maxWidth/v.width,maxHeight/v.height)});c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);if(!active())throw Error('view closed');const task=p.render({canvasContext:c.getContext('2d'),viewport:view});renderTasks.add(task);try{await task.promise;return c}finally{renderTasks.delete(task)}}
// Render thumbnails serially, not one canvas for every page at once.
function preview(a,needed=()=>true){
 if(pagePreviews.has(a.key))return Promise.resolve(pagePreviews.get(a.key));
 const existing=previewJobs.get(a.key);if(existing){existing.consumers.push(needed);return existing.promise}
 const epoch=previewEpoch,job={consumers:[needed],promise:null};
 job.promise=previewTail.catch(()=>{}).then(async()=>{
  if(!active()||!job.consumers.some(fn=>fn()))return null;
  const canvas=await drawPageCanvas(a,700,1000);
  try{if(!active()||!job.consumers.some(fn=>fn()))return null;const data=canvas.toDataURL('image/jpeg',.84);
   if(epoch===previewEpoch){pagePreviews.set(a.key,data);while(pagePreviews.size>8)pagePreviews.delete(pagePreviews.keys().next().value)}
   return data
  }finally{canvas.width=canvas.height=1}
 }).finally(()=>{if(previewJobs.get(a.key)===job)previewJobs.delete(a.key)});
 previewJobs.set(a.key,job);previewTail=job.promise.catch(()=>{});return job.promise
}
function layoutContinuous(){
 if(!pageOrder.length)return;const vw=Math.max(1,vp.clientWidth),vh=vp.clientHeight,w=vw*zoom;constrainScroll();
 panX=Math.max(Math.min(0,vw-w),Math.min(0,panX));panY=pageOffset(docPage)-scrollY;
 sheet.style.width=w+'px';sheet.style.height=pageHeight(docPage)+'px';sheet.style.transform='translate3d('+panX+'px,'+panY+'px,0)';
 const percent=Math.round(zoom*100)+'%';if(q('fit').textContent!==percent)q('fit').textContent=percent;
 const existing=new Map([...strip.children].map(el=>[el.dataset.key,el])),wanted=new Set();let offset=0;
 for(const a of pageOrder){const h=w*(pageSizes.get(a.key)||Math.SQRT2),y=offset-scrollY;offset+=h+PAGE_GAP;if(y+h< -vh*1.5)continue;if(y>vh*2.5)break;
  const key=String(a.key);wanted.add(key);let el=existing.get(key);if(!el){el=document.createElement('div');el.className='file-page-preview';el.dataset.key=key;const img=document.createElement('img');img.draggable=false;el.append(img);strip.append(el);const cached=pagePreviews.get(a.key);if(cached)img.src=cached;else preview(a,()=>el.isConnected).then(u=>{if(u&&el.isConnected)img.src=u}).catch(()=>{if(el.isConnected)el.textContent='ページを読み込めません'})}
  const sw=w+'px',sh=h+'px',visibility=a.key===docPage&&!pageLoading?'hidden':'visible';if(el.style.width!==sw)el.style.width=sw;if(el.style.height!==sh)el.style.height=sh;if(el.style.visibility!==visibility)el.style.visibility=visibility;el.style.left='0';el.style.top='0';el.style.transform='translate3d('+panX+'px,'+y+'px,0)';
 }
 for(const [key,el] of existing)if(!wanted.has(key))el.remove()
}
function updateActivePage(){if(!pdf||!pageOrder.length)return;let target=scrollY+Math.min(vp.clientHeight*.35,pageHeight(docPage)*.45),a=pageOrder.find(a=>pageOffset(a.key)+pageHeight(a.key)+PAGE_GAP>target)||pageOrder[pageOrder.length-1];if(a.key!==docPage){docPage=a.key;showPage(true).catch(()=>{hint.textContent='ページを読み込めません'})}}
function moveScroll(y){scrollY=y;queueFileLayout()}
async function initPages(){if(!f.pageOrder||!Array.isArray(f.pageOrder))f.pageOrder=Array.from({length:pdf.numPages},(_,i)=>({key:i+1,kind:'original',num:i+1}));pageOrder=f.pageOrder;if(!pageOrder.length)pageOrder.push({key:uid(),kind:'blank',ratio:Math.SQRT2});for(let a of pageOrder){if(!active())return;if(a.ratio){pageSizes.set(a.key,a.ratio);continue}try{let p=await getPageSource(a),v=p?.getViewport({scale:1});a.ratio=v?v.height/v.width:Math.SQRT2;pageSizes.set(a.key,a.ratio)}catch(e){pageSizes.set(a.key,Math.SQRT2)}}if(!entry(f.page))docPage=pageOrder[0].key;else docPage=f.page;scrollY=pageOffset(docPage);save()}
function refreshPageButtons(){let i=pageOrder.findIndex(a=>a.key===docPage);q('page').textContent=pdf?(i+1)+'/'+pageOrder.length:'1/1';q('prev').disabled=!pdf||i<=0;q('next').disabled=!pdf||i>=pageOrder.length-1;q('pages').disabled=!pdf}
function jumpPage(key){if(!entry(key))return;stopFileMotion();clearTextGuide();docPage=key;scrollY=pageOffset(key);showPage(true).catch(()=>{hint.textContent='ページを読み込めません'})}
function showManager(){if(!pdf)return;if(manager?.isConnected){manager.close();return}manager=document.createElement('dialog');manager.className='file-page-manager';manager.oncontextmenu=e=>{if(!e.target.closest('input,textarea'))e.preventDefault()};document.body.append(manager);manager.onclose=()=>{managerPreviewObserver?.disconnect();managerPreviewObserver=null;manager.remove();manager=null};function render(){managerPreviewObserver?.disconnect();managerPreviewObserver=null;manager.innerHTML='<div class="row"><strong class="grow">ページ一覧</strong><button data-pm="close">×</button></div><div class="row"><button data-pm="add">＋ PDF・画像</button><button data-pm="blank">＋ 白紙</button><input type="file" accept="application/pdf,image/*" multiple hidden></div><div class="page-manager-list"></div>';let list=manager.querySelector('.page-manager-list');const observed=new Map();if(typeof IntersectionObserver!=='undefined')managerPreviewObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){managerPreviewObserver?.unobserve(e.target);const load=observed.get(e.target);observed.delete(e.target);load?.()}},{root:list,rootMargin:'160px'});manager.querySelector('[data-pm=close]').onclick=()=>manager.close();function changed(){save();strip.innerHTML='';if(!entry(docPage))docPage=pageOrder[0].key;scrollY=pageOffset(docPage);showPage(true).catch(()=>{});render()}for(let [i,a] of pageOrder.entries()){let row=document.createElement('div');row.className='page-manager-row';row.dataset.key=a.key;row.innerHTML='<button class="page-reorder" aria-label="並び替え">⠿</button><button class="page-jump"><img alt=""><span>'+(i+1)+' ページ</span></button><button data-pm="up">↑</button><button data-pm="down">↓</button><button data-pm="delete">×</button>';list.append(row);const loadPreview=()=>preview(a,()=>row.isConnected).then(u=>{if(u&&row.isConnected)row.querySelector('img').src=u}).catch(()=>{});if(managerPreviewObserver){observed.set(row,loadPreview);managerPreviewObserver.observe(row)}else loadPreview();row.querySelector('.page-jump').onclick=()=>{manager.close();jumpPage(a.key)};function move(to){if(to<0||to>=pageOrder.length||to===i)return;pageOrder.splice(i,1);pageOrder.splice(to,0,a);changed()}row.querySelector('[data-pm=up]').disabled=i===0;row.querySelector('[data-pm=down]').disabled=i===pageOrder.length-1;row.querySelector('[data-pm=up]').onclick=()=>move(i-1);row.querySelector('[data-pm=down]').onclick=()=>move(i+1);row.querySelector('[data-pm=delete]').onclick=()=>{if(pageOrder.length===1){alert('最後のページは削除できません');return}if(confirm((i+1)+'ページを一覧から削除しますか？ 原本は変更されません。')){pageOrder.splice(i,1);changed()}};let handle=row.querySelector('.page-reorder'),drag=false;handle.onpointerdown=e=>{e.preventDefault();e.stopPropagation();window.getSelection()?.removeAllRanges();drag=true;handle.setPointerCapture(e.pointerId);row.classList.add('dragging')};handle.onpointermove=e=>{if(!drag)return;e.preventDefault();let target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.page-manager-row');for(let n of list.children)n.classList.toggle('drop-target',n===target)};handle.onpointerup=e=>{if(!drag)return;drag=false;let target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.page-manager-row');row.classList.remove('dragging');for(let n of list.children)n.classList.remove('drop-target');if(target)move([...list.children].indexOf(target))};handle.onpointercancel=()=>{drag=false;row.classList.remove('dragging');for(let n of list.children)n.classList.remove('drop-target')}}let picker=manager.querySelector('input');manager.querySelector('[data-pm=add]').onclick=()=>picker.click();manager.querySelector('[data-pm=blank]').onclick=()=>{let ratio=pageSizes.get(docPage)||Math.SQRT2,a={key:uid(),kind:'blank',ratio};pageSizes.set(a.key,ratio);pageOrder.splice(pageOrder.findIndex(x=>x.key===docPage)+1,0,a);changed()};picker.onchange=async()=>{let files=[...picker.files];picker.disabled=true;let at=pageOrder.findIndex(a=>a.key===docPage)+1;try{for(let b of files){let id=uid();if(b.type==='application/pdf'||/\.pdf$/i.test(b.name)){let p=await filePdf(),d=await p.getDocument(pdfOptions(new Uint8Array(await b.arrayBuffer()))).promise;await mediaOp('readwrite',st=>st.put(b,id));pageSources.set(id,d);for(let n=1;n<=d.numPages;n++){let p=await d.getPage(n),v=p.getViewport({scale:1}),a={key:uid(),kind:'pdf',blobId:id,num:n,ratio:v.height/v.width};pageSizes.set(a.key,a.ratio);pageOrder.splice(at++,0,a)}}else if(b.type.startsWith('image/')){let u=URL.createObjectURL(b);try{let im=await new Promise((ok,no)=>{let i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=u});await mediaOp('readwrite',st=>st.put(b,id));let a={key:uid(),kind:'image',blobId:id,ratio:im.naturalHeight/im.naturalWidth};pageSizes.set(a.key,a.ratio);pageOrder.splice(at++,0,a)}finally{URL.revokeObjectURL(u)}}}changed()}catch(e){save();alert('ページの追加に失敗しました');if(manager?.isConnected)render()}}}render();manager.showModal()}
function embedLayout(a,node){let H=1000*baseH/baseW,w=Math.max(1,Math.min(1000,a.w||300)),h=Math.max(1,Math.min(H,a.h||w*9/16));node.style.left=Math.max(0,Math.min(1000-w,a.x))/10+'%';node.style.top=Math.max(0,Math.min(H-h,a.y))/H*100+'%';node.style.width=w/10+'%';node.style.height=h/H*100+'%';node.classList.toggle('selected',chosenEmbed===a.id);node.classList.toggle('group-selected',selectedIds.has(a.id))}
function syncEmbeds(){let arr=fileAnnotationList(f,docPage).filter(a=>a.kind==='attach'),keys=new Set(arr.map(a=>a.id));for(let [id,node] of embedNodes)if(!keys.has(id)){node.querySelector('video,audio')?.pause();node.remove();embedNodes.delete(id)}for(let a of arr){let node=embedNodes.get(a.id);if(!node){node=document.createElement('div');node.className='file-embed';node.dataset.embed=a.id;node.innerHTML='<div class="embed-content"></div><div class="embed-actions"><button data-e="move" aria-label="移動">⠿</button><button data-e="open" aria-label="元ファイル">↗</button><button data-e="remove" aria-label="削除">×</button></div><button class="embed-resize" aria-label="サイズ変更">◢</button>';embeds.append(node);embedNodes.set(a.id,node);let content=node.querySelector('.embed-content');let select=()=>{chosenEmbed=a.id;for(let [id,n] of embedNodes)n.classList.toggle('selected',id===a.id)};node.addEventListener('pointerdown',e=>{if(mode==='select')return;e.stopPropagation();select()});node.querySelector('[data-e="open"]').onclick=()=>{mediaOp('readonly',st=>st.get(a.blobId)).then(b=>{if(b)download(b,a.name)})};node.querySelector('[data-e="remove"]').onclick=()=>{if(confirm('この添付ファイルを削除しますか？')){let list=fileAnnotationList(f,docPage);let j=list.findIndex(x=>x.id===a.id);let before=clone(list);if(j>=0)list.splice(j,1);recordEdit(before);drawMarks()}};for(let [handle,resize] of [[node.querySelector('[data-e="move"]'),false],[node.querySelector('.embed-resize'),true]]){let drag;handle.onpointerdown=e=>{e.stopPropagation();select();handle.setPointerCapture(e.pointerId);drag={xy:coords(e.clientX,e.clientY),x:a.x,y:a.y,w:a.w||300,h:a.h||(a.w||300)*9/16,before:clone(fileAnnotationList(f,docPage))}};handle.onpointermove=e=>{if(!drag)return;e.stopPropagation();let p=coords(e.clientX,e.clientY),dx=p[0]-drag.xy[0],dy=p[1]-drag.xy[1],H=1000*baseH/baseW;if(resize){let ratio=drag.h/drag.w,w=Math.max(40,Math.min(1000-a.x,(H-a.y)/ratio,drag.w+dx));a.w=w;a.h=w*ratio}else{a.x=Math.max(0,Math.min(1000-drag.w,drag.x+dx));a.y=Math.max(0,Math.min(H-drag.h,drag.y+dy))}embedLayout(a,node)};handle.onpointerup=handle.onpointercancel=e=>{if(drag){recordEdit(drag.before);drag=null}e.stopPropagation()}};(async()=>{try{let b=await mediaOp('readonly',st=>st.get(a.blobId));if(!b||!active()||!node.isConnected)return;let type=b.type||a.type||(/\.pdf$/i.test(a.name)?'application/pdf':/\.(mp4|mov|webm)$/i.test(a.name)?'video/mp4':/\.(png|jpg|jpeg|webp|gif)$/i.test(a.name)?'image/'+a.name.split('.').pop().replace('jpg','jpeg'):'');if(!type||type==='application/octet-stream'){if(/\.(mp3|m4a|aac|wav|flac|ogg|aif|aiff|opus)$/i.test(a.name))type='audio/'+(a.name.split('.').pop().toLowerCase())}if(type.startsWith('audio/')){let u=URL.createObjectURL(b);mediaURLs.push(u);let audio=document.createElement('audio');audio.src=u;audio.preload='metadata';audio.autoplay=false;let tile=document.createElement('div');tile.className='embed-audio-tile';tile.textContent='♪ '+a.name;content.append(audio,tile);audio.onplay=()=>{tile.classList.add('playing');tile.textContent='■ '+a.name};audio.onpause=audio.onended=()=>{tile.classList.remove('playing');tile.textContent='♪ '+a.name};natural(300,85);bindEmbeddedDoubleTap(tile,()=>{if(audio.paused)audio.play().catch(()=>alert('この音声を再生できません'));else{audio.pause();audio.currentTime=0}})}else if(type.startsWith('video/')||type.startsWith('image/')){let u=URL.createObjectURL(b);mediaURLs.push(u);let el=document.createElement(type.startsWith('video/')?'video':'img');el.src=u;el.draggable=false;if(el.tagName==='VIDEO'){el.controls=false;el.autoplay=false;el.playsInline=true;el.preload='metadata';el.onloadedmetadata=()=>{natural(el.videoWidth,el.videoHeight);if(el.paused&&el.currentTime===0&&el.duration>0)try{el.currentTime=Math.min(.05,el.duration/2)}catch(e){}};bindEmbeddedDoubleTap(el,()=>openEmbeddedVideo(el))}else el.onload=()=>natural(el.naturalWidth,el.naturalHeight);content.append(el)}else if(type==='application/pdf'){let p=await filePdf(),d=await p.getDocument({data:new Uint8Array(await b.arrayBuffer()),isEvalSupported:false,cMapUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',cMapPacked:true,standardFontDataUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/standard_fonts/',useSystemFonts:true}).promise;try{let page=await d.getPage(1),v=page.getViewport({scale:1}),view=page.getViewport({scale:Math.min(2,1000/v.width)}),c=document.createElement('canvas');c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);await page.render({canvasContext:c.getContext('2d'),viewport:view}).promise;if(node.isConnected){content.append(c);natural(v.width,v.height)}}finally{await d.destroy()}}else{let btn=document.createElement('button');btn.textContent=a.name;btn.onclick=()=>download(b,a.name);content.append(btn)}function natural(w,h){if(!w||!h||!node.isConnected)return;if(!a.w||!a.h){let H=1000*baseH/baseW;a.w=Math.min(300,1000,H*w/h);a.h=a.w*h/w;a.x=Math.max(0,Math.min(1000-a.w,a.x));a.y=Math.max(0,Math.min(H-a.h,a.y));save()}embedLayout(a,node)}}catch(e){content.textContent='プレビューできません';content.onclick=()=>node.querySelector('[data-e="open"]').click()}})()}embedLayout(a,node)}}

function fileTextSVG(a){let fs=a.fontSize||18,maskId='text-mask-'+esc(f.id)+'-'+esc(a.id)+'-'+(host.id||'main'),cuts=a.eraseCuts||[],mask=cuts.length?'<mask id="'+maskId+'" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="-1000" y="-1000" width="4000" height="4000"><rect x="-1000" y="-1000" width="4000" height="4000" fill="white"/>'+cuts.map(p=>'<circle cx="'+p[0]*fs+'" cy="'+p[1]*fs+'" r="'+p[2]*fs+'" fill="black"/>').join('')+'</mask>':'';return '<g data-mark="'+esc(a.id)+'" transform="translate('+a.x+' '+a.y+')">'+mask+'<text '+(cuts.length?'mask="url(#'+maskId+')" ':'')+'font-size="'+fs+'" fill="'+esc(a.color)+'" stroke="white" stroke-width="2" paint-order="stroke">'+esc(a.text)+'</text></g>'}
function drawMarks(){let arr=fileAnnotationList(f,docPage);marks.innerHTML=arr.filter(a=>a.kind!=='attach').map(a=>a.kind==='ink'?'<g data-mark="'+esc(a.id)+'"><polyline points="'+a.points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="transparent" stroke-width="'+Math.max(18,a.width)+'" pointer-events="stroke" stroke-linecap="round" stroke-linejoin="round"/><polyline points="'+a.points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+esc(a.color)+'" stroke-width="'+a.width+'" stroke-linecap="round" stroke-linejoin="round"/></g>':a.kind==='text'?fileTextSVG(a):'<g data-mark="'+esc(a.id)+'" transform="translate('+a.x+' '+a.y+')"><rect x="-3" y="-19" width="26" height="25" rx="4" fill="#37898b"/><text x="10" y="0" text-anchor="middle" fill="white" font-size="17">↗</text><text x="28" y="0" fill="#17343e" stroke="white" stroke-width="2" paint-order="stroke" font-size="13">'+esc(a.name)+'</text></g>').join('')+(stroke?'<polyline points="'+(stroke.fitted?.points||stroke.points).map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="'+weight+'" stroke-linecap="round" stroke-linejoin="round"/>':'')+selectionSVG();syncEmbeds();paintTextGuide()}
function coords(x,y){let r=sheet.getBoundingClientRect();return [(x-r.left)/r.width*1000,(y-r.top)/r.height*(1000*baseH/baseW)]}
function eraseAt(x,y){if(!gesture)return;let arr=fileAnnotationList(f,docPage),rect=sheet.getBoundingClientRect();if(!rect.width)return;showEraseTarget(x,y);let radius=eraseSize/2*1000/rect.width,prev=gesture.erasePoint||[x,y],distance=Math.hypot(x-prev[0],y-prev[1]),steps=Math.max(1,Math.ceil(distance/Math.max(1,eraseSize/4))),samples=Array.from({length:steps},(_,i)=>coords(prev[0]+(x-prev[0])*(i+1)/steps,prev[1]+(y-prev[1])*(i+1)/steps));gesture.erasePoint=[x,y];let changed=false,next=[];for(let a of arr){if(a.kind==='text'){let fs=a.fontSize||18,b=fileMarkBounds(a),el=Array.from(marks.querySelectorAll('[data-mark]')).find(n=>n.dataset.mark===a.id)?.querySelector('text');try{if(el){let box=el.getBBox();b=[a.x+box.x,a.y+box.y,a.x+box.x+box.width,a.y+box.y+box.height]}}catch(e){}let hit=samples.filter(p=>{let dx=Math.max(b[0]-p[0],0,p[0]-b[2]),dy=Math.max(b[1]-p[1],0,p[1]-b[3]);return dx*dx+dy*dy<=radius*radius});if(hit.length){let cuts=[...(a.eraseCuts||[])];for(let p of hit){let q=[(p[0]-a.x)/fs,(p[1]-a.y)/fs,radius/fs],last=cuts[cuts.length-1];if(!last||Math.hypot(q[0]-last[0],q[1]-last[1])>q[2]/8||Math.abs(q[2]-last[2])>.001)cuts.push(q)}if(cuts.length!==(a.eraseCuts||[]).length){next.push({...a,eraseCuts:cuts});changed=true;continue}}next.push(a);continue}if(a.kind!=='ink'){next.push(a);continue}let fragments=[a.points];for(let p of samples){let nextFragments=[];for(let points of fragments)nextFragments.push(...clipInkCircle(points,p[0],p[1],radius+(a.width||3)/2));fragments=nextFragments;if(!fragments.length)break}if(fragments.length===1&&fragments[0]===a.points){next.push(a);continue}changed=true;for(let i=0;i<fragments.length;i++)next.push({...a,id:i===0?a.id:uid(),points:fragments[i]})}if(!changed)return;if(!gesture.erased)gesture.erased=clone(arr);arr.splice(0,arr.length,...next);save();drawMarks()}
function chooseMode(v){const pending=!!(scrollFrame||momentumFrame||scrollSettleTimer);stopFileMotion();if(pending)settleFileScroll();clearTextGuide();clearSelection();mode=mode===v?'':v;vp.classList.toggle('lasso-mode',mode==='select');drawMarks();for(let k of ['text','ink','erase','attach','select'])q(k).classList.toggle('primary',mode===k);inkTools.hidden=mode!=='ink'&&mode!=='text';eraseTools.hidden=mode!=='erase';if(mode!=='erase')hideEraseTarget();hint.textContent=mode==='text'?'追加する位置をタップ':mode==='attach'?'添付する位置をタップ':mode==='ink'?'スクロール固定中。ペンを解除すると移動できます。終点で約1秒静止すると図形補正。':mode==='erase'?'スクロール固定中。なぞった部分の文字・線を消去します。':mode==='select'?'囲んで選択し、ドラッグで移動。長押しで編集メニューを表示。':'ドラッグ：注釈を移動／長押し：編集メニュー'}
async function showPage(keepScroll=false){if(selectionPage!==docPage)clearSelection();cancelHold();let v=++renderVersion;hint.textContent='読み込み中…';let width=Math.max(1,vp.clientWidth);if(pdf){let a=entry(docPage);if(!a)return;pageLoading=true;sheet.style.visibility='hidden';baseW=width;baseH=width*(pageSizes.get(docPage)||Math.SQRT2);layoutContinuous();const key=fileRasterKey(f,a),cached=takeFileRaster(key);const restored=cached?null:await restoreFileRaster(key);if(!active()||v!==renderVersion){if(restored)restored.width=restored.height=1;return}let tmp=cached||restored||await drawPageCanvas(a,2400,4000);if(!active()||v!==renderVersion){if(!cached)tmp.width=tmp.height=1;return}canvas.width=tmp.width;canvas.height=tmp.height;canvas.getContext('2d').drawImage(tmp,0,0);if(!cached){if(!restored)persistFileRaster(key,tmp);rememberFileRaster(key,tmp)}pageLoading=false;sheet.style.visibility='visible'}else{const key=fileRasterKey(f,null),cached=takeFileRaster(key),restored=cached?null:await restoreFileRaster(key);if(!active()||v!==renderVersion){if(restored)restored.width=restored.height=1;return}if(cached||restored){const tmp=cached||restored;canvas.width=tmp.width;canvas.height=tmp.height;canvas.getContext('2d').drawImage(tmp,0,0);baseW=width;baseH=width*tmp.height/tmp.width;if(restored)rememberFileRaster(key,restored)}else{let u=URL.createObjectURL(blob);try{let im=await new Promise((res,rej)=>{let i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=u});if(!active()||v!==renderVersion)return;let scale=Math.min(1,3000/Math.max(im.naturalWidth,im.naturalHeight));canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);baseW=width;baseH=width*im.naturalHeight/im.naturalWidth;persistFileRaster(key,canvas)}finally{URL.revokeObjectURL(u)}}}marks.setAttribute('viewBox','0 0 1000 '+1000*baseH/baseW);f.page=docPage;save();refreshPageButtons();if(keepScroll&&pdf)layoutContinuous();else fit();drawMarks();refreshHistory();hint.textContent=''}
function changePage(n){let i=pageOrder.findIndex(a=>a.key===docPage),a=pageOrder[i+n];if(a)jumpPage(a.key)}
q('prev').onclick=()=>changePage(-1);q('next').onclick=()=>changePage(1);q('pages').onclick=showManager;q('fit').onclick=()=>{stopFileMotion();fit();settleFileScroll()};q('eraseDone').onclick=()=>chooseMode('erase');eraseTools.querySelector('input').oninput=e=>{eraseSize=+e.target.value;eraseTools.querySelector('output').textContent=eraseSize+' px';try{localStorage.setItem('cine-assist-eraser-size',String(eraseSize))}catch(e){}if(!eraseTarget.hidden)eraseTarget.style.width=eraseTarget.style.height=eraseSize+'px'};for(let k of ['text','ink','erase','attach','select'])q(k).onclick=()=>chooseMode(k);inkTools.querySelector('input[type=color]').oninput=e=>color=e.target.value;inkTools.querySelector('input[type=range]').oninput=e=>weight=+e.target.value;q('undo').onclick=()=>historyStep(false);q('redo').onclick=()=>historyStep(true);refreshHistory();
q('pick').onchange=async e=>{let file=e.target.files[0],p=placement;placement=null;e.target.value='';if(!file||!p)return;try{if(file.type.startsWith('image/')||/\.(png|jpe?g|webp|gif|heic|heif|bmp)$/i.test(file.name)){file=await cropFileImage(file);if(!file||!active())return}let id=uid();await mediaOp('readwrite',store=>store.put(file,id));let before=clone(fileAnnotationList(f,p.page));state.annotations[f.id]??={};(state.annotations[f.id][p.page]??=[]).push({id:uid(),kind:'attach',x:p.x,y:p.y,name:file.name,type:file.type,blobId:id});recordEdit(before,p.page);drawMarks();chooseMode('attach')}catch(e){alert('添付ファイルの保存に失敗しました')}};
async function editMark(id){let arr=fileAnnotationList(f,docPage),a=arr.find(x=>x.id===id);if(!a)return;if(a.kind==='attach'){let action=prompt('添付：'+a.name+'\n1：開く　2：削除','1');if(action==='1'){let b=await mediaOp('readonly',st=>st.get(a.blobId));if(b)download(b,a.name);else alert('添付ファイルが見つかりません')}else if(action==='2'&&confirm('添付を削除しますか？')){arr.splice(arr.indexOf(a),1);save();drawMarks()}}else if(a.kind==='text'){const page=docPage;let value=await nativeTextPrompt('テキストを編集（空欄で削除）',a.text,true);if(value!==null&&active()&&docPage===page){let before=clone(arr);if(value.trim()){if(value!==a.text)delete a.eraseCuts;a.text=value}else arr.splice(arr.indexOf(a),1);recordEdit(before);drawMarks()}}else if(confirm('この書き込みを削除しますか？')){let before=clone(arr);arr.splice(arr.indexOf(a),1);recordEdit(before);drawMarks()}}
vp.dataset.noggyDrawing='1';vp.onpointerdown=e=>{if(window.NoggyTextInput?.drawingLocked())return;if(e.target.closest('[data-group-delete],[data-shape-handle="delete"]')){e.preventDefault();e.stopPropagation();deleteFileSelection();return}if(e.target.closest('.file-context-menu'))return;if(e.target.closest('.file-embed')&&mode!=='select')return;if(pageLoading&&mode)return;if(noteTextPending||(mode==='ink'||mode==='text'||mode==='erase')&&points.size)return;stopFileMotion();layout();hideMenu();if(chosenEmbed){chosenEmbed='';for(let n of embedNodes.values())n.classList.remove('selected')}if(e.pointerType==='mouse'&&e.button!==0)return;let r=vp.getBoundingClientRect(),p={x:e.clientX-r.left,y:e.clientY-r.top};points.set(e.pointerId,p);vp.setPointerCapture(e.pointerId);if(points.size===2){cancelHold();hideEraseTarget();cancelGroup(gesture);if(gesture?.erased)recordEdit(gesture.erased);lasso=null;restoreFileMarkDrag(gesture);shapeStop(stroke);stroke=null;let [a,b]=[...points.values()],cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;gesture={kind:'pinch',dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom,ax:(cx-panX)/zoom,ay:(cy-panY)/zoom,globalAnchor:pdf?(cy+scrollY)/zoom:0,oldZoom:zoom};drawMarks();return}if(points.size!==1)return;let xy=coords(e.clientX,e.clientY),mark=e.target.closest('[data-mark]')?.dataset.mark,inside=xy[0]>=0&&xy[0]<=1000&&xy[1]>=0&&xy[1]<=1000*baseH/baseW;let movable=!mode&&mark?fileAnnotationList(f,docPage).find(a=>a.id===mark&&['text','ink'].includes(a.kind)):null;gesture={kind:'one',x:p.x,y:p.y,px:panX,py:panY,scroll:scrollY,xy,mark,inside,moved:false,lastX:p.x,lastY:p.y,lastTime:performance.now(),vx:0,vy:0,movable,originalX:movable?.x,originalY:movable?.y,originalPoints:movable?.kind==='ink'?movable.points.map(p=>p.slice()):null,before:movable?clone(fileAnnotationList(f,docPage)):null};let box=fileGroupBounds(selectedMarks()),inCapture=captureBounds&&xy[0]>=captureBounds[0]&&xy[0]<=captureBounds[2]&&xy[1]>=captureBounds[1]&&xy[1]<=captureBounds[3],inGroup=box&&xy[0]>=box[0]-5&&xy[0]<=box[2]+5&&xy[1]>=box[1]-5&&xy[1]<=box[3]+5;if((mode==='select'||!mode)&&box&&e.target.closest('[data-shape-handle="rotate"]')){beginGroup(gesture);gesture.rotate=true}else if((mode==='select'||!mode)&&box&&e.target.closest('[data-group-resize],[data-shape-handle="resize"]')){beginGroup(gesture);gesture.resize=true}else if((mode==='select'||!mode)&&(inGroup||e.target.closest('[data-shape-handle="move"]'))){beginGroup(gesture)}else if(mode==='select'&&inside){gesture.pendingLasso=true}if((!mode||mode==='select')&&inside){let g=gesture,xx=e.clientX,yy=e.clientY;holdTimer=setTimeout(()=>{if(gesture!==g||g.moved||points.size!==1)return;if(!selectedIds.size&&g.mark)selectedIds.add(g.mark);selectionPage=docPage;lasso=null;g.long=true;drawMarks();showMenu(xx,yy)},500)}if(mode==='erase'&&inside){eraseAt(e.clientX,e.clientY)}else if(mode==='ink'&&inside){stroke={points:[xy]};drawMarks();let st=stroke;shapeArm(st,[e.clientX,e.clientY],12*1000/Math.max(1,sheet.getBoundingClientRect().width),drawMarks,()=>stroke===st&&active()&&state.tab===4&&points.size===1)}};
vp.onpointermove=e=>{if(window.NoggyTextInput?.drawingLocked()){if(points.size||stroke)vp.onpointercancel();return}if(!points.has(e.pointerId)){if(mode==='erase'&&e.pointerType==='mouse')showEraseTarget(e.clientX,e.clientY);return;}let r=vp.getBoundingClientRect(),p={x:e.clientX-r.left,y:e.clientY-r.top};points.set(e.pointerId,p);if(gesture?.kind==='pinch'&&points.size===2){let [a,b]=[...points.values()],cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;zoom=Math.max(1,Math.min(5,gesture.zoom*Math.hypot(a.x-b.x,a.y-b.y)/gesture.dist));panX=cx-gesture.ax*zoom;panY=cy-gesture.ay*zoom;if(pdf){let anchor=gesture.globalAnchor;scrollY=anchor*zoom-cy}queueFileLayout();return}if(gesture?.kind!=='one')return;let dx=p.x-gesture.x,dy=p.y-gesture.y;const now=performance.now(),dt=Math.max(1,now-gesture.lastTime);if(dt>0){gesture.vx=.65*gesture.vx+.35*(p.x-gesture.lastX)/dt;gesture.vy=.65*gesture.vy+.35*(p.y-gesture.lastY)/dt;gesture.lastTime=now;gesture.lastX=p.x;gesture.lastY=p.y}if(Math.hypot(dx,dy)>(mode==='text'?12:5)){gesture.moved=true;cancelHold()}if(gesture.long)return;if(gesture.group&&gesture.moved){let xy=coords(e.clientX,e.clientY);if(gesture.rotate)rotateSmartGroup(gesture,xy);else if(gesture.resize)resizeGroup(gesture,xy);else moveGroup(gesture,xy[0]-gesture.xy[0],xy[1]-gesture.xy[1]);return}if(mode==='select'&&gesture.pendingLasso&&gesture.moved){if(!lasso){clearSelection();lasso=[gesture.xy]}lasso.push(coords(e.clientX,e.clientY));drawMarks();return}if(mode==='erase'){eraseAt(e.clientX,e.clientY);return}if(stroke){if(stroke.fitted)return;let xy=coords(e.clientX,e.clientY);if(stroke.points.length<5000&&shapeDist(xy,stroke.points.at(-1))>.3)stroke.points.push(xy);if(!stroke.holdAt||shapeDist([e.clientX,e.clientY],stroke.holdAt)>4){let st=stroke;shapeArm(st,[e.clientX,e.clientY],12*1000/Math.max(1,sheet.getBoundingClientRect().width),drawMarks,()=>stroke===st&&active()&&state.tab===4&&points.size===1)}drawMarks()}else if(gesture.moved&&gesture.movable){let xy=coords(e.clientX,e.clientY);moveFileMark(gesture,xy[0]-gesture.xy[0],xy[1]-gesture.xy[1],1000,1000*baseH/baseW);drawMarks()}else if(gesture.moved&&!mode){panX=gesture.px+dx;panY=gesture.py+dy;if(pdf)moveScroll(gesture.scroll-dy);else queueFileLayout()}};
vp.onpointerup=async e=>{if(window.NoggyTextInput?.drawingLocked()){if(points.size||stroke)vp.onpointercancel();return}if(!points.has(e.pointerId))return;cancelHold();hideEraseTarget();if(!pageLoading){storeView();save()}points.delete(e.pointerId);if(points.size){gesture=null;shapeStop(stroke);stroke=null;return}let g=gesture;gesture=null;if(!g||g.kind!=='one'){settleFileScroll();return}if(g.long)return;if(g.group){if(g.moved)recordEdit(g.before);return}if(mode==='select'){if(lasso){selectLasso(lasso);lasso=null;drawMarks();if(selectedIds.size||captureBounds)showMenu(e.clientX,e.clientY)}else if(!g.moved){clearSelection();let a=fileAnnotationList(f,docPage).find(x=>x.id===g.mark);if(a?.smartShape){selectedIds.add(a.id);selectionPage=docPage;hint.textContent=a.smartShape+'：移動・回転・拡大縮小・削除'}drawMarks()}return}if(mode==='erase'){if(g.erased)recordEdit(g.erased);return}if(stroke){let fit=stroke.fitted,p=fit?.points||stroke.points;shapeStop(stroke);stroke=null;if(p.length===1)p.push([p[0][0]+.2,p[0][1]]);let before=clone(fileAnnotationList(f,docPage)),a={id:uid(),kind:'ink',points:p,color,width:weight,...(fit?{smartShape:fit.name}:{})};fileAnnotationList(f,docPage).push(a);if(fit){chooseMode('ink');selectedIds.add(a.id);selectionPage=docPage;vp.classList.add('lasso-mode');hint.textContent=fit.name+'：移動・回転・拡大縮小・削除'}recordEdit(before);drawMarks();return}if(g.moved&&g.movable){recordEdit(g.before);drawMarks();return}if(g.moved||!g.inside){if(g.moved&&!mode){const recent=performance.now()-g.lastTime<100;coastFileScroll(recent?g.vx:0,recent?g.vy:0)}return}let [x,y]=g.xy;if(mode==='text'){if(noteTextPending||Math.hypot(e.clientX-vp.getBoundingClientRect().left-g.x,e.clientY-vp.getBoundingClientRect().top-g.y)>12)return;e.preventDefault();const page=docPage;noteTextPending=true;setTextGuide(x,y);let text;try{text=await noteTextPrompt()}finally{noteTextPending=false;clearTextGuide()}if(!active()||page!==docPage)return;let id=null;if(text?.trim()){let before=clone(fileAnnotationList(f,docPage));id=uid();fileAnnotationList(f,docPage).push({id,kind:'text',x,y,text,color});recordEdit(before);drawMarks()}chooseMode('text');if(id)setTextGuide(x,y,id)}else if(mode==='attach'){placement={x,y,page:docPage};q('pick').click()}else if(g.mark){let a=fileAnnotationList(f,docPage).find(x=>x.id===g.mark);if(a?.smartShape&&!mode){clearSelection();selectedIds.add(a.id);selectionPage=docPage;vp.classList.add('lasso-mode');drawMarks();hint.textContent=a.smartShape+'：移動・回転・拡大縮小・削除'}else editMark(g.mark)}else{const resumeInk=!mode&&selectedMarks().some(a=>a.smartShape);if(resumeInk)chooseMode('ink');else{clearSelection();drawMarks()}}};
vp.onpointerleave=()=>hideEraseTarget();vp.oncontextmenu=e=>{e.preventDefault()};vp.onpointercancel=e=>{if(e?.pointerId!=null&&!points.has(e.pointerId))return;stopFileMotion();cancelHold();hideEraseTarget();cancelGroup(gesture);if(gesture?.erased)recordEdit(gesture.erased);lasso=null;restoreFileMarkDrag(gesture);points.clear();gesture=null;shapeStop(stroke);stroke=null;drawMarks()};vp.onwheel=e=>{e.preventDefault();if(mode==='ink'||mode==='text'||mode==='erase')return;if(momentumFrame){cancelAnimationFrame(momentumFrame);momentumFrame=0}if(e.ctrlKey||e.metaKey){let r=vp.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,ax=(x-panX)/zoom,ay=(y-panY)/zoom;zoom=Math.max(1,Math.min(5,zoom*Math.exp(-e.deltaY*.01)));panX=x-ax*zoom;panY=y-ay*zoom}else{panX-=e.deltaX;panY-=e.deltaY;if(pdf)scrollY+=e.deltaY}queueFileLayout();scheduleFileSettle()};try{if(f.type==='application/pdf'||/\.pdf$/i.test(f.name)){let p=await filePdf();pdf=await p.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,cMapUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',cMapPacked:true,standardFontDataUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/standard_fonts/',useSystemFonts:true,disableFontFace:false}).promise;if(!active()){pdf.destroy();return}await initPages()}if(!active())return;await showPage(!!pdf);if(!active())return;restoreView();fileReady=true;observeFileOrientation()}catch(e){if(active()){hint.textContent='資料の描画に失敗しました。PDFの初回表示には通信が必要です。';let b=document.createElement('button');b.textContent='元の資料を開く';b.onclick=()=>download(blob,f.name);hint.append(b)}}}
async function renderFiles(){releaseFileView();if(state.tab!==4)return;fileWorkspaceKey=workspaceKey();let seq=++fileRender;let m=state.files.find(f=>f.id===state.active),s=state.files.find(f=>f.id===state.sub);$('files').innerHTML=`<div class="row file-header"><div class="grow note-title"><h1>NOTE</h1></div><button id="libraryToggle" aria-label="ファイル一覧">${fileToolIcons.library}<span>一覧</span></button><button id="subOpen" aria-label="小窓追加">${fileToolIcons.sub}<span>小窓</span></button><button id="addFiles" aria-label="ファイル追加">${fileToolIcons.add}<span>追加</span></button><input hidden id="fileInput" type="file" multiple accept="application/pdf,image/*,video/*"></div><div class="tabs file-tabs">${state.tabs.map(id=>`<div class="file-tab ${id===state.active?'active':''}"><button data-filetab="${id}">${esc(state.files.find(f=>f.id===id)?.name||'')}</button><button data-close="${id}" aria-label="タブを閉じる">×</button></div>`).join('')}<button id="newTab" aria-label="新規タブ">＋</button></div><div class="file-workspace-bar"><div class="file-current-name">${fileToolIcons.file}<span>${esc(m?.name||'資料未選択')}</span></div><div class="file-save-tools"><button id="fileCheckpoint" aria-label="途中保存" ${m?'':'disabled'}>${fileToolIcons.save}<span>途中保存</span></button><button id="fileExport" aria-label="PDF保存" ${m&&(m.type.startsWith('image/')||m.type==='application/pdf'||/\.pdf$/i.test(m.name))?'':'disabled'}>${fileToolIcons.export}<span>PDF保存</span></button></div></div><div id="library" class="card" hidden><div class="row file-library-head"><strong class="grow" id="libraryTitle">ファイル一覧</strong><button id="closeLibrary" aria-label="メニューを閉じる">×</button></div><div class="row file-library-options"><select id="openMode" class="grow"><option value="new">新規タブ</option><option value="current">現在のタブ</option><option value="sub">小窓</option></select><button id="libraryBrowse">端末から選択</button><input id="libraryFileInput" type="file" hidden accept="application/pdf,image/*,video/*"></div>${state.files.map(f=>`<div class="row"><button class="grow" data-openfile="${f.id}">${esc(f.name)}${f.checkpointAt?' ・途中保存済み':''}</button><button data-removefile="${f.id}">削除</button></div>`).join('')||'ファイルがありません'}</div>${m?'':'<div class="file-empty-label">ファイルを追加するか、一覧から選択</div>'}<div class="viewer" id="viewer"><div id="mainMedia" style="height:100%"></div>${s?`<div class="floating" id="floating" style="left:${state.floating[0]}%;top:${state.floating[1]}%;width:${state.floating[2]}%;height:${state.floating[3]}%"><div class="grip" id="grip" aria-label="小窓を移動"><span class="sub-drag-handle" aria-hidden="true">⠿</span></div><div class="sub-window-actions"><button id="swapFiles" aria-label="メインと小窓を入れ替え">⇄</button><button id="closeSub" aria-label="小窓を閉じる">×</button></div><div id="subMedia" style="flex:1;min-height:0"></div><div id="resize" class="resize"></div></div>`:''}</div>${fileSideMarkup(m)}`;bindMovableSide($('files'),'file');$('fileCheckpoint').onclick=()=>{let host=$('mainMedia'),ok;if(host._checkpointFile)ok=host._checkpointFile();else if(m){m.checkpointAt=new Date().toISOString();ok=save()}if(ok){$('fileCheckpoint').querySelector('span').textContent='保存済み';$('fileCheckpoint').classList.add('checkpoint-ok')}else alert('途中保存に失敗しました。端末の空き容量を確認してください')};$('fileExport').onclick=async()=>{let host=$('mainMedia'),btn=$('fileExport');if(!host._exportFile){alert('資料の読み込み完了後に保存してください');return}btn.disabled=true;btn.querySelector('span').textContent='出力中…';try{await host._exportFile()}catch(e){alert('PDF保存に失敗しました：'+(e.message||''))}finally{btn.disabled=false;btn.querySelector('span').textContent='PDF保存'}};let show=mode=>{let lib=$('library');if(!lib.hidden&&$('openMode').value===mode){lib.hidden=true;return}lib.hidden=false;$('openMode').value=mode;$('libraryTitle').textContent=mode==='sub'?'小窓に表示する資料':'ファイル一覧'};$('closeLibrary').onclick=()=>{$('library').hidden=true};$('openMode').onchange=()=>{$('libraryTitle').textContent=$('openMode').value==='sub'?'小窓に表示する資料':'ファイル一覧'};$('libraryToggle').onclick=()=>show('new');$('newTab').onclick=()=>show('new');$('subOpen').onclick=()=>show('sub');$('libraryBrowse').onclick=()=>$('libraryFileInput').click();$('libraryFileInput').onchange=async e=>{let file=e.target.files[0],mode=$('openMode').value;if(!file)return;try{let id=uid();await mediaOp('readwrite',st=>st.put(file,id));state.files.push({id,name:file.name,type:file.type||(/\.pdf$/i.test(file.name)?'application/pdf':'application/octet-stream')});if(mode==='sub')state.sub=id;else{if(mode==='current')state.tabs=state.tabs.filter(x=>x!==state.active);state.tabs.push(id);state.active=id}save();renderFiles()}catch(e){alert('ファイル保存に失敗しました')}};$('addFiles').onclick=()=>$('fileInput').click();$('fileInput').onchange=async e=>{try{for(let file of e.target.files){let id=uid();await mediaOp('readwrite',store=>store.put(file,id));state.files.push({id,name:file.name,type:file.type||(/\.pdf$/i.test(file.name)?'application/pdf':'application/octet-stream')});state.tabs.push(id);state.active=id;save()}renderFiles()}catch(e){alert('ファイルの保存に失敗しました。空き容量を確認してください。')}};$('files').querySelectorAll('[data-filetab]').forEach(b=>b.onclick=()=>{state.active=b.dataset.filetab;save();renderFiles()});$('files').querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{$('mainMedia')?._saveFileView?.();state.tabs=state.tabs.filter(id=>id!==b.dataset.close);if(state.active===b.dataset.close)state.active=state.tabs[0]||'';save();renderFiles()});$('files').querySelectorAll('[data-openfile]').forEach(b=>b.onclick=()=>{let id=b.dataset.openfile,mode=$('openMode').value;if(mode==='sub')state.sub=id;else{if(mode==='current')state.tabs=state.tabs.filter(x=>x!==state.active);if(!state.tabs.includes(id))state.tabs.push(id);state.active=id}save();renderFiles()});$('files').querySelectorAll('[data-removefile]').forEach(b=>b.onclick=async()=>{if(!confirm('この資料を削除しますか？'))return;let id=b.dataset.removefile;try{await mediaOp('readwrite',store=>store.delete(id));clearFileRasters(id);await clearStoredFileRasters(id).catch(e=>console.warn('File cache cleanup',e));state.files=state.files.filter(f=>f.id!==id);state.tabs=state.tabs.filter(x=>x!==id);if(state.active===id)state.active=state.tabs[0]||'';if(state.sub===id)state.sub='';save();renderFiles()}catch(e){alert('削除失敗')}});if(s){$('closeSub').onclick=()=>{state.sub='';save();renderFiles()};$('swapFiles').onclick=()=>{let old=state.active;state.active=state.sub;state.sub=old;if(!state.tabs.includes(state.active))state.tabs.push(state.active);save();renderFiles()};for(let [id,resize] of [['grip',false],['resize',true]]){let e=$(id),drag;e.onpointerdown=x=>{if(x.target.tagName==='BUTTON')return;drag={x:x.clientX,y:x.clientY,p:[...state.floating]};e.setPointerCapture(x.pointerId)};e.onpointermove=x=>{if(!drag)return;let rect=$('viewer').getBoundingClientRect(),dx=(x.clientX-drag.x)/rect.width*100,dy=(x.clientY-drag.y)/rect.height*100,[l,t,w,h]=drag.p;state.floating=resize?[l,t,Math.min(100-l,Math.max(20,w+dx)),Math.min(100-t,Math.max(20,h+dy))]:[Math.min(100-w,Math.max(0,l+dx)),Math.min(100-h,Math.max(0,t+dy)),w,h];let a=$('floating').style;[a.left,a.top,a.width,a.height]=state.floating.map(v=>v+'%')};e.onpointerup=()=>{drag=null;save()};e.onpointercancel=()=>{drag=null;save()}}}async function display(f,id){if(!f)return;try{let blob=await mediaOp('readonly',store=>store.get(f.id));if(seq!==fileRender)return;if(!blob)throw Error('missing');if(f.type.startsWith('image/')||f.type==='application/pdf'||/\.pdf$/i.test(f.name)){await mountFileDocument(f,$(id),blob,seq);return}let u=URL.createObjectURL(blob);mediaURLs.push(u);let el=document.createElement(f.type.startsWith('image/')?'img':f.type.startsWith('video/')?'video':'iframe');el.className='media';el.src=u;if(el.tagName==='VIDEO'){el.controls=true;el.playsInline=true;el.onloadedmetadata=()=>{el.currentTime=f.time||0};el.onpause=el.onseeked=()=>{f.time=el.currentTime;save()}}$(id).append(el);$(id)._fileReady=()=>el.isConnected}catch(e){if(seq===fileRender)$(id).textContent='資料を読み込めません'}}display(m,'mainMedia');display(s,'subMedia')}

const fileDocCSS=document.createElement('style');fileDocCSS.textContent=`#files:not([hidden]){display:flex;flex-direction:column;gap:5px;overflow:hidden;min-width:0;padding:8px}#files>.row,#files>.tabs{flex:none;min-width:0}#files>.row strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;font-size:13px}#files .tabs{overflow-x:auto;max-width:100%}#files .tabs button{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0;font-size:12px}#files .file-tabs{display:flex;align-items:center;gap:4px;flex-wrap:nowrap}#files .file-tab{display:flex;align-items:center;flex:none;max-width:210px;border:1px solid #aec8ca;background:#e4f1f1;border-radius:7px;overflow:hidden;color:#17343e}#files .file-tab.active{background:#37898b;border-color:#37898b;color:white}#files .file-tab button[data-filetab]{background:transparent;color:inherit;border:0;border-radius:0;padding:5px 3px 5px 9px;min-height:32px;min-width:0;flex:1;text-align:left;font-size:12px}#files .file-tab button[data-close]{background:transparent;color:inherit;border:0;border-radius:50%;padding:0;width:22px;height:22px;min-height:0;flex:0 0 22px;font-size:15px;line-height:22px;margin-right:3px;opacity:.8}#files .file-tab button[data-close]:active{background:#17343e33}#files .file-tabs #newTab{flex:none;width:30px;min-height:32px;padding:3px;font-size:14px}#files #library{max-height:35%;overflow:auto;flex:none}#files .viewer{flex:1;min-height:0;height:auto;overflow:hidden}#files .floating .grip{position:absolute;top:2px;left:2px;width:26px;height:26px;min-height:0;display:flex;align-items:center;justify-content:center;padding:0;background:#17343ecc;color:#fff;border-radius:4px;z-index:5;cursor:grab;touch-action:none}#files .sub-drag-handle{font-size:16px;pointer-events:none}#files .sub-window-actions{position:absolute;right:2px;top:2px;display:flex;gap:3px;z-index:5}#files .sub-window-actions button{width:26px;height:26px;min-height:0;padding:0;line-height:1;font-size:14px;border-radius:4px;background:#17343ecc;color:white;border:0}#files #subMedia{flex:1;min-height:0}#files .floating .resize{z-index:6}#files .file-doc-marks [data-mark]{cursor:pointer}#files #mainMedia,#files #subMedia{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}#files .file-doc-tools{display:flex;gap:3px;align-items:center;flex-wrap:wrap;flex:none;padding:3px}#files .file-doc-tools button{font-size:11px;padding:3px 5px;min-height:27px}#files .file-doc-tools span{font-size:11px}#files .file-ink-tools:not([hidden]){display:flex;gap:8px;align-items:center;font-size:11px;flex:none}#files .file-ink-tools input[type=color]{width:30px;height:25px;padding:1px;min-height:0}#files .file-doc-viewport{position:relative;flex:1;min-height:0;overflow:hidden;background:#dce5e6;touch-action:none;user-select:none;-webkit-user-select:none}#files .file-page-strip{position:absolute;inset:0;pointer-events:none}#files .file-page-preview{position:absolute;background:white;overflow:hidden}#files .file-page-preview img{width:100%;height:100%;display:block;object-fit:fill}.file-page-manager{width:min(94vw,450px);max-height:82dvh;overflow:hidden;border:1px solid #aec8ca;border-radius:10px;background:#f4f8f8;color:#17343e;padding:10px}.file-page-manager .page-manager-list{max-height:60dvh;overflow:auto}.file-page-manager .page-manager-row{display:flex;align-items:center;gap:5px;border-bottom:1px solid #d0dede;padding:5px 0}.file-page-manager .page-jump{display:flex;align-items:center;gap:8px;flex:1;min-width:0;text-align:left}.file-page-manager .page-jump img{width:58px;height:76px;object-fit:contain;background:white}.file-page-manager button{padding:5px;min-height:30px;font-size:12px}.file-page-manager .page-reorder{touch-action:none;cursor:grab}.file-page-manager .drop-target{border-bottom:3px solid #37898b}.file-page-manager .dragging{opacity:.5}#files .file-doc-sheet{position:absolute;left:0;top:0;transform-origin:0 0;background:white;touch-action:none}#files .file-doc-sheet canvas,#files .file-doc-marks{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}#files .file-doc-hint{font-size:10px;flex:none;color:#45646d;padding:2px}#files .file-doc-hint:empty{display:none}#files .file-embedded-layer{position:absolute;inset:0;pointer-events:none}#files .file-embed{position:absolute;pointer-events:auto;background:#fff;box-shadow:0 0 0 1px #81949b55;touch-action:none;overflow:visible}#files .file-embed.selected{outline:1px solid #37898b}#files .embed-content{width:100%;height:100%;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:11px}#files .file-embed .embed-content img,#files .file-embed .embed-content video,#files .file-embed .embed-content canvas{position:static;display:block;width:100%;height:100%;object-fit:contain}#files .embed-actions{position:absolute;top:0;left:0;right:0;display:flex;justify-content:flex-end;gap:2px;pointer-events:none}#files .embed-actions button,#files .embed-resize{pointer-events:auto;width:23px;height:23px;min-height:0;padding:0;font-size:13px;line-height:1;color:white;background:#17343ecc;border:0;border-radius:3px;touch-action:none}#files .embed-actions [data-e=move]{margin-right:auto;cursor:grab}#files .embed-actions [data-e=open],#files .embed-actions [data-e=remove],#files .embed-resize{visibility:hidden}#files .file-embed.selected .embed-actions button,#files .file-embed.selected .embed-resize{visibility:visible}#files .embed-resize{position:absolute;bottom:0;right:0;cursor:nwse-resize}#files .embed-audio-tile{width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;overflow-wrap:anywhere;text-align:center;background:#e4f1f1;color:#17343e;font-size:10px;padding:4px;touch-action:none}#files .embed-audio-tile.playing{background:#37898b;color:white}.embedded-full-video{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:black;overflow:hidden}.embedded-full-video video{width:100%;height:100%;object-fit:contain}.embedded-full-video button{position:absolute;right:12px;top:max(12px,env(safe-area-inset-top));width:42px;height:42px;border-radius:50%;background:#333;color:white;font-size:26px;line-height:1;z-index:2}.embedded-full-video::backdrop{background:#000}`;document.head.append(fileDocCSS);const fileRefreshCSS=document.createElement('style');fileRefreshCSS.textContent=`
#files:not([hidden]){gap:5px;padding:6px 8px;background:#f4f7f7}
#files .file-header{margin:0;gap:6px;align-items:center}
#files .file-header h1{font-size:19px;margin:0}
#files .file-header button{display:flex;align-items:center;gap:3px;border:0;border-radius:8px;min-height:32px;padding:5px 7px;background:#e5eeee;font-size:11px;color:#284951}
#files .file-header #addFiles{background:#37898b;color:#fff}
#files .file-tabs{margin:0;gap:3px;padding:3px 0}
#files .file-tab{border:0;background:#e5eeee;border-radius:7px}
#files .file-tab.active{background:#37898b}
#files .file-empty-label{font-size:12px;color:#547078;text-align:center;padding:6px}
#files .viewer{border:1px solid #d1dfe0;border-radius:9px;background:#fff}
#files .file-doc-tools{display:flex;flex-direction:column;gap:3px;padding:4px 5px;background:#fff;border-bottom:1px solid #e0e8e8}
#files .file-nav-tools{display:flex;align-items:center;justify-content:space-between;width:100%;gap:4px}
#files .file-page-step{display:flex;align-items:center;gap:5px;background:#f1f5f5;border-radius:7px;padding:0 3px}
#files .file-nav-tools button{border:0;background:#eef4f4;min-height:28px;padding:3px 8px;border-radius:6px;font-size:12px;color:#284951}
#files .file-nav-tools [data-f=pages]{display:grid;place-items:center;min-width:34px}
#files .file-nav-tools [data-f=prev],#files .file-nav-tools [data-f=next]{font-size:19px;background:transparent;padding:0 8px}
#files .file-nav-tools [data-f=page]{font-size:12px;min-width:40px;text-align:center;font-variant-numeric:tabular-nums}
#files .file-edit-tools{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;width:100%}
#files .file-edit-tools button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;min-height:37px;padding:3px 0;border:0;background:transparent;color:#284951;border-radius:7px}
#files .file-edit-tools button span{font-size:10px;white-space:nowrap;line-height:1.1}
#files .file-edit-tools button.primary{background:#d8eeee;color:#216a70}
#files .file-edit-tools button svg{pointer-events:none}
#files .file-erase-tools:not([hidden]){display:flex;align-items:center;gap:7px;padding:5px 8px;background:#eaf2f2;flex:none;font-size:11px}
#files .file-erase-tools input{flex:1;min-width:0;accent-color:#37898b}
#files .file-erase-tools output{min-width:37px;text-align:right;font-variant-numeric:tabular-nums}
#files .file-erase-tools button{border:0;background:#37898b;color:white;min-height:26px;padding:3px 7px;font-size:11px}
#files .file-erase-target:not([hidden]){display:block;position:absolute;z-index:20;transform:translate(-50%,-50%);border:1px solid #17343e;border-radius:50%;background:#ffffff33;box-shadow:0 0 0 1px #fff8;pointer-events:none;box-sizing:border-box}
#files .file-erase-target:before,#files .file-erase-target:after{content:'';position:absolute;left:50%;top:50%;background:#17343e;transform:translate(-50%,-50%)}
#files .file-erase-target:before{width:7px;height:1px}
#files .file-erase-target:after{width:1px;height:7px}
#files .file-doc-hint{padding:3px 6px;background:#f5f8f8;font-size:10px}
#files .file-doc-viewport{background:#e0e7e8}
`;document.head.append(fileRefreshCSS);const fileSelectCSS=document.createElement('style');fileSelectCSS.textContent=`#files .file-edit-tools{grid-template-columns:repeat(7,minmax(0,1fr));gap:1px}#files .file-edit-tools button span{font-size:9px}#files .file-edit-tools button:disabled{opacity:.35}#files .file-context-menu:not([hidden]){position:absolute;z-index:35;display:flex;background:#233c44;border-radius:9px;padding:3px;box-shadow:0 3px 10px #0003;touch-action:manipulation}#files .file-context-menu button{border:0;background:transparent;color:white;font-size:12px;padding:7px 10px;min-height:32px;border-radius:5px;white-space:nowrap}#files .file-context-menu button:disabled{opacity:.35}#files .file-embed.group-selected{outline:2px dashed #37898b}#files .lasso-mode .file-embed{pointer-events:none}#files .lasso-mode .file-embed button{pointer-events:none}`;document.head.append(fileSelectCSS);const fileResizeCSS=document.createElement('style');fileResizeCSS.textContent='#files .file-doc-marks [data-group-resize]{cursor:nwse-resize;pointer-events:all}';document.head.append(fileResizeCSS);const fileDeleteCSS=document.createElement('style');fileDeleteCSS.textContent='#files .file-doc-marks [data-group-delete]{cursor:pointer;pointer-events:all}';document.head.append(fileDeleteCSS);const fileLibraryCSS=document.createElement('style');fileLibraryCSS.textContent='#files .file-library-head{margin:0 0 4px;align-items:center}#files .file-library-head button{width:28px;height:28px;min-height:0;padding:0;font-size:19px}#files .file-library-options{gap:5px;margin:0 0 5px}#files .file-library-options select{min-width:0}#files .file-library-options button{white-space:nowrap;font-size:12px;padding:5px 7px}';document.head.append(fileLibraryCSS);const fileSaveCSS=document.createElement('style');fileSaveCSS.textContent='#files .file-save-tools{margin:0;gap:5px;justify-content:flex-end}#files .file-save-tools button{min-height:28px;padding:4px 9px;font-size:11px;border:0;border-radius:7px;background:#e5eeee;color:#284951}#files #fileExport{background:#37898b;color:white}#files .file-save-tools button:disabled{opacity:.4}';document.head.append(fileSaveCSS);const filePolishCSS=document.createElement('style');filePolishCSS.textContent=`
#files:not([hidden]){position:relative;gap:4px;padding:7px 8px;background:#f3f6f6;color:#213e47}
#files .file-header{min-height:34px;gap:5px;padding:0 1px}
#files .file-header h1{font-size:18px;font-weight:750;letter-spacing:.02em}
#files .file-header button{min-height:34px;border-radius:9px;padding:5px 8px;background:#fff;border:1px solid #dbe6e7;font-size:11px;gap:4px}
#files .file-header #addFiles{background:#37898b;border-color:#37898b;color:white}
#files .file-tabs{padding:3px 0 0;gap:4px;scrollbar-width:none}
#files .file-tabs::-webkit-scrollbar{display:none}
#files .file-tab{background:#e7eeee;border:1px solid transparent;border-radius:9px;max-width:210px}
#files .file-tab.active{background:#fff;border-color:#c6dedf;color:#246b70;box-shadow:inset 0 -2px #37898b}
#files .file-tab button[data-filetab]{min-height:31px;font-weight:600;font-size:11px}
#files .file-tabs #newTab{background:transparent;border:1px dashed #bed0d2;color:#52717a;border-radius:8px;min-height:30px}
#files .file-workspace-bar{display:flex;align-items:center;gap:5px;flex:none;min-width:0;padding:2px 1px}
#files .file-current-name{display:flex;align-items:center;gap:4px;flex:1;min-width:0;color:#647d84;font-size:10px}
#files .file-current-name svg{width:14px;height:14px;flex:none}
#files .file-current-name span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#files .file-save-tools{display:flex;gap:4px;flex:none;align-items:center}
#files .file-save-tools button{display:flex;align-items:center;justify-content:center;gap:4px;min-height:30px;padding:4px 6px;border:1px solid #d7e3e4;background:white;border-radius:7px;font-size:10px;white-space:nowrap}
#files .file-save-tools button svg{width:14px;height:14px}
#files #fileCheckpoint.checkpoint-ok{color:#246b70;background:#edf6f5}
#files #fileExport{background:#37898b;color:#fff;border-color:#37898b}
#files .viewer{border-radius:11px;border:1px solid #ccd9db;background:#fff;box-shadow:0 1px 4px #17343e0a}
#files .file-doc-tools{padding:4px 6px 5px;gap:4px;background:#fff}
#files .file-nav-tools{gap:6px}
#files .file-nav-tools button{min-height:30px;background:#f1f5f5;border-radius:8px;font-size:11px}
#files .file-nav-tools [data-f=pages]{display:flex;align-items:center;gap:4px;padding:3px 7px}
#files .file-nav-tools [data-f=pages] svg{width:16px;height:16px}
#files .file-nav-tools [data-f=pages] span{font-size:10px}
#files .file-page-step{background:#f4f7f7;gap:2px}
#files .file-page-step button{min-width:28px}
#files .file-nav-tools [data-f=fit]{min-width:54px;font-variant-numeric:tabular-nums}
#files .file-edit-tools{grid-template-columns:repeat(5,minmax(0,1fr)) 5px repeat(2,minmax(0,1fr));gap:1px;align-items:stretch}
#files .file-edit-tools:before{content:'';grid-column:6;grid-row:1;background:#e2eaea;width:1px;height:26px;align-self:center;justify-self:center}
#files .file-edit-tools button{grid-row:1;min-height:41px;border-radius:8px;color:#36535b;gap:3px}
#files .file-edit-tools button[data-f=undo]{grid-column:7}
#files .file-edit-tools button[data-f=redo]{grid-column:8}
#files .file-edit-tools button.primary{background:#dcefee;color:#1e676d;box-shadow:inset 0 0 0 1px #c7e4e2}
#files .file-edit-tools button span{font-size:10px;font-weight:500}
#files .file-edit-tools button svg{width:19px;height:19px}
#files .file-doc-viewport{background:#e7ebed}
#files .file-doc-hint{color:#60777d;background:#f8fafa;font-size:10px;padding:4px 8px;line-height:1.3}
#files .file-ink-tools:not([hidden]),#files .file-erase-tools:not([hidden]){background:#edf5f4;padding:5px 8px;border-top:1px solid #e4edec}
#files #library:not([hidden]){position:absolute;top:46px;left:8px;right:8px;z-index:70;max-height:65%;margin:0;padding:9px;border:1px solid #cbdcde;border-radius:12px;background:#fff;box-shadow:0 8px 24px #17343e25}
#files .file-library-head strong{font-size:13px}
#files .file-library-head button{border:0;background:#eef3f3;border-radius:50%}
#files .file-library-options select{border-radius:8px;font-size:12px}
#files .file-library-options button{border:0;background:#37898b;color:white;border-radius:8px}
#files #library [data-openfile]{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#f1f5f5;border:0;border-radius:8px;padding:8px;font-size:12px;min-width:0}
#files #library [data-removefile]{font-size:11px;padding:5px 7px;border:0;background:#f6eeee;color:#a35c5c;border-radius:7px}
#files #subMedia .file-doc-tools{padding:2px;gap:2px}
#files #subMedia .file-edit-tools button{min-height:28px}
#files #subMedia .file-edit-tools button svg{width:13px;height:13px}
#files #subMedia .file-edit-tools button span{display:none}
#files #subMedia .file-nav-tools [data-f=pages] span{display:none}
#files #subMedia .file-nav-tools{gap:1px}
#files #subMedia .file-nav-tools button{padding:2px 3px;min-width:0;min-height:24px;font-size:9px}
#files #subMedia .file-page-step{gap:0;padding:0}
#files #subMedia .file-page-step span{min-width:20px;font-size:9px}
@media(max-width:350px){#files .file-current-name{display:none}#files .file-workspace-bar{justify-content:flex-end}#files .file-header button{padding:4px 5px}#files .file-edit-tools button span{font-size:9px}}
`;document.head.append(filePolishCSS);const cropCSS=document.createElement('style');cropCSS.textContent=`
.file-crop-dialog{width:min(94vw,620px);max-height:90dvh;border:1px solid #cbdcde;border-radius:14px;background:#f7fafa;color:#17343e;padding:12px;overflow:auto}
.file-crop-dialog::backdrop{background:#102a3699}
.crop-head,.crop-actions{display:flex;align-items:center;gap:6px}.crop-head strong{flex:1;font-size:16px}.crop-head button{width:32px;height:32px;min-height:0;padding:0;font-size:20px}
.file-crop-dialog p{font-size:12px;color:#59747c;margin:8px 0 12px}
.crop-stage{position:relative;margin:0 auto 12px;overflow:hidden;background:#222;touch-action:none;user-select:none;-webkit-user-select:none}
.crop-stage img{display:block;width:100%;height:100%;object-fit:fill;pointer-events:none}
.crop-box{position:absolute;border:2px solid white;box-shadow:0 0 0 200vmax #0008;touch-action:none;cursor:move}
.crop-box:before,.crop-box:after{content:'';position:absolute;pointer-events:none;border:1px solid #ffffff88}
.crop-box:before{left:33.333%;right:33.333%;top:0;bottom:0;border-top:0;border-bottom:0}
.crop-box:after{top:33.333%;bottom:33.333%;left:0;right:0;border-left:0;border-right:0}
.crop-box [data-corner]{position:absolute;width:28px;height:28px;z-index:1;touch-action:none}
.crop-box [data-corner]:after{content:'';position:absolute;width:12px;height:12px;border:3px solid white;filter:drop-shadow(0 0 2px #0007)}
.crop-box [data-corner=nw]{left:-8px;top:-8px}.crop-box [data-corner=nw]:after{left:7px;top:7px;border-right:0;border-bottom:0}
.crop-box [data-corner=ne]{right:-8px;top:-8px}.crop-box [data-corner=ne]:after{right:7px;top:7px;border-left:0;border-bottom:0}
.crop-box [data-corner=sw]{left:-8px;bottom:-8px}.crop-box [data-corner=sw]:after{left:7px;bottom:7px;border-right:0;border-top:0}
.crop-box [data-corner=se]{right:-8px;bottom:-8px}.crop-box [data-corner=se]:after{right:7px;bottom:7px;border-left:0;border-top:0}
.crop-actions{justify-content:flex-end;flex-wrap:wrap}.crop-actions button{font-size:12px;padding:7px 8px;min-height:34px}
`;document.head.append(cropCSS);const captureCSS=document.createElement('style');captureCSS.textContent='#files .file-context-menu button{padding:7px 7px;font-size:11px}';document.head.append(captureCSS);
const diagramLayoutCSS=document.createElement('style');diagramLayoutCSS.textContent=`#diagram:not([hidden]){display:flex;flex-direction:column;overflow:hidden;gap:4px;padding:8px;min-height:0}#diagram> .row{flex:none;margin:2px 0}#diagram .diagram-layer-controls{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px 4px;flex:none;padding:3px 0}#diagram .diagram-layer-controls label{min-width:0;font-size:11px}#diagram .diagram-range-toggle,#diagram .diagram-grid-toggle,#diagram .diagram-layer-toggle{display:inline-flex;align-items:center;gap:3px;white-space:nowrap;flex:none;font-size:12px;text-decoration:none!important}#diagram #grid,#diagram #diagramRanges,#diagram [data-diagram-layer]{appearance:none;-webkit-appearance:none;width:12px;height:12px;min-width:12px;flex:0 0 12px;margin:0;border:1px solid #9eb3b7;border-radius:3px;background:white;position:relative}#diagram #grid:checked,#diagram #diagramRanges:checked,#diagram [data-diagram-layer]:checked{background:#37898b;border-color:#37898b}#diagram #grid:checked:after,#diagram #diagramRanges:checked:after,#diagram [data-diagram-layer]:checked:after{content:'✓';color:white;position:absolute;font-size:10px;line-height:10px;left:1px;top:0}#diagram .diagram-range-toggle *,#diagram .diagram-grid-toggle *,#diagram .diagram-layer-toggle *{text-decoration:none!important}#diagram #diagramCut{min-width:70px}#diagram h1{margin:0;font-size:19px}#diagram .diagram-work{flex:1;min-height:0;display:flex;flex-direction:column;gap:4px}#diagram .diagram-view{flex:1;min-height:0;display:flex;flex-direction:column}#diagram .stage{flex:1;min-height:0}#diagram .stage svg{height:100%;width:100%}#diagram .stage.has-rulers{display:grid;grid-template-columns:36px minmax(0,1fr);grid-template-rows:20px minmax(0,1fr)}#diagram .stage.has-rulers #map{grid-column:2;grid-row:2;min-height:0;min-width:0}#diagram .diagram-ruler-corner{grid-column:1;grid-row:1;background:#e4eeee;border-right:1px solid #a5b7ba;border-bottom:1px solid #a5b7ba}#diagram .stage .diagram-ruler-top{grid-column:2;grid-row:1;width:100%;height:20px;background:#f1f6f6;pointer-events:none}#diagram .stage .diagram-ruler-left{grid-column:1;grid-row:2;width:36px;height:100%;background:#f1f6f6;pointer-events:none}#diagram #diagramRuler{appearance:none;-webkit-appearance:none;width:12px;height:12px;min-width:12px;margin:0;border:1px solid #9eb3b7;border-radius:3px;background:white;position:relative}#diagram #diagramRuler:checked{background:#37898b;border-color:#37898b}#diagram #diagramRuler:checked:after{content:'✓';color:white;position:absolute;font-size:10px;line-height:10px;left:1px;top:0}@media print{#diagram .stage.has-rulers{display:block}#diagram .stage .diagram-ruler-top,#diagram .stage .diagram-ruler-left,#diagram .diagram-ruler-corner{display:none!important}}#diagram .diagram-view>.row{flex:none;margin:3px 0;gap:4px}#diagram .diagram-view button{min-height:30px;padding:4px 7px}#diagram .diagram-settings{flex:0 1 auto;max-height:42%;min-height:0;overflow:auto;overscroll-behavior:contain}#diagram .diagram-settings fieldset{margin:0;background:#e4f1f1;padding:8px;border-radius:10px}#diagram .diagram-settings .field{font-size:13px;gap:0}#diagram .text-box-colors{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px;margin:4px 0}#diagram .text-box-colors input[type=color]{width:100%;min-width:0}#diagram .text-box-colors .field{min-width:0}#diagram .diagram-settings .row{margin:2px 0}#diagram .diagram-settings input[type=range]{accent-color:#37898b;min-height:26px}#diagram .diagram-settings button{min-height:28px;padding:3px 8px}#diagram .diagram-export{display:flex;gap:6px;flex:none}#diagram .diagram-export button{flex:1;background:#37898b;color:white;min-height:30px;padding:4px}#diagram #catalog:not([hidden]){flex:none;max-height:34%;overflow:auto;padding:4px;border:1px solid #c4d6d9;border-radius:8px}#diagram .stamp-choices{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}#diagram .stamp-choices button{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0;padding:4px;font-size:11px;white-space:normal;background:#fff;color:#29454e}#diagram .stamp-choices .stamp-hint{font-size:9px;line-height:1.3;color:#60747b;font-weight:normal;overflow-wrap:anywhere;text-align:center}#diagram .stamp-choices img{width:100%;height:48px;object-fit:contain}#diagram .stamp-choices svg{width:100%;height:48px;display:block;pointer-events:none}#diagram .diagram-data-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}#diagram .diagram-data-cell{background:#fff;border:1px solid #d1e0e2;border-radius:4px;padding:4px;min-width:0;overflow-wrap:anywhere}#diagram .diagram-data-cell small{display:block;font-size:10px;color:#637a80}#diagram .diagram-data-cell strong{display:block;font-size:12px}#diagram .diagram-data-pos{width:100%;border-collapse:collapse;font-size:12px}#diagram .diagram-data-pos th,#diagram .diagram-data-pos td{padding:4px;border:1px solid #c4d6d9;text-align:left}#diagram .diagram-settings h3{font-size:12px;margin:7px 0 3px}#diagram .diagram-view>.row button{white-space:nowrap}#diagram .diagram-view>.row{flex-wrap:wrap} @media(min-width:750px){#diagram .diagram-work{flex-direction:row}#diagram .diagram-settings{max-height:100%;flex:0 0 34%}} @media print{#diagram:not([hidden]){display:block;overflow:visible;height:auto}#diagram .diagram-settings,#diagram .diagram-export,#diagram>.row,#diagram .diagram-view>.row{display:none!important}#diagram .stage svg{height:180mm}}`;document.head.append(diagramLayoutCSS);const diagramPolish=document.createElement('style');diagramPolish.textContent=`#diagram:not([hidden]){position:relative;background:#f3f7f7;gap:5px;padding:8px}#diagram .diagram-header{margin:0;gap:5px;align-items:center}#diagram .diagram-header h1{font-size:19px;line-height:1.2}#diagram .diagram-header small{font-size:10px;letter-spacing:.07em;color:#73878b}#diagram .diagram-header button,#diagram .diagram-editbar button,#diagram .diagram-export button{display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid #d7e3e4;background:white;border-radius:8px;min-height:33px;padding:4px 8px;font-size:11px;color:#294951}#diagram .diagram-header button svg,#diagram .diagram-editbar button svg,#diagram .diagram-export button svg{width:17px;height:17px;flex:none}#diagram #addStamp,#diagram #pdfDiagram{background:#37898b;border-color:#37898b;color:white}#diagram .diagram-editbar{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:0}#diagram .diagram-editbar button.primary{background:#dcefee;border-color:#b9d9d9;color:#216a70}#diagram .diagram-scene{gap:6px;flex-wrap:nowrap;background:white;border:1px solid #dce6e7;border-radius:9px;padding:5px;margin:0}#diagram .diagram-scene select{width:auto;min-width:0;height:30px;min-height:30px;padding:3px 5px;border:1px solid #d6e2e3;border-radius:7px;background:#f3f7f7;font-size:13px}#diagram .diagram-scene #diagramCut{flex:1;min-width:0}#diagram .diagram-scene button{min-height:30px;font-size:11px;padding:3px 5px}#diagram .diagram-layer-controls[hidden]{display:none!important}#diagram .diagram-layer-controls:not([hidden]){padding:7px 5px;background:white;border:1px solid #dce6e7;border-radius:9px;gap:7px 3px}#diagram .diagram-layer-controls label{font-size:10px}#diagram .diagram-view{gap:4px}#diagram .stage{border:1px solid #cbdadd;border-radius:9px;background:white}#diagram .diagram-map-tools{display:flex;flex-wrap:nowrap!important;gap:3px!important;align-items:center;background:#fff;border:1px solid #dce6e7;border-radius:9px;padding:4px;margin:0!important}#diagram .diagram-map-tools button{flex:1;min-width:0;min-height:31px;padding:3px 3px;font-size:11px;border:0;background:#edf3f3;border-radius:6px}#diagram .diagram-map-tools button.primary{background:#d3eae9;color:#216a70}#diagram #mapZoomLabel{font-size:11px;min-width:34px;text-align:center;font-variant-numeric:tabular-nums}#diagram .diagram-settings{max-height:42%;border-radius:9px}#diagram .diagram-settings fieldset{background:white;border-color:#d5e2e3;border-radius:9px;padding:8px}#diagram .diagram-settings legend{font-size:12px;color:#327b80}#diagram .diagram-settings .field{font-size:12px;color:#294951;gap:2px}#diagram .diagram-settings input:not([type=range]):not([type=checkbox]):not([type=color]),#diagram .diagram-settings textarea,#diagram .diagram-settings select{background:#f3f7f7;border:1px solid #d7e3e4;border-radius:7px;min-height:31px;padding:5px}#diagram .diagram-settings input[type=range]{min-height:25px}#diagram .diagram-settings button{background:#edf3f3;border:1px solid #d7e3e4;border-radius:6px;font-size:11px}#diagram .diagram-settings #finishStamp{background:#37898b;color:white}#diagram .diagram-settings #deleteStamp{color:#a34b4b;background:#f8eeee;border-color:#ead6d6}#diagram .diagram-settings .note{margin:3px 4px;font-size:10px}#diagram .diagram-export{gap:5px}#diagram .diagram-export button{min-height:32px}#diagram #catalog:not([hidden]){position:absolute;z-index:25;top:48px;left:8px;right:8px;max-height:65%;background:white;border:1px solid #cbdcde;border-radius:12px;padding:8px;box-shadow:0 8px 24px #17343e25}#diagram #catalog .row{margin:0 0 5px;gap:4px}#diagram #catalog select{min-height:32px;font-size:13px;background:#f1f5f5}#diagram #catalog button{border-radius:7px;border-color:#dce6e7}#diagram #catalog .row button{font-size:11px;min-height:32px;padding:4px 6px}#diagram .stamp-choices button{background:#f7fafa;min-height:70px}#diagram .stamp-choices button:active{background:#dcefee}@media(min-width:750px){#diagram .diagram-settings{max-height:100%}}@media print{#diagram .diagram-layer-controls,#diagram #catalog{display:none!important}}`;document.head.append(diagramPolish);const diagramTabCSS=document.createElement('style');diagramTabCSS.textContent='#diagram .diagram-tabs{display:flex;gap:4px;align-items:center;flex:none;overflow-x:auto;scrollbar-width:none;min-width:0;padding:2px 0}#diagram .diagram-tabs::-webkit-scrollbar{display:none}#diagram .diagram-tab{display:flex;align-items:center;flex:none;max-width:190px;min-width:0;border-radius:8px;background:#e7eeee;border:1px solid transparent;color:#36535b}#diagram .diagram-tab.active{background:white;border-color:#c6dedf;color:#246b70;box-shadow:inset 0 -2px #37898b}#diagram .diagram-tab button{border:0;background:transparent;color:inherit;min-height:30px;padding:4px 6px;font-size:12px;white-space:nowrap}#diagram .diagram-tab [data-diagram-tab]{overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1;padding-left:9px}#diagram .diagram-tab [data-diagram-rename],#diagram .diagram-tab [data-diagram-delete]{flex:none;width:23px;padding:0;font-size:15px}#diagram #newDiagramTab{flex:none;width:30px;min-height:30px;padding:3px;border:1px dashed #bed0d2;background:transparent;border-radius:8px;color:#37898b}@media print{#diagram .diagram-tabs{display:none!important}}';document.head.append(diagramTabCSS);const diagramCompactCSS=document.createElement('style');diagramCompactCSS.textContent=`
#diagram:not([hidden]){gap:4px;padding:7px 8px;background:#f3f7f7}
#diagram .diagram-header{min-height:31px;position:relative}
#diagram .diagram-header h1{font-size:19px}
#diagram .diagram-header small{display:none}
#diagram #diagramMore{width:36px;min-height:32px;font-size:24px;line-height:1;padding:0;background:white}
#diagram #diagramMoreMenu:not([hidden]){position:absolute;right:0;top:36px;z-index:45;display:grid;gap:3px;padding:5px;width:165px;background:white;border:1px solid #cbdcde;border-radius:10px;box-shadow:0 5px 18px #17343e26}
#diagram #diagramMoreMenu button{justify-content:flex-start;min-height:36px;border:0;background:#f3f7f7}
#diagram #diagramMoreMenu .diagram-danger{color:#a34b4b;background:#f8eeee}
#diagram .diagram-tabbar{display:flex;align-items:center;gap:5px;flex:none;min-width:0}
#diagram .diagram-tabs{flex:1;padding:0;gap:4px}
#diagram .diagram-tab{max-width:170px;background:#e5eded}
#diagram .diagram-tab button{min-height:33px;padding:5px 12px;font-weight:600}
#diagram .diagram-tab.active{border-color:#b7d6d6;background:white;box-shadow:inset 0 -2px #37898b}
#diagram #newDiagramTab{width:34px;min-height:33px;background:white;border:1px solid #d0e0e0;font-size:20px}
#diagram .diagram-editbar{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
#diagram .diagram-editbar button{min-height:34px;padding:3px 4px;gap:4px;white-space:nowrap;font-size:11px}
#diagram .diagram-editbar button svg{width:16px;height:16px}
#diagram .diagram-scene{padding:4px 6px}
#diagram .diagram-layer-controls:not([hidden]){gap:6px 3px}
#diagram .diagram-view{gap:4px}
#diagram .diagram-map-tools{padding:4px;gap:3px}
#diagram .diagram-map-tools button{min-height:34px}
#diagram .diagram-map-tools #undoDiagram,#diagram .diagram-map-tools #redoDiagram{font-size:19px}
#diagram .diagram-map-tools #minusMap,#diagram .diagram-map-tools #plusMap{font-size:16px}
#diagram .diagram-export button{min-height:32px}
#diagram #catalog:not([hidden]){top:76px}
#diagram .diagram-settings fieldset{padding:8px;border:1px solid #d5e2e3}
#diagram .diagram-settings output{font-variant-numeric:tabular-nums;color:#327b80;font-weight:650}
@media print{#diagram .diagram-tabbar,#diagram #diagramMoreMenu{display:none!important}}
`;document.head.append(diagramCompactCSS);const diagramEraseCSS=document.createElement('style');diagramEraseCSS.textContent='#diagram .diagram-editbar button{min-width:0}#diagram .diagram-editbar button span{white-space:nowrap}#diagram .diagram-eraser-controls{display:flex;align-items:center;gap:8px}#diagram .diagram-eraser-controls output{white-space:nowrap;font-size:12px}#diagram .diagram-eraser-controls input{width:100%}';document.head.append(diagramEraseCSS);const diagramDockCSS=document.createElement('style');diagramDockCSS.textContent=`
#diagram:not([hidden]){gap:5px;padding:8px;background:#eef3f3}
#diagram .diagram-header{min-height:32px;padding:0 2px}
#diagram .diagram-header h1{font-size:20px;font-weight:750;letter-spacing:.015em}
#diagram #diagramMore{background:transparent;border-color:transparent;border-radius:9px;min-height:34px}
#diagram .diagram-tabbar{gap:6px}
#diagram .diagram-tabs{background:#e1eaea;border-radius:10px;padding:3px;gap:3px;min-width:0}
#diagram .diagram-tab{border:0;background:transparent;border-radius:7px}
#diagram .diagram-tab.active{background:white;box-shadow:0 1px 4px #17343e18;color:#216d72}
#diagram .diagram-tab button{min-height:30px;font-size:12px;padding:5px 12px}
#diagram #newDiagramTab{width:38px;min-height:36px;border-radius:9px;background:white;border:1px solid #cddddd}
#diagram .diagram-scene{padding:4px 7px;background:#f9fbfb;border-color:#d6e2e3;gap:8px;border-radius:10px}
#diagram .diagram-scene select{background:white;min-height:32px;font-size:12px}
#diagram .diagram-scene #diagramCut{max-width:none}
#diagram .diagram-work{gap:5px}
#diagram .diagram-view{gap:5px}
#diagram .stage{border:1px solid #c4d6d9;border-radius:12px;overflow:hidden;background:white;box-shadow:0 1px 4px #17343e0b}
#diagram .diagram-map-tools{border-color:#d2e0e1;background:#f9fbfb;border-radius:10px;padding:3px;gap:3px}
#diagram .diagram-map-tools button{background:transparent;border:0;border-radius:7px;min-height:36px;padding:3px 4px;font-size:12px}
#diagram .diagram-map-tools button:disabled{opacity:.3}
#diagram .diagram-map-tools button.primary{background:#dcefee;color:#216d72}
#diagram .diagram-map-tools #undoDiagram,#diagram .diagram-map-tools #redoDiagram{font-size:22px;flex:0 0 31px}
#diagram .diagram-zoom-group{display:flex;align-items:center;gap:0;background:#e7efef;border-radius:8px;flex:0 0 auto}
#diagram .diagram-zoom-group button{width:28px;min-height:34px;padding:0;font-size:18px}
#diagram #mapZoomLabel{font-size:11px;min-width:37px}
#diagram .diagram-settings.idle-settings{display:none}
#diagram .diagram-settings.has-settings{max-height:40%;background:white;border:1px solid #d2e0e1;border-radius:11px;padding:5px;scrollbar-width:thin}
#diagram .diagram-settings fieldset{border:0;border-radius:7px;padding:6px}
#diagram .diagram-settings legend{font-size:13px;font-weight:700;color:#246e74;padding:0 4px}
#diagram .diagram-settings label.field:has([data-adjust]),#diagram .diagram-settings label.field:has(#sunAz),#diagram .diagram-settings label.field:has(#sunAlt){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px;margin:5px 0;border-bottom:1px solid #edf1f1;padding:3px 0}
#diagram .diagram-settings label.field:has([data-adjust])>.row,#diagram .diagram-settings label.field:has(#sunAz)>.row,#diagram .diagram-settings label.field:has(#sunAlt)>.row{grid-column:1/-1;margin:0}
#diagram .diagram-settings input[type=range]{min-height:32px}
#diagram .diagram-settings button[data-reset]{width:32px;min-height:30px}
#diagram .diagram-settings fieldset>.row:has(#finishStamp){position:sticky;bottom:0;background:white;padding:6px 0;margin:0;gap:5px;z-index:2}
#diagram .diagram-settings #finishStamp{flex:1;min-height:36px}
#diagram .diagram-settings #copyStamp,#diagram .diagram-settings #deleteStamp{min-height:36px}
#diagram .diagram-bottom-dock{position:relative;flex:none;border:1px solid #d2e0e1;background:white;border-radius:12px;padding:3px}
#diagram .diagram-editbar{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:3px;margin:0!important}
#diagram .diagram-editbar button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:0;background:transparent;border-radius:9px;min-height:49px;padding:4px 2px;color:#36535b;font-size:10px;white-space:nowrap}
#diagram .diagram-editbar button svg{width:21px;height:21px}
#diagram .diagram-editbar #addStamp{background:#37898b;color:white}
#diagram .diagram-editbar button.primary{background:#dcefee;color:#216d72}
#diagram .diagram-export[hidden]{display:none!important}
#diagram .diagram-export:not([hidden]){position:absolute;bottom:calc(100% + 6px);right:0;z-index:42;display:grid;gap:4px;background:white;padding:6px;border:1px solid #cbdcde;border-radius:10px;min-width:145px;box-shadow:0 6px 20px #17343e24}
#diagram .diagram-export button{min-height:39px;justify-content:flex-start;padding:7px 10px}
#diagram .diagram-layer-controls:not([hidden]){position:absolute;bottom:70px;left:8px;right:8px;z-index:35;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 7px;padding:9px;background:white;border:1px solid #cbdcde;border-radius:12px;box-shadow:0 6px 20px #17343e24;max-height:55%;overflow:auto}
#diagram .diagram-layer-heading{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;color:#246e74;font-size:13px;padding:0 3px 3px}
#diagram .diagram-layer-heading button{width:30px;min-height:28px;padding:0;border:0;background:#edf3f3;font-size:19px}
#diagram .diagram-layer-controls label{display:flex;align-items:center;min-height:31px;padding:5px 7px;background:#f3f7f7;border-radius:7px;font-size:12px;gap:7px}
#diagram .diagram-layer-controls label:has(input:checked){background:#e5f2f1;color:#246e74}
#diagram .diagram-layer-controls input{width:14px;min-width:14px;height:14px;flex:0 0 14px}
#diagram #catalog:not([hidden]){top:auto;bottom:70px;left:8px;right:8px;max-height:62%;padding:9px;border-radius:13px;z-index:36}
#diagram #catalog .stamp-choices{gap:5px}
#diagram #catalog .stamp-choices button{min-height:78px;border-radius:9px;border:1px solid #e0e9e9}
@media(max-width:350px){#diagram .diagram-map-tools{gap:1px}#diagram .diagram-map-tools #undoDiagram,#diagram .diagram-map-tools #redoDiagram{flex-basis:25px}#diagram .diagram-zoom-group button{width:24px}#diagram .diagram-map-tools button{font-size:10px}}
@media(min-width:750px){#diagram .diagram-settings.has-settings{max-height:100%}#diagram .diagram-bottom-dock{max-width:640px;width:100%;align-self:center}#diagram .diagram-layer-controls:not([hidden]),#diagram #catalog:not([hidden]){left:auto;right:12px;width:min(420px,90%)}}
@media print{#diagram .diagram-bottom-dock,#diagram .diagram-layer-controls,#diagram #catalog{display:none!important}}
`;document.head.append(diagramDockCSS);const diagramLargeCSS=document.createElement('style');diagramLargeCSS.textContent=`
#diagram:not([hidden]){padding:4px;gap:4px}
#diagram .diagram-header{padding:0 5px;min-height:32px}
#diagram .diagram-tabbar{padding:0 3px}
#diagram .diagram-scene{padding:3px 4px;gap:4px}
#diagram .diagram-scene #ghostCameras{flex:none;min-height:36px;padding:4px 6px;font-size:11px;background:#e7efef;border:1px solid #d0dfe0;border-radius:8px;color:#36535b;white-space:nowrap}
#diagram .diagram-scene #ghostCameras.primary{background:#37898b;color:white;border-color:#37898b}
#diagram .diagram-scene #diagramCut{min-width:0;font-size:12px}
#diagram .diagram-scene select{min-height:36px}
#diagram .diagram-scene .diagram-layer-toggle{font-size:11px;gap:2px}
#diagram .diagram-work{gap:4px}
#diagram .diagram-view{min-height:0;gap:3px}
#diagram .stage{border-radius:9px}
#diagram .diagram-map-tools{padding:3px;gap:2px}
#diagram .diagram-map-tools button{min-height:44px;font-size:13px}
#diagram .diagram-map-tools #undoDiagram,#diagram .diagram-map-tools #redoDiagram{flex-basis:34px;font-size:23px}
#diagram .diagram-zoom-group button{width:32px;min-height:44px;font-size:22px}
#diagram .diagram-settings.has-settings{max-height:55%;padding:7px}
#diagram .diagram-settings legend{font-size:15px}
#diagram .diagram-settings .field{font-size:14px;gap:3px}
#diagram .diagram-settings label.field:has([data-adjust]){margin:5px 0;padding:4px 0}
#diagram .diagram-settings input[type=range]{min-height:44px}
#diagram .diagram-settings input[type=range]::-webkit-slider-thumb{width:24px;height:24px}
#diagram .diagram-settings button[data-reset]{width:42px;min-height:40px;font-size:18px}
#diagram .diagram-settings input:not([type=range]):not([type=checkbox]):not([type=color]),#diagram .diagram-settings select{min-height:40px;font-size:16px}
#diagram .diagram-settings #finishStamp,#diagram .diagram-settings #copyStamp,#diagram .diagram-settings #deleteStamp{min-height:44px;font-size:14px}
#diagram .diagram-editbar button{min-height:54px;font-size:12px;gap:3px}
#diagram .diagram-editbar button svg{width:24px;height:24px}
#diagram .diagram-layer-controls:not([hidden]),#diagram #catalog:not([hidden]){bottom:76px;left:4px;right:4px;max-height:70%}
#diagram .diagram-layer-controls label{min-height:42px;font-size:14px}
#diagram #catalog .stamp-choices{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
#diagram #catalog .stamp-choices button{min-height:95px;font-size:13px}
#diagram #catalog .stamp-choices svg,#diagram #catalog .stamp-choices img{height:62px}
#diagram #catalog .row button{min-height:40px}
@media(max-width:350px){#diagram .diagram-map-tools #undoDiagram,#diagram .diagram-map-tools #redoDiagram{flex-basis:28px}#diagram .diagram-zoom-group button{width:26px}#diagram .diagram-map-tools button{font-size:11px}#diagram .diagram-scene{gap:3px}#diagram .diagram-scene #ghostCameras{padding:3px;font-size:10px}}
@media(min-width:750px){#diagram .diagram-settings.has-settings{max-height:100%;flex-basis:40%}#diagram .diagram-layer-controls:not([hidden]),#diagram #catalog:not([hidden]){left:auto;right:8px}}
`;document.head.append(diagramLargeCSS);const diagramPriorityCSS=document.createElement('style');diagramPriorityCSS.textContent=`
#diagram:not([hidden]){padding:5px 6px;gap:4px}
#diagram .diagram-header{min-height:30px}
#diagram .diagram-header h1{font-size:19px}
#diagram .diagram-work{position:relative;display:grid;grid-template-rows:minmax(0,1fr) minmax(0,30%);gap:5px;flex:1;min-height:0}
#diagram .diagram-work:has(.settings-collapsed){grid-template-rows:minmax(0,1fr) 36px}
#diagram .diagram-view{display:flex;flex-direction:column;min-height:0;min-width:0;width:100%;gap:3px}
#diagram .diagram-view .stage{flex:1 1 0;min-height:0;width:100%}
#diagram .diagram-overview-options{display:flex;align-items:center;justify-content:space-between;gap:6px;flex:none}#diagram .diagram-overview-options>label{display:flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap}#diagram .diagram-camera-mode{display:flex;gap:2px;border:1px solid #d2e0e1;border-radius:8px;padding:2px;background:#f4f8f8}#diagram .diagram-camera-mode button{min-height:32px;padding:4px 10px;font-size:12px;white-space:nowrap;border:0;border-radius:5px;background:transparent;color:#52666b}#diagram .diagram-camera-mode button.primary{background:#dcefee;color:#216d72;font-weight:600}#diagram .diagram-map-tools{flex:none}
#diagram .diagram-map-tools button{min-height:38px}
#diagram .diagram-zoom-group button{min-height:38px}
#diagram .diagram-settings.has-settings,#diagram .diagram-settings.idle-settings{position:static;display:flex;flex-direction:column;width:auto;min-height:0;max-height:none;min-width:0;overflow:hidden;padding:0;border:1px solid #d1e0e1;border-radius:10px;background:white;box-shadow:none}
#diagram #diagramSettingsFold{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;width:100%;min-height:34px;padding:6px 9px;background:#e7f0f0;color:#246e74;border:0;border-radius:0;font-size:13px;text-align:left;font-weight:650}
#diagram #diagramSettingsFold span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#diagram #diagramSettingsFold span:last-child{font-size:11px;white-space:nowrap;flex:none;font-weight:500}
#diagram .diagram-settings-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 8px 6px;scrollbar-width:thin}
#diagram .diagram-settings.settings-collapsed .diagram-settings-scroll{display:none}
#diagram .diagram-inspector-empty{height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:5px;color:#617a80;padding:6px;font-size:12px}
#diagram .diagram-inspector-empty strong{font-size:13px;color:#36535b}
#diagram .diagram-inspector-empty small{font-size:10px;color:#819499}
#diagram .diagram-settings-scroll fieldset{padding:4px 2px;border:0}
#diagram .diagram-settings-scroll legend{font-size:13px}
#diagram .diagram-settings-scroll label.field:has([data-adjust]),#diagram .diagram-settings-scroll label.field:has(#sunAz),#diagram .diagram-settings-scroll label.field:has(#sunAlt){display:grid;grid-template-columns:minmax(72px,1fr) auto minmax(100px,1.5fr);align-items:center;gap:5px;margin:0;padding:2px 0;border-bottom:1px solid #eaf0f0;font-size:12px}
#diagram .diagram-settings-scroll label.field:has([data-adjust])>.row,#diagram .diagram-settings-scroll label.field:has(#sunAz)>.row,#diagram .diagram-settings-scroll label.field:has(#sunAlt)>.row{grid-column:3;gap:4px;margin:0}
#diagram .diagram-settings-scroll input[type=range]{min-width:0;min-height:40px;margin:0}
#diagram .diagram-settings-scroll button[data-reset],#diagram .diagram-settings-scroll #sunAzReset,#diagram .diagram-settings-scroll #sunAltReset{width:30px;min-width:30px;min-height:36px;padding:0;font-size:16px}
#diagram .diagram-settings-scroll .field{font-size:13px}
#diagram .diagram-settings-scroll #finishStamp,#diagram .diagram-settings-scroll #copyStamp,#diagram .diagram-settings-scroll #deleteStamp{min-height:40px;font-size:13px}
#diagram .diagram-settings-scroll fieldset>.row:has(#finishStamp){bottom:-6px}
#diagram .diagram-editbar button{min-height:49px;font-size:11px}
#diagram .diagram-editbar button svg{width:22px;height:22px}
@media(max-height:680px) and (max-width:749px){#diagram .diagram-work{grid-template-rows:minmax(0,1fr) minmax(0,27%)}#diagram .diagram-settings-scroll{padding:2px 6px}#diagram .diagram-editbar button{min-height:44px}#diagram .diagram-map-tools button{min-height:34px}}
@media(min-width:750px){#diagram .diagram-work{grid-template-columns:minmax(0,1fr) minmax(250px,32%);grid-template-rows:minmax(0,1fr)}#diagram .diagram-work:has(.settings-collapsed){grid-template-columns:minmax(0,1fr) 150px;grid-template-rows:minmax(0,1fr)}#diagram .diagram-settings-scroll label.field:has([data-adjust]),#diagram .diagram-settings-scroll label.field:has(#sunAz),#diagram .diagram-settings-scroll label.field:has(#sunAlt){grid-template-columns:minmax(0,1fr) auto}#diagram .diagram-settings-scroll label.field:has([data-adjust])>.row,#diagram .diagram-settings-scroll label.field:has(#sunAz)>.row,#diagram .diagram-settings-scroll label.field:has(#sunAlt)>.row{grid-column:1/-1}}
@media print{#diagram .diagram-settings{display:none!important}}
`;document.head.append(diagramPriorityCSS);const diagramInspectorFix=document.createElement('style');diagramInspectorFix.textContent=`
#diagram .diagram-work{grid-template-rows:minmax(0,1fr) minmax(0,40%);gap:4px}
#diagram .diagram-work:has(.settings-collapsed){grid-template-rows:minmax(0,1fr) 36px}
#diagram .diagram-inspector-head{display:flex;align-items:center;flex:none;min-height:36px;background:#e7f0f0;padding:2px 4px;gap:4px}
#diagram #diagramSettingsFold{flex:1;min-width:0;width:auto;min-height:32px;padding:4px 5px;border-radius:6px;background:transparent}
#diagram .diagram-inspector-actions{display:flex;align-items:center;gap:4px;flex:none}
#diagram .diagram-inspector-actions button{min-height:32px;padding:3px 8px;font-size:12px;border-radius:6px;white-space:nowrap}
#diagram .diagram-inspector-actions #finishStamp{min-height:32px;flex:none}
#diagram .diagram-settings-scroll{padding:4px 8px 6px;overscroll-behavior:contain}
#diagram .diagram-settings-scroll fieldset{padding:0 2px 3px}
#diagram .diagram-settings-scroll fieldset:has([data-adjust])>legend{display:none}
#diagram .diagram-settings-scroll label.field:has([data-adjust]),#diagram .diagram-settings-scroll label.field:has(#sunAz),#diagram .diagram-settings-scroll label.field:has(#sunAlt){grid-template-columns:minmax(65px,.85fr) minmax(32px,auto) minmax(100px,1.6fr);gap:5px;min-height:42px;padding:0;font-size:13px}
#diagram .diagram-settings-scroll label.field:has([data-adjust]) output{text-align:right}
#diagram .diagram-settings-scroll input[type=range]{min-height:42px}
#diagram .diagram-settings-scroll button[data-reset]{min-height:36px;width:34px}
#diagram .diagram-header{min-height:26px}
#diagram .diagram-header h1{font-size:17px}
#diagram .diagram-tab button{min-height:28px}
#diagram .diagram-tabs{padding:2px}
#diagram #newDiagramTab{min-height:32px}
#diagram .diagram-scene{padding:2px 4px}
#diagram .diagram-map-tools{padding:2px}
#diagram .diagram-map-tools button,#diagram .diagram-zoom-group button{min-height:35px}
#diagram .diagram-editbar button{min-height:45px;font-size:11px;gap:2px}
@media(min-width:750px){#diagram .diagram-work{grid-template-columns:minmax(0,1fr) minmax(285px,37%);grid-template-rows:minmax(0,1fr)}#diagram .diagram-work:has(.settings-collapsed){grid-template-columns:minmax(0,1fr) 230px;grid-template-rows:minmax(0,1fr)}#diagram .diagram-settings-scroll label.field:has([data-adjust]),#diagram .diagram-settings-scroll label.field:has(#sunAz),#diagram .diagram-settings-scroll label.field:has(#sunAlt){grid-template-columns:minmax(0,1fr) auto}#diagram .diagram-settings-scroll label.field:has([data-adjust])>.row,#diagram .diagram-settings-scroll label.field:has(#sunAz)>.row,#diagram .diagram-settings-scroll label.field:has(#sunAlt)>.row{grid-column:1/-1}}
`;document.head.append(diagramInspectorFix);const customCSS=document.createElement('style');customCSS.textContent='.custom-stamp-dialog{width:min(94vw,440px);max-height:82dvh;overflow:auto;border:1px solid #b6cecf;border-radius:10px;padding:12px;background:#f5f9fa;color:#17343e}.custom-stamp-dialog .field{display:block;margin:5px 0;font-size:12px}.custom-stamp-dialog h3{font-size:14px;margin:5px 0}.custom-source-list{max-height:140px;overflow:auto}.custom-source-list label{display:flex;align-items:center;gap:5px;padding:4px;font-size:12px}.custom-stamp-dialog::backdrop{background:#0005}';document.head.append(customCSS);

const projectKeys=['cine-factor-settings','cine-factor-photos-v2','cine-factor-memo-photos-v8',CUSTOM_KEY];
const projectMagic='NOGGY-PROJECT-1\n';
const projectProgress=msg=>{$('projectProgress').textContent=msg};
let projectBusy=false;
function projectLock(on){projectBusy=on;for(let id of ['exportFolder','exportProject','importProject','closeProjectDialog','projectFileName'])$(id).disabled=on}
function projectMediaSnapshot(){return new Promise(async(resolve,reject)=>{try{let db=await dbp,t=db.transaction('media','readonly'),out=[],q=t.objectStore('media').openCursor();q.onsuccess=()=>{let c=q.result;if(c){if(c.value instanceof Blob)out.push({id:c.key,blob:c.value});c.continue()}};t.oncomplete=()=>resolve(out);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)}catch(e){reject(e)}})}
function projectMediaReplace(entries,json){return new Promise(async(resolve,reject)=>{try{let db=await dbp,t=db.transaction('media','readwrite'),store=t.objectStore('media');store.clear();for(let e of entries)store.put(e.blob,e.id);store.put(json,projectStateID);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)}catch(e){reject(e)}})}
function projectName(){let n=$('projectFileName').value.trim()||state.project||'Noggy Assist';return n.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)||'Noggy Assist'}
async function createProjectArchive(){flushCustomView();for(let id of ['mainMedia','subMedia'])$(id)?._saveFileView?.();save();let project=clone({...state,dataManual:[...manualFields]}),settings=Object.fromEntries(projectKeys.map(k=>[k,localStorage.getItem(k)]));let entries=await projectMediaSnapshot();let manifest={format:'Noggy Assist',version:1,savedAt:new Date().toISOString(),name:projectName(),project,settings,media:entries.map(e=>({id:e.id,size:e.blob.size,type:e.blob.type,name:e.blob.name||'',lastModified:e.blob.lastModified||0}))};let header=new TextEncoder().encode(JSON.stringify(manifest));if(header.byteLength>0xffffffff)throw Error('プロジェクト情報が大きすぎます');let len=new Uint8Array(4);new DataView(len.buffer).setUint32(0,header.byteLength,true);return new Blob([projectMagic,len,header,...entries.map(e=>e.blob)],{type:'application/octet-stream'})}
async function readProjectArchive(file){let magic=new TextEncoder().encode(projectMagic),prefix=new Uint8Array(await file.slice(0,magic.length+4).arrayBuffer());if(prefix.length!==magic.length+4||!magic.every((x,i)=>prefix[i]===x))throw Error('Noggy Assist のプロジェクトファイルではありません');let len=new DataView(prefix.buffer).getUint32(magic.length,true),offset=magic.length+4+len;if(len===0||len>64*1024*1024||offset>file.size)throw Error('プロジェクト情報が破損しています');let h=JSON.parse(await file.slice(magic.length+4,offset).text());if(h.format!=='Noggy Assist'||h.version!==1||!h.project||typeof h.project!=='object'||!Array.isArray(h.project.records)||!Array.isArray(h.project.stamps)||!Array.isArray(h.project.files)||!h.project.data||!h.project.diagram||!Array.isArray(h.media)||!h.settings||typeof h.settings!=='object')throw Error('対応していないプロジェクト形式です');for(let k of projectKeys){let v=h.settings[k];if(v!==null&&v!==undefined){if(typeof v!=='string')throw Error('設定データが不正です');JSON.parse(v)}}let entries=[],ids=new Set();for(let e of h.media){if(typeof e.id!=='string'||e.id===projectStateID||ids.has(e.id)||!Number.isSafeInteger(e.size)||e.size<0||offset+e.size>file.size)throw Error('添付資料の情報が不正です');ids.add(e.id);let b=file.slice(offset,offset+e.size,typeof e.type==='string'?e.type:'');if(e.name)b=new File([b],String(e.name),{type:b.type,lastModified:Number(e.lastModified)||0});entries.push({id:e.id,blob:b});offset+=e.size}if(offset!==file.size)throw Error('ファイルの長さが一致しません');return {h,entries}}
$('projectSave').onclick=()=>{if(projectBusy)return;$('projectFileName').value='';projectProgress('');$('projectDialog').showModal()};
$('closeProjectDialog').onclick=()=>{if(!projectBusy)$('projectDialog').close()};
$('projectDialog').addEventListener('cancel',e=>{if(projectBusy)e.preventDefault()});
$('exportProject').onclick=async()=>{if(projectBusy)return;projectLock(true);projectProgress('全ページと添付資料をまとめています…');try{let blob=await createProjectArchive(),name=projectName()+'_'+new Date().toLocaleDateString('sv-SE')+'.noggy',file=new File([blob],name,{type:blob.type});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:name});projectProgress('共有メニューを閉じました。保存先を確認してください。')}catch(e){if(e.name==='AbortError'){projectProgress('保存操作をキャンセルしました');return}download(blob,name);projectProgress('ダウンロードを開始しました')}}else{download(blob,name);projectProgress('ダウンロードを開始しました。ファイルアプリで確認してください。')}}catch(e){projectProgress('保存失敗：'+(e.message||'端末の空き容量を確認してください'))}finally{projectLock(false)}};

const zipCRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
async function makeProjectZIP(entries){let parts=[],central=[],offset=0,cs=0,encoder=new TextEncoder();if(entries.length>65535)throw Error('ZIPファイル数上限');for(let [name,data] of entries){let b=data instanceof Blob?data:new Blob([data]),n=encoder.encode(name);if(n.length>65535||b.size>0xffffffff||offset+30+n.length+b.size>0xffffffff)throw Error('ZIPの4GB上限を超えています');let c=0xffffffff;for(let off=0;off<b.size;off+=1048576){for(let x of new Uint8Array(await b.slice(off,off+1048576).arrayBuffer()))c=zipCRC[(c^x)&255]^(c>>>8)}let crc=(c^0xffffffff)>>>0,h=new Uint8Array(30),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,b.size,true);v.setUint32(22,b.size,true);v.setUint16(26,n.length,true);let d=new Uint8Array(46),w=new DataView(d.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,b.size,true);w.setUint32(24,b.size,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);parts.push(h,n,b);central.push(d,n);offset+=30+n.length+b.size;cs+=46+n.length}if(offset+cs+22>0xffffffff)throw Error('ZIPの4GB上限を超えています');let end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,cs,true);e.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:'application/zip'})}
function folderSafe(n){return String(n||'無題').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+|\.+$/g,'_').slice(0,100)||'無題'}
function folderHTML(title,body){return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>body{font:15px system-ui,sans-serif;color:#17343e;margin:20px;max-width:1000px}h1,h2{color:#327b80}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #cbdcde;padding:7px;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#e7f1f1}img{max-width:100%;height:auto}a{color:#246e74}section{break-before:page}p{white-space:pre-wrap}</style><h1>'+esc(title)+'</h1>'+body+'</html>'}
function folderTable(d){return '<table><tbody>'+Object.entries(d||{}).map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+esc(typeof v==='object'?JSON.stringify(v):v)+'</td></tr>').join('')+'</tbody></table>'}
function folderCSV(rows){let keys=[...new Set(rows.flatMap(r=>Object.keys(r)))],cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';return '\ufeff'+[keys.map(cell).join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n')}
function folderDiagram(t){let old=[state.stamps,state.diagram,overview,cross,diagramCut,selectedStamp];try{state.stamps=t.stamps;state.diagram=t.diagram;overview=false;cross=false;diagramCut='';selectedStamp='';let d=t.diagram,a=d.angle||0,stamps=t.stamps.slice().sort((x,y)=>stampLayer(x)-stampLayer(y)),body='<g transform="rotate('+a+' 200 200)">'+stamps.map(i=>stampSVG(i)).join('')+'</g>',temp=document.createElementNS('http://www.w3.org/2000/svg','svg');temp.setAttribute('width','400');temp.setAttribute('height','400');temp.style.cssText='position:fixed;left:-20000px;top:0;pointer-events:none';temp.innerHTML=body;document.body.append(temp);let box;try{box=temp.firstElementChild.getBBox()}finally{temp.remove()}let side=Math.max(box.width,box.height,400)+80,x=box.width?box.x+(box.width-side)/2:0,y=box.height?box.y+(box.height-side)/2:0;return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="'+[x,y,side,side].join(' ')+'"><rect x="'+x+'" y="'+y+'" width="'+side+'" height="'+side+'" fill="white"/>'+body+'</svg>'}finally{[state.stamps,state.diagram,overview,cross,diagramCut,selectedStamp]=old}}
async function createProjectFolder(){flushCustomView();for(let id of ['mainMedia','subMedia'])$(id)?._saveFileView?.();save();let root=folderSafe(projectName())+'/',files=[],used=new Set(),add=(path,data)=>{let p=root+path;if(used.has(p)){let n=2,base=p;while(used.has(p))p=base+'_'+n++}used.add(p);files.push([p,data]);return p.slice(root.length)},read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}},dataURL=async x=>{if(typeof x!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/.test(x))return null;return (await fetch(x)).blob()},media=await projectMediaSnapshot(),mediaPaths=new Map(),fileNames=new Map((state.files||[]).map(f=>[f.id,f.name]));
for(let e of media){let name=folderSafe(fileNames.get(e.id)||e.blob.name||e.id+(e.blob.type==='image/png'?'.png':e.blob.type==='image/jpeg'?'.jpg':'.bin'));mediaPaths.set(e.id,add('05_資料・添付/'+folderSafe(e.id)+'_'+name,e.blob))}
let photosHTML=photos=>(photos||[]).map(p=>mediaPaths.has(p.id)?'<p><a href="../'+esc(mediaPaths.get(p.id).split('/').map(encodeURIComponent).join('/'))+'">'+esc(p.name||'添付画像')+'</a></p>':'').join('');
let factor=read('cine-factor-settings')||{},fp=read('cine-factor-photos-v2')||{},fm=read('cine-factor-memo-photos-v8')||[],factorBody='<h2>基準 A</h2>'+folderTable(factor.a)+'<h2>比較 B</h2>'+folderTable(factor.b)+'<h2>備考</h2><p>'+esc(factor.memo||'')+'</p>';for(let [key,pic] of Object.entries(fp.pics||{})){let b=await dataURL(pic);if(b){let name='比較写真_'+folderSafe(key)+'.'+(b.type==='image/png'?'png':'jpg');add('01_ファクター/'+name,b);factorBody+='<h2>'+esc(key==='a'?'基準 A':'比較 B')+'</h2><img src="'+encodeURIComponent(name)+'">'}}for(let [i,pic] of fm.entries()){let b=await dataURL(pic);if(b)add('01_ファクター/備考写真_'+(i+1)+'.jpg',b)}add('01_ファクター/露出比較.html',folderHTML('撮影ファクター',factorBody));
let frame=document.querySelector('#factor iframe');try{if(typeof frame?.contentWindow?.createReport==='function'){let b=await frame.contentWindow.createReport();add('01_ファクター/露出比較.png',b)}}catch(e){add('01_ファクター/画像出力について.txt','比較画像を生成できませんでした。HTMLと個別写真をご確認ください。')}
let current={...state.data,'案件名':editProjectName(),'撮影日':editShootDate()};add('02_撮影データ/入力中のデータ.html',folderHTML('撮影データ',folderTable(current)+photosHTML(state.dataPhotos)));let rows=(state.records||[]).map(r=>({...r.data,'案件名':r.data['案件名']??state.project,'撮影日':r.data['撮影日']??state.date,'除外':r.marked?'はい':'いいえ'}));add('03_撮影一覧/撮影一覧.csv',folderCSV(rows));add('03_撮影一覧/撮影一覧.html',folderHTML('撮影一覧',rows.map((d,i)=>'<section><h2>'+esc(d['Cut#']||'Cut')+' / Take '+esc(d.Take||'')+'</h2>'+folderTable(d)+photosHTML(state.records[i].photos)+(Object.hasOwn(state.records[i],'customMemo')?'<h3>カスタマイズ一覧 MEMO</h3><p>'+esc(state.records[i].customMemo)+'</p>':'')+(state.records[i].customCapture?.id?'<h3>カスタマイズ一覧 CAPTURE</h3>'+photosHTML([state.records[i].customCapture]):'')+'</section>').join('')));
for(let [i,t] of diagramTabs().entries()){let name=(i+1)+'_'+folderSafe(t.name);add('04_撮影配置図/'+name+'.svg',folderDiagram(t))}
add('05_資料・添付/資料一覧.html',folderHTML('資料一覧',(state.files||[]).map(f=>'<p><a href="'+esc(encodeURIComponent((mediaPaths.get(f.id)||'').split('/').pop()))+'">'+esc(f.name)+'</a></p>').join('')));add('05_資料・添付/書き込み・ページ構成.json',JSON.stringify({annotations:state.annotations,files:state.files},null,2));add('00_ご利用案内.txt','Noggy Assist プロジェクト閲覧用フォルダ\n案件名：'+(state.project||projectName())+'\n撮影日：'+(state.date||'')+'\n\nHTML・CSV・SVG・写真・原本資料を収録しています。\n資料の書き込みとページ構成はJSONに収録され、原本PDFには焼き込まれていません。\n全ページの編集を再開するには、別途 .noggy 形式で保存してください。\n');projectProgress('ZIPファイルを作成しています…');return makeProjectZIP(files)}
$('exportFolder').onclick=async()=>{if(projectBusy)return;projectLock(true);projectProgress('閲覧用のフォルダを作成しています…');try{let blob=await createProjectFolder(),name=projectName()+'_'+new Date().toLocaleDateString('sv-SE')+'.zip',file=new File([blob],name,{type:blob.type});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:name});projectProgress('共有メニューを閉じました。保存先を確認してください。')}catch(e){if(e.name==='AbortError'){projectProgress('保存操作をキャンセルしました');return}download(blob,name);projectProgress('ZIPのダウンロードを開始しました')}}else{download(blob,name);projectProgress('ZIPのダウンロードを開始しました。ファイルアプリで展開できます。')}}catch(e){projectProgress('保存失敗：'+(e.message||'端末の空き容量を確認してください'))}finally{projectLock(false)}};

$('importProject').onclick=()=>$('projectImportFile').click();
$('projectImportFile').onchange=async e=>{let file=e.target.files[0];e.target.value='';if(!file||projectBusy)return;projectLock(true);try{projectProgress('プロジェクトを確認しています…');let {h,entries}=await readProjectArchive(file);if(!confirm('「'+String(h.name||file.name)+'」を開きますか？ 現在のプロジェクトは上書きされます。必要な場合は先に保存してください。')){projectProgress('読み込みをキャンセルしました');return}let old=Object.fromEntries(projectKeys.map(k=>[k,localStorage.getItem(k)]));let frame=document.querySelector('#factor iframe');resetting=true;frame?.remove();await waitProjectWrites();try{for(let k of projectKeys){let v=h.settings[k];if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}await projectMediaReplace(entries,JSON.stringify({...fresh(),...h.project}));try{localStorage.removeItem(KEY)}catch(e){}clearFileRasters();await clearStoredFileRasters().catch(e=>console.warn('Project cache cleanup',e))}catch(err){for(let [k,v] of Object.entries(old)){try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){}}resetting=false;if(frame)$('factor').append(frame);throw err}location.reload()}catch(err){projectProgress('読み込み失敗：'+(err.message||'ファイルを確認してください'))}finally{projectLock(false)}};

$('newProject').onclick=()=>{$('ack').checked=false;$('clear').disabled=true;$('confirm').showModal()};$('ack').onchange=()=>{$('clear').disabled=!$('ack').checked};$('cancel').onclick=()=>$('confirm').close();async function resetProject(){if(transferBusy)return;resetting=true;$('clear').disabled=true;try{await waitProjectWrites();localStorage.setItem('cine-assist-reset-pending','1');document.querySelector('#factor iframe')?.remove();localStorage.removeItem(KEY);await mediaOp('readwrite',s=>s.clear());clearFileRasters();await clearStoredFileRasters().catch(e=>console.warn('Project cache cleanup',e));for(let key of [KEY,'cine-factor-settings','cine-factor-photos-v2','cine-factor-memo-photos-v8'])localStorage.removeItem(key);localStorage.removeItem('cine-assist-reset-pending');location.reload()}catch(e){$('status').textContent='初期化失敗';alert('初期化を完了できませんでした。再読み込みで再試行します。')}}$('clear').onclick=()=>{if($('ack').checked)resetProject()};if(localStorage.getItem('cine-assist-reset-pending')){resetProject()}else{renderData();tab(Math.max(0,Math.min(4,state.tab||0)))};if('serviceWorker'in navigator&&isSecureContext){
 const status=$('status');
 const showOfflineState=d=>{const label=d?.core?(d.pdf&&d.pdfResources?'オフライン準備済み（PDF用フォント・文字コード表を含む）':d.pdf?'オフライン起動準備済み（PDF追加データは準備中または未取得）':'オフライン起動準備済み（PDF閲覧用データは未取得）'):'オフライン準備未完了';status.title=label;status.setAttribute('aria-label',label);if(!projectSaveTask&&!projectWriteError&&!/失敗|エラー|容量/.test(status.textContent))status.textContent=d?.core?'端末内保存済み・'+label:label;};
 const checkOffline=()=>{const worker=navigator.serviceWorker.controller;if(!worker)return;const ch=new MessageChannel();const timer=setTimeout(()=>ch.port1.close(),8000);ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();showOfflineState(e.data)};try{worker.postMessage({type:'OFFLINE_CHECK'},[ch.port2])}catch{clearTimeout(timer);ch.port1.close()}};
 navigator.serviceWorker.addEventListener('message',e=>{if(e.source===navigator.serviceWorker.controller&&e.data?.type==='NOGGY_OFFLINE_READY')showOfflineState(e.data)});
 window.addEventListener('online',checkOffline);
 window.addEventListener('pageshow',checkOffline);
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(checkOffline).catch(()=>{status.title='オフライン利用の準備に失敗しました';if(!/失敗|エラー|容量/.test(status.textContent))status.textContent=status.title});
 navigator.serviceWorker.addEventListener('controllerchange',checkOffline);
 if(navigator.storage?.persist){const requestPersistence=()=>{navigator.storage.persist().catch(()=>{})};document.addEventListener('pointerup',requestPersistence,{once:true});}
}
const flushOnSuspend=()=>{if(resetting)return;try{flushCustomView();for(const id of ['mainMedia','subMedia'])$(id)?._saveFileView?.();save()}catch(e){$('status').textContent='保存失敗：作業内容を確認してください'}};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushOnSuspend()});
window.addEventListener('pagehide',flushOnSuspend);

// Native selection must not compete with custom drag and long-press interactions.
document.addEventListener('selectstart',e=>{if(!e.target.closest?.('input,textarea,[contenteditable="true"]'))e.preventDefault()});
document.addEventListener('contextmenu',e=>{if(!e.target.closest?.('input,textarea,[contenteditable="true"]'))e.preventDefault()});


// Manual cleaner only releases disposable render resources; never deletes
// IndexedDB, localStorage, saved media, annotations or the undo/redo history.
async function storageEstimate(){
 const out={usage:null,quota:null,persistent:null};
 try{const e=await navigator.storage?.estimate?.();if(Number.isFinite(e?.usage))out.usage=e.usage;if(Number.isFinite(e?.quota)&&e.quota>0)out.quota=e.quota}catch(e){console.warn('Storage estimate',e)}
 try{if(navigator.storage?.persisted)out.persistent=await navigator.storage.persisted()}catch{}
 return out;
}
async function rasterCacheStats(){
 const db=await rasterDatabase();
 return new Promise((resolve,reject)=>{
  const t=db.transaction('pages','readonly'),q=t.objectStore('pages').openCursor();let count=0,bytes=0;
  q.onsuccess=()=>{const cursor=q.result;if(cursor){count++;if(cursor.value instanceof Blob)bytes+=cursor.value.size;cursor.continue()}};
  t.oncomplete=()=>resolve({count,bytes});t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('cache scan aborted'));
 });
}
window.NoggyStorageInfo=async()=>{
 const [estimate,raster]=await Promise.all([storageEstimate(),rasterCacheStats().catch(()=>null)]);
 return {...estimate,raster};
};
window.NoggyCleanTransient=async()=>{
  if(resetting||projectBusy||transferBusy||cleanerBusy)throw Error('プロジェクトの保存・読み込み中は実行できません。');
  cleanerBusy=true;
  try{
   // Allow cleanup even when the current project cannot fit on disk.
   // Snapshot the active view first; no user data is deleted.
   for(const id of ['mainMedia','subMedia'])$(id)?._saveFileView?.();
   await waitProjectWrites();
   let photos=0,pdfPreviews=0;
   if(state.tab!==1)photos+=releaseDataPhotoPreviews();
   if(state.tab!==2)photos+=releaseListPreviews();
   for(const id of ['mainMedia','subMedia'])pdfPreviews+=$(id)?._trimFilePreviewCache?.()||0;
   if(state.tab!==4&&$('files').children.length)releaseFileView();
   pdfPreviews+=clearFileRasters();
   const raster=await rasterCacheStats().catch(()=>null);
   const diskPreviews=await clearStoredFileRasters();pdfPreviews+=diskPreviews;
   const saved=await saveCommitted();
   return {photos,pdfPreviews,diskPreviews,rasterBytes:raster?.bytes??null,saved};
  }finally{cleanerBusy=false}
};

const reloadNoticeKey='noggy-reload-notice-v1';
let reloadNoticeTimer=0;
function showReloadNotice(message,temporary=false){
 const el=$('reloadNotice');if(!el)return;
 clearTimeout(reloadNoticeTimer);el.textContent=message;el.hidden=!message;
 if(temporary)reloadNoticeTimer=setTimeout(()=>{el.hidden=true},6500);
}
function reloadDeadline(p,ms){
 let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('更新確認の応答がありません。')),ms)})]).finally(()=>clearTimeout(timer));
}
async function prepareReloadProject(){
 if(resetting||projectBusy||transferBusy||cleanerBusy)throw Error('保存・転記・整理の処理中は再読み込みできません。');
 document.activeElement?.blur?.();
 const frame=document.querySelector('#factor iframe');
 const prepare=frame?.contentWindow?.NoggyFactorPrepareReload;
 if(typeof prepare==='function'){const r=prepare();if(!r?.ok)throw Error(r?.reason||'ファクターの保存に失敗しました。')}
 flushCustomView();
 for(const id of ['mainMedia','subMedia'])if($(id)?._saveFileView?.()===false)throw Error('作業内容を保存できませんでした。');
 if(!await saveCommitted())throw Error('撮影データを保存できなかったため、再読み込みを中止しました。クリーナーやプロジェクト保存を利用してください。');
}
async function findWaitingUpdate(reg){
 if(navigator.onLine===false)return null;
 let candidate=reg.installing,reported=false;
 const onFound=()=>{candidate=reg.installing||candidate;reported=true;showReloadNotice('最新版のファイルを取得中…')};
 reg.addEventListener('updatefound',onFound);
 try{
  // Always check the server, even if an older update is already waiting.
  await reloadDeadline(reg.update(),120000);
  const end=Date.now()+120000;
  while(true){
   const installing=reg.installing;
   if(installing){candidate=installing;if(!reported){reported=true;showReloadNotice('最新版のファイルを取得中…')}}
   else if(candidate?.state==='redundant'&&candidate!==reg.active){throw Error('最新版の取得に失敗しました。現在のバージョンを維持しました。')}
   else if(reg.waiting)return reg.waiting;
   else if(!candidate||candidate===reg.active||candidate.state==='activated')return null;
   if(Date.now()>=end)throw Error('最新版の取得が完了していません。作業内容は保存されています。通信状況を確認して再度更新してください。');
   await new Promise(resolve=>setTimeout(resolve,150));
  }
 }finally{reg.removeEventListener('updatefound',onFound)}
}
function requestWorkerActivation(worker,sw){
 return new Promise((resolve,reject)=>{
  const old=sw.controller,channel=new MessageChannel();let result=null,done=false;
  const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);sw.removeEventListener('controllerchange',check);channel.port1.close();if(err)reject(err);else resolve(value)};
  const check=()=>{if(result?.ok&&sw.controller===worker&&sw.controller!==old)finish(null,result)};
  const timer=setTimeout(()=>{check();if(!done)finish(Error('更新の切り替えを確認できませんでした。作業内容は保存されています。別の画面を閉じてから再度お試しください。'))},30000);
  sw.addEventListener('controllerchange',check);
  channel.port1.onmessage=e=>{
   result=e.data;if(!result?.ok){finish(Error(result?.reason||'更新を適用できませんでした。'));return}check();
  };
  try{worker.postMessage({type:'NOGGY_APPLY_UPDATE'},[channel.port2]);check()}catch(e){finish(e)}
 });
}
async function reloadWithSavedProject(){
 showReloadNotice('作業内容を保存中…');
 await prepareReloadProject();
 const sw=navigator.serviceWorker;
 if(navigator.onLine===false)throw Error('オフラインのため最新版を取得できません。作業内容は保存されています。');
 if(!sw||!isSecureContext)throw Error('この環境ではアプリの更新を確認できません。');
 showReloadNotice('最新版を確認中…');
 const reg=await reloadDeadline(sw.getRegistration(),15000)||await reloadDeadline(sw.register('./sw.js',{updateViaCache:'none'}),15000);
 const waiting=await findWaitingUpdate(reg);
 // Save again immediately before consenting to a controller change.
 await prepareReloadProject();
 let notice='最新版を確認して再読み込みしました。';
 if(waiting){
  showReloadNotice('最新版に切り替え中…');
  const result=await requestWorkerActivation(waiting,sw);
  if(sw.controller!==waiting||waiting.state==='redundant')throw Error('最新版への切り替えを確認できませんでした。作業内容は保存されています。');
  notice='最新版に更新しました。'+(result.version?'（'+String(result.version).replace('cine-assist-dev-','')+'）':'');
 }
 try{sessionStorage.setItem(reloadNoticeKey,notice)}catch{}
 showReloadNotice('最新版を読み込み中…');
 location.reload();
}
const reloadButton=$('reloadApp');
if(reloadButton){
 reloadButton.disabled=false;
 try{const notice=sessionStorage.getItem(reloadNoticeKey);sessionStorage.removeItem(reloadNoticeKey);if(notice)showReloadNotice(notice,true)}catch{}
 reloadButton.onclick=async()=>{
  if(reloadButton.disabled)return;
  reloadButton.disabled=true;reloadButton.setAttribute('aria-busy','true');
  const targets=[document.querySelector('main'),$('nav'),...document.querySelectorAll('.project-header-actions > :not(#reloadApp)')].filter(Boolean);
  const previous=targets.map(el=>el.inert);
  targets.forEach(el=>el.inert=true);
  try{await reloadWithSavedProject()}
  catch(e){targets.forEach((el,i)=>el.inert=previous[i]);reloadButton.disabled=false;reloadButton.removeAttribute('aria-busy');showReloadNotice(e.message||'更新を中止しました。',true);alert(e.message||'更新を中止しました。')}
 };
}

})().catch(e=>{console.error('Noggy Assist startup',e);const status=document.getElementById('status');if(status){status.textContent='起動失敗：保存データを読み込めません。';status.dataset.error='true'}alert('保存データの読み込みに失敗しました。データは削除していません。別のタブを閉じ、再読み込みしてください。')});
