(()=>{'use strict';
// Local template recognizer; no network, model downloads or background processing.
const templates={'0':['5,0 1,2 0,6 1,9 5,10 9,8 10,4 8,1 5,0'],'1':['2,3 5,0 5,10','5,0 5,10'],'2':['0,2 2,0 7,0 10,2 9,4 0,10 10,10'],'3':['0,0 8,0 10,2 6,5 10,7 9,10 0,10'],'4':['7,0 0,6 10,6','7,0 0,6 10,6|7,0 7,10','0,0 0,6 10,6|7,0 7,10'],'5':['10,0 0,0 0,5 7,5 10,7 8,10 0,10'],'6':['9,0 4,1 0,5 0,8 3,10 8,10 10,7 8,5 3,5 0,7'],'7':['0,0 10,0 3,10'],'8':['5,5 0,2 2,0 8,0 10,2 5,5 0,8 2,10 8,10 10,8 5,5'],'9':['10,5 7,0 2,0 0,3 2,6 7,6 10,3 9,7 5,10'],'-':['0,5 10,5'],'+':['0,5 10,5|5,0 5,10'],'/':['0,10 10,0']};
delete templates['4'][0];delete templates['/'];
templates['2'].push('0,2 3,0 7,0 10,3 8,5 1,10 10,9');
templates['3'].push('1,1 5,0 8,1 7,3 3,5 8,5 10,7 7,9 1,10');
templates['9'].push('9,2 6,0 2,1 0,4 2,6 5,6 9,2 8,6 6,10');
templates['8'].push('8,0 4,2 1,5 3,8 7,10 9,8 8,5 4,3 2,1 6,0','9,0 3,4 0,8 3,10 7,9 9,6 6,4 2,2 7,0');
templates['4'].push('8,0 1,6 10,6|8,1 8,10');
const box=s=>{let p=s.flat(),x=p.map(p=>p[0]),y=p.map(p=>p[1]);return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]};
function features(s){let [x,y,X,Y]=box(s),w=X-x,h=Y-y,m=Math.max(w,h,1),p=[];for(let a of s){if(a.length===1)p.push(a[0]);for(let i=1;i<a.length;i++){let u=a[i-1],v=a[i],n=Math.max(1,Math.ceil(Math.hypot(v[0]-u[0],v[1]-u[1])/m*24));for(let j=0;j<=n;j++)p.push([u[0]+(v[0]-u[0])*j/n,u[1]+(v[1]-u[1])*j/n])}}return p.map(q=>[(q[0]-x-w/2)/m,(q[1]-y-h/2)/m])}
function score(a,b){
  function directed(from,to){
    let sum=0;
    for(const [x,y] of from){
      let nearest=Infinity;
      for(const [u,v] of to){
        const d=(x-u)**2+(y-v)**2;
        if(d<nearest)nearest=d;
        if(nearest===0)break;
      }
      sum+=nearest;
    }
    return sum/from.length;
  }
  return directed(a,b)+directed(b,a);
}
const numericOption=v=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\/\d+(?:\.\d+)?)?$/.test(v);const numericSelect=e=>e instanceof HTMLSelectElement&&!e.disabled&&!e.hasAttribute('data-cut-hour')&&!e.hasAttribute('data-cut-minute')&&!e.hasAttribute('data-noggy-text-select')&&(['mm数','END mm数/Z値'].includes(e.dataset.dselect)||(Array.from(e.options).some(o=>numericOption(o.value))&&Array.from(e.options).every(o=>numericOption(o.value)||['','__clear__','__manual__','__current_manual__','manual'].includes(o.value))));const eligible=e=>e instanceof HTMLInputElement&&!e.disabled&&(!e.readOnly||e.dataset.noggyIdle==='1')&&(e.type==='number'||['numeric','decimal'].includes(e.inputMode));

let panel=null,target=null,canvas=null,ctx=null,strokes=[],active=null,timer=0,value='',display=null,error=null,committing=false;
function close(){stopRecognition(true);inkReady=false;canvas?._inkBinding?.dispose();lastGroups=[];lastResult='';corrected=false;clearTimeout(timer);panel?.remove();panel=null;target=null;canvas=null;ctx=null;strokes=[];active=null}
function feetInkRaw(v){return String(v??'').replace(/['′]/,'.').replace(/["″]$/,'')}
function feetInkValid(v){return v===''||/^\d+(?:\.\d{1,2})?$/.test(v)&&Number(v.split('.')[1]||0)<=11}
function feetInkDisplay(v){if(!v||!feetInkValid(v))return v;const [ft,inch='0']=v.split('.');return ft+"'"+Number(inch)+'"'}
function show(v){value=v;display.style.whiteSpace='pre-wrap';display.textContent=(target?.dataset.inkFeet==='1'?feetInkDisplay(v):v)||'—';error.textContent='';let e=panel?.querySelector('[data-ink-correction]');if(e)e.textContent=v||'—'}
function wipe(){stopRecognition();inkReady=false;canvas?._inkBinding?.reset();panel?.querySelector('[data-ink-candidates]')?.replaceChildren();clearTimeout(timer);strokes=[];active=null;ctx?.clearRect(0,0,canvas.width,canvas.height)}
// Quantized logistic classifier trained on sklearn handwritten digits, 8x8.
const weights=Int8Array.from(atob('AAAAAAAAAAAA/+YgAuAAAAD9+BQVGwAAAPwl4LYrAAAA+yvXuykAAAD1/ggNEAAAAPzhDwfgAAAAAAAAAAAAAA8AAAAAAAAAAAADD6vDHgAAAP/BIEDkAAAAAiA/FQoAAAD9DAn7+QAAAP7sNwfCAAAABRIDHDwAAAAAAAAAAAAA3QAAAAAAAAAAAAgSEfQEAAAAEhIGHAIAAAAHoK75+AAAAAC89sy0AAAABSZSE/wAAAAEDQcnQAAAAAAAAAAAAAAJAAAAAAAAAAAA/yshPwEAAAAF+dANCQAAAAWy3vakAAAAAP3nF/4AAAAA8r4dMgAAAP4sEwwVAAAAAAAAAAAAABAAAAAAAAAAAAD81pzUxgAAAAL49vjhAAAAEjkO7zEAAAAMExEuNwAAAAMGPhzfAAAAAOm/wMMAAAAAAAAAAAAAWgAAAAAAAAAAAPoZJypVAAAA8P4pscEAAADzJhXu2AAAAP314e0tAAAA/MLOBgMAAAD9Bzf34QAAAAAAAAAAAAD6AAAAAAAAAAAAAMkN6fQAAAAB7gGz3AAAAAkTCvTdAAAAETQhGhIAAAAHHBoCQAAAAAHc+w8qAAAAAAAAAAAAANsAAAAAAAAAAAADGiEgEAAAAAL79BgNAAAA+u/JGx8AAAD+DBQqJAAAAAQEENLeAAAABAXLq9AAAAAAAAAAAAAAEgAAAAAAAAAAAPnz8wzoAAAA7zPp+UUAAADx3DMN9wAAAPrnNx2hAAAA+zng9iUAAAD8/fEY/QAAAAAAAAAAAADrAAAAAAAAAAAABAog9PUAAAAJK/kVJwAAAP0sLE00AAAA9uHm6/EAAAAD3pvO2gAAAAAHJyD0AAAAAAAAAAAAANE='),c=>c.charCodeAt(0));
function learned(g){let [x,y,X,Y]=box(g),w=Math.max(1,X-x),h=Math.max(1,Y-y),m=Math.max(w,h),c=document.createElement('canvas');c.width=c.height=64;let p=c.getContext('2d');p.strokeStyle='white';p.fillStyle='white';p.lineWidth=7;p.lineCap='round';p.lineJoin='round';let W=Math.max(1,Math.round(w*6/m))*8,H=Math.max(1,Math.round(h*6/m))*8,ox=Math.floor((64-W)/16)*8,oy=Math.floor((64-H)/16)*8;for(let a of g){p.beginPath();a.forEach(([u,v],i)=>{let xx=ox+4+(u-x)/w*Math.max(0,W-8),yy=oy+4+(v-y)/h*Math.max(0,H-8);if(i)p.lineTo(xx,yy);else p.moveTo(xx,yy)});p.stroke()}let d=p.getImageData(0,0,64,64).data,f=[];for(let j=0;j<8;j++)for(let i=0;i<8;i++){let sum=0;for(let a=0;a<8;a++)for(let b=0;b<8;b++)sum+=d[((j*8+a)*64+i*8+b)*4+3];f.push(sum/16320)}return Array.from({length:10},(_,i)=>[String(i),weights[i*65+64]+f.reduce((a,v,j)=>a+v*weights[i*65+j],0)]).sort((a,b)=>b[1]-a[1]).map(a=>a[0])}
const profileKey='noggy-ink-profile-v1',alphabet='0123456789.+-';let lastGroups=[],lastResult='',corrected=false;
function profile(){try{let p=JSON.parse(localStorage.getItem(profileKey)||'{"enabled":true,"samples":{}}');delete p.samples['/'];return p}catch{return {enabled:true,samples:{}}}}
function sequenceSample(g){let f=features(g);return f.filter((_,i)=>i%Math.max(1,Math.ceil(f.length/160))===0)}
function addSequence(v,g){let p=profile();(p.sequences??=[]).push({v,f:sequenceSample(g)});p.sequences=p.sequences.slice(-200);store(p)}
function sequenceMatch(g,p=profile()){if(!p.enabled||!p.sequences?.length)return null;let f=sequenceSample(g);let rank=p.sequences.filter(t=>typeof t.v==='string'&&Array.isArray(t.f)&&t.f.length).map(t=>[t.v,score(f,t.f)]).sort((a,b)=>a[1]-b[1]);let first=rank[0],other=rank.find(t=>t[0]!==first[0]);return first&&first[1]<.0007&&(!other||first[1]<other[1]*.6)?{value:first[0],distance:first[1]}:null}
function store(p){localStorage.setItem(profileKey,JSON.stringify(p))}
function sample(g){return features(g).filter((_,i,a)=>i%Math.max(1,Math.ceil(a.length/64))===0)}
function addSample(c,g){let p=profile();(p.samples[c]??=[]).push(sample(g));if(p.samples[c].length>100)p.samples[c].shift();store(p)}
function personal(g){let p=profile();if(!p.enabled)return null;let f=sample(g),rank=Object.entries(p.samples).filter(([c,a])=>alphabet.includes(c)&&a.length).map(([c,a])=>[c,Math.min(...a.map(t=>score(f,t)))]).sort((a,b)=>a[1]-b[1]);return rank[0]&&rank[0][1]<.045?rank[0][0]:null}
// Compare pen paths as well as their point clouds. Keep the aspect ratio as
// a separate feature so a narrow 6 has the same turns as a wider 6.
function penShape(group) {
  const [x,y,X,Y]=box(group), h=Math.max(1,Y-y), w=Math.max(1,X-x);
  const paths=group.map(stroke=>{
    const points=stroke.map(([u,v])=>[(u-x)/Math.max(w,.26*h),(v-y)/Math.max(h,.26*w)]);
    const distance=[0];
    for(let i=1;i<points.length;i++)distance.push(distance[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
    let j=1;
    return Array.from({length:20},(_,i)=>{
      const pos=distance.at(-1)*i/19;
      while(j<points.length-1&&distance[j]<pos)j++;
      if(!distance[j])return points[0];
      const t=(pos-distance[j-1])/(distance[j]-distance[j-1]||1);
      return points[j-1].map((v,k)=>v+t*(points[j][k]-v));
    });
  });
  return {paths,ratio:w/h,cloud:paths.flat()};
}
templates['5'].push('0,0 8,0|0,0 0,5 4,4 7,5 8,7 7,9 4,10 1,9');
templates['7'].push('0,0 8,0 3,10|2,5 7,5');
templates['1'].push('4,0 2,10','3,0 4,10','1,2 3,0 2,10','0,2 2,0 3,10');
// Common pen forms: hooked seven, open six/eight, and a separately drawn top on five.
templates['7'].push('0,4 1,1 2,0 7,0 6,2 3,10');
templates['6'].push('5,0 2,4 0,7 0,9 1,10 3,10 5,8 6,6 6,5 5,5 4,6');
templates['8'].push('6,1 6,0 5,0 2,2 1,3 1,4 4,5 6,7 6,8 5,9 3,10 1,10 0,9 0,8 1,6 4,3 7,1');
templates['5'].push('1,0 0,4 2,4 4,5 4,6 4,7 3,8 1,10 0,10|1,2 1,1 3,0 6,0',
  '6,0 2,0 1,1 0,5 2,4 3,4 4,5 4,6 3,8 1,10 0,10');
templates['3'].push('0,2 0,1 1,0 3,0 4,1 3,3 1,5 3,5 4,6 4,7 3,8 0,10');
templates['4'].push('2,0 0,3 5,3|4,0 3,10','1,0 0,3 5,3|4,0 4,10','2,0 0,4 5,4|4,0 3,10');
const pathBank=Object.entries(templates).flatMap(([c,forms])=>forms.filter(Boolean).map(form=>[
  c,penShape(form.split('|').map(s=>s.split(' ').map(p=>p.split(',').map(Number))))
]));
function pathDistance(a,b) {
  const delta=(u,v)=>(u[0]-v[0])**2+(u[1]-v[1])**2;
  function compare(p,q){
    let forward=0,reverse=0;
    for(let i=0;i<p.length;i++){forward+=delta(p[i],q[i]);reverse+=delta(p[i],q[p.length-1-i])}
    return Math.min(forward,reverse)/p.length;
  }
  const cloud=score(a.cloud,b.cloud);
  let order=cloud+.19*Math.abs(a.paths.length-b.paths.length);
  if(a.paths.length===b.paths.length){
    order=a.paths.reduce((sum,p)=>sum+Math.min(...b.paths.map(q=>compare(p,q))),0)/a.paths.length;
  }
  return .50*cloud+.30*order+.006*Math.min(4,Math.log(Math.max(.08,a.ratio)/Math.max(.08,b.ratio))**2);
}
function decodeInk(ink,data,label='') {
  const base=decodeUpright(ink,data,label);
  // Align the stems before measuring gaps. A leaning 4 can overlap the next
  // digit in x even when their strokes are visibly separated at every height.
  if(ink.length===1&&base?.cost<.025)return base;
  let best=base;
  for(const shear of [.28,.52]){
    const origin=ink[0][0][1];
    const upright=ink.map(stroke=>stroke.map(([x,y])=>[x+shear*(y-origin),y]));
    const originals=new Map(upright.map((s,i)=>[s,ink[i]]));
    const result=decodeUpright(upright,data,label,originals);
    if(result && (!best||result.cost+.0015*shear*result.v.length<best.cost)){
      result.cost+=.0015*shear*result.v.length;
      best=result;
    }
  }
  return best;
}
function decodeUpright(ink,data,label,originals) {
  const parts=ink.map(s=>({s,b:box([s])})).sort((a,b)=>a.b[0]-b.b[0]);
  const heights=parts.map(p=>p.b[3]-p.b[1]).sort((a,b)=>b-a);
  const H=Math.max(2,heights[Math.floor((heights.length-1)*.25)]);
  const bottoms=parts.filter(p=>p.b[3]-p.b[1]>=H*.65).map(p=>p.b[3]).sort((a,b)=>a-b);
  const baseline=bottoms[Math.floor(bottoms.length/2)]??box(ink)[3];
  const dots=parts.map(({b})=>ink.length>1&&Math.max(b[2]-b[0],b[3]-b[1])<.26*H&&b[3]>baseline-.38*H);
  const dp=Array.from({length:parts.length+1},()=>new Map());
  dp[0].set('',{v:'',cost:0,groups:[]});
  for(let i=0;i<parts.length;i++){
    if(!dp[i].size)continue;
    for(let n=1;n<=Math.min(4,parts.length-i);n++){
      const segment=parts.slice(i,i+n),group=segment.map(p=>p.s),b=box(group);
      const w=b[2]-b[0],h=b[3]-b[1];
      if(n>1){
        if(dots.slice(i,i+n).some(Boolean))break;
        const prev=box(group.slice(0,-1)),next=segment.at(-1).b;
        if(next[0]>prev[2]+.08*H)break;
        // Two complete upright strokes side by side usually belong to separate digits.
        if(next[0]>=prev[2]-.045*H && next[3]-next[1]>.64*H && prev[3]-prev[1]>.64*H)break;
      }
      let ranks={};
      if(dots[i])ranks['.']=0;
      else if(n===1&&w>.19*H&&h<Math.min(.34*H,.45*w)&&i===0&&parts.length>1)ranks['-']=0;
      else{
        const shape=penShape(group),f=data.enabled?sample(originals?group.map(s=>originals.get(s)):group):null;
        const cross=n===2&&segment.some(({b})=>b[2]-b[0]>2.4*(b[3]-b[1]))&&segment.some(({b})=>b[3]-b[1]>1.6*(b[2]-b[0]));
        for(const [c,t] of pathBank){
          if(c==='-'||c==='+'&&(i!==0||!cross))continue;
          ranks[c]=Math.min(ranks[c]??Infinity,pathDistance(shape,t));
        }
        if(data.enabled)for(const [c,examples] of Object.entries(data.samples)){
          if(!examples.length||!Object.hasOwn(ranks,c))continue;
          const d=Math.min(...examples.map(t=>score(f,t)));
          if(d<.009)ranks[c]=Math.min(ranks[c],.84*d);
        }
      }
      const nearGap=segment.slice(1).filter((p,j)=>p.b[0]>=Math.max(...segment.slice(0,j+1).map(q=>q.b[2]))-.015*H).length;
      for(const prev of dp[i].values())for(const [c,d] of Object.entries(ranks)){
        if(label&&label[prev.v.length]!==c)continue;
        if(c==='.'&&prev.v.includes('.'))continue;
        const v=prev.v+c;
        const overlap=i+n<parts.length?Math.max(0,(b[2]-parts[i+n].b[0])/H-.04):0;
        const cost=prev.cost+d+.034*nearGap+.003+Math.min(.12,overlap*.22);
        // Only grammar state affects future costs. Forced alignment also tracks label position.
        const key=(v.includes('.')?'dot':'int')+(label?v.length:'');
        const dest=dp[i+n];
        if(!dest.has(key)||cost<dest.get(key).cost)dest.set(key,{v,cost,groups:[...prev.groups,originals?group.map(s=>originals.get(s)):group]});
      }
    }
  }
  return [...dp.at(-1).values()].filter(p=>label?p.v===label:numericOption(p.v)).sort((a,b)=>a.cost-b.cost)[0];
}
function calculateRecognition(ink,data){
  const best=decodeInk(ink,data);
  let result=best?.v||'',groups=best?.groups||[];
  const seq=sequenceMatch(ink,data);
  if(seq&&seq.value!==result){
    const aligned=decodeInk(ink,data,seq.value);
    if(seq.distance<1e-12||(aligned&&aligned.cost<=(best?.cost??Infinity)+.012)){
      result=seq.value;groups=aligned?.groups||[];
    }
  }
  return {result,groups};
}
// Run the same recognizer off the UI thread, with a snapshot of local training.
if(typeof document==='undefined'){
  self.onmessage=e=>{
    const {id,ink,data}=e.data;
    try{self.postMessage({id,...calculateRecognition(ink,data)})}
    catch{self.postMessage({id,failed:true})}
  };
  return;
}
const inkWorkerURL=document.currentScript?.src;
let inkWorker=null,inkJob=0,inkPending=0,inkReady=false,confirmPending=false;
function stopRecognition(dispose=false){
  clearTimeout(timer);timer=0;inkJob++;confirmPending=false;
  if(inkPending||dispose){inkWorker?.terminate();inkWorker=null}
  inkPending=0;
}
function applyRecognition(result,groups){
  lastResult=result;lastGroups=groups;inkReady=true;show(result);
}
function recognize(accept=false){
  clearTimeout(timer);timer=0;
  if(!panel||!strokes.length||corrected)return;
  if(canvas?.dataset.inkActive)return;
  if(inkReady){if(accept){if(value)commit(value);else error.textContent='数値を認識できませんでした'}return}
  if(inkPending){confirmPending=confirmPending||accept;return}
  confirmPending=accept;
  const id=++inkJob,owner=panel;
  function finish(result){
    if(!panel||panel!==owner||id!==inkJob||corrected)return;
    inkPending=0;
    const shouldCommit=confirmPending;confirmPending=false;
    if(result.failed){
      inkWorker?.terminate();inkWorker=null;
      if(shouldCommit){
        try{const q=calculateRecognition(strokes,profile());applyRecognition(q.result,q.groups);if(value)commit(value);else error.textContent='数値を認識できませんでした'}catch{error.textContent='数値を認識できませんでした'}
      }else error.textContent='自動認識できませんでした。確定または数字入力をお試しください';
      return;
    }
    applyRecognition(result.result,result.groups);
    if(shouldCommit){if(value)commit(value);else error.textContent='数値を認識できませんでした'}
  }
  try{
    if(!inkWorker)inkWorker=new Worker(inkWorkerURL);
    inkWorker.onmessage=e=>{if(e.data.id===id)finish(e.data)};
    inkWorker.onerror=()=>finish({failed:true});
    inkPending=id;
    inkWorker.postMessage({id,ink:strokes,data:profile()});
  }catch{finish({failed:true})}
}
function scheduleRecognition(){
  clearTimeout(timer);
  if(!panel||corrected||!strokes.length)return;
  timer=setTimeout(()=>{timer=0;recognize()},500);
}
function applyInput(t,v){if(t.type==='number'&&/^1\/\d+(\.\d+)?$/.test(v)&&/shv$/.test(t.id))v=v.slice(2);if(t.type==='number'&&v.startsWith('+'))v=v.slice(1);let prev=t.value,locked=t.dataset.noggyIdle==='1'&&t.readOnly;if(locked)t.readOnly=false;t.value=v;const invalid=!!(v&&t.value===''||!t.validity.valid);if(invalid)t.value=prev;if(locked)t.readOnly=true;if(invalid)return false;t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new Event('noggy-ink-commit',{bubbles:true}));return true}
function commit(v,option=false){if(!option)v=String(v).replace(/\s+/g,'');let t=target;if(!t?.isConnected){close();return}if(!option&&t.dataset.inkFeet==='1'&&!feetInkValid(v)){error.textContent='インチは0〜11で入力してください';return}if(!option&&v&&!numericOption(v)){error.textContent='数値を確認してください';return}committing=true;try{if(t instanceof HTMLSelectElement){let opts=Array.from(t.options),match=opts.find(o=>o.value===v)||(!option&&v&&!v.includes('/')?opts.find(o=>numericOption(o.value)&&Number(o.value)===Number(v)):null),manual=opts.find(o=>['manual','__manual__'].includes(o.value));if(!match&&!manual){error.textContent='候補にない数値です';return}let key=t.dataset.dselect,id=t.id;t.value=(match||manual).value;t.dispatchEvent(new CustomEvent('change',{bubbles:true,detail:{noggyInk:true}}));if(!match){let input=key?Array.from(document.querySelectorAll('[data-dfield]')).find(e=>e.dataset.dfield===key):document.getElementById(id.replace(/p$/,'v'));if(!input||!applyInput(input,v)){error.textContent='入力範囲を確認してください';return}}if(option&&match===manual){close();let input=key?Array.from(document.querySelectorAll('[data-dfield]')).find(e=>e.dataset.dfield===key):document.getElementById(id.replace(/p$/,'v'));if(input)open(input);return}}else if(!applyInput(t,v)){error.textContent='入力範囲を確認してください';return}close()}finally{committing=false}}
function el(tag,style,txt){let e=document.createElement(tag);e.style.cssText=style||'';if(txt!==undefined)e.textContent=txt;return e}
function button(txt,fn){let b=el('button','min-height:38px;border:1px solid #b8ced0;border-radius:7px;background:#fff;color:#17343e;font:inherit;padding:5px;cursor:pointer',txt);b.type='button';b.onclick=fn;return b}
function bindInkSurface(c,ctx,getStrokes,onStart=()=>{},onEnd=()=>{}){
  const win=c.ownerDocument.defaultView;
  let current=null;
  c.dataset.inkSurface='1';
  c.style.touchAction='none';
  c.style.webkitUserSelect='none';
  c.style.webkitTouchCallout='none';
  c.style.overscrollBehavior='contain';
  const prevent=e=>{if(e.cancelable)e.preventDefault()};
  const point=(e,r)=>[(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];
  const rect=()=>{const r=c.getBoundingClientRect();return r.width&&r.height?r:null};
  function release(old){
    if(old?.source==='pointer')try{if(c.hasPointerCapture(old.id))c.releasePointerCapture(old.id)}catch{}
  }
  function reset(){
    const old=current;current=null;delete c.dataset.inkActive;release(old);
  }
  function dot(p){ctx.fillStyle='#37898b';ctx.beginPath();ctx.arc(...p,2,0,Math.PI*2);ctx.fill()}
  function begin(e,id,type,source){
    const r=rect();if(!r)return;
    const p=point(e,r);if(!p.every(Number.isFinite))return;
    reset();onStart();const stroke=[p];getStrokes().push(stroke);
    current={id,type,source,stroke,last:p};c.dataset.inkActive='1';dot(p);
  }
  function append(e,final=false){
    if(!current)return;
    const r=rect();if(!r)return;
    let events=[];try{events=e.getCoalescedEvents?.()||[]}catch{}
    const a=current.stroke;
    ctx.strokeStyle='#37898b';ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';
    for(const sample of [...events,e]){
      const p=point(sample,r),q=current.last;
      if(!p.every(Number.isFinite)||Math.hypot(p[0]-q[0],p[1]-q[1])<(final?0.01:0.5))continue;
      ctx.beginPath();ctx.moveTo(...q);ctx.lineTo(...p);ctx.stroke();current.last=p;
      // Render fine movements immediately; keep recognition samples independent.
      const last=a.at(-1);
      if(Math.hypot(p[0]-last[0],p[1]-last[1])<(final?0.01:2))continue;
      if(a.length>=500){const tail=a.at(-1),reduced=a.filter((_,i)=>i%2===0);if(reduced.at(-1)!==tail)reduced.push(tail);a.splice(0,a.length,...reduced)}
      a.push(p);
    }
    if(final&&Math.hypot(current.last[0]-a.at(-1)[0],current.last[1]-a.at(-1)[1])>0)a.push(current.last);
  }
  function down(e){
    if(e.pointerType==='mouse'&&e.button!==0)return;
    prevent(e);e.stopPropagation();
    // Never reject the next stroke just because a pen was used recently.
    if(current?.source==='touch'&&e.pointerType!=='pen')return;
    if(current?.type==='pen'&&e.pointerType==='touch')return;
    begin(e,e.pointerId,e.pointerType,'pointer');
    if(current)try{c.setPointerCapture(e.pointerId)}catch{}
  }
  function move(e){
    if(current?.source!=='pointer'||e.pointerId!==current.id)return;
    if(e.pointerType==='mouse'&&e.buttons===0){reset();onEnd();return}
    prevent(e);append(e);
  }
  function end(e){
    if(current?.source!=='pointer'||e.pointerId!==current.id)return;
    if(e.type==='pointerup'){prevent(e);append(e,true)}
    reset();onEnd();
  }
  function lost(e){
    // Capture can disappear without the physical contact ending.
    // Window pointer listeners or the native Touch stream can keep drawing.
  }
  const touchType=t=>t.touchType==='stylus'?'pen':'touch';
  const touchList=e=>Array.from(e.changedTouches||[]);
  function touchStart(e){
    prevent(e);e.stopPropagation();
    const list=touchList(e);
    const t=list.find(t=>touchType(t)==='pen')||list[0];if(!t)return;
    const type=touchType(t);
    if(current?.source==='touch'){
      if(current.id===t.identifier)return;
      const stillDown=Array.from(e.touches||[]).some(q=>q.identifier===current.id);
      if(stillDown&&(current.type==='pen'||type!=='pen'))return;
    }
    if(current?.source==='pointer'){
      if(current.type==='pen'&&type!=='pen')return;
      // Safari can send both pointerdown and touchstart for one contact.
      // Adopt that existing stroke rather than adding a duplicate dot.
      const r=rect(),p=r&&point(t,r),q=current.last;
      if(p&&Math.hypot(p[0]-q[0],p[1]-q[1])<=12&&(current.type===type||type==='pen')){
        const old=current;current={...old,id:t.identifier,type,source:'touch'};release(old);return;
      }
    }
    begin(t,t.identifier,type,'touch');
  }
  function touchMove(e){
    if(current?.source!=='touch')return;
    const t=touchList(e).find(t=>t.identifier===current.id);if(!t)return;
    prevent(e);append(t);
  }
  function touchEnd(e){
    if(current?.source!=='touch')return;
    const t=touchList(e).find(t=>t.identifier===current.id);if(!t)return;
    if(e.type==='touchend'){prevent(e);append(t,true)}
    reset();onEnd();
  }
  function blur(){if(current){reset();onEnd()}}
  function visibility(){if(c.ownerDocument.hidden)blur()}
  c.addEventListener('pointerdown',down,{passive:false});
  c.addEventListener('lostpointercapture',lost);
  c.addEventListener('touchstart',touchStart,{passive:false});
  win.addEventListener('pointermove',move,{capture:true,passive:false});
  win.addEventListener('pointerup',end,{capture:true,passive:false});
  win.addEventListener('pointercancel',end,true);
  win.addEventListener('touchmove',touchMove,{capture:true,passive:false});
  win.addEventListener('touchend',touchEnd,{capture:true,passive:false});
  win.addEventListener('touchcancel',touchEnd,true);
  win.addEventListener('blur',blur);
  c.ownerDocument.addEventListener('visibilitychange',visibility);
  return {reset,dispose(){reset();c.removeEventListener('pointerdown',down);c.removeEventListener('lostpointercapture',lost);c.removeEventListener('touchstart',touchStart);win.removeEventListener('pointermove',move,true);win.removeEventListener('pointerup',end,true);win.removeEventListener('pointercancel',end,true);win.removeEventListener('touchmove',touchMove,true);win.removeEventListener('touchend',touchEnd,true);win.removeEventListener('touchcancel',touchEnd,true);win.removeEventListener('blur',blur);c.ownerDocument.removeEventListener('visibilitychange',visibility)}};
}
function preferredInkChoice(t){
  const key=t.dataset.dselect||'',id=t.id||'';
  const opts=Array.from(t.options);
  if(key==='感度 ISO/EI'||/^[ab]isop$/.test(id))return {value:'800',align:'center'};
  if(key==='絞り T/F'||/^[ab]app$/.test(id))return {value:'2.8',align:'center'};
  if(key==='シャッター'||/^[ab]shp$/.test(id)){
    // Factor stores shutter speed as denominator, Data stores the full fraction.
    const speed=opts.some(o=>/^1\/[0-9.]+$/.test(o.value)||/^1\/[0-9.]+$/.test(o.textContent.trim()));
    if(speed)return {value:key?'1/50':'50',align:'start',denominator:50};
    return {value:'172.8',align:'center'};
  }
  return null;
}
function anchorInkChoice(t,list){
  const pref=preferredInkChoice(t);if(!pref||!list)return;
  const opts=Array.from(t.options);
  let i=opts.findIndex(o=>!o.disabled&&o.value===pref.value);
  if(i<0&&!pref.denominator)i=opts.findIndex(o=>!o.disabled&&numericOption(o.value)&&Number(o.value)===Number(pref.value));
  if(i<0&&pref.denominator){
    const candidates=opts.map((o,j)=>({j,n:Number(o.value.replace(/^1\//,'')),ok:!o.disabled&&numericOption(o.value)})).filter(o=>o.ok&&o.n>0);
    candidates.sort((a,b)=>Math.abs(Math.log(a.n/pref.denominator))-Math.abs(Math.log(b.n/pref.denominator)));
    i=candidates[0]?.j??-1;
  }
  const anchor=list.children[i];if(!anchor)return;
  const adjust=()=>{
    if(!list.isConnected||!anchor.isConnected||!list.clientHeight)return false;
    const a=anchor.getBoundingClientRect(),l=list.getBoundingClientRect();
    const top=list.scrollTop+a.top-l.top-list.clientTop;
    const desired=pref.align==='start'?top:top-(list.clientHeight-a.height)/2;
    list.scrollTop=Math.max(0,Math.min(list.scrollHeight-list.clientHeight,desired));
    return true;
  };
  if(!adjust())requestAnimationFrame(adjust);
}

function open(t){close();target=t;let select=t instanceof HTMLSelectElement;const phone=/iPhone|iPod/i.test(navigator.userAgent)||(navigator.maxTouchPoints>0&&Math.min(window.innerWidth,window.visualViewport?.width||window.innerWidth)<600);value=select?'':t.dataset.inkFeet==='1'?feetInkRaw(t.value):t.value;panel=el('div','position:fixed;inset:0;z-index:2147483646;background:#0004;display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box');panel.onclick=e=>{if(e.target===panel)close()};let card=el('section','background:#f5f9fa;color:#17343e;border:1px solid #9dbdbf;border-radius:14px;padding:12px;width:min(760px,100%);max-height:90dvh;overflow:auto;box-sizing:border-box;box-shadow:0 8px 30px #0003;font:14px system-ui');card.setAttribute('role','dialog');card.setAttribute('aria-label','数値入力');let head=el('div','display:flex;align-items:center;justify-content:space-between;margin-bottom:8px');head.append(el('strong','',t.getAttribute('aria-label')||'数値入力'),button('閉じる',close));card.append(head);let body=el('div','display:grid;grid-template-columns:minmax(0,1fr) minmax(105px,35%);gap:10px;align-items:start');if(innerWidth<450)body.style.gridTemplateColumns='1fr';if(phone){panel.style.cssText+=';height:100dvh;padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));overflow:hidden';card.style.cssText+=';width:100%;max-height:100%;display:flex;flex-direction:column;overflow:hidden;padding:10px;min-height:0';head.style.flex='none';body.style.cssText+=';display:block;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y';}let left=el('div','min-width:0;display:grid;gap:6px');left.append(el('strong','','手書き入力（横書き）'));canvas=el('canvas','width:100%;height:clamp(150px,34dvh,260px);display:block;touch-action:none;user-select:none;background:#fff;border:1px solid #a9c8ca;border-radius:8px;box-sizing:border-box');if(phone)canvas.style.height=select?'clamp(90px,20dvh,150px)':'clamp(100px,24dvh,180px)';left.append(canvas);display=el('div','font-size:26px;min-height:34px;overflow-wrap:anywhere;color:#237e84;font-variant-numeric:tabular-nums',value||'—');if(phone){let resultRow=el('div','display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0');resultRow.append(el('span','','入力値'),display);left.append(resultRow)}else left.append(el('span','','入力値'),display);error=el('div','color:#a33;min-height:16px');left.append(error);let edit=el('div','display:none;gap:5px;border-top:1px solid #d2e1e2;padding-top:6px');edit.append(el('span','font-weight:600','修正値（数字入力）'));let correction=el('div','font-size:22px;min-height:30px;border:1px solid #a9c8ca;border-radius:7px;padding:4px 8px;background:white;color:#237e84',value||'—');correction.style.whiteSpace='pre-wrap';correction.dataset.inkCorrection='1';edit.append(correction);let keys=el('div','display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px');for(let k of ['7','8','9','−','⌫','4','5','6','＋','全消去','1','2','3','0','.','/','空白'])keys.append(button(k,()=>{stopRecognition();let base=corrected?value:'';if(k==='⌫'&&!corrected)base=value;corrected=true;show(k==='全消去'?'':k==='⌫'?base.slice(0,-1):base+({'−':'-','＋':'+','空白':' '}[k]||k))}));edit.append(keys);
let editing=false;
const fix=button('修正',()=>setEditing(!editing));
fix.setAttribute('aria-expanded','false');
function setEditing(open){
  editing=open;edit.style.display=open?'grid':'none';
  fix.textContent=open?'修正を閉じる':'修正';
  fix.setAttribute('aria-expanded',String(open));
  fix.style.background=open?'#dceeee':'white';
  body.dataset.inkEditing=String(open);
  if(open&&phone)requestAnimationFrame(()=>{if(edit.isConnected&&editing)edit.scrollIntoView({block:'nearest',inline:'nearest'})});
}
let actions=el('div','display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px');
const confirmButton=button('確定',()=>{if(strokes.length&&!corrected){recognize(true);return}commit(value)});
confirmButton.style.background='#37898b';confirmButton.style.color='white';
actions.append(button('クリア',()=>{wipe();corrected=false;lastGroups=[];lastResult='';show('');setEditing(false)}),confirmButton,fix);
left.append(actions,edit);if(t.dataset.inkFeet==='1'){show(value);edit.firstElementChild.textContent='修正値（. はフィートとインチの区切り）';}edit.append(button('修正した筆跡を学習',()=>{if(!strokes.length){error.textContent='学習する筆跡を書いてください';return}const normalized=value.replace(/\s+/g,'');if(!normalized.length||!numericOption(normalized)||!Array.from(normalized).every(c=>alphabet.includes(c))){error.textContent='正しい数値を入力してください';return}if(!confirm('入力値 '+normalized+' と筆跡を登録しますか？'))return;try{addSequence(normalized,strokes);if(normalized.length===1)addSample(normalized,strokes);else {const aligned=decodeInk(strokes,profile(),normalized);if(aligned)Array.from(normalized).forEach((c,i)=>addSample(c,aligned.groups[i]))}corrected=true;error.textContent='学習しました'}catch{error.textContent='保存できませんでした'}}));let right=el('div','min-width:0;display:grid;gap:5px');if(select){right.append(el('strong','','候補一覧'));let list=el('div','display:grid;gap:3px;max-height:42dvh;overflow:auto;touch-action:pan-y');if(phone)list.style.cssText+=';grid-template-columns:repeat(2,minmax(0,1fr));min-height:0;max-height:none;overflow-y:auto;overscroll-behavior:contain;align-content:start;gap:6px';for(let o of t.options){let b=button(o.textContent,()=>commit(o.value,true));b.disabled=o.disabled;if(o.selected)b.style.background='#dceeee';if(phone){b.style.minHeight='44px';b.style.overflowWrap='anywhere';if(o.value==='__manual__'||o.value==='manual')b.style.gridColumn='1 / -1'}list.append(b)}right.append(list)}else{right.style.display='none';body.style.gridTemplateColumns='1fr'}body.append(left,right);
function initCanvas(){
  if(canvas._inkBinding)return;
  const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
  canvas.width=Math.max(1,Math.round(r.width));canvas.height=Math.max(1,Math.round(r.height));ctx=canvas.getContext('2d');
  canvas._inkBinding=bindInkSurface(canvas,ctx,()=>strokes,()=>{stopRecognition();inkReady=false;corrected=false;show('');lastGroups=[];lastResult=''},scheduleRecognition);
}
if(phone&&select){
  card.style.height='100%';
  body.dataset.inkPhoneSplit='1';body.dataset.inkEditing='false';
  left.dataset.inkPhoneWriting='1';right.dataset.inkPhoneChoices='1';
  right.firstElementChild.style.fontSize='13px';
  right.lastElementChild.dataset.inkPhoneList='1';
  const responsive=el('style','');
  responsive.textContent=`
[data-ink-phone-split]{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto minmax(0,1fr);flex:1;min-height:0;overflow:hidden!important;gap:8px}
[data-ink-phone-choices]{min-height:0;grid-template-rows:auto minmax(0,1fr);align-self:stretch}
[data-ink-phone-list]{min-height:0;overflow-y:auto!important;-webkit-overflow-scrolling:touch}
[data-ink-phone-split][data-ink-editing="true"]{display:block!important;overflow-y:auto!important}
[data-ink-phone-split][data-ink-editing="true"] [data-ink-phone-choices]{margin-top:8px;grid-template-rows:auto auto}
[data-ink-phone-split][data-ink-editing="true"] [data-ink-phone-list]{max-height:35dvh!important}
@media(max-height:600px) and (orientation:portrait){
[data-ink-phone-split]{display:block!important;overflow-y:auto!important}
[data-ink-phone-choices]{margin-top:8px;grid-template-rows:auto auto}
[data-ink-phone-list]{max-height:35dvh!important}
}
@media(orientation:landscape){
[data-ink-phone-split],[data-ink-phone-split][data-ink-editing="true"]{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,45%)!important;grid-template-rows:minmax(0,1fr);overflow:hidden!important}
[data-ink-phone-writing]{max-height:100%;overflow-y:auto;overscroll-behavior:contain}
[data-ink-phone-split][data-ink-editing="true"] [data-ink-phone-choices]{margin-top:0;grid-template-rows:auto minmax(0,1fr)}
[data-ink-phone-split][data-ink-editing="true"] [data-ink-phone-list]{max-height:none!important}
}
`;
  panel.append(responsive);
}
card.append(body);panel.append(card);const responsiveSize=el('style','');body.dataset.inkResponsive='1';card.dataset.inkCard='1';canvas.dataset.inkCanvas='1';responsiveSize.textContent='@media(max-width:599px){[data-ink-responsive]:not([data-ink-phone-split]){grid-template-columns:minmax(0,1fr)!important}[data-ink-card]{max-height:calc(100dvh - 16px)!important}[data-ink-canvas]{height:clamp(90px,24dvh,180px)!important}}';panel.append(responsiveSize);document.body.append(panel);initCanvas();if(select)anchorInkChoice(t,right.lastElementChild);}

// Explicit manual-entry actions may open the numeric panel without focusing or blurring the temporary input.
window.NoggyNumericInput={open(t){if(!t?.isConnected||committing||(!eligible(t)&&!numericSelect(t)))return false;open(t);return true}};
function viewSamples(){let overlay=el('div','position:fixed;inset:0;z-index:2147483647;background:#0006;display:grid;place-items:center;padding:10px');let card=el('section','background:#f5f9fa;color:#17343e;width:min(720px,100%);max-height:90dvh;overflow:auto;border-radius:12px;padding:12px;box-sizing:border-box');overlay.append(card);document.body.append(overlay);let head=el('div','display:flex;justify-content:space-between;align-items:center');head.append(el('strong','','学習データ一覧'),button('閉じる',()=>overlay.remove()));card.append(head);let filter=el('select','margin:8px 0;min-height:36px');for(let k of ['すべて','複数桁',...alphabet]){let o=el('option','',k);o.value=k;filter.append(o)}card.append(filter);let list=el('div','display:grid;grid-template-columns:repeat(auto-fill,minmax(115px,1fr));gap:8px');card.append(list);function render(){list.replaceChildren();let d=profile(),items=[];for(let [k,a] of Object.entries(d.samples))a.forEach((f,i)=>items.push({k,f,i,seq:false}));(d.sequences||[]).forEach((t,i)=>items.push({k:t.v,f:t.f,i,seq:true}));for(let t of items.filter(t=>filter.value==='すべて'||filter.value==='複数桁'&&t.k.length>1||filter.value===t.k)){let tile=el('div','border:1px solid #b8ced0;border-radius:8px;background:white;padding:6px;display:grid;gap:4px');tile.append(el('strong','',t.k));let c=el('canvas','width:100%;height:65px');c.width=120;c.height=65;let p=c.getContext('2d');p.fillStyle='#37898b';for(let [x,y] of t.f){p.beginPath();p.arc(60+x*55,32+y*55,1.6,0,7);p.fill()}tile.append(c,button('削除',()=>{if(!confirm('この筆跡を削除しますか？'))return;let d=profile();if(t.seq)d.sequences.splice(t.i,1);else d.samples[t.k].splice(t.i,1);store(d);render()}));list.append(tile)}if(!list.children.length)list.append(el('span','','登録なし'))}filter.onchange=render;render()}
function training(){close();let overlay=el('div','position:fixed;inset:0;z-index:2147483647;background:#0005;display:grid;place-items:center;padding:10px');let card=el('section','background:#f5f9fa;color:#17343e;width:min(680px,100%);max-height:calc(100dvh - 32px);overflow:auto;border-radius:14px;padding:12px;box-sizing:border-box;display:grid;gap:8px;min-width:0;align-content:start;font-size:14px');card.className='ni-training-card';overlay.append(card);document.body.append(overlay);let selected='0',ink=[],binding=null;let head=el('div','display:flex;justify-content:space-between;align-items:center');head.append(el('strong','','筆跡学習'),button('閉じる',()=>{binding?.dispose();overlay.remove()}));card.append(head);let grid=el('div','display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px');grid.className='ni-training-symbols';card.append(grid);let prompt=el('strong','font-size:16px;line-height:1.4;overflow-wrap:anywhere'),progress=el('div','font-size:12px;font-weight:650;color:#45646d'),msg=el('div','font-size:12px;color:#286f70');msg.setAttribute('role','status');card.append(prompt);let practice=el('div','display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px');practice.className='ni-training-practice';for(let k of ['23.976','47.952','59.94','800','5600','-0.3','+10','-5','2.8','12800'])practice.append(button(k,()=>{selected=k;reset();refresh()}));card.append(practice);let c=el('canvas','width:100%;height:clamp(130px,25dvh,210px);box-sizing:border-box;touch-action:none;background:white;border:1px solid #a9c8ca;border-radius:8px');card.append(c,progress,msg);let r=c.getBoundingClientRect();c.width=Math.round(r.width);c.height=Math.round(r.height);let p=c.getContext('2d');function reset(){binding?.reset();ink=[];p.clearRect(0,0,c.width,c.height)}function refresh(){let data=profile();grid.replaceChildren();for(let k of alphabet){let count=data.samples[k]?.length||0,b=button('',()=>{selected=k;reset();refresh()});b.append(el('strong','font-size:18px;line-height:1.15',k),el('small','font-size:10px;line-height:1.2;white-space:nowrap;font-variant-numeric:tabular-nums;color:#45646d',count+'/10'));b.setAttribute('aria-label',k+' '+count+'/10');b.setAttribute('aria-pressed',String(k===selected));if(k===selected)b.style.background='#dceeee';grid.append(b)}prompt.textContent='「'+selected+'」を普段どおりに書いてください';progress.textContent='初期学習 '+Array.from(alphabet).reduce((n,k)=>n+Math.min(10,data.samples[k]?.length||0),0)+'/130';toggle.textContent='個人筆跡：'+(data.enabled?'ON':'OFF')}
binding=bindInkSurface(c,p,()=>ink);let row=el('div','display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px');row.className='ni-training-actions';let toggle=button('',()=>{let d=profile();d.enabled=!d.enabled;store(d);refresh()});row.append(button('学習データ一覧',viewSamples),button('書き直す',reset),button('学習して次へ',()=>{if(!ink.length)return;try{if(selected.length>1)addSequence(selected,ink);else addSample(selected,ink);reset();if(selected.length===1&&profile().samples[selected].length>=10)selected=alphabet[(alphabet.indexOf(selected)+1)%alphabet.length];refresh();msg.textContent='保存しました'}catch{msg.textContent='保存できませんでした'}}),toggle,button('この文字をリセット',()=>{if(confirm('この文字の学習を削除しますか？')){let d=profile();delete d.samples[selected];store(d);refresh()}}),button('全リセット',()=>{if(confirm('全筆跡を削除しますか？')){store({enabled:true,samples:{}});refresh()}}),button('書き出し',()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(profile())],{type:'application/json'}));a.download='noggy-ink-profile.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}),button('読み込み',()=>{let f=document.createElement('input');f.type='file';f.accept='.json,application/json';f.onchange=async()=>{try{let d=JSON.parse(await f.files[0].text());if(d.samples)delete d.samples['/'];if(d.sequences&&(!Array.isArray(d.sequences)||d.sequences.length>200||d.sequences.some(t=>typeof t.v!=='string'||!numericOption(t.v)||!Array.isArray(t.f)||!t.f.length||t.f.length>160||t.f.some(q=>!Array.isArray(q)||q.length!==2||q.some(v=>!Number.isFinite(v)||Math.abs(v)>1)))))throw Error();if(typeof d.enabled!=='boolean'||!d.samples||Object.entries(d.samples).some(([k,a])=>!alphabet.includes(k)||!Array.isArray(a)||a.length>100||a.some(t=>!Array.isArray(t)||!t.length||t.length>64||t.some(q=>!Array.isArray(q)||q.length!==2||q.some(v=>!Number.isFinite(v)||Math.abs(v)>1)))))throw Error();if(confirm('学習データを置き換えますか？')){store(d);refresh()}}catch{msg.textContent='読み込みできませんでした'}};f.click()}));[...row.children].forEach((b,i)=>{b.style.gridColumn='span '+(i===3||i===4?3:2);if(i===2){b.style.background='#37898b';b.style.color='white';b.style.borderColor='#37898b'}if(i===5)b.style.color='#a23c3c'});card.append(row);const style=document.createElement('style');style.textContent='.ni-training-card button{box-sizing:border-box;min-width:0;white-space:nowrap;font-size:12px!important;padding:5px 4px!important;line-height:1.25;min-height:36px}.ni-training-card .ni-training-symbols button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:45px;padding:4px 1px!important}.ni-training-card .ni-training-practice button{font-size:clamp(10px,2.8vw,13px)!important;min-height:32px;font-variant-numeric:tabular-nums}.ni-training-card .ni-training-actions button{font-size:clamp(10px,2.8vw,13px)!important}.ni-training-card>div:first-child{gap:8px}.ni-training-card>div:first-child strong{font-size:17px}.ni-training-card>div:first-child button{flex:none}';card.append(style);refresh()}

// Native text entry is separate from numeric ink and from freehand drawing.
// lang/inputmode request a normal text keyboard; iOS owns the actual IME.
const touchInputGate=navigator.maxTouchPoints>0;
function textControl(el){
  if(!el?.matches)return false;
  const writable=!el.disabled&&(!el.readOnly||el.dataset.noggyIdle==='1');
  if(el.dataset?.noggyJapanese==='1'&&el.matches('input,textarea'))return writable;
  if(el.matches('textarea'))return writable;
  if(el.matches('[contenteditable="true"],[contenteditable="plaintext-only"]'))return true;
  return el.matches('input')&&writable&&['text','search','url','email','password','tel'].includes(el.type)&&!['numeric','decimal'].includes(el.inputMode);
}
function textTarget(el){const direct=el?.closest?.('input,textarea,[contenteditable="true"],[contenteditable="plaintext-only"]');if(textControl(direct))return direct;const control=el?.closest?.('label')?.control;return textControl(control)?control:null}
function nativeJapaneseText(el){return textControl(el)&&el.matches('input,textarea')&&!eligible(el)}
function prepareCustomText(el){el.dataset.noggyJapanese='1';el.dataset.noggyIdle='1';delete el.dataset.noggyNative;el.readOnly=true;el.lang='ja';el.inputMode='none'}
function configureText(el){if(!textControl(el))return;el.lang='ja';if(nativeJapaneseText(el)&&window.NoggyFlick){prepareCustomText(el);return}if(el.isContentEditable)el.setAttribute('inputmode','none')}
function idleInput(el){
  if(!el?.matches?.('input,textarea')||el.disabled||el.readOnly&&el.dataset.noggyIdle!=='1')return;
  if(nativeJapaneseText(el)&&window.NoggyFlick){prepareCustomText(el);return}
  if(!touchInputGate||!eligible(el))return;
  el.dataset.noggyIdle='1';el.readOnly=true;
}
function configureTextTree(root){if(root?.nodeType!==1||root.namespaceURI==='http://www.w3.org/2000/svg')return;for(const el of [root,...root.querySelectorAll('input,textarea,[contenteditable="true"],[contenteditable="plaintext-only"]')]){configureText(el);idleInput(el)}}
let textBlurAt=-Infinity;const inputTaps=new Map(),blockedDrawing=new Set(),contacts=new Set();
function textEditing(){const el=document.activeElement;return !!window.NoggyFlick?.isOpen()||(textControl(el)&&!el.readOnly)||!!document.querySelector('dialog[data-noggy-text-dialog][open]')}
function drawingLocked(){return textEditing()||performance.now()-textBlurAt<350}
let explicitTextFocus=null,lastTextTap=null;
function focusText(el,explicit=false){if(!textControl(el)||!el.isConnected)return false;if(nativeJapaneseText(el)){prepareCustomText(el);return !!window.NoggyFlick?.open(el)}return false}
window.NoggyTextInput={isTextControl:textControl,isTextEditing:textEditing,drawingLocked,focus:focusText};
configureTextTree(document.documentElement);
const textObserver=new MutationObserver(records=>{for(const rec of records)for(const node of rec.addedNodes)configureTextTree(node)});
textObserver.observe(document.documentElement,{childList:true,subtree:true});
document.addEventListener('focusin',e=>{const el=e.target;if(nativeJapaneseText(el)){prepareCustomText(el);if(!window.NoggyFlick?.isOpen()){el.blur();if(![...inputTaps.values()].some(t=>t.el===el)&&!contacts.size)focusText(el)}}},true);
document.addEventListener('focusout',e=>{if(textControl(e.target)){textBlurAt=performance.now();if(nativeJapaneseText(e.target))prepareCustomText(e.target)}},true);
// Do not open any handwriting panel or native text keyboard on pointerdown.
// A short, single-contact tap is confirmed only at pointerup. Native scrolling
// is never cancelled by touchmove, and a cancelled gesture cannot reopen via click.
const TAP_MOVE=12,TAP_TIME=450;
function inputTapTarget(node){
  const t=node?.closest?.('input,select')||node?.closest?.('label')?.control;
  if(touchInputGate&&(eligible(t)||numericSelect(t)))return {el:t,kind:'number'};
  const field=textTarget(node);
  if(field)return {el:field,kind:'text'};
  if(touchInputGate&&t instanceof HTMLSelectElement&&!t.disabled)return {el:t,kind:'select'};
  return null;
}
function isInputTap(t,e){return !t.cancelled&&Math.hypot(e.clientX-t.x,e.clientY-t.y)<=TAP_MOVE&&performance.now()-t.time<=TAP_TIME}
function cancelInputTaps(){for(const t of inputTaps.values())t.cancelled=true}
document.addEventListener('scroll',cancelInputTaps,{capture:true,passive:true});
window.addEventListener('scroll',cancelInputTaps,{passive:true});
document.addEventListener('pointerdown',e=>{
  if(committing||panel?.contains(e.target)||e.target.closest?.('[data-noggy-flick]')||e.pointerType==='mouse'&&e.button!==0)return;
  contacts.add(e.pointerId);lastTextTap=null;lastNumberTap=null;
  if(contacts.size>1){cancelInputTaps();return}
  const candidate=inputTapTarget(e.target);
  if(candidate){
    const {el,kind}=candidate;
    if(kind==='text'){
      configureText(el);
      if(document.activeElement===el&&!el.readOnly)return;
      if(!touchInputGate&&e.pointerType!=='pen'&&!(nativeJapaneseText(el)&&window.NoggyFlick))return;
    }
    inputTaps.set(e.pointerId,{el,kind,x:e.clientX,y:e.clientY,time:performance.now(),cancelled:false});
    // Let the browser pan normally; prevent only the early focus/compatibility mouse event.
    if(kind!=='select'&&!(kind==='text'&&nativeJapaneseText(el)&&(!window.NoggyFlick))&&e.cancelable)e.preventDefault();
    return;
  }
  if(e.target.closest?.('[data-noggy-drawing]')&&drawingLocked()){
    blockedDrawing.add(e.pointerId);if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();
    if(textControl(document.activeElement)&&!document.querySelector('dialog[data-noggy-text-dialog][open]'))document.activeElement.blur();
  }
},true);
document.addEventListener('pointermove',e=>{
  const t=inputTaps.get(e.pointerId);
  if(t&&!isInputTap(t,e))t.cancelled=true;
  if(blockedDrawing.has(e.pointerId)){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
},true);
let lastSelectTap=null,lastNumberTap=null;
document.addEventListener('pointerup',e=>{
  const t=inputTaps.get(e.pointerId);inputTaps.delete(e.pointerId);contacts.delete(e.pointerId);
  if(t){
    const hit=document.elementFromPoint?.(e.clientX,e.clientY);
    const same=!hit||inputTapTarget(hit)?.el===t.el;
    const valid=same&&isInputTap(t,e)&&t.el.isConnected;if(t.kind==='number')lastNumberTap={el:t.el,valid,time:performance.now()};
    if(t.kind==='select'){lastSelectTap={el:t.el,valid,time:performance.now()};if(!valid&&e.cancelable)e.preventDefault()}
    else if(t.kind==='text'){lastTextTap={el:t.el,valid,time:performance.now(),pointerType:e.pointerType,x:e.clientX,y:e.clientY};if(valid&&(!nativeJapaneseText(t.el)||e.pointerType==='pen'||window.NoggyFlick))focusText(t.el);if(!valid&&nativeJapaneseText(t.el)&&e.cancelable)e.preventDefault()}
    else if(valid){
      if(e.cancelable)e.preventDefault();
      if(t.kind==='number'){if(!panel&&!committing)open(t.el)}
      else focusText(t.el);
    }
  }
  if(blockedDrawing.delete(e.pointerId)){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
},true);
document.addEventListener('pointercancel',e=>{
  const t=inputTaps.get(e.pointerId);if(t?.kind==='select')lastSelectTap={el:t.el,valid:false,time:performance.now()};if(t?.kind==='text')lastTextTap={el:t.el,valid:false,time:performance.now()};if(t?.kind==='number')lastNumberTap={el:t.el,valid:false,time:performance.now()};
  inputTaps.delete(e.pointerId);contacts.delete(e.pointerId);blockedDrawing.delete(e.pointerId);
},true);
// A real touchend/click is a user activation on Safari. Do not cancel the
// native tap on these editable fields or issue a delayed blur/refocus sequence.
document.addEventListener('touchend',e=>{
  const tap=lastTextTap,touch=e.changedTouches?.[0];
  if(window.NoggyFlick)return;
  if(!tap?.valid||tap.pointerType!=='touch'||!nativeJapaneseText(tap.el)||!touch||e.touches?.length||performance.now()-tap.time>300)return;
  if(Math.hypot(touch.clientX-tap.x,touch.clientY-tap.y)>TAP_MOVE||textTarget(e.target)!==tap.el)return;
  focusText(tap.el);
},{capture:true,passive:true});
document.addEventListener('click',e=>{
  if(committing||panel?.contains(e.target)||e.target.closest?.('[data-noggy-flick]'))return;
  const candidate=inputTapTarget(e.target);if(!candidate)return;
  const {el,kind}=candidate;
  // Pointer clicks cannot be a second activation route after a scroll.
  // Keyboard/screen-reader clicks (detail 0, no pointerType) remain available.
  const keyboard=e.detail===0&&!e.pointerType;
  if(kind==='number'){
    e.preventDefault();e.stopImmediatePropagation();
    const recent=lastNumberTap?.el===el&&performance.now()-lastNumberTap.time<800;if(!panel&&(keyboard||!recent||lastNumberTap.valid))open(el);
  }else if(kind==='text'&&(touchInputGate||e.pointerType==='pen'||nativeJapaneseText(el)&&window.NoggyFlick)){
    const recent=lastTextTap?.el===el&&performance.now()-lastTextTap.time<800;
    const confirmed=recent&&lastTextTap.valid;
    if(nativeJapaneseText(el)){
      if(recent&&!confirmed&&!keyboard){e.preventDefault();e.stopImmediatePropagation();lastTextTap=null;return}
      if(keyboard||confirmed||document.activeElement===el){if(window.NoggyFlick)e.preventDefault();focusText(el);lastTextTap=null;return}
      // A direct native click with no tracked gesture can still open the custom editor.
      if(window.NoggyFlick&&!recent){e.preventDefault();focusText(el)}
      return;
    }
    if(keyboard||confirmed){focusText(el);lastTextTap=null}
    else if(document.activeElement!==el||el.readOnly){e.preventDefault();e.stopImmediatePropagation()}

  }else if(kind==='select'&&!keyboard&&lastSelectTap?.el===el&&performance.now()-lastSelectTap.time<800&&!lastSelectTap.valid){
    e.preventDefault();e.stopImmediatePropagation();
  }
},true);
// Capture the focus before the click's action. A manual-entry button can create
// and focus a new input during that same click; do not immediately blur it.
let textBeforeClick=null;
document.addEventListener('click',()=>{textBeforeClick=document.activeElement},true);
document.addEventListener('click',e=>{const el=document.activeElement;if(!textControl(el)||el!==textBeforeClick||textTarget(e.target)||document.querySelector('dialog[data-noggy-text-dialog][open]')||panel?.contains(e.target))return;if(explicitTextFocus?.el===el&&performance.now()-explicitTextFocus.time<500)return;el.blur()},false);
function resetInputGestures(){inputTaps.clear();contacts.clear();blockedDrawing.clear();lastSelectTap=null;lastTextTap=null;lastNumberTap=null;explicitTextFocus=null}
window.addEventListener('blur',resetInputGestures);
let viewportWidth=window.innerWidth,viewportHeight=window.innerHeight;
function inputViewportChanged(){const w=window.innerWidth,h=window.innerHeight;if(w===viewportWidth&&h===viewportHeight)return;viewportWidth=w;viewportHeight=h;resetInputGestures();if(canvas?.dataset.inkActive){canvas._inkBinding?.reset();scheduleRecognition()}}
window.addEventListener('resize',inputViewportChanged);
window.visualViewport?.addEventListener('resize',inputViewportChanged);
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetInputGestures()});
window.addEventListener('pageshow',resetInputGestures);
document.getElementById('openInkTraining')?.addEventListener('click',training);
document.addEventListener('focusin',e=>{
  if(committing||panel||!touchInputGate||!eligible(e.target))return;
  const t=e.target;
  // Native focus must not bypass the tap decision during an ongoing contact.
  const pending=[...inputTaps.values()].some(x=>x.el===t);
  const mode=t.getAttribute('inputmode');t.setAttribute('inputmode','none');t.blur();if(mode===null)t.removeAttribute('inputmode');else t.setAttribute('inputmode',mode);
  if(!pending&&!contacts.size)open(t);
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel)close()},true);window.addEventListener('pagehide',close);
})();