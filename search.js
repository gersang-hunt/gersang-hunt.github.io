const groundFinders = new Map();
// V0.59: 검색 결과 몬스터 이름 옆 초상화(거타 몬스터 도감 이미지, monster-images.js).
// 같은 이름이라도 속성별로 그림이 다른 몬스터(원한신·탄투라카 등)는 '이름|속성'(예: 원한신|수) 키를 먼저 찾는다.
const PORTRAIT_EL_TAGS={풍:'(風)',화:'(火)',수:'(水)',뇌:'(雷)',토:'(土)',무:'(武)'};
function monsterPortrait(name,element){
 if(typeof monsterImages==='undefined'||!monsterImages||!name)return null;
 const key=canon(name);
 if(element){const byElement=monsterImages.get(key+'|'+element);if(byElement)return byElement;}
 const direct=monsterImages.get(key);
 if(direct)return direct;
 const bare=key.replace(/\([風火水雷土木豊武]\)$/,'');
 if(element){
  const byElement=monsterImages.get(bare+'|'+element);if(byElement)return byElement;
  const tag=PORTRAIT_EL_TAGS[element];
  if(tag){const byTag=monsterImages.get(bare+tag);if(byTag)return byTag;}
 }
 if(bare!==key){
  const plain=monsterImages.get(bare);
  if(plain)return plain;
 }
 if(!element){
  for(const el of ['무','풍','화','수','뇌','토']){const hit=monsterImages.get(bare+'|'+el);if(hit)return hit;}
  for(const tag of ['(火)','(水)','(風)','(雷)','(土)','(武)']){const hit=monsterImages.get(bare+tag);if(hit)return hit;}
 }
 return null;
}
function monsterThumb(name,element){
 const tile=document.createElement('span');
 tile.className='monster-thumb';
 tile.setAttribute('aria-hidden','true');
 const url=monsterPortrait(name,element);
 const initial=String(name||'').replace(/\([風火水雷土木豊武]\)$/,'').replace(/[()\[\]]/g,'').trim().slice(0,1)||'?';
 if(!url){tile.classList.add('is-empty');tile.textContent=initial;return tile;}
 const img=document.createElement('img');
 img.src=url;img.alt='';img.loading='lazy';img.decoding='async';
 img.onerror=()=>{img.remove();tile.classList.add('is-empty');tile.textContent=initial;};
 tile.append(img);
 return tile;
}
function resetGroundFinder(view) {
 const field=groundFinders.get(view);
 clearTimeout(field.timer);
 field.sequence++;
 field.input.value='';
 field.results.replaceChildren();
 field.status.textContent='';
}

function bindGroundFinder(view,inputId,resultsId,statusId) {
 const input=$(inputId), results=$(resultsId), status=$(statusId);
 const field={input,results,status,timer:null,sequence:0};
 groundFinders.set(view,field);
 input.addEventListener('input',()=>{
  clearTimeout(field.timer);
  const sequence=++field.sequence, query=input.value.trim();
  results.replaceChildren();
  status.textContent=query?'편성 검색 중…':'';
  if(!query)return;
  field.timer=setTimeout(async()=>{
   try {
    const response=await fetch('/api/search?q='+encodeURIComponent(query));
    const groups=await response.json();
    if(sequence!==field.sequence)return;
    if(!response.ok)throw Error(groups.error||'사냥터 목록을 불러오지 못했어요.');
    status.textContent=groups.length?groups.length+'개 편성':'일치하는 사냥터가 없어요.';
    results.replaceChildren(...groups.map(group=>{
     const button=document.createElement('button');
     button.type='button';
     const title=document.createElement('strong'),meta=document.createElement('span');
     title.textContent=group.name;
     meta.textContent=[group.location,group.element&&group.element+'속성',
      group.match&&group.match!==group.name?'출현 '+group.match:'',group.type==='monster'?'확률표 단독 몬스터':'']
      .filter(Boolean).join(' · ');
     button.append(monsterThumb(group.name,group.element),title,meta);
     button.onclick=()=>loadGroup(group.id,group.name,view);
     return button;
    }));
   }catch(error){if(sequence===field.sequence)status.textContent=error.message;}
  },180);
 });
 input.addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229)return;
  if(event.key==='Escape'){resetGroundFinder(view);return;}
  const first=results.firstElementChild;
  if(first){
   if(event.key==='ArrowDown'){event.preventDefault();first.focus();}
   if(event.key==='Enter'){event.preventDefault();first.click();}
   return;
  }
  // V0.59: 편성을 고른 뒤 results가 비워진 상태(예: 드랍 품목 탭에 갔다가 돌아와 이미 입력된 이름으로 Enter)에서도
  // 다시 /api/search로 조회해 정확히 일치하는 편성(없으면 첫 결과)을 바로 불러온다.
  if(event.key==='Enter'){event.preventDefault();requeryGround(view);}
 });
 results.addEventListener('keydown',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(event.key==='Escape'){event.preventDefault();resetGroundFinder(view);input.focus();return;}
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  (event.key==='ArrowDown'?button.nextElementSibling:button.previousElementSibling||input)?.focus();
 });
}
async function requeryGround(view){
 const field=groundFinders.get(view),query=field.input.value.trim();
 if(!query)return;
 const sequence=++field.sequence;
 clearTimeout(field.timer);
 field.results.replaceChildren();
 field.status.textContent='편성 검색 중…';
 try{
  const response=await fetch('/api/search?q='+encodeURIComponent(query));
  const groups=await response.json();
  if(sequence!==field.sequence)return;
  if(!response.ok)throw Error(groups.error||'사냥터 목록을 불러오지 못했어요.');
  if(!groups.length){field.status.textContent='일치하는 사냥터가 없어요.';return;}
  const key=canon(query);
  const exact=groups.find(group=>canon(group.name)===key)
   ||groups.find(group=>canon(group.name).replace(/\([風火水雷土木豊武]\)$/,'')===key);
  const target=exact||groups[0];
  loadGroup(target.id,target.name,view);
 }catch(error){if(sequence===field.sequence)field.status.textContent=error.message;}
}
bindGroundFinder('hunt','finder','matches','lookupStatus');
bindGroundFinder('drops','dropFinder','dropMatches','dropLookup');
bindGroundFinder('sim','simFinder','simMatches','simLookup');

async function loadGroup(id,name,view='hunt'){
 const field=groundFinders.get(view), sequence=++field.sequence, initialView=activeHuntView;
 clearTimeout(field.timer);
 field.status.textContent='편성·드랍·주작 시세 조회 중…';
 try{
  const ext=document.documentElement.dataset.jujakPrices;
  const targetRaw=name||imported.find(x=>x.id===id)?.name;
  // V0.57: 편성 이름에 붙은 속성 꼬리표(火/水/風/雷…)는 화면 표기용이다. 거타 편성 이름에는 없으므로
  // PC 확장 프로그램(jujak-prices)에는 원래 이름으로 조회를 요청한다.
  const targetName=targetRaw&&String(targetRaw).replace(/\([風火水雷土木豊武]\)$/,'');
  const direct=ext && targetName && window.chrome?.runtime?.sendMessage
   ? chrome.runtime.sendMessage(ext,{type:'price',id,name:targetName}).catch(e=>({error:e.message})) : null;
  const resp=await fetch('/api/group?id='+id,{cache:'no-store'});let g=await resp.json();if(sequence!==field.sequence)return;
  if(!resp.ok)throw Error(g.error);
  const previous=imported.find(x=>x.id===id);
  g=withSavedPrices(g,previous);
  const quote=await direct;
  if(sequence!==field.sequence)return;
  if(quote?.items?.length){
   const prices=new Map(quote.items.map(item=>[canon(item.name),item]));
   g={...g,source:'browser',at:quote.at,items:g.items.map(item=>{
    const k=canon(item.name),q=prices.get(k);
    if(!q)return {...item,rawShop:null,shop:null,market:null};
    prices.delete(k);
    return {...item,...q,shop:q.rawShop==null?null:q.bonus?Math.floor(q.rawShop*1.3):q.rawShop};
   })};
   for(const q of prices.values())g.items.push({...q,shop:q.rawShop==null?null:q.bonus?Math.floor(q.rawShop*1.3):q.rawShop,profile:[]});
  }else if(priceSnapshot){
   // 확장 프로그램이 없는 환경: 저장된 최신 시세 스냅숏을 적용한다.
   g={...g,source:'snapshot',at:new Date(priceSnapshot.at).toISOString(),items:g.items.map(item=>{
    const entry=snapshotPrices.get(canon(item.name));
    if(!entry)return item;
    const shop=snapshotShop(entry);
    return {...item,rawShop:entry[0],bonus:!!entry[1],shop:shop==null?item.shop:shop,market:entry[2]==null?item.market:entry[2]};
   })};
  }
  const label=integrate(g),row=DATA.places.find(p=>p[0]===label);
  // V0.60: 확장 프로그램이 가져온 최신 시세를 스냅숏·도감·제작 계산기에도 함께 반영한다.
  if(quote?.items?.length && typeof rememberLivePrices==='function'){
   rememberLivePrices(quote.items,Date.parse(quote.at)||Date.now());
  }
  places.set(label,{name:label,element:row[1],air:row[2],rows:row[3]});
  const i=imported.findIndex(x=>x.id===id);
  if(i<0)imported.push(g);else imported[i]=g;
  try{localStorage.setItem(liveKey,JSON.stringify(imported));}catch{$('storageStatus').textContent='이 브라우저의 저장 공간이 부족합니다.';}
  for(const n of ['place','first','second'])if(!Array.from($(n).options).some(o=>o.value===label))$(n).add(new Option(label,label));
  if(view==='sim'){
   tabGrounds.sim=label;
  }else{
   if(view==='hunt'){
    $('place').value=label;
    resetGroundFinder('drops');
   }
   tabGrounds.drops=label;
   $('itemSearch').value='';
  }
  field.input.value=g.name;
  field.results.replaceChildren();
  field.status.textContent=g.items.length+'품목 · '+(g.source==='browser'?'내 브라우저에서 시세 조회':g.source==='snapshot'?'거타 시세 · 마지막 갱신 '+new Date(g.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST':g.source?'실시간 시세 연결 안 됨 · 저장 자료 사용':'거타 시세 조회 완료');
  if(quote?.error)field.status.textContent+=' · PC 조회 실패 ('+quote.error+')';
  save();
  if(activeHuntView===initialView){
   if(view==='hunt')openHuntView('drops',true,true);
   else if(view===activeHuntView)$(view).open=true;
  }
  render();
 }catch(error){if(sequence===field.sequence)field.status.textContent=error.message;}
}

if(document.documentElement.dataset.jujakPrices)$('priceStatus').textContent='연결됨 · 사냥터 검색과 전체 품목 도감에서 거타 시세를 바로 조회합니다.';
else $('priceStatus').textContent='확장 프로그램이 없어도 사이트에 저장된 최신 주작 시세로 계산합니다. PC에서 사냥터·도감 모두 실시간으로 조회하려면 아래 순서로 연결하세요.';

// Older caches stored prices and drop evidence together. Keep quotes while
// refreshing the formation and probabilities from the current dataset.
function withSavedPrices(group,previous){
 if(!group.source || !previous || previous.source==='rates' || (group.at && Date.parse(previous.at)<Date.parse(group.at)))return group;
 const saved=new Map(previous.items.map(it=>[canon(it.name),it]));
 const items=group.items.map(it=>{
  const k=canon(it.name),prior=saved.get(k);saved.delete(k);
  if(!prior)return it;
  return {...it,rawShop:prior.rawShop,bonus:prior.bonus,shop:prior.shop,market:prior.market,image:it.image||prior.image,
   monsterNames:it.monsterNames||prior.monsterNames};
 });
 for(const it of saved.values())if(it.monsterNames?.length||!it.profile?.length)items.push({...it,profile:[]});
 return {...group,source:'saved',at:previous.at,items};
}
async function refreshOldDropData(){
 for(const old of imported.slice()){
  if(old.dropVersion===2)continue;
  try{
   const response=await fetch('/api/group?id='+encodeURIComponent(old.id));
   if(!response.ok)continue;
   const fresh=await response.json(), index=imported.indexOf(old);
   if(index<0||fresh.dropVersion!==2)continue;
   const group=withSavedPrices(fresh,old),label=integrate(group);
   const rec=DATA.places.find(p=>p[0]===label);
   places.set(label,{name:label,element:rec[1],air:rec[2],rows:rec[3]});
   imported[index]=group;
   try{localStorage.setItem(liveKey,JSON.stringify(imported));}catch{}
   render();
  }catch{}
 }
}
window.addEventListener('load',refreshOldDropData);
