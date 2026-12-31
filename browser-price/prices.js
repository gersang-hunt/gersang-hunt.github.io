const BROWSER_SOURCE='내 브라우저에서 거타 조회';
const canonItem=s=>String(s||'').normalize('NFKC').replace(/[\s_]/g,'');

function flightStream(html){
 let stream='';
 for(const match of html.matchAll(/self\.__next_f\.push\(\s*(\[.*?\])\s*\)\s*;?\s*<\/script>/gs)){
  try{const [kind,payload]=JSON.parse(match[1]);if(kind===1)stream+=payload;}catch{}
 }
 return stream;
}
function flightObject(stream,marker){
 const at=marker.exec(stream);
 if(!at)return null;
 const start=stream.indexOf('{',at.index);
 if(start<0)return null;
 let depth=0,quoted=false;
 for(let i=start;i<stream.length;i++){
  const c=stream[i];
  if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false;}
  else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){
   try{return JSON.parse(stream.slice(start,i+1));}catch{return null;}
  }
 }
 return null;
}

// 가격표와 같은 객체에 있는 서버 정보만 신뢰한다. 필드 순서와 간격은 무관하다.
function groupData(stream,msg){
 let result=null,budget=8000000;
 const isId=(v,id)=>v===id||v===String(id);
 for(const line of stream.split('\n')){
  if(!line.includes('"listData"'))continue;
  const stack=[];
  for(let i=0;i<line.length;i++){
   const c=line[i];
   if(c==='"'){
    const start=i;
    while(++i<line.length&&line[i]!=='"')if(line[i]==='\\')i++;
    if(stack.length&&i-start===9&&line.startsWith('"listData"',start))stack.at(-1).candidate=true;
   }else if(c==='{')stack.push({start:i});
   else if(c==='}'&&stack.length){
    const frame=stack.pop();
    if(!frame.candidate)continue;
    if((budget-=i+1-frame.start)<0)throw Error('가격표 크기 초과');
    let parent;
    try{parent=JSON.parse(line.slice(frame.start,i+1));}catch{continue;}
    const g=parent.listData;
    if(!g||!isId(parent.serverId,2)||g.monsterName!==msg.name||!Array.isArray(g.dropItemList))continue;
    if(g.serverId!==undefined&&!isId(g.serverId,2))continue;
    if([parent.monsterGroupId,g.monsterGroupId].some(id=>id!==undefined&&!isId(id,msg.id)))continue;
    if(result&&JSON.stringify(result.dropItemList)!==JSON.stringify(g.dropItemList))throw Error('가격표 중복');
    result=g;
   }
  }
 }
 if(!result)throw Error('선택한 주작 편성을 확인하지 못했습니다.');
 return result;
}
function groupRows(data,requested){
 const allowed=new Set(requested.map(key)),prices=new Map();
 for(const row of data.dropItemList){
  if(!valid(row?.itemName))throw Error('품목명 확인 필요');
  const k=key(row.itemName);
  if(!allowed.has(k))continue;
  const raw=row.itemMarketPrice;
  if(raw===null||raw===0||raw==='0')continue;
  const amount=typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):raw;
  if(!okPrice(amount))throw Error('단가 확인 필요');
  if(prices.has(k)&&prices.get(k).market!==amount)throw Error('동명 가격 불일치');
  prices.set(k,{name:row.itemName,market:amount});
 }
 if(!prices.size)throw Error('확인된 가격 없음');
 return [...prices.values()];
}
async function groupPrice(msg){
 const url=new URL('https://geota.co.kr/gersang/calculator/store');
 url.search=new URLSearchParams({serverId:'2',keyword:msg.name,monsterGroupId:String(msg.id)});
 const response=await fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('거타 HTTP '+response.status);
 const html=await response.text();
 if(html.length>4000000)throw Error('페이지 크기 초과');
 // Return only the selected public price records, never raw HTML.
 const stream=flightStream(html);
 return {items:groupRows(groupData(stream,msg),msg.names),at:new Date().toISOString()};
}

// V1.0.2: 개별 품목 조회 — 거타 육의전(주작) 목록에서 정확히 같은 이름의 품목만 골라 최저 매물가를 돌려준다.
async function itemPrice(msg){
 const url=new URL('https://geota.co.kr/gersang/yukeuijeon/2');
 url.search=new URLSearchParams({itemName:msg.name,category:'item',searchType:'synchronized',orderType:'price',orderDirection:'asc',page:'1'});
 const response=await fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('거타 HTTP '+response.status);
 const html=await response.text();
 if(html.length>4000000)throw Error('페이지 크기 초과');
 const stream=flightStream(html);
 const listData=flightObject(stream,/"listData":(?=\{)/);
 if(!listData||!Array.isArray(listData.contents))throw Error('육의전 목록을 찾지 못했습니다.');
 const key=canonItem(msg.name);
 const rows=listData.contents.filter(x=>x&&canonItem(x.itemName)===key);
 const prices=rows.map(x=>Number(x.price)).filter(p=>Number.isFinite(p)&&p>0);
 if(listData.contents.some(x=>!x||!valid(x.itemName))||(listData.totalElements!==undefined&&(!Number.isSafeInteger(listData.totalElements)||listData.totalElements<listData.contents.length)))throw Error('Invalid row');
 if(!rows.length)throw Error('Unconfirmed absence');
 if(rows.some(x=>!['number','string'].includes(typeof x.price)||!/^\d+$/.test(String(x.price))||!okPrice(Number(x.price))))throw Error('Invalid price');
 const at=new Date().toISOString();
 return {name:msg.name,amount:prices.length?Math.min(...prices):null,count:rows.length,
  quantity:rows.reduce((sum,x)=>sum+(Number(x.totalQuantity)||0),0),asOf:at,at,source:BROWSER_SOURCE};
}


// Unified desktop + board. Only this worker writes to the profile store.
const HOUR=3600000, STORE='jujak116';
const valid=n=>typeof n==='string'&&n.trim().length>0&&n.length<=150;
const key=n=>'i:'+canonItem(n);
const okPrice=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
let queue=Promise.resolve(),stopUntil=0,nextRequest=0;
async function shared(m,internal){
 const state=(await chrome.storage.local.get(STORE))[STORE]||{until:0,rows:{}};
 const now=Date.now(), rows=state.rows;
 state.until=Math.max(state.until,stopUntil);
 const save=()=>chrome.storage.local.set({[STORE]:state});
 const last=state.last128??={};
 for(const [k,row] of Object.entries(rows))if(row.desktopName&&okPrice(row.amount)&&row.t>0&&row.t<=now&&row.t>=(last[k]?.t||0))last[k]={...row};
 for(const [k,row] of Object.entries(rows))if(!(row.t<=now&&row.t>now-6*HOUR))delete rows[k];
 if(!internal&&m.type==='desktop123'){
  return {items:Object.values(last).filter(row=>row.t<=now&&row.desktopName&&okPrice(row.amount)).map(row=>({name:row.desktopName,amount:row.amount,at:row.t}))};
 }
 if(internal&&m.type==='hello'){
  if(m.until>now&&m.until<=now+6*HOUR)state.until=Math.max(state.until,m.until);
  for(const r of m.seed||[]){
   if(!valid(r.name)||!(r.t<=now&&r.t>now-6*HOUR)||!(okPrice(r.amount)||r.amount===0))continue;
   if((rows[key(r.name)]?.t||0)<r.t)rows[key(r.name)]={t:r.t,amount:r.amount||null};
  }
  await save();return {version:117,until:state.until};
 }
 if(!valid(m.name))throw Error('품목명 확인 필요');
 const group=m.type==='price';
 if(group?!(Number.isSafeInteger(m.id)&&m.id>0&&Array.isArray(m.names)&&m.names.length<=500):m.type!=='item-price')throw Error('요청 형식 오류');
 const groupKey='g:'+m.id+':'+canonItem(m.name);
 const names=group?m.names.filter(valid):[m.name];
 const blocked=()=>({error:'403 · '+new Date(state.until).toLocaleString('ko-KR')+'까지 자동 조회 중단',until:state.until});
 let error='',cached=true;
 if((!group||!rows[groupKey])&&names.some(n=>!rows[key(n)])&&state.until<=now){
  cached=false;
  if(nextRequest>Date.now())await new Promise(r=>setTimeout(r,nextRequest-Date.now()));
  nextRequest=Date.now()+3000;
  try{
   const answer=await (group?groupPrice(m):itemPrice(m));
   const t=Date.parse(answer.at);
   if(group){
    rows[groupKey]={t};
    const allowed=new Set(names.map(key));
    for(const it of answer.items){
     const k=key(it.name);
     if(allowed.has(k)&&!rows[k]&&okPrice(it.market))rows[k]={amount:it.market,t};
    }
   }else if(okPrice(answer.amount)||answer.amount===null)rows[key(m.name)]={amount:answer.amount,t};
  }catch(e){
   if(/HTTP 403/.test(e.message))state.until=stopUntil=Date.now()+6*HOUR;
   else error='시세 확인 실패';
  }
  await save();
 }
 const pause=state.until>Date.now()?blocked():{};
 if(group){
  const items=names.filter(n=>rows[key(n)]?.amount).map(name=>({name,market:rows[key(name)].amount,at:new Date(rows[key(name)].t).toISOString()}));
  return {items,at:items.map(x=>x.at).sort().pop(),cached,error,...pause};
 }
 const row=rows[key(m.name)];
 if(internal&&row&&row.amount&&row.desktopName!==m.name){
  row.desktopName=m.name;await save();
 }
 if(!row)return pause.until?pause:{error:error||'시세 미확인'};
 return {name:m.name,amount:row.amount,at:new Date(row.t).toISOString(),source:cached?'통합 캐시':BROWSER_SOURCE,cached};
}
function dispatch(m,internal,reply){
 const job=queue.then(()=>shared(m,internal));
 queue=job.catch(()=>{});
 job.then(reply,()=>reply({error:'통합 시세 저장소 확인 필요'}));return true;
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id===chrome.runtime.id&&s.url?.split('#')[0]===chrome.runtime.getURL('end112.html'))return dispatch(m,true,reply);
});
chrome.runtime.onMessageExternal.addListener((m,s,reply)=>{
 if(s.origin==='https://gersang-hunt.github.io')return dispatch(m,false,reply);
});

// Only the explicit pairing page enables the local alarm. No tabs or windows.
const alarm120='hunt-local-120';
let busy120=false;
async function arm120(){
 if((await chrome.storage.local.get('pair120')).pair120 && !await chrome.alarms.get(alarm120))
  await chrome.alarms.create(alarm120,{periodInMinutes:0.5});
}
chrome.runtime.onInstalled.addListener(arm120);
chrome.runtime.onStartup.addListener(arm120);
chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm120)poll120()});
// Read our own unpacked manifest. No price request, quota use or external update URL.
async function reloadIfNewer127(){
 try{
  const current=chrome.runtime.getManifest();
  const response=await fetch(chrome.runtime.getURL('manifest.json'),{cache:'no-store'});
  if(!response.ok)return false;
  const disk=await response.json();
  if(!current.key||disk.key!==current.key||!/^\d+(?:\.\d+){1,3}$/.test(disk.version))return false;
  const a=disk.version.split('.').map(Number),b=current.version.split('.').map(Number);
  const diff=[0,1,2,3].map(i=>(a[i]||0)-(b[i]||0)).find(x=>x!==0);
  if(!(diff>0))return false;
  // Do not interrupt an active web lookup or the initial pairing tab.
  const prior=queue;
  await prior;
  if(prior!==queue)return false;
  if(chrome.runtime.getContexts){
   const pages=await chrome.runtime.getContexts({contextTypes:['TAB']});
   if(pages.some(p=>p.documentUrl?.startsWith(chrome.runtime.getURL('end112.html'))))return false;
  }
  if(prior!==queue)return false;
  chrome.runtime.reload();
  return true;
 }catch{return false;}
}
async function poll120(){
 if(busy120)return;
 busy120=true;
 try{
  const {pair120}=await chrome.storage.local.get('pair120');
  if(!/^[a-f0-9]{32}$/.test(pair120))return;
  if(await reloadIfNewer127())return;
  const post=async(path,timeout)=>{
   const response=await fetch('http://127.0.0.1:49372/'+path,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});
   if(!response.ok)throw Error('local');
   return response.json();
  };
  const a=crypto.randomUUID().replaceAll('-','');
  const hello=await post('hello120/'+a,4500);
  if(!/^[a-f0-9]{32}$/.test(hello.b))return;
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(pair120),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const mac=async label=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(label+a+hello.b))),b=>b.toString(16).padStart(2,'0')).join('');
  if(hello.proof!==await mac('server'))return;
  const session=await mac('client');
  let status='ready117';
  for(let i=0;;i++){
   const job=await post(session+'/'+i+'/'+status,25000);
   if(job.done)return;
   if(job.wait){status='poll';continue;}
   if(!job.live||typeof job.name!=='string'||!job.name||job.name.length>150)return;
   const q=await new Promise(resolve=>dispatch({type:'item-price',name:job.name},true,resolve));
   status=q?.until?'blocked~'+q.until:q?.error?'error':(q.amount===null?'empty':String(q.amount))+'~'+Date.parse(q.at);
  }
 }catch{}finally{busy120=false}
}
