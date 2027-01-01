'use strict';
const huntViews = {
 hunt: ['예상수익','몬스터를 선택하고 내 사냥 속도에 맞춰 예상 매출을 확인하세요.','lookup','setup','compare'],
 drops: ['드랍 품목','획득 기대량과 드랍 몬스터를 확인하고 품목별 판매 방식을 정하세요.','drops'],
 codex: ['아이템 도감','드랍템과 제작 완성품을 이름으로 검색해 사용처, 착용 조건과 스킬을 확인하세요.','codex'],
 'item-ranking': ['드랍템 사냥터 찾기','함께 모으고 싶은 아이템을 고르면 획득량과 전체 매출을 비교해요.','item-ranking'],
 ranks: ['사냥터 순위','속성과 사냥 조건을 맞추고, 고가템을 못 먹었을 때의 매출도 비교하세요.','ranks'],
 sim: ['모의 사냥','현재 편성과 드랍 확률로 한 판 또는 한 세션의 결과를 뽑아보세요.','sim'],
 verify: ['실측 사냥 기록','실제 사냥 시간과 획득량을 입력해서 예상 매출과 비교하세요.','verify'],
 craft: ['통합 제작 계산기','용병·아이템·장비 강화·진법/진형·정령·탈것·별자리의 제작 재료와 수수료를 주작 시세로 계산하세요.','craft'],
 settings: ['설정과 업데이트','판매 설정 내보내기와 초기화, 계산 근거와 버전별 변경 사항을 확인하세요.','settings','releases']
};
const resetTitles={hunt:'예상수익',codex:'도감 검색',drops:'드랍 품목','item-ranking':'드랍템 사냥터 찾기',ranks:'사냥터 순위',sim:'모의 사냥',verify:'실측 입력',craft:'제작 계산'};
let activeHuntView='hunt';
function openHuntView(id, writeHistory=true, reveal=false){
 const key = Object.keys(huntViews).find(k=>k===id || huntViews[k].slice(2).includes(id)) || 'hunt';
 const [title,description,...visible]=huntViews[key];
 const carryDrops=activeHuntView==='drops'&&key==='hunt'&&id!=='setup';
 activeHuntView=key;
 for(const view of ['drops','sim'])$(view+'GroundSearch').hidden=key!==view;
 document.querySelectorAll('main details[open]').forEach(panel=>{panel.open=false;});
 const reset=$('resetView');
 reset.hidden=key==='settings'||key==='craft';
 reset.textContent=(resetTitles[key]||'설정')+' 초기화';
 $('resetStatus').textContent='';
 const pair=document.querySelector('.hunt-pair');
 pair.hidden=key!=='hunt';
 for(const [, , ...ids] of Object.values(huntViews)){
  for(const panelId of ids){
   const panel=document.getElementById(panelId);
   panel.hidden=!visible.includes(panelId);
  }
 }
 const setup=document.getElementById('setup');
 const shared=document.getElementById('sharedSetup');
 if(key==='hunt')pair.prepend(setup);
 else if(key!=='settings' && key!=='codex')shared.append(setup);
 shared.hidden=['hunt','settings','codex','craft'].includes(key);
 setup.hidden=key==='settings'||key==='codex'||key==='craft';
 if(carryDrops){
  const label=activeGround('drops');
  if($('place').value!==label){
   $('place').value=label;
   resetGroundFinder('hunt');
   $('finder').value=label;
   render();save();
  }
  $('compare').open=true;
 }
 if(reveal && $(id)?.tagName==='DETAILS')$(id).open=true;
 document.querySelectorAll('[data-view], .release-link').forEach(link=>{
  if((link.dataset.view||'settings')===key)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 });
 document.getElementById('viewTitle').textContent=title;
 document.getElementById('viewDescription').textContent=description;
 document.title=title+' · 거상 주작';
 // V0.61: 화면이 바뀐 뒤 제목·설명만 아주 짧게 감속하며 올라오게 한다(CSS .intro.is-switching).
 document.body.dataset.view=key;
 const intro=document.querySelector('.intro');
 if(intro){intro.classList.remove('is-switching');void intro.offsetWidth;intro.classList.add('is-switching');}
 document.dispatchEvent(new CustomEvent('gersang:view',{detail:key}));
 if(writeHistory && location.hash!=='#'+id){
  // V0.58: 팝업·드로어가 깔아 둔 엔트리 위로 이동하면 그 엔트리를 새 뷰 엔트리로 바꿔치기한다.
  if(!(window.gsOverlay&&window.gsOverlay.replaceForNavigation('#'+id)))history.pushState(null,'','#'+id);
 }
 window.scrollTo({top:0,behavior:'instant'});
 if(writeHistory)document.getElementById('viewTitle').focus({preventScroll:true});
}
document.addEventListener('click',event=>{
 const link=event.target.closest('a[href^="#"]');
 if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();openHuntView(link.hash.slice(1),true,link.hash==='#setup');
 if(link.hash==='#setup')document.getElementById('paceMode').focus({preventScroll:true});
});
window.addEventListener('hashchange',()=>openHuntView(location.hash.slice(1),false));
openHuntView(location.hash.slice(1),false);

/* ---------- V0.58 뒤로가기로 열린 팝업·드로어부터 닫기 ----------
   팝업/모달/드로어가 열리면 history 엔트리를 하나 쌓고({gsOverlay:key}), 뒤로가기(popstate)로
   그 엔트리를 빠져나오면 페이지 이탈 대신 가장 위에 열린 창만 닫는다.
   ✕·배경·ESC처럼 화면에서 직접 닫으면 남은 엔트리를 history.go()로 되돌리고,
   그때 따라오는 popstate는 afterPops로 무시해 이중 호출·루프를 막는다. */
window.gsOverlay=(() => {
 const stack=[];   // [{key,id,entryActive,onPop}] — 마지막 항목이 가장 위에 열린 창
 let sequence=0;
 const afterPops=[];
 const top=()=>stack[stack.length-1];
 // 새로 열림(또는 같은 창의 다음 단계): 엔트리를 쌓고 스택에 올린다.
 // onPop: 뒤로가기로 이 차례가 됐을 때 할 일 — history는 이미 빠져나왔으므로 UI만 닫는다.
 function push(key,onPop){
  const item={key,id:++sequence,entryActive:true,onPop};
  stack.push(item);
  history.pushState({gsOverlay:key,gsOverlayId:item.id},'');
  return item.id;
 }
 // 화면에서 직접 닫힘: 맨 위에 같은 key 항목이 쌓여 있으면(연속 품목 등) 그만큼 한 번에 되돌린다.
 function close(key,afterClose){
  let count=0;
  while(stack.length && stack[stack.length-1].key===key){
   const item=stack.pop();
   if(item.entryActive){item.entryActive=false;count++;}
  }
  if(count){afterPops.push(afterClose);history.go(-count);}
  else afterClose?.();
 }
 // 해시 탭 이동처럼 뷰 자체가 바뀔 때: 오버레이가 깔아 둔 현재 엔트리를 새 뷰 엔트리로 바꿔치기한다.
 // (모바일 드로어에서 메뉴를 누르면 openHuntView가 먼저 바꿔치기하고 뒤이어 드로어 UI만 닫힌다)
 function replaceForNavigation(url){
  if(!history.state?.gsOverlay)return false;
  history.replaceState(null,'',url);
  const item=top();
  if(item){item.entryActive=false;stack.pop();}
  return true;
 }
 // 같은 key가 스택에 몇 단계 쌓였는지(도감 팝업의 '이전 품목' 단추 등에서 사용)
 function depth(key){return stack.filter(item=>item.key===key).length;}
 // 대화상자 바깥(어두운 배경)을 누르면 닫기: 누른 곳과 뗀 곳이 모두 배경일 때만
 function closeOnBackdrop(dialog){
  let down=false;
  dialog.addEventListener('pointerdown',event=>{down=event.target===dialog;});
  dialog.addEventListener('click',event=>{if(down&&event.target===dialog)dialog.close();down=false;});
 }
 window.addEventListener('popstate',event=>{
  if(afterPops.length){afterPops.shift()?.();return;}
  const item=top();
  if(!item){
   // 앞으로 가기로 돌아온 지난 팝업 엔트리처럼 스택에 없는 오버레이 상태는 지워 둔다.
   if(event.state?.gsOverlay)history.replaceState(null,'');
   return;
  }
  stack.pop();item.entryActive=false;if(item.onPop)item.onPop();
 });
 return {push,close,replaceForNavigation,depth,closeOnBackdrop};
})();

// Keep reset values consistent with the controls on first use.
function resetFields(ids){
 for(const id of ids){
  const field=$(id);
  if(field.tagName==='SELECT')field.selectedIndex=Math.max(0,[...field.options].findIndex(option=>option.defaultSelected));
  else if(field.type==='checkbox')field.checked=field.defaultChecked;
  else field.value=field.defaultValue;
  field.removeAttribute('aria-invalid');
 }
}
function restoreConditions(){
 resetFields(['paceMode','pace','clearSec','searchSec','sample','packs','mix','premium','bonus','round','hours']);
 lastHours=$('hours').value;
}
function finishReset(message){
 save();
 render();
 $('resetStatus').textContent=message;
}
$('resetConditions').onclick=()=>{
 restoreConditions();
 finishReset('사냥 조건을 1시간 · 시간당 150클릭 · 2부대로 복원했어요.');
};
$('resetView').onclick=()=>{
 window.gsSuggest?.closeAll();
 const view=activeHuntView;
 if(view==='codex'){
  $('usageSearchForm').reset();
  $('usageOptions').replaceChildren();
  $('resetStatus').textContent='검색어를 지웠어요.';
  return;
 }
 if(view==='drops'){
  const place=places.get(activeGround('drops'));
  const affected=new Set(place.rows.map(([id])=>id).filter(id=>edits[id]));
  if(affected.size&&!confirm(place.name+'의 수정 품목 '+affected.size+'개를 기본 단가와 판매 방식으로 복원할까요? 같은 품목은 다른 사냥터에도 반영되며, 사냥 조건은 1시간 기본값으로 돌아갑니다.'))return;
  resetDropOrder();
  resetGroundFinder('drops');
  for(const id of affected)delete edits[id];
  resetFields(['itemSearch','weaponPrices']);
  $('copyText').hidden=true;
 }else if(view==='hunt'){
  resetGroundFinder('hunt');
  $('first').value=$('place').value=defaults.place;
  $('second').value=defaults.second;
  resetFields(['compareOn']);showComparison();
 }else if(view==='item-ranking'){
  selectedGoals.clear();saleOverrides.clear();visibleGoals=15;
  resetFields(['goalItem','goalOrder','goalElement','goalSale','goalKeep','goalDry']);
  $('goalRows').replaceChildren();$('goalChips').replaceChildren();$('goalState').textContent='';
  $('goalExample').hidden=false;$('resetSales').hidden=true;
 }else if(view==='ranks'){
  resetFields(['search','element','scope','sort']);
 }else if(view==='sim'){
  resetGroundFinder('sim');
  resetFields(['simGoal','xpPack','xpBase','xpMerc','xpMain','xpKills','xpRemaining','compareOn']);
  showComparison();window.resetSimulation();
 }else if(view==='verify'){
  drafts.delete($('place').value);trialSignature='';readySession=null;
  resetFields(['trialMinutes','trialFights','trialMode','trialCash']);
  $('trialItems').replaceChildren();$('trialStatus').textContent='';
 }
 restoreConditions();
 finishReset(resetTitles[view]+' 초기화 완료 · 비교 시간 1시간');
};

// 상단 바가 두 줄로 늘어나도 메뉴 탭이 겹치지 않도록 실제 높이를 재서 맞춘다.
function syncBarOffset(){
 const bar=document.querySelector('.bar');
 if(!bar)return;
 const height=Math.round(bar.getBoundingClientRect().height);
 if(height)document.documentElement.style.setProperty('--bar-offset',height+'px');
}
window.addEventListener('resize',syncBarOffset);
window.addEventListener('load',syncBarOffset);
if(document.fonts?.ready)document.fonts.ready.then(syncBarOffset).catch(()=>{});
if(window.ResizeObserver){
 const bar=document.querySelector('.bar');
 if(bar)new ResizeObserver(syncBarOffset).observe(bar);
}
syncBarOffset();

/* ---------- V0.46 왼쪽 메뉴 트리 · 모바일 ☰ 드로어 (V0.58 뒤로가기 연동) ---------- */
(() => {
 const toggle=document.getElementById('menuToggle');
 const backdrop=document.getElementById('navBackdrop');
 const nav=document.getElementById('sideNav');
 if(!toggle||!nav)return;
 const isOpen=()=>document.body.classList.contains('nav-open');
 const paint=open=>{
  document.body.classList.toggle('nav-open',open);
  toggle.setAttribute('aria-expanded',open?'true':'false');
  toggle.setAttribute('aria-label',open?'메뉴 닫기':'메뉴 열기');
  if(backdrop)backdrop.hidden=!open;
 };
 const setOpen=open=>{
  if(open===isOpen())return;
  paint(open);
  if(open)gsOverlay.push('nav',()=>paint(false));  // 뒤로가기: 드로어 UI만 닫는다(엔트리는 이미 빠져나옴)
  else gsOverlay.close('nav');                      // ✕·배경·ESC·resize·메뉴 이동: 남은 엔트리 정리
 };
 toggle.addEventListener('click',()=>setOpen(!isOpen()));
 backdrop?.addEventListener('click',()=>setOpen(false));
 document.getElementById('navClose')?.addEventListener('click',()=>setOpen(false));
 nav.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if(!link)return;
  if(!link.hash||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  // 해시 메뉴는 여기서 뷰까지 바꾼다: openHuntView가 드로어가 쌓은 엔트리를 새 뷰 엔트리로 바꿔치기한 뒤
  // 드로어 UI를 닫아야 history.back()과 pushState가 엇갈리지 않는다.
  event.preventDefault();
  openHuntView(link.hash.slice(1),true,link.hash==='#setup');
  if(link.hash==='#setup')document.getElementById('paceMode').focus({preventScroll:true});
  setOpen(false);
 });
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&isOpen())setOpen(false);});
 window.addEventListener('resize',()=>{if(window.innerWidth>=960)setOpen(false);});
})();
