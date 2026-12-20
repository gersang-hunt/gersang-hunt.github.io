'use strict';
// 거타 시세 스냅숏(prices-latest.json) 읽기.
// PC의 Chrome 확장 프로그램(jujak-prices)이 없으면 거타를 직접 조회할 수 없어서,
// 저장소에 주기적으로 갱신되는 시세 파일을 대신 사용한다. 확장 프로그램이 있으면
// 검색한 편성·도감 품목에서 브라우저로 직접 조회한 값이 우선한다.
const snapshotFile='prices-latest.json';
const snapshotPrices=new Map();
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
function rememberLivePrices(items, at){
 if(!Array.isArray(items)||!items.length)return 0;
 const stamp=Number.isFinite(Number(at))?Number(at):(Date.parse(at)||Date.now());
 const store=readLiveItemStore();
 let changed=0;
 for(const it of items){
  if(!it||typeof it.name!=='string')continue;
  const key=canon(it.name), id=ids.get(key)??null;
  const existing=snapshotPrices.get(key)||null;
  const prior=Array.isArray(store[key])?store[key]:null;
  if(prior && (Number(prior[3])||0)>stamp)continue;
  const rawShop=it.rawShop!=null&&Number.isFinite(Number(it.rawShop))?Number(it.rawShop)
   :(it.sell!=null&&Number.isFinite(Number(it.sell))?Number(it.sell):null);
  const hasMarket=it.market!==undefined||it.amount!==undefined;
  const market=it.market!==undefined?it.market:(it.amount!==undefined?it.amount:null);
  const sell=rawShop!=null?rawShop:(existing&&existing[0]!=null?existing[0]:(prior&&prior[0]!=null?prior[0]:null));
  const bonus=it.bonus!=null?!!it.bonus:(existing?!!existing[1]:(prior?!!prior[1]:false));
  const marketValue=hasMarket?(market==null?null:Number(market)):(existing?existing[2]:(prior?prior[2]:null));
  const entry=[sell==null?null:Number(sell),bonus?1:0,marketValue==null?null:Number(marketValue),stamp];
  store[key]=entry;applyLiveEntry(key,id,entry,stamp);changed++;
 }
 if(changed)saveLiveItemStore(store);
 return changed;
}
function applyLiveItemMemory(){
 const store=readLiveItemStore(), floor=priceSnapshot?.at||0;
 let applied=0;
 for(const [key,entry] of Object.entries(store)){
  if(!Array.isArray(entry)||entry.length<4)continue;
  const stamp=Number(entry[3])||0;
  if(stamp<=floor)continue;
  applyLiveEntry(key,ids.get(key)??null,entry,stamp);applied++;
 }
 return applied;
}

function applySnapshot(data){
 if(!data || typeof data!=='object' || !data.items)return 0;
 const at=Date.parse(data.updatedAt||'')||Date.now();
 let applied=0;
 for(const [name,entry] of Object.entries(data.items)){
  if(!Array.isArray(entry))continue;
  const shop=snapshotShop(entry), key=canon(name);
  snapshotPrices.set(key,entry);
  if(shop!=null)catalogShop.set(key,[entry[0],!!entry[1]]);
  const id=ids.get(key);
  if(id==null)continue;
  const item=DATA.items[id];
  if(shop!=null)item[1]=shop;
  if(entry[2]!=null)item[2]=entry[2];
  if(shop!=null)rawPrices.set(id,[entry[0],!!entry[1]]);
  livePrices.set(id,at);
  applied++;
 }
 priceSnapshot={at,applied,total:snapshotPrices.size,server:data.server?.name||'주작',groups:data.groups||null};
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
})();
