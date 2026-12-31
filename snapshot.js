'use strict';
// 거타 시세 스냅숏(prices-latest.json) 읽기.
// PC의 Chrome 확장 프로그램(jujak-prices)이 없으면 거타를 직접 조회할 수 없어서,
// 저장소에 주기적으로 갱신되는 시세 파일을 대신 사용한다. 확장 프로그램이 있으면
// 검색한 편성·도감 품목에서 브라우저로 직접 조회한 값이 우선한다.
const observed132=new Map();
const snapshotFile='prices-latest.json';
const snapshotPrices=new Map(), quoteTimes=new Map();
const snapshotAliasKeys=new Set();  // V0.62: 제작 자료 표기 별칭 키(거타 정식 품명이 아니라 라이브 조회 대상에선 뺀다)
let priceSnapshot=null;
const snapshotShop=entry=>entry[0]==null?null:entry[1]?Math.floor(entry[0]*1.3):entry[0];
// V0.60: 확장 프로그램으로 조회한 개별 품목 시세(도감·사냥터 공용)를 기억해 두는 저장소.
// 스냅숏이 더 오래된 값이면 이 값이 도감·제작 계산기에도 그대로 쓰인다.
const liveItemStoreKey='jujak-geota-live-items-v1';
function readLiveItemStore(){
 try{const raw=JSON.parse(localStorage.getItem(liveItemStoreKey)||'{}');return raw&&typeof raw==='object'?raw:{};}catch{return {};}
}
function saveLiveItemStore(store){
 try{localStorage.setItem(liveItemStoreKey,JSON.stringify(store));}catch{}
}
function applyLiveEntry(key,id,entry,stamp){
 const sell=entry[0]==null?null:Number(entry[0]), bonus=!!entry[1], market=entry[2]==null?null:Number(entry[2]);
 if(entry[2]>0&&entry[4]===stamp)observed132.set(key,[entry[2],stamp]);
 quoteTimes.set(key,stamp);
 snapshotPrices.set(key,[sell,bonus?1:0,market]);
 if(sell!=null)catalogShop.set(key,[sell,bonus]);
 if(id!=null){
  const item=DATA.items[id];
  if(item){
   if(sell!=null)item[1]=bonus?Math.floor(sell*1.3):sell;
   item[2]=market;
  }
  if(sell!=null)rawPrices.set(id,[sell,bonus]);
  livePrices.set(id,stamp);
 }
}
// items: [{name, rawShop?, sell?, bonus?, market?, amount?}] — amount 는 확장 프로그램 item-price 응답의 육의전 최저가.
function validQuoteStamp131(stamp){return Number.isSafeInteger(stamp)&&stamp>0&&stamp<=Date.now()+300000;}
function rememberLivePrices(items, at){
 if(!Array.isArray(items)||!items.length)return 0;
 const stamp=Number.isFinite(Number(at))?Number(at):Date.parse(at);
 if(!validQuoteStamp131(stamp))return 0;
 const store=readLiveItemStore();
 let changed=0;
 for(const it of items){
  if(!it||typeof it.name!=='string')continue;
  const key=canon(it.name), id=ids.get(key)??null;
  const existing=snapshotPrices.get(key)||null;
  const prior=Array.isArray(store[key])?store[key]:null;
  if(stamp<(quoteTimes.get(key)||priceSnapshot?.at||0))continue;
  if(prior && validQuoteStamp131(Number(prior[3])) && Number(prior[3])>stamp)continue;
  const rawShop=it.rawShop!=null&&Number.isFinite(Number(it.rawShop))?Number(it.rawShop)
   :(it.sell!=null&&Number.isFinite(Number(it.sell))?Number(it.sell):null);
  const hasMarket=it.market!==undefined||it.amount!==undefined;
  const market=it.market!==undefined?it.market:(it.amount!==undefined?it.amount:null);
  if(hasMarket&&(!Number.isSafeInteger(Number(market))||Number(market)<=0||Number(market)>1e12))continue;
  const sell=rawShop!=null?rawShop:(existing&&existing[0]!=null?existing[0]:(prior&&prior[0]!=null?prior[0]:null));
  const bonus=it.bonus!=null?!!it.bonus:(existing?!!existing[1]:(prior?!!prior[1]:false));
  const marketValue=hasMarket?(market==null?null:Number(market)):(existing?existing[2]:(prior?prior[2]:null));
  const entry=[sell==null?null:Number(sell),bonus?1:0,marketValue==null?null:Number(marketValue),stamp,hasMarket?stamp:(prior?.[4]||0)];
  store[key]=entry;applyLiveEntry(key,id,entry,stamp);changed++;
 }
 if(changed){
  saveLiveItemStore(store);
  notifyPriceChange();
 }
 return changed;
}
// V0.62: 시세가 바뀌면 열려 있는 계산기 화면이 다시 계산하도록 알린다.
function notifyPriceChange(){
 try{window.dispatchEvent(new CustomEvent('gersang:prices'));}catch{}
}
function applyLiveItemMemory(){
 const store=readLiveItemStore(), floor=priceSnapshot?.at||0;
 let applied=0;
 for(const [key,entry] of Object.entries(store)){
  if(!Array.isArray(entry)||entry.length<4)continue;
  const stamp=Number(entry[3])||0;
  if(!validQuoteStamp131(stamp)||!Number.isSafeInteger(entry[2])||entry[2]<=0||entry[2]>1e12||stamp<=(quoteTimes.get(key)||floor))continue;
  applyLiveEntry(key,ids.get(key)??null,entry,stamp);applied++;
 }
 return applied;
}

function applySnapshot(data){
 if(!data || typeof data!=='object' || !data.items || data.server?.id!==2 || data.server?.name!=='주작')return 0;
 const at=Date.parse(data.updatedAt||'');
 if(!validQuoteStamp131(at))return 0;
 let applied=0;
 for(const [name,entry] of Object.entries(data.items)){
  if(!Array.isArray(entry)||entry.length<3||![entry[0],entry[2]].every(v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=1e12)||![0,1,false,true].includes(entry[1]))continue;
  const shop=snapshotShop(entry), key=canon(name);
  const stamp=Object.hasOwn(data.retained||{},name)?Date.parse(data.retained[name]):at;
  if(!validQuoteStamp131(stamp)||stamp>at)continue;
  if((quoteTimes.get(key)||0)>stamp)continue;
  quoteTimes.set(key,stamp);
  snapshotPrices.set(key,entry);
  if(shop!=null)catalogShop.set(key,[entry[0],!!entry[1]]);else catalogShop.delete(key);
  const id=ids.get(key);
  if(id==null)continue;
  const item=DATA.items[id];
  if(shop!=null)item[1]=shop;
  item[2]=entry[2]??null;
  if(shop==null)rawPrices.delete(id);
  if(shop!=null)rawPrices.set(id,[entry[0],!!entry[1]]);
  livePrices.set(id,stamp);
  applied++;
 }
 // V0.62: 제작 자료 표기 차이(예: '화룡불꽃' ↔ '화룡의불꽃') 별칭 — 정식 품명의 시세를 별칭 이름으로도 찾게 한다.
 for(const [alias,target] of Object.entries(data.aliases||{})){
  if(typeof alias!=='string'||typeof target!=='string')continue;
  const bound=/거래불가|계정귀속|\(거불\)/;
  if(bound.test(alias)!==bound.test(target))continue;
  const key=canon(alias), entry=snapshotPrices.get(canon(target));
  if(!entry)continue;
  const stamp=quoteTimes.get(canon(target))||at;
  if((quoteTimes.get(key)||0)>stamp)continue;
  quoteTimes.set(key,stamp);
  snapshotPrices.set(key,entry);snapshotAliasKeys.add(key);
 }
 priceSnapshot={at,applied,total:snapshotPrices.size,server:data.server?.name||'주작',groups:data.groups||null,aliases:snapshotAliasKeys.size};
 window.priceSnapshot=priceSnapshot;
 return applied;
}

(async()=>{
 let applied=0;
 try{
  const response=await fetch(snapshotFile,{cache:'no-store'});
  if(response.ok)applied=applySnapshot(await response.json());
 }catch{}
 let remembered=0;
 try{remembered=applyLiveItemMemory();}catch{}
 if((applied||remembered) && typeof render==='function')render();
 if(applied||remembered)notifyPriceChange();
 refreshPriceHealth();
})();

async function refreshPriceHealth(){
 const labels={http403:'요청 거부 (403)',http401:'인증 필요',http429:'요청 제한',timeout:'시간 초과',failed:'수집 실패'};
 const fmt=t=>new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
 let state;
 try{
  const response=await fetch('price-status.json',{cache:'no-store'});
  if(response.ok)state=await response.json();
 }catch{}
 const main=state?.main, extra=state?.extra;
 const info=[priceSnapshot?'주작 시세 · 마지막 저장 '+fmt(priceSnapshot.at)+' KST':'주작 시세 파일을 불러오지 못했어요'];
 let warn=!priceSnapshot;
 if(!main){info.push('갱신 상태 확인 불가');warn=true;}
 else if(main.state!=='ok'){
  info.push(fmt(main.at)+' 갱신 실패 · '+(labels[main.state]||'이전 시세 유지'));warn=true;
 }else if(Date.parse(main.updatedAt)!==priceSnapshot?.at){
  info.push('저장 시각이 달라요. 잠시 후 새로고침하세요.');warn=true;
 }else{
  info.push('주요 시세 갱신 완료');
  if(main.retained)info.push('이전 가격 유지 '+main.retained+'종');
  if(main.missed||main.stalePages)info.push('일부 조회 누락');
  if(extra?.run===main.run){
   if(extra.state!=='ok'){info.push('추가 조회 실패 · '+(labels[extra.state]||'주요 시세 유지'));warn=true;}
   else if(extra.failed)info.push('추가 조회 '+extra.failed+'건 미확인');
  }
 }
 for(const el of document.querySelectorAll('.price-health')){
  el.textContent=info.join(' · ');el.hidden=false;
  el.style.color=warn?'var(--gold)':'var(--muted)';
 }
}
