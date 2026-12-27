'use strict';
let goalIndex, loadingGoals;
const goalField=$('goalItem');

async function prepareGoals(){
 if(goalIndex)return;
 if(loadingGoals)return loadingGoals;
 $('goalState').textContent='편성별 드랍 목록을 불러오는 중…';
 loadingGoals=(async()=>{
  const response=await fetch('/api/item-index');
  if(!response.ok)throw Error('목록 조회 실패');
  const {names,groups}=await response.json();
  const choices=new Map();
  const meta=names.map(([name,quote,unavailable])=>{
   const k=canon(name);
   let id=ids.get(k);
   if(id==null){
    id=DATA.items.length;ids.set(k,id);
    DATA.items.push([name,null,null,unavailable||name.includes('거래불가')?'x':'']);
   }
   const [raw,bonus,market]=quote;
   return {id,name,k,raw,bonus,market};
  });
  for(const group of groups){
   group.rows=group.rows.map(([index,profile,monsters=[]])=>{
    const item=meta[index];
    if(profile.length||monsters.length)choices.set(item.k,item.name);
    return [item.id,profile,'',[],!profile.length,monsters];
   });
  }
  goalIndex={groups,meta:new Map(meta.map(it=>[it.id,it])),choices};
 })();
 try{await loadingGoals;}finally{loadingGoals=null;}
}

const selectedGoals=new Set();
const saleOverrides=new Map();
let visibleGoals=15;
function goalNames(){
 const choices=goalIndex.choices;
 for(const group of imported)for(const it of group.items){
  if((it.profile?.length||it.monsterNames?.length)&&!choices.has(canon(it.name))){
   choices.set(canon(it.name),it.name);
  }
 }
 return choices;
}
function parseGoals(choices){
 const keys=new Set(selectedGoals);
 for(const raw of goalField.value.split(/[,，;\n]+/).map(canon).filter(Boolean)){
  const matches=choices.has(raw)?[raw]:[...choices.keys()].filter(k=>k.includes(raw));
  if(matches.length!==1)throw Error(matches.length?'아이템 이름을 더 입력하거나 목록에서 선택하세요.':'등록된 아이템 중 ‘'+raw+'’에 해당하는 이름이 없습니다.');
  keys.add(matches[0]);
 }
 return [...keys];
}
function goalIcon(name){
 const label=goalIndex?.choices?.get(name)||name;
 const catRow=window.GersangCatalog?.findItem(label);
 if(catRow?.image)return window.GersangCatalog.spriteImgHtml(catRow);
 const image=itemImages.get(canon(label))||itemImages.get(canon(name));
 return image?'<img loading="lazy" alt="" src="'+escapeHtml(image)+'">':'';
}
function showGoalChips(choices){
 $('goalChips').innerHTML=[...selectedGoals].map(k=>'<button type="button" data-remove="'+escapeHtml(k)+'" aria-label="'+escapeHtml(choices.get(k))+' 제거">'+goalIcon(k)+escapeHtml(choices.get(k))+' ×</button>').join('');
 $('goalExample').hidden=selectedGoals.size>0||!!goalField.value;
}
function scoreGoals(results,targets){
 const known=results.filter(r=>r.known);
 const maxCash=Math.max(0,...known.map(r=>r.cash));
 const maxima=targets.map((_,i)=>Math.max(0,...known.map(r=>r.items[i].exactQuantity)));
 for(const r of known){
  r.qty=Math.exp(r.items.reduce((sum,row,i)=>sum+Math.log(maxima[i]?row.exactQuantity/maxima[i]:0),0)/targets.length);
  r.score=100*(maxCash?Math.sqrt(r.qty*r.cash/maxCash):r.qty);
 }
}
function collectGoals(keys,c){
 const {groups,meta}=goalIndex;
 const latest=new Map([...liveMeta].map(([label,group])=>[group.id,{group,place:places.get(label)}]));
 const all=new Map(groups.map(g=>[g.id,g]));
 for(const [id,{group}] of latest)if(!all.has(id))all.set(id,group);
 const results=[],filter=$('goalElement').value;
 for(const g of all.values()){
  const cached=latest.get(g.id);
  const fresh=cached?.group.dropVersion===2||!g.rows;
  const place=fresh?cached.place:g;
  if(filter&&!filter.includes(place.element))continue;
  const available=new Set(place.rows.filter(([,profile,,,,sources])=>profile.length||sources?.length).map(([id])=>canon(DATA.items[id][0])));
  if(!keys.every(k=>available.has(k)))continue;
  const calc=details({...place,rankPrices:meta},{...c,exact:true});
  const byKey=new Map(calc.rows.map(row=>[canon(row.name),row]));
  const items=keys.map(key=>byKey.get(key));
  let cash=0;
  const sales=calc.rows.filter(row=>row.income>0).map(row=>{
   const reason=$('goalKeep').checked&&items.includes(row)?'보관':$('goalDry').checked&&row.high?'고가 제외':'';
   const ratio=row.applied==='m'?(saleOverrides.get(canon(row.name))??Number($('goalSale').value)):1;
   const amount=reason?0:ratio*row.income;
   cash+=amount;
   return {row,amount,reason};
  }).sort((a,b)=>b.row.income-a.row.income);
  const known=items.every(row=>row.rolls.length);
  const odds=items.reduce((v,row)=>v*(-Math.expm1(row.rolls.reduce((a,r)=>a+r.count*Math.log1p(-r.p),0))),1);
  const sessionOdds=items.reduce((v,row)=>v*(-Math.expm1(row.log)),1);
  results.push({g,place,calc,items,known,sales,odds,sessionOdds,cash,total:calc.total,
   partial:calc.pending>0||(fresh?cached.group:g).missing.length>0});
 }
 scoreGoals(results,keys);
 const order=$('goalOrder').value;
 results.sort((a,b)=>(['total','cash'].includes(order)?0:Number(b.known)-Number(a.known))||
  b[order]-a[order]||b.cash-a.cash||String(a.g.id).localeCompare(String(b.g.id),'ko',{numeric:true}));
 return results;
}
function goalChance(p){
 if(p>0&&p<0.000001)return '0.0001% 미만';
 return p>.999999?'99.9999% 초과':quantities.format(100*p)+'%';
}
function goalCard(r,index,c,isOpen){
 const esc=escapeHtml,h=c.hours, hourly=n=>money(n/h);
 const best=index===0&&r.known&&$('goalOrder').value==='score'&&r.score>0;
 const stats=r.items.map(row=>{
  const qty=row.rolls.length?quantities.format(row.exactQuantity)+'개':'미산정';
  const rate=row.rolls.length?'시간당 '+quantities.format(row.exactQuantity/h)+'개 · 1개 이상 '+goalChance(-Math.expm1(row.log)):'확률 미확인';
  const sources=new Set([...(row.monsterNames||[]),...row.rolls.map(p=>p.monster)].filter(Boolean).map(canon));
  const names=r.calc.formation.filter(([n])=>sources.has(canon(n))).map(([n,count])=>n+' × '+count).join(' · ');
  return '<div>'+goalIcon(row.name)+'<b>'+esc(row.name)+'</b> <strong>'+qty+'</strong><small>'+rate+'</small><small>'+esc(names)+'</small></div>';
 }).join('');
 const ledger=r.sales.map(({row,amount,reason})=>{
  const ratio=saleOverrides.get(canon(row.name));
  const options=['','1','.75','.5','.25','0'].map(val=>'<option value="'+val+'"'+((val!==''&&ratio===Number(val))?' selected':'')+'>'+(val===''?'공통':Number(val)*100+'%')+'</option>').join('');
  const control=reason|| (row.applied==='m'?'<select data-sale="'+esc(canon(row.name))+'" aria-label="'+esc(row.name)+' 판매 비율">'+options+'</select>':'');
  return '<div><span>'+esc(row.name)+' <small class="'+row.applied+'">'+labels[row.applied]+' · 단가 '+money(row.price)+' · '+quantities.format(row.exactQuantity/h)+'개/시간</small></span><span>'+control+'</span><b>'+hourly(amount)+'</b></div>';
 }).join('');
 const top=r.sales.find(x=>x.row.applied==='m');
 const market=r.total?'전체 매출 중 육의전 '+quantities.format(Math.round(1000*r.calc.m/r.total)/10)+'%':'매출 확인 필요';
 const lead=top?' · 육의전 최대 기여 '+esc(top.row.name)+' '+hourly(top.row.income)+'/시간':'';
 return '<article class="goal-card'+(best?' chosen':'')+'"><header><span class="ordinal">'+(index+1)+'</span><div><button class="link" data-goal-group="'+esc(String(r.g.id))+'">'+esc(r.g.name)+'</button> <small>'+esc(r.place.element)+' · '+esc(r.g.location||'')+' · #'+esc(String(r.g.id))+'</small></div><b>'+(r.known?(best?'추천 · ':'')+r.score.toFixed(1)+'점':'추천 보류')+'</b></header>'+
 '<div class="goal-grid"><div><small>판매 가정 매출 / 시간</small><strong>'+hourly(r.cash)+'</strong><small>'+h+'시간 '+money(r.cash)+'</small></div><div><small>전체 매출 / 시간</small><strong>'+hourly(r.total)+'</strong><small>'+h+'시간 '+money(r.total)+(r.partial?' · 일부 미산정':'')+'</small></div></div>'+
 '<p>'+h+'시간 목표템 기대량 · 모두 1개 이상 '+(r.known?goalChance(r.sessionOdds)+' (1부대 '+goalChance(r.odds)+')':'확률 미확인')+'</p><div class="goal-stats">'+stats+'</div>'+
 '<details data-ledger="'+esc(String(r.g.id))+'"'+(isOpen?' open':'')+'><summary>매출 내역 · '+market+lead+'</summary><p>품목별 판매 비율은 이 검색의 모든 편성에 적용됩니다. 금액은 판매 가정 기준 시간당 매출입니다.</p><div class="ledger">'+ledger+'</div></details></article>';
}
function updateItemRanking(){
 if(!goalIndex)return;
 const choices=goalNames(),body=$('goalRows'),state=$('goalState');
 const expanded=new Set([...body.querySelectorAll('details[open]')].map(x=>x.dataset.ledger));
 body.replaceChildren();
 showGoalChips(choices);
 $('resetSales').hidden=!saleOverrides.size;
 let keys;
 try{keys=parseGoals(choices);}catch(e){state.textContent=e.message;return;}
 if(!keys.length){state.textContent='아이템을 추가하면 모두 드랍하는 편성만 표시합니다.';return;}
 const c=inputConditions();
 if(c.invalid||c.perHour<=0){state.textContent='사냥 속도를 확인하세요.';return;}
 const results=collectGoals(keys,c);
 if(!results.length){state.textContent='선택한 속성과 확인된 드랍 목록에서 모든 목표 아이템을 함께 주는 편성이 없습니다.';return;}
 const r=results[0];
 const summary=keys.map(k=>choices.get(k)).join(' + ')+' · '+results.length+'개 편성 · '+$('conditions').textContent;
 state.textContent=summary;
 if($('goalOrder').value==='score'&&r.known&&r.score>0){
  const maxCash=Math.max(...results.filter(x=>x.known).map(x=>x.cash));
  state.textContent+='\n'+r.g.name+' 추천 · 품목별 최고 수량 대비 종합 '+Math.round(r.qty*100)+'%'+(maxCash?' · 최고 판매 가정 매출 대비 '+Math.round(r.cash/maxCash*100)+'%':' · 수량만 비교');
 }
 if($('goalOrder').value==='score'&&r.known&&r.score>0){
  const known=results.filter(x=>x.known);
  const mostLikely=known.reduce((a,b)=>a.sessionOdds>=b.sessionOdds?a:b);
  if(mostLikely!==r)state.textContent+='\n모두 1개 이상 얻을 확률 1위 · '+mostLikely.g.name+' · '+goalChance(mostLikely.sessionOdds);
  const exposed=r.sales.filter(x=>x.row.applied==='m'&&x.amount>0).sort((a,b)=>b.amount-a.amount)[0];
  if(exposed){
   const alternatives=known.map(x=>({...x,cash:Math.max(0,x.cash-(x.sales.find(s=>s.row.id===exposed.row.id)?.amount||0))}));
   scoreGoals(alternatives,keys);
   const next=alternatives.sort((a,b)=>b.score-a.score||b.cash-a.cash)[0];
   state.textContent+='\n‘'+exposed.row.name+'’ 전량 미판매 시 '+r.g.name+' 매출은 시간당 '+money((r.cash-exposed.amount)/c.hours)+' · 추천 '+next.g.name;
  }
 }
 body.innerHTML=results.slice(0,visibleGoals).map((row,i)=>goalCard(row,i,c,expanded.has(String(row.g.id)))).join('')+
 (results.length>visibleGoals?'<button data-more>다음 사냥터 더 보기</button>':'');
}
window.updateItemRanking=updateItemRanking;
async function runGoalSearch(commit=false){
 try{
  await prepareGoals();
  if(commit===true){
   const keys=parseGoals(goalNames());
   for(const key of keys)selectedGoals.add(key);
   goalField.value='';
  }
  visibleGoals=15;
  updateItemRanking();
 }catch(e){$('goalState').textContent=e.message;$('goalRows').replaceChildren();}
}
const goalSuggestBox=window.gsSuggest?.attach(goalField,{
 id:'goalItemSuggest',
 label:'드랍 품목 추천',
 actionLabel:'추가 +',
 onSelect:chosen=>{
  const parts=goalField.value.split(/[,，;\n]+/).map(s=>s.trim()).filter(Boolean);
  if(parts.length>1)parts[parts.length-1]=chosen;
  else parts[0]=chosen;
  goalField.value=parts.join(', ');
  runGoalSearch(true);
 }
});
async function refreshGoalSuggest(){
 const segments=goalField.value.split(/[,，;\n]/);
 const token=(segments[segments.length-1]||'').trim();
 if(!token){goalSuggestBox?.close();return;}
 try{
  await prepareGoals();
  const q=canon(token).toLowerCase();
  if(!q){goalSuggestBox?.close();return;}
  const matches=[];
  for(const [k,name] of goalNames()){
   if(!selectedGoals.has(k)&&k.toLowerCase().includes(q))matches.push(name);
  }
  const curSegments=goalField.value.split(/[,，;\n]/);
  if(((curSegments[curSegments.length-1]||'').trim())===token)goalSuggestBox?.show(matches,token);
 }catch{}
}
$('goalForm').onsubmit=e=>{e.preventDefault();goalSuggestBox?.close();runGoalSearch(true);};
goalField.addEventListener('focus',()=>{runGoalSearch();if(goalField.value.trim())refreshGoalSuggest();});
goalField.addEventListener('input',()=>{runGoalSearch();refreshGoalSuggest();});
$('goalExample').onclick=()=>{goalSuggestBox?.close();goalField.value='바람의인장, 뇌의인장';runGoalSearch(true);};
$('goalChips').onclick=e=>{const key=e.target.closest('button')?.dataset.remove;if(key){selectedGoals.delete(key);runGoalSearch();}};

for(const id of ['goalOrder','goalElement','goalSale','goalKeep','goalDry'])$(id).addEventListener('change',()=>runGoalSearch());
$('goalRows').addEventListener('change',e=>{
 const key=e.target.dataset.sale;if(!key)return;
 if(e.target.value==='')saleOverrides.delete(key);else saleOverrides.set(key,Number(e.target.value));
 updateItemRanking();
});
$('goalRows').addEventListener('click',e=>{
 if(e.target.closest('[data-more]')){visibleGoals+=15;updateItemRanking();return;}
 const button=e.target.closest('button[data-goal-group]');if(!button)return;
 const group=[...goalIndex.groups,...imported].find(g=>String(g.id)===button.dataset.goalGroup);
 if(group)loadGroup(group.id,group.name);
});

$('resetSales').onclick=()=>{saleOverrides.clear();updateItemRanking();};
