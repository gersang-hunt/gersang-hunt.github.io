const ALLOWED_ORIGINS=new Set(['https://gersang-hunt.github.io','https://geosang-jujak-hunt.paperyiguana32.chatgpt.site']);
const BROWSER_SOURCE='내 브라우저에서 거타 조회';
const canonItem=s=>String(s||'').normalize('NFKC').replace(/[\s_]/g,'');

function flightStream(html){
 let stream='';
 for(const match of html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)){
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

// V1.0.2: 편성(몬스터) 조회 — 기존 동작 그대로.
async function groupPrice(msg){
 const url=new URL('https://geota.co.kr/gersang/calculator/store');
 url.search=new URLSearchParams({serverId:'2',keyword:msg.name,monsterGroupId:String(msg.id)});
 const response=await fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('거타 HTTP '+response.status);
 const html=await response.text();
 if(html.length>4000000)throw Error('페이지 크기 초과');
 // Return only the selected public price records, never raw HTML.
 const stream=flightStream(html);
 const group=flightObject(stream,/"serverId":2,"listData":(?=\{)/);
 if(!group)throw Error('주작 가격표를 찾지 못했습니다.');
 if(group.monsterName!==msg.name || !Array.isArray(group.dropItemList))throw Error('선택한 몬스터의 가격표를 확인하지 못했습니다.');
 return {items:group.dropItemList.map(x=>({name:x.itemName,monsterNames:x.monsterNames,rawShop:x.itemSellPrice??null,bonus:!x.isExistStore,market:x.itemMarketPrice??null})),at:new Date().toISOString()};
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
 const at=new Date().toISOString();
 return {name:msg.name,amount:prices.length?Math.min(...prices):null,count:rows.length,
  quantity:rows.reduce((sum,x)=>sum+(Number(x.totalQuantity)||0),0),asOf:at,at,source:BROWSER_SOURCE};
}

chrome.runtime.onMessageExternal.addListener((msg,sender,reply)=>{
 if(!ALLOWED_ORIGINS.has(sender.origin))return;
 if(msg?.type==='price'){
  if(!Number.isSafeInteger(msg.id) || msg.id<=0 || typeof msg.name!=='string' || msg.name.length>150)return;
  groupPrice(msg).then(reply,error=>reply({error:error.message}));
  return true;
 }
 if(msg?.type==='item-price'){
  if(typeof msg.name!=='string' || !msg.name.trim() || msg.name.length>150)return;
  itemPrice(msg).then(reply,error=>reply({error:error.message}));
  return true;
 }
});
