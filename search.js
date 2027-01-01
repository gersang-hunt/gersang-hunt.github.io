const groundFinders = new Map();
const share116=document.getElementById('share116');
try{if(share116)share116.checked=localStorage.getItem('shared116')==='1';}catch{}
window.unified116=()=>share116?.checked&&document.documentElement.dataset.jujakUnified==='hhdpmfbinmgjekkeoppdhdhafiiemmgf'?document.documentElement.dataset.jujakUnified:null;
share116?.addEventListener('change',()=>{
 try{localStorage.setItem('shared116',share116.checked?'1':'0');}catch{}
 $('priceStatus').textContent=!share116.checked?'웹 자동 조회 꺼짐':window.unified116()?'통합 시세 연결 · 6시간 공유':'통합 확장을 등록하고 새로고침하세요.';
});
// V0.59: 검색 결과 몬스터 이름 옆 초상화(거타 몬스터 도감 이미지, monster-images.js).
// 같은 이름이라도 속성별로 그림이 다른 몬스터(원한신·탄투라카 등)는 '이름|속성'(예: 원한신|수) 키를 먼저 찾는다.
const PORTRAIT_EL_TAGS={풍:'(風)',화:'(火)',수:'(水)',뇌:'(雷)',토:'(土)',무:'(武)'};
function localPortrait(name,element){
 const source=window.clientTables;
 if(!source||!name)return null;
 const n=canon(name),tag=PORTRAIT_EL_TAGS[element];
 const id=(tag?source.frames[n+tag]:null)??source.frames[n]??window.variantFrames116?.[n]??(!tag?source.unique[n]:null);
 return id==null?null:'assets/portraits/'+id+'.png';
}
function monsterPortrait(name,element){
 const local=localPortrait(name,element);
 if(local)return local;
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
 if(view!=='sim')resetGroundFinder(view==='drops'?'hunt':'drops');
 clearTimeout(field.timer);
 field.status.textContent='편성·드랍·주작 시세 조회 중…';
 try{
  const ext=window.unified116?.();
  const targetRaw=name||imported.find(x=>x.id===id)?.name;
  // V0.57: 편성 이름에 붙은 속성 꼬리표(火/水/風/雷…)는 화면 표기용이다. 거타 편성 이름에는 없으므로
  // PC 확장 프로그램(jujak-prices)에는 원래 이름으로 조회를 요청한다.
  const targetName=targetRaw&&String(targetRaw).replace(/\([風火水雷土木豊武]\)$/,'');
  const resp=await fetch('/api/group?id='+encodeURIComponent(id),{cache:'no-store'});let g=await resp.json();if(sequence!==field.sequence)return;
  if(!resp.ok)throw Error(g.error);
  const previous=imported.find(x=>x.id===id);
  g=withSavedPrices(g,previous);
  const names=g.items.filter(it=>!it.unavailable&&!/거래불가|계정귀속|\(거불\)/.test(it.name)).map(it=>it.name);
  const groupQuote123=Number.isSafeInteger(id)&&id>0;
  let quote=ext&&groupQuote123&&targetName&&window.chrome?.runtime?.sendMessage
   ? await chrome.runtime.sendMessage(ext,{type:'price',id,name:targetName,names}).catch(e=>({error:e.message})):null;
  if(sequence!==field.sequence)return;
  if(!window.unified116?.())quote=null;
  if(priceSnapshot){
   g={...g,source:'snapshot',at:new Date(priceSnapshot.at).toISOString(),items:g.items.map(item=>{
    const k=canon(item.name),entry=snapshotPrices.get(k);
    if(!entry)return item;
    const shop=snapshotShop(entry);
    return {...item,...(shop!=null?{rawShop:entry[0],bonus:!!entry[1],shop}:{}),market:entry[2]??item.market,quoteAt:quoteTimes.get(k)||priceSnapshot.at};
   })};
  }
  if(quote?.items?.length){
   const prices=new Map(quote.items.map(q=>[canon(q.name),q]));
   g={...g,source:'browser',at:quote.at,items:g.items.map(item=>{
    const q=prices.get(canon(item.name)),stamp=Date.parse(q?.at);
    if(!q||!(q.market>0)||!validQuoteStamp131(stamp)||stamp<(item.quoteAt||0))return item;
    return {...item,market:q.market,quoteAt:stamp};
   })};
  }
  const label=integrate(g),row=DATA.places.find(p=>p[0]===label);
  // V0.60: 확장 프로그램이 가져온 최신 시세를 스냅숏·도감·제작 계산기에도 함께 반영한다.
  if(quote?.items?.length && typeof rememberLivePrices==='function'){
   for(const q of quote.items)rememberLivePrices([q],Date.parse(q.at));
  }
  places.set(label,{name:label,element:row[1],air:row[2],rows:row[3]});
  const i=imported.findIndex(x=>x.id===id);
  if(i<0)imported.push(g);else imported[i]=g;
  try{saveGroups131();}catch{$('storageStatus').textContent='이 브라우저의 저장 공간이 부족합니다.';}
  for(const n of ['place','first','second'])if(!Array.from($(n).options).some(o=>o.value===label))$(n).add(new Option(label,label));
  if(view==='sim'){
   tabGrounds.sim=label;
  }else{
   $('place').value=label;
   if(view==='drops')$('finder').value=label;
   tabGrounds.drops=label;
   $('itemSearch').value='';
  }
  field.input.value=g.name;
  field.results.replaceChildren();
  field.status.textContent=g.items.length+'품목 · '+(g.source==='browser'?(quote?.cached?'통합 캐시':'통합 조회')+' · '+new Date(g.at).toLocaleString('ko-KR'):g.source==='snapshot'?'거타 시세 · 마지막 갱신 '+new Date(g.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST':g.source?'실시간 시세 연결 안 됨 · 저장 자료 사용':'거타 시세 조회 완료');
  if(view==='drops')field.status.textContent='';
  if(quote?.error||quote?.until)field.status.textContent=quote.until?'시세 조회 일시 중단 · 기존 단가 유지':'새 시세 조회 실패 · 기존 단가 유지';
  if(view==='drops'&&activeHuntView==='hunt')$('compare').open=true;
  if(view!=='sim')$('first').value=label;
  save();
  if(activeHuntView===initialView){
   if(view==='hunt')openHuntView('drops',true,true);
   else if(view===activeHuntView)$(view).open=true;
  }
  render();
  if(ext&&!quote?.error&&!quote?.until)list123(names.filter(n=>!quote?.items?.some(q=>canon(q.name)===canon(n))),()=>sequence===field.sequence&&(activeHuntView===initialView||(view!=="sim"&&["hunt","drops"].includes(activeHuntView))));
 }catch(error){if(sequence===field.sequence)field.status.textContent=error.message;}
}

if(window.unified116?.())$('priceStatus').textContent='통합 시세 연결 · 품목별 6시간 공유 · 403 발생 시 6시간 중단';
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
  if(old.dropVersion===3)continue;
  try{
   const response=await fetch('/api/group?id='+encodeURIComponent(old.id));
   if(!response.ok)continue;
   const fresh=await response.json(), index=imported.indexOf(old);
   if(index<0||fresh.dropVersion!==3)continue;
   const group=withSavedPrices(fresh,old),label=integrate(group);
   const rec=DATA.places.find(p=>p[0]===label);
   places.set(label,{name:label,element:rec[1],air:rec[2],rows:rec[3]});
   imported[index]=group;
   try{saveGroups131();}catch{}
   render();
  }catch{}
 }
}
window.addEventListener('load',refreshOldDropData);

// V0.69: 브라우저 기본 <datalist> 팝업을 대체하는 주작 도감 테마 자동완성 드롭다운.
window.gsSuggest=(()=>{
 const KEEP_PREFIX=/^(각성|각성된|무신의|선조의|개량된|어린|상급|중급|하급|최상급|전설|신수|신수부|고대|강화된|세공된|진|眞|무신)$/;
 const controllers=[];
 function iconInfo(name){
  const raw=String(name||'').trim();
  if(!raw)return {url:null,sprite:null,kind:'item'};
  const catItem=window.GersangCatalog?.findItem(raw);
  if(catItem?.image)return {url:null,sprite:catItem,kind:'item'};
  if(typeof itemImages!=='undefined'&&itemImages){
   const noTag=raw.replace(/^<[^>]+>\s*/,'');
   for(const candidate of [raw,noTag,noTag.replace(/--.*$/,'').replace(/\s*\(솔로사냥\)$/,'').replace(/\(거래불가\)$/,'').replace(/-거래불가$/,'').replace(/\(거불\)$/, '').trim()]){
    const hit=itemImages.get(canon(candidate));
    if(hit)return {url:hit,sprite:null,kind:'item'};
   }
   const words=noTag.split(/\s+/).filter(Boolean);
   if(words.length>1&&!KEEP_PREFIX.test(words[0])){
    const hit=itemImages.get(canon(words.slice(1).join(' ')));
    if(hit)return {url:hit,sprite:null,kind:'item'};
   }
  }
  const portrait=monsterPortrait(raw);
  if(portrait){
   const isItem=typeof ids!=='undefined'&&ids.has(canon(raw));
   return {url:portrait,sprite:null,kind:isItem?'item':'monster'};
  }
  const catHero=window.GersangCatalog?.findHero(raw);
  if(catHero?.image)return {url:null,sprite:catHero,kind:'item'};
  return {url:null,sprite:null,kind:'item'};
 }
 function rank(names,rawQuery,limit=24){
  const q=canon(String(rawQuery||'')).toLowerCase();
  if(!q)return [];
  const score=n=>{
   const k=canon(n).toLowerCase();
   return k===q?0:k.startsWith(q)?1:2;
  };
  return [...names].sort((a,b)=>score(a)-score(b)||a.localeCompare(b,'ko',{numeric:true})).slice(0,limit);
 }
 function buildHighlightedLabel(text,rawQuery){
  const wrap=document.createElement('span');
  wrap.className='gs-suggest-label';
  const q=String(rawQuery||'').trim();
  if(!q){wrap.textContent=text;return wrap;}
  const lower=text.toLowerCase(),qLower=q.toLowerCase();
  let start=lower.indexOf(qLower),end=start>=0?start+q.length:-1;
  if(start<0){
   const qNorm=q.normalize('NFKC').replace(/[\s_]/g,'').toLowerCase();
   if(qNorm){
    let normStr='';
    const mapStart=[],mapEnd=[];
    for(let i=0;i<text.length;i++){
     const ch=text[i].normalize('NFKC').replace(/[\s_]/g,'').toLowerCase();
     if(!ch)continue;
     for(let j=0;j<ch.length;j++){normStr+=ch[j];mapStart.push(i);mapEnd.push(i+1);}
    }
    const ni=normStr.indexOf(qNorm);
    if(ni>=0){start=mapStart[ni];end=mapEnd[ni+qNorm.length-1];}
   }
  }
  if(start<0||end<=start){wrap.textContent=text;return wrap;}
  if(start>0)wrap.append(document.createTextNode(text.slice(0,start)));
  const mark=document.createElement('mark');
  mark.textContent=text.slice(start,end);
  wrap.append(mark);
  if(end<text.length)wrap.append(document.createTextNode(text.slice(end)));
  return wrap;
 }
 function attach(input,{id,label='추천 목록',actionLabel='선택 ↵',onSelect}){
  if(!input)return null;
  const box=document.createElement('div');
  box.className='gs-suggest';
  if(id)box.id=id;
  box.setAttribute('role','listbox');
  box.hidden=true;
  const head=document.createElement('div');
  head.className='gs-suggest-head';
  const titleEl=document.createElement('span');
  titleEl.className='gs-suggest-title';
  const hintEl=document.createElement('span');
  hintEl.className='gs-suggest-hint';
  hintEl.textContent='↑↓ 이동 · Enter 확정';
  head.append(titleEl,hintEl);
  const listEl=document.createElement('div');
  listEl.className='gs-suggest-list';
  box.append(head,listEl);
  document.body.append(box);

  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');
  if(id)input.setAttribute('aria-controls',id);

  let items=[],active=-1,holding=false;
  function position(){
   if(box.hidden)return;
   if(!input.isConnected||!input.offsetParent){close();return;}
   const r=input.getBoundingClientRect();
   if(!r.width||r.bottom<0||r.top>window.innerHeight){close();return;}
   const vw=document.documentElement.clientWidth||window.innerWidth,vh=window.innerHeight;
   const width=Math.min(Math.max(r.width,272),vw-16);
   const left=Math.max(8,Math.min(r.left,vw-width-8));
   const below=vh-r.bottom-10,above=r.top-10;
   box.style.left=Math.round(left)+'px';
   box.style.width=Math.round(width)+'px';
   if(below>=175||below>=above){
    box.style.top=Math.round(r.bottom+6)+'px';
    box.style.bottom='auto';
    listEl.style.maxHeight=Math.max(112,Math.min(308,Math.floor(below-34)))+'px';
   }else{
    box.style.bottom=Math.round(vh-r.top+6)+'px';
    box.style.top='auto';
    listEl.style.maxHeight=Math.max(112,Math.min(308,Math.floor(above-34)))+'px';
   }
  }
  function setActive(index,scroll=false){
   active=index;
   const rows=listEl.children;
   for(let i=0;i<rows.length;i++){
    const on=i===active;
    rows[i].classList.toggle('is-active',on);
    rows[i].setAttribute('aria-selected',String(on));
   }
   if(active>=0&&rows[active]){
    input.setAttribute('aria-activedescendant',rows[active].id);
    if(scroll)rows[active].scrollIntoView({block:'nearest'});
   }else input.removeAttribute('aria-activedescendant');
  }
  function close(){
   if(box.hidden)return;
   box.hidden=true;
   items=[];
   active=-1;
   input.setAttribute('aria-expanded','false');
   input.removeAttribute('aria-activedescendant');
  }
  function pick(index){
   const chosen=items[index];
   if(!chosen)return;
   close();
   if(typeof onSelect==='function')onSelect(chosen);
  }
  function show(names,rawQuery){
   const ranked=rank(names,rawQuery);
   if(!ranked.length||document.activeElement!==input){close();return;}
   items=ranked;
   active=-1;
   titleEl.textContent=label+' · '+ranked.length+'건';
   const baseId=id||('gsSuggest-'+Math.random().toString(36).slice(2,7));
   listEl.replaceChildren(...ranked.map((name,idx)=>{
    const row=document.createElement('div');
    row.className='gs-suggest-item';
    row.id=baseId+'-'+idx;
    row.setAttribute('role','option');
    row.setAttribute('aria-selected','false');
    const thumb=document.createElement('span');
    thumb.className='gs-suggest-thumb';
    thumb.setAttribute('aria-hidden','true');
    const info=iconInfo(name);
    const initial=String(name||'').replace(/^<[^>]+>\s*/,'').replace(/^\[[^\]]+\]\s*/,'').trim().slice(0,1)||'?';
    if(info.sprite){
     const sp=window.GersangCatalog.createSpriteImg(info.sprite);
     if(sp)thumb.append(sp);
     else{thumb.classList.add('is-empty');thumb.textContent=initial;}
    }else if(info.url){
     const img=document.createElement('img');
     img.src=info.url;img.alt='';img.loading='lazy';img.decoding='async';
     img.onerror=()=>{img.remove();thumb.classList.add('is-empty');thumb.textContent=initial;};
     thumb.append(img);
    }else{
     thumb.classList.add('is-empty');
     thumb.textContent=initial;
    }
    const meta=document.createElement('span');
    meta.className='gs-suggest-meta'+(info.kind==='monster'?' is-monster':'');
    meta.textContent=info.kind==='monster'?'몬스터':actionLabel;
    row.append(thumb,buildHighlightedLabel(name,rawQuery),meta);
    row.addEventListener('mousedown',e=>e.preventDefault());
    row.addEventListener('mouseenter',()=>setActive(idx,false));
    row.addEventListener('click',()=>pick(idx));
    return row;
   }));
   box.hidden=false;
   input.setAttribute('aria-expanded','true');
   input.removeAttribute('aria-activedescendant');
   listEl.scrollTop=0;
   position();
  }
  box.addEventListener('pointerdown',()=>{holding=true;setTimeout(()=>{holding=false;},250);});
  input.addEventListener('blur',()=>{setTimeout(()=>{if(!holding&&document.activeElement!==input)close();},120);});
  input.addEventListener('keydown',e=>{
   if(box.hidden||!items.length)return;
   if(e.key==='ArrowDown'){
    e.preventDefault();
    setActive(active+1>=items.length?0:active+1,true);
   }else if(e.key==='ArrowUp'){
    e.preventDefault();
    setActive(active<=0?items.length-1:active-1,true);
   }else if(e.key==='Enter'&&active>=0&&!e.isComposing){
    e.preventDefault();
    pick(active);
   }else if(e.key==='Escape'){
    e.preventDefault();
    e.stopPropagation();
    close();
   }else if(e.key==='Tab'){
    close();
   }
  });
  const ctrl={show,close,position,box,input};
  controllers.push(ctrl);
  return ctrl;
 }
 window.addEventListener('scroll',()=>{for(const c of controllers)c.position();},true);
 window.addEventListener('resize',()=>{for(const c of controllers)c.position();});
 document.addEventListener('pointerdown',e=>{
  for(const c of controllers){
   if(!c.box.hidden&&e.target!==c.input&&!c.box.contains(e.target))c.close();
  }
 });
 return {attach,closeAll(){for(const c of controllers)c.close();}};
})();

let refreshTimer123, syncTimer123;
function redraw123(){
 clearTimeout(refreshTimer123);
 refreshTimer123=setTimeout(()=>{
  if(document.activeElement?.matches('#items input')){redraw123();return}
  render();
 },250);
}
window.addEventListener('gersang:prices',redraw123);
async function sync123(){
 const id=window.unified116?.();
 if(!id||!window.chrome?.runtime?.sendMessage)return;
 try{
  const result=await chrome.runtime.sendMessage(id,{type:'desktop123'});
  if(!window.unified116()||!Array.isArray(result?.items))return;
  const batches=new Map();
  for(const q of result.items){
   if(!q?.name||!(q.amount>0)||!(q.at>(quoteTimes.get(canon(q.name))||0)))continue;
   if(!batches.has(q.at))batches.set(q.at,[]);
   batches.get(q.at).push(q);
  }
  for(const [at,items] of batches)rememberLivePrices(items,at);
 }catch{}
}
function scheduleSync123(){
 clearTimeout(syncTimer123);syncTimer123=setTimeout(sync123,120);
}
document.addEventListener('hunt-price-cache',scheduleSync123);
window.addEventListener('pageshow',scheduleSync123);
share116?.addEventListener('change',scheduleSync123);
scheduleSync123();
const inflight123=new Map();
function query123(name){
 const id=window.unified116?.();
 if(!id||!name||/거래불가|계정귀속|\(거불\)/.test(name))return Promise.resolve(null);
 const k=canon(name);
 if(inflight123.has(k))return inflight123.get(k);
 const task=Promise.resolve().then(()=>chrome.runtime.sendMessage(id,{type:'item-price',name}))
 .catch(()=>null).finally(()=>inflight123.delete(k));
 inflight123.set(k,task);return task;
}
async function list123(names,valid){
 const seen=new Set();
 for(const name of names){
  if(!valid()||!window.unified116?.())return;
  if(!name||seen.has(canon(name))||snapshotAliasKeys.has(canon(name))||(!snapshotPrices.has(canon(name))&&!window.GersangCatalog?.findItem?.(name)))continue;
  seen.add(canon(name));
  const q=await query123(name);
  if(q?.until||q?.error)return;
  if(q?.amount>0&&window.unified116?.())rememberLivePrices([{name,amount:q.amount}],Date.parse(q.at));
 }
}
