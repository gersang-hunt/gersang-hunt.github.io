'use strict';
// 거타 시세 스냅숏(prices-latest.json) 읽기.
// PC의 Chrome 확장 프로그램(jujak-prices)이 없으면 거타를 직접 조회할 수 없어서,
// 저장소에 주기적으로 갱신되는 시세 파일을 대신 사용한다. 확장 프로그램이 있으면
// 검색한 편성은 브라우저에서 직접 조회한 값이 우선한다.
const snapshotFile='prices-latest.json';
const snapshotPrices=new Map();
let priceSnapshot=null;
const snapshotShop=entry=>entry[0]==null?null:entry[1]?Math.floor(entry[0]*1.3):entry[0];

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
 try{
  const response=await fetch(snapshotFile,{cache:'no-store'});
  if(!response.ok)return;
  const applied=applySnapshot(await response.json());
  if(applied && typeof render==='function')render();
 }catch{}
})();
