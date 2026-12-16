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
 if(reveal && $(id)?.tagName==='DETAILS')$(id).open=true;
 document.querySelectorAll('[data-view], .release-link').forEach(link=>{
  if((link.dataset.view||'settings')===key)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 });
 document.getElementById('viewTitle').textContent=title;
 document.getElementById('viewDescription').textContent=description;
 document.title=title+' · 거상 주작';
 document.dispatchEvent(new CustomEvent('gersang:view',{detail:key}));
 if(writeHistory && location.hash!=='#'+id)history.pushState(null,'','#'+id);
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

/* ---------- V0.46 왼쪽 메뉴 트리 · 모바일 ☰ 드로어 ---------- */
(() => {
 const toggle=document.getElementById('menuToggle');
 const backdrop=document.getElementById('navBackdrop');
 const nav=document.getElementById('sideNav');
 if(!toggle||!nav)return;
 const setOpen=open=>{
  document.body.classList.toggle('nav-open',open);
  toggle.setAttribute('aria-expanded',open?'true':'false');
  toggle.setAttribute('aria-label',open?'메뉴 닫기':'메뉴 열기');
  if(backdrop)backdrop.hidden=!open;
 };
 toggle.addEventListener('click',()=>setOpen(!document.body.classList.contains('nav-open')));
 backdrop?.addEventListener('click',()=>setOpen(false));
 document.getElementById('navClose')?.addEventListener('click',()=>setOpen(false));
 nav.addEventListener('click',event=>{if(event.target.closest('a'))setOpen(false);});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.classList.contains('nav-open'))setOpen(false);});
 window.addEventListener('resize',()=>{if(window.innerWidth>=960)setOpen(false);});
})();
