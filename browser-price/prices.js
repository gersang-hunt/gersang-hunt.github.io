const ALLOWED_ORIGINS=new Set(['https://gersang-hunt.github.io','https://geosang-jujak-hunt.paperyiguana32.chatgpt.site']);
chrome.runtime.onMessageExternal.addListener((msg,sender,reply)=>{
 if(!ALLOWED_ORIGINS.has(sender.origin) || msg?.type!=='price' || !Number.isSafeInteger(msg.id) || msg.id<=0 || typeof msg.name!=='string' || msg.name.length>150)return;
 const url=new URL('https://geota.co.kr/gersang/calculator/store');
 url.search=new URLSearchParams({serverId:'2',keyword:msg.name,monsterGroupId:String(msg.id)});
 fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)})
 .then(async response=>{
  if(!response.ok)throw Error('거타 HTTP '+response.status);
  const html=await response.text();
  if(html.length>4000000)throw Error('페이지 크기 초과');
  // Return only the selected public price records, never raw HTML.
  let stream='';
  for(const match of html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)){
   const [kind,payload]=JSON.parse(match[1]);if(kind===1)stream+=payload;
  }
  const marker=/"serverId":2,"listData":(?=\{)/.exec(stream);
  if(!marker)throw Error('주작 가격표를 찾지 못했습니다.');
  const data=stream.slice(marker.index+marker[0].length);
  let depth=0,quoted=false;
  for(let i=0;i<data.length;i++){
   const c=data[i];
   if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false;}
   else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){
    const group=JSON.parse(data.slice(0,i+1));
    if(group.monsterName!==msg.name || !Array.isArray(group.dropItemList))break;
    return {items:group.dropItemList.map(x=>({name:x.itemName,monsterNames:x.monsterNames,rawShop:x.itemSellPrice??null,bonus:!x.isExistStore,market:x.itemMarketPrice??null})),at:new Date().toISOString()};
   }
  }
  throw Error('선택한 몬스터의 가격표를 확인하지 못했습니다.');
 }).then(reply,error=>reply({error:error.message}));
 return true;
});
