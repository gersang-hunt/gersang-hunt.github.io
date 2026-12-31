'use strict';

function showComparison(){
 const enabled=$('compareOn').checked;
 $('compareExtra').hidden=!enabled;
 $('compareExtra').parentElement.classList.toggle('solo',!enabled);
}
$('compareOn').addEventListener('change',showComparison);
showComparison();

let rankingRequest=0;
window.renderCatalogRanking=async function(c){
 const request=++rankingRequest;
 try{
  if(!goalIndex){$('rankCount').textContent='전체 편성 불러오는 중…';await prepareGoals();}
  if(request!==rankingRequest||!$('ranks').open)return;
  const loaded=new Map([...liveMeta].map(([label,g])=>[g.id,places.get(label)]));
  const all=goalIndex.groups.map(group=>{
   const live=loaded.get(group.id);
   const place={...(live||group),id:group.id,rankPrices:goalIndex.meta,loaded:!!live};
   const r=details(place,c);
   r.pending+=group.missing.length;
   return r;
  });
  rank(all,c);
 }catch{$('rankCount').textContent='전체 목록 조회 실패 · 메뉴를 다시 열어 주세요.';}
};
$('ranks').addEventListener('toggle',()=>{if($('ranks').open)window.renderCatalogRanking(inputConditions());});
if($('ranks').open)window.renderCatalogRanking(inputConditions());

const historyKey='jujak-hunt-sessions-v1';
let sessions=[],historyUnreadable=false;
function validTrial(s){
 return !!s&&typeof s.name==='string'&&Number.isFinite(s.time)&&Number.isFinite(new Date(s.time).getTime())&&
  Number.isFinite(s.minutes)&&s.minutes>0&&Number.isSafeInteger(s.fights)&&s.fights>=0&&
  Number.isFinite(s.packs)&&s.packs>0&&Number.isFinite(s.expected)&&Number.isFinite(s.actual);
}
try{const saved=JSON.parse(localStorage.getItem(historyKey)||'[]');if(Array.isArray(saved))sessions=saved;else historyUnreadable=true;}catch{historyUnreadable=true;}
let trialSignature='',drafts=new Map(),readySession;
const signed=n=>(n>0?'+':'')+money(n);
function showHistory(){
 const visible=sessions.filter(validTrial);
 $('trialHistory').innerHTML=visible.length?'<h3>저장한 측정 기록</h3>'+visible.map(s=>'<details><summary>'+escapeHtml(s.name)+' · '+escapeHtml(new Date(s.time).toLocaleString('ko-KR'))+' · '+signed(s.actual-s.expected)+'</summary><p>'+s.minutes+'분 · '+s.fights+'전투 · 전투당 '+quantities.format(s.packs)+'부대 · 예상 '+money(s.expected)+' · 실제 '+money(s.actual)+'</p></details>').join(''):'';
 if(historyUnreadable||visible.length!==sessions.length){const note=document.createElement('p');note.textContent=historyUnreadable?'저장 기록을 읽지 못해 덮어쓰기를 중단했어요.':'읽지 못한 기록 '+(sessions.length-visible.length)+'건은 원본에 그대로 보관했어요.';$('trialHistory').append(note);}
}
showHistory();
function trialInputRows(place,rows){
 const signature=place.name+'|'+rows.map(r=>r.id).join(',');
 if(signature===trialSignature)return;
 trialSignature=signature;
 const draft=drafts.get(place.name)||{};
 $('trialItems').innerHTML=rows.filter(r=>!r.unavailable).sort(byItemName).map(r=>'<label>'+escapeHtml(r.name)+'<input type="number" min="0" step="1" inputmode="numeric" placeholder="0개" data-trial-id="'+r.id+'" value="'+escapeHtml(draft[r.id]||'')+'"><small data-trial-expected="'+r.id+'"></small></label>').join('');
}
window.updateTrial=function(){
 readySession=null;
 if(!$('verify').open)return;
 const place=places.get($('place').value),minutes=$('trialMinutes').valueAsNumber,fights=$('trialFights').valueAsNumber;
 const totalMode=$('trialMode').value==='total';
 const packs=$('packs').value==='mix'?2+$('mix').valueAsNumber/100:Number($('packs').value);
 $('trialPlace').textContent=place.name+' · 전투당 평균 '+quantities.format(packs)+'부대';
 $('trialCashLabel').hidden=!totalMode;$('trialItems').hidden=totalMode;
 const valid=Number.isSafeInteger(fights)&&Number.isFinite(minutes)&&Number.isFinite(fights*60/minutes)&&$('trialMinutes').validity.valid && $('trialFights').validity.valid && Number.isFinite(packs) && packs>=1 && packs<=3;
 const conditions={...inputConditions(),mode:'hour',hours:valid?minutes/60:1,perHour:valid?fights*60/minutes:0,packsPerFight:packs,invalid:!valid,exact:true};
 const result=details(place,conditions);
 trialInputRows(place,result.rows);
 const draft=drafts.get(place.name)||{};
 const byId=new Map(result.rows.map(row=>[row.id,row]));
 for(const node of $('trialItems').querySelectorAll('[data-trial-expected]')){const row=byId.get(Number(node.dataset.trialExpected));node.textContent=row.unknown?'예상 수량 미확인':'예상 '+quantities.format(row.exactQuantity)+'개';}
 let actual=0,unpriced=0;
 for(const row of result.rows){
  const count=Number(draft[row.id]||0);
  if(!Number.isSafeInteger(count)||count<0){if(!totalMode)actual=NaN;continue;}
  if(count && row.price==null)unpriced++;
  actual+=count*(row.price||0);
 }
 if(totalMode)actual=$('trialCash').valueAsNumber;
 const validActual=totalMode?Number.isSafeInteger(actual)&&actual>=0:!$('trialItems').querySelector('input:invalid');
 if(!valid||!validActual||!Number.isSafeInteger(actual)||!Number.isFinite(actual*60/minutes)||!Number.isFinite(result.total)){$('trialResult').textContent='실제 시간·전투 수와 매출 또는 획득 개수를 입력하세요.';return;}
 if(!totalMode && unpriced){$('trialResult').textContent='획득한 품목 중 단가 미확인 '+unpriced+'건 · 드랍 항목에서 가격을 입력해 주세요.';return;}
 const difference=actual-result.total;
 $('trialResult').textContent='예상 '+money(result.total)+' · 실제 '+money(actual)+' · 차이 '+signed(difference)+(result.total?' ('+(difference/result.total*100).toFixed(1)+'%)':'')+' · 실제 시간당 '+money(actual*60/minutes)+(result.pending?' · 예상 매출 일부 미산정':'');
 readySession={time:Date.now(),name:place.name,minutes,fights,packs,actual,expected:result.total,mode:$('trialMode').value,counts:totalMode?null:{...draft}};
};
$('verify').addEventListener('toggle',window.updateTrial);
$('verify').addEventListener('input',e=>{
 if(e.target.dataset.trialId){
  const name=$('place').value,draft=drafts.get(name)||{};
  draft[e.target.dataset.trialId]=e.target.value;drafts.set(name,draft);
 }
 $('trialStatus').textContent='';window.updateTrial();
});
$('trialSave').addEventListener('click',()=>{
 window.updateTrial();
 if(!readySession){$('trialStatus').textContent='입력값을 확인해 주세요.';return;}
 if(historyUnreadable){$('trialStatus').textContent='기존 기록을 읽지 못해 저장을 중단했어요.';return;}
 let prior;
 try{prior=JSON.parse(localStorage.getItem(historyKey)||'[]');if(!Array.isArray(prior))throw Error();}
 catch{$('trialStatus').textContent='기존 기록을 읽지 못해 저장을 중단했어요.';return;}
 const next=[readySession,...prior];
 try{localStorage.setItem(historyKey,JSON.stringify(next));sessions=next;showHistory();$('trialStatus').textContent='이 브라우저에 측정 기록을 저장했습니다.';}
 catch{$('trialStatus').textContent='기록 저장에 실패했습니다.';}
});
