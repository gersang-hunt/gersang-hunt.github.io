'use strict';

const $ = id => document.getElementById(id);
const currency = new Intl.NumberFormat('ko-KR', {maximumFractionDigits:0});
const quantities = new Intl.NumberFormat('ko-KR', {maximumFractionDigits:4});
const koreanNames=new Intl.Collator('ko',{numeric:true});
const byItemName=(a,b)=>koreanNames.compare(a.name,b.name);
const money = n => currency.format(n) + '냥';
const percentage = n => n > .99995 ? '99.99% 초과' : (n * 100).toFixed(2) + '%';
const escapeHtml = s => String(s).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const normal = s => s.toLowerCase().replace(/[\s_]/g,'');
const places = new Map(DATA.places.map(([name,element,air,rows]) => [name,{name,element,air,rows}]));
const labels = {default:'기본값',a:'자동',s:'상재',m:'육의전',w:'무기',u:'사용자 단가'};
const previousLabels = {상재:'s',육의전:'m'};
const key = 'geosang-jujak-v1';
const controls = ['clearSec','searchSec','bonus','round','paceMode','pace','sample','packs','mix','premium','hours','first','second','place','element','sort','scope'];
const defaults = {first:'악몽지기',second:'태초의 도올',place:'악몽지기'};
const tabGrounds = {drops:null, sim:null};
function activeGround(view) {
  return tabGrounds[view] && places.has(tabGrounds[view]) ? tabGrounds[view] : $('place').value;
}
let edits = {};
const options = [...places.keys()].sort(koreanNames.compare).map(name => '<option>'+escapeHtml(name)+'</option>').join('');
for (const id of ['first','second','place']) {
  $(id).innerHTML = options;
  $(id).value = defaults[id];
}
try {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  for (const view of Object.keys(tabGrounds)) {
    if (places.has(saved.tabGrounds?.[view])) tabGrounds[view] = saved.tabGrounds[view];
  }
  edits = saved.namedEdits ? Object.fromEntries(Object.entries(saved.namedEdits).filter(([n])=>ids.has(n)).map(([n,v])=>[ids.get(n),v])) : saved.edits || {};
  for (const id of controls) {
    if (typeof saved.controls?.[id] === 'string') {
      const current = $(id).value;
      $(id).value = saved.controls[id];
      if (!$(id).value || (id==='hours' && !$(id).validity.valid)) $(id).value = current;
    }
  }
} catch {
  $('storageStatus').textContent = '브라우저 저장을 사용할 수 없습니다.';
}

let lastHours=$('hours').value;
function save() {
  try {
    localStorage.setItem(key, JSON.stringify({tabGrounds,namedEdits:Object.fromEntries(Object.entries(edits).map(([id,v])=>[canon(DATA.items[id][0]),v])),controls:Object.fromEntries(controls.map(id=>[id,id==='hours'?lastHours:$(id).value]))}));
  } catch {
    $('storageStatus').textContent = '브라우저 저장을 사용할 수 없습니다.';
  }
}

function inputConditions() {
  const mode = $('paceMode').value;
  const pace = $('pace').valueAsNumber;
  const sample = $('sample').valueAsNumber;
  const mix = $('mix').valueAsNumber;
  const packs = $('packs').value;
  const hours = Number(lastHours);
  $('premium').value='15';const premium = 15;
  const cycle=mode==='cycle';
  const seconds=$('clearSec').valueAsNumber+$('searchSec').valueAsNumber;
  const invalid = (cycle ? !$('clearSec').validity.valid || !$('searchSec').validity.valid : !Number.isFinite(pace) || !$('pace').validity.valid) ||
    (mode==='sample' && (!Number.isFinite(sample) || !$('sample').validity.valid)) ||
    (mode!=='kills' && packs==='mix' && (!Number.isFinite(mix) || !$('mix').validity.valid));
  const packsPerFight = packs==='mix' ? 2+mix/100 : Number(packs);
  const perHour = cycle ? 3600/seconds : mode==='sample' ? pace*60/sample : mode==='kills' ? pace*60 : pace;
  return {mode,hours,premium,perHour,packsPerFight,invalid};
}

const useKey=name=>name.normalize('NFKC').replace(/[\s_]/g,'');
const extraUses=new Map();
try{
 const saved=JSON.parse(localStorage.getItem('jujak-recent-uses')||'[]');
 for(const [name,until] of saved)if(typeof name==='string' && until>Date.now()){extraUses.set(name,until);confirmedUseKeys.add(name);}
}catch{}
function recordItemUse(name){
 const normalized=useKey(name);confirmedUseKeys.add(normalized);
 extraUses.set(normalized,Date.now()+86400000);
 try{localStorage.setItem('jujak-recent-uses',JSON.stringify([...extraUses]));}catch{}
}
function details(place, conditions) {
  const {mode,hours,premium,perHour,packsPerFight,invalid} = conditions;
  const formation = (place.formation || DATA.composition[place.name]).map(([name,count])=>[name,
    place.name==='악몽지기' && name.startsWith('악몽이 깃든 영수') ? 3 : Number(count)]);
  const perPack = formation.reduce((sum,[,n])=>sum+n,0);
  const packTrials = invalid ? 0 : mode==='cycle' ? Math.floor(hours*perHour)*packsPerFight : hours*perHour*(mode==='kills' ? 1/perPack : packsPerFight);
  const rows = place.rows.map(([id,profile,fixed,adjustments,unknown,monsterNames]) => {
    const [name,baseShop,baseMarket,type] = DATA.items[id];
    const edit = edits[id] || {};
    const estimate=place.rankPrices?.get(id);
    const raw=rawPrices.get(id) ?? catalogShop.get(canon(name));
    const shop = Object.hasOwn(edit,'s') ? edit.s : raw && $('bonus').value==='0' ? raw[0] : baseShop ?? (raw ? Math.floor(raw[0]*(raw[1]?130:100)/100) : null);
    const auction = Object.hasOwn(edit,'m') ? edit.m : (livePrices.has(id)?baseMarket:baseMarket ?? estimate?.market ?? null);
    const market = edit.ignore ? null : auction;
    // Respect established shop presets unless the user selects another basis.
    const preset=modes.get(canon(name))==='s'?'s':'a', ring=type==='r';
    const method=edit.mode||preset;
    const auctionWins = type!=='x' && autoMarket123(name,shop,market);
    const priorQuote = !Object.hasOwn(edit,'m') && market>0 && typeof priceSnapshot!=='undefined' && priceSnapshot && (livePrices.get(id)??0)>0 && livePrices.get(id)<priceSnapshot.at;
    const applied = method==='a' ? (auctionWins ? 'm':'s') : method;
    const price = applied==='u' ? edit.u : applied==='m' ? market : applied==='w' ? (edit.w ?? shop) : shop;
    const high = ring || (market!=null && market>=1e7);
    const unavailable = type==='x';
    let quantity=0, log=0;
    const delta = place.name==='악몽지기' ? Object.fromEntries(adjustments) : {};
    const rolls=[];
    for(const [weight,count,monster] of profile) {
      const perPackCount = (place.name==='악몽지기' && monster?.startsWith('악몽이 깃든 영수') ? 3 : count-(delta[weight]||0));
      const trials=packTrials*perPackCount;
      const probability = weight/100000;
      if(perPackCount>0 && probability>0)rolls.push({monster,count:perPackCount,p:probability});
      quantity += trials*probability;
      if(trials>0) log += trials*Math.log1p(-probability);
    }
    const exactQuantity=quantity;
    if(!conditions.exact && $('round').value==='round' && quantity/hours>=1)quantity=Math.round(quantity/hours)*hours;
    const income = unavailable || price==null ? 0 : quantity*price;
    // V0.57: '(솔로사냥)' 표기는 같은 품목의 솔로사냥 확률 행이다(profile[3]=1).
    const soloOdds = profile.some(entry => entry[3] === 1);
    return {id,name,profile,rolls,packTrials,monsterNames,shop,auction,unknown,exactQuantity,priorQuote,preset,edit,applied,price,ring,high,quantity,log,income,unavailable,soloOdds};
  });
  const totals = {total:0,regular:0,highLog:0,ringLog:0,pending:0,s:0,m:0,w:0,u:0};
  for(const row of rows) {
    if(row.unavailable)continue;
    totals.total += row.income;
    totals[row.applied] += row.income;
    if(row.high) totals.highLog+=row.log;
    else totals.regular+=row.income;
    if(row.ring) totals.ringLog+=row.log;
    if(row.price==null || row.unknown) totals.pending++;
  }
  return {place,formation,rows,...totals,high:-Math.expm1(totals.highLog),ring:-Math.expm1(totals.ringLog)};
}

function showConditions(c) {
  for(const button of document.querySelectorAll('[data-hours]'))button.setAttribute('aria-pressed',String(Number(button.dataset.hours)===$('hours').valueAsNumber));
  $('paceLabel').textContent = ({hour:'시간당 클릭 수',sample:'실측 클릭 수',kills:'분당 처치 수'})[c.mode];
  $('pace').parentElement.hidden=c.mode==='cycle';
  $('clearField').hidden=$('searchField').hidden=c.mode!=='cycle';
  $('sampleLabel').hidden = c.mode!=='sample';
  $('mixLabel').hidden = c.mode==='kills'||$('packs').value!=='mix';
  $('packs').disabled = c.mode==='kills';
  $('conditions').textContent = !$('hours').validity.valid ? '1~24시간을 입력해 주세요. 현재 결과는 '+lastHours+'시간 기준입니다.' : c.invalid ? '사냥 속도와 비교 조건을 확인하세요.' :
    c.hours+'시간 · '+quantities.format(c.mode==='cycle'?Math.floor(c.perHour):c.perHour)+(c.mode==='kills'?'마리/시간 · 편성의 개체 비율 적용':'전투/시간 · 전투당 평균 '+quantities.format(c.packsPerFight)+'부대');
}

function confidence132(rows,now=Date.now()){
 const n=[0,0,0,0,0,0];
 for(const r of rows){
  if(r.unavailable){n[5]++;continue}
  if(r.unknown||!(r.price>0)){n[4]++;continue}
  if(Object.hasOwn(r.edit,r.applied)||r.applied==='u'){n[3]++;continue}
  if(r.applied!=='m'){n[2]++;continue}
  const q=typeof observed132==='undefined'?null:observed132.get(canon(r.name));
  n[q&&q[0]===r.price&&now>=q[1]&&now-q[1]<21600000?0:1]++;
 }
 return ['6시간 내','이전 시세','상재','직접 지정','미확인','수익 제외'].map((s,i)=>n[i]?s+' '+n[i]+'종':'').filter(Boolean).join(' · ');
}
function comparisonCard(result,c) {
  const {place,total,regular,high,ring,pending,s,m,w} = result;
  if(c.invalid) return '<p class="hint">사냥 조건을 입력하세요.</p>';
  return '<span class="amount-label">'+c.hours+'시간 전체 기대 매출</span><strong class="amount currency">'+money(total)+'</strong>'+
    '<dl><dt>시간당 기대 매출</dt><dd>'+money(total/c.hours)+'</dd><dt>고가템 0개일 때</dt><dd>'+money(regular)+
    '</dd><dt>고가템 획득 확률</dt><dd>'+percentage(high)+'</dd><dt>레어 반지 획득 확률</dt><dd>'+percentage(ring)+
    '</dd><dt class="s">상재</dt><dd class="s">'+money(s)+'</dd><dt class="m">육의전</dt><dd class="m">'+money(m)+'</dd><dt>무기</dt><dd>'+money(w)+'</dd><dt>사용자 단가</dt><dd>'+money(result.u)+'</dd></dl>'+
    '<p class="hint reliability132">수익 근거 · '+confidence132(result.rows)+'</p>'+
    (pending?'<p class="hint">단가·확률 미확인 '+pending+'건 합산 보류</p>':'')+
    '<button class="link" type="button" data-place="'+escapeHtml(place.name)+'">드랍 상세 보기</button>';
}

function rank(results,c) {
  const filter = $('element').value;
  const query = normal($('search').value);
  const sort = $('sort').value;
  const visible = results.filter(({place})=>(filter==='all'||filter===place.element||(filter==='wind'&&['풍','무'].includes(place.element)))&&normal(place.name).includes(query)&&($('scope').value!=='live'||place.loaded || liveMeta.has(place.name)))
    .sort((a,b)=>b[sort]-a[sort]||b.regular-a.regular);
  $('rankCount').textContent = visible.length+'개 편성 · '+c.hours+'시간 기준';
  $('rankCards').innerHTML=visible.slice(0,3).map((r,i)=>'<button class="rankCard" data-place="'+escapeHtml(r.place.name)+'" data-group-id="'+(r.place.id||'')+'"><b>'+ (i+1)+'위 · '+escapeHtml(r.place.name)+'</b><strong>'+ (c.invalid?'—':money(r.total/c.hours))+' / 시간</strong><span>상재 '+money(r.s/c.hours)+' · 육의전 '+money(r.m/c.hours)+' · 무기 '+money(r.w/c.hours)+'</span></button>').join('');
  $('ranking').innerHTML = visible.length ? visible.map((r,i)=>{
    const {place}=r;
    return '<tr'+(place.name===$('place').value?' class="selected"':'')+'><td>'+(i+1)+'</td>'+
      '<td><button type="button" class="link" data-place="'+escapeHtml(place.name)+'" data-group-id="'+(place.id||'')+'">'+escapeHtml(place.name)+'</button><small>'+
      place.element+' · 공중 '+(place.air==null?'미확인':place.air+'마리 / 2부대')+(r.pending?' · 미산정 '+r.pending+'건':'')+'</small></td>'+
      '<td><b>'+(c.invalid?'—':money(r.regular))+'</b></td><td>'+(c.invalid?'—':money(r.total))+'</td>'+
      '<td>'+(c.invalid?'—':percentage(r.high))+'</td><td>'+(c.invalid?'—':percentage(r.ring))+'</td></tr>';
  }).join('') : '<tr><td colspan="6">조건에 맞는 사냥터가 없습니다.</td></tr>';
}

function priceInput(row,mode,value) {
  return '<input type="text" inputmode="numeric" class="'+mode+'" data-price="'+mode+'" value="'+
    (value==null?'':currency.format(value))+'" placeholder="미확인" aria-label="'+escapeHtml(row.name)+' '+(mode==='u'?labels[mode]:labels[mode]+' 단가')+'">';
}
function iconUrl(row){const n=canon(row.name);return icons.get(row.id)||itemImages.get(n)||itemImages.get(n.replace(/\(거래불가\)$/,''))||itemImages.get(n.replace(/\s+/g,''))||itemImages.get(n.replace(/^(?:옥형|천추|천선|천기|천권|개양|요광|북두칠성)\s*/,'').replace(/^<[^>]+>\s*/,''))||'https://geota.s3.ap-northeast-2.amazonaws.com/item/'+encodeURIComponent(n)+'.jpg';}
function priceChoice(row,mode,value){
 const name=escapeHtml(row.name+' '+labels[mode]+' 적용');
 return '<span class="price-choice '+mode+'"><input type="radio" name="sale-'+row.id+'" data-sale="'+mode+'" aria-label="'+name+'"'+(row.applied===mode?' checked':'')+'>'+priceInput(row,mode,value)+'</span>';
}
function catalogRowOf(row){
  return window.GersangCatalog?.findItem(row?.name,row?.catalogId)||null;
}
function rowIconHtml(row,cls='icon'){
  const catRow=catalogRowOf(row);
  if(catRow?.image)return window.GersangCatalog.spriteImgHtml(catRow,cls);
  const icon=iconUrl(row);
  return icon?'<img'+(cls?' class="'+cls+'"':'')+' loading="lazy" alt="" src="'+escapeHtml(icon)+'">':'';
}
function rowHtml(row) {
  const name = escapeHtml(row.name);
  const pricing=row.unavailable?'<td>—</td><td>—</td><td>—</td>':
    '<td>'+priceChoice(row,'s',row.shop)+'</td><td>'+priceChoice(row,'m',row.auction)+'<small class="quote-stamp">'+(Object.hasOwn(row.edit,'m')?'직접 입력':date123(row.name))+'</small>'+'</td><td>'+priceChoice(row,'u',row.edit.u)+
    (($('weaponPrices').checked||row.applied==='w')?'<small>무기 단가</small>'+priceChoice(row,'w',row.edit.w??row.shop):'')+'</td>';
  return '<tr data-id="'+row.id+'"><td><button class="item-open" type="button" data-usage="'+row.id+'" aria-haspopup="dialog" aria-label="'+name+' 사용처 보기">'+rowIconHtml(row,'icon')+'<b>'+name+'</b></button><small class="dropSource"></small><small class="type"></small><small class="dropOdds"></small></td><td class="qty"></td>'+pricing+
    '<td><b class="applied"></b><button type="button" class="undo-sale" data-undo>선택 복원</button></td><td class="income"></td></tr>';
}
function dropSourceLabel(row,formation) {
  const names=new Set([...(row.monsterNames||[]),...row.profile.map(entry=>entry[2])].filter(Boolean).map(canon));
  const item=canon(row.name);
  const counts=new Map();
  for(const [name,count] of formation){
    const key=canon(name);
    if(names.has(key)||(!names.size && presetDropItems[key]?.includes(item))){
      counts.set(name,(counts.get(name)||0)+count);
    }
  }
  return counts.size?[...counts].map(([name,count])=>{
    const key=canon(name);
    const weights=row.rolls.filter(r=>r.monster && canon(r.monster)===key).map(r=>r.p);
    const p=weights.length?weights.reduce((a,b)=>a+b,0):presetDropRates[key]?.[item]/100000;
    return name+' ×'+count+(p>0?' ('+quantities.format(p*100)+'% 기대 '+quantities.format(count*p*row.packTrials)+'개)':'');
  }).join(' · '):'드랍 몬스터 미확인';
}
let visibleDropRows=new Map();
let dropOrderKey='name', dropOrderDirection=1;
const dropHeaders=[...document.querySelectorAll('[data-drop-sort]')];
function dropOrderValue(row,key,c){
  if(key==='quantity')return row.unknown || c.invalid ? null : row.quantity;
  if(row.unavailable)return null;
  if(key==='custom')return row.edit.u;
  if(key==='income' && (row.unknown || c.invalid || row.price==null))return null;
  return row[key];
}
function compareDrops(a,b,c){
  if(dropOrderKey==='name')return dropOrderDirection*byItemName(a,b);
  const x=dropOrderValue(a,dropOrderKey,c), y=dropOrderValue(b,dropOrderKey,c);
  if(x==null || y==null)return Number(x==null)-Number(y==null) || byItemName(a,b);
  return dropOrderDirection*(x-y) || byItemName(a,b);
}
function resetDropOrder(){
  dropOrderKey='name';
  dropOrderDirection=1;
}
for(const header of dropHeaders)header.onclick=()=>{
  const key=header.dataset.dropSort;
  dropOrderDirection=dropOrderKey===key ? -dropOrderDirection : 1;
  dropOrderKey=key;
  render();
};
$('resetDropOrder').onclick=()=>{resetDropOrder();render();};
function showDropRows(result,c,rebuild) {
  const query=normal($('itemSearch').value);
  const visible=result.rows.filter(row=>normal(row.name).includes(query)).sort((a,b)=>compareDrops(a,b,c));
  for(const button of dropHeaders){
    const active=button.dataset.dropSort===dropOrderKey;
    const th=button.closest('th');
    if(active){
      th.setAttribute('aria-sort',dropOrderDirection===1?'ascending':'descending');
      const label=button.firstElementChild.textContent;
      $('dropOrderStatus').textContent=label+' · '+(dropOrderDirection===1?'오름차순':'내림차순');
    }else th.removeAttribute('aria-sort');
    button.lastElementChild.textContent=active ? (dropOrderDirection===1?'↑':'↓') : '↕';
  }
  if(rebuild) $('items').innerHTML = visible.map(rowHtml).join('') || '<tr><td colspan="7">조건에 맞는 드랍 품목이 없습니다.</td></tr>';
  const byId = new Map(visible.map(row=>[row.id,row]));
  visibleDropRows=byId;
  for (const tr of $('items').querySelectorAll('[data-id]')) {
    const row = byId.get(Number(tr.dataset.id));
    if(!row)continue;
    tr.querySelector('.dropSource').textContent=dropSourceLabel(row,result.formation);
    tr.querySelector('.qty').textContent = c.invalid ? '—' : row.unknown?'미확인':quantities.format(row.quantity);
    const applied=tr.querySelector('.applied');
    tr.querySelector('[data-undo]').hidden=!row.edit.mode;
    for(const radio of tr.querySelectorAll('[data-sale]'))radio.checked=radio.dataset.sale===row.applied;
    applied.className='applied '+row.applied;
    applied.textContent=row.unavailable?'거래불가':row.price==null?'보류':currency.format(row.price);
    tr.querySelector('.income').textContent=c.invalid||row.unavailable?'—':row.unknown?'미산정':row.price==null?'보류':money(row.income);
    tr.querySelector('.type').textContent=[row.ring?'레어 반지':row.high?'고가':row.unavailable?'거래불가':'',!row.unavailable&&!row.edit.ignore&&!(row.auction>0)?'육의전 시세 미확인':row.priorQuote?'이전 시세':'',row.soloOdds?(row.profile.some(p=>!p[3])?'솔로사냥 · 조건 미표기 혼재':'솔로사냥 확률'):''].filter(Boolean).join(' · ');
    const odds=tr.querySelector('.dropOdds');
    odds.textContent=row.high && !c.invalid && row.quantity>0 ? percentage(-Math.expm1(row.log))+' · 평균 '+quantities.format(c.hours/row.exactQuantity)+'시간/개' : '';
    tr.classList.toggle('high',row.high);
  }
}
function reorderDropNodes(){
  const body=$('items'), nodes=new Map([...body.rows].map(row=>[Number(row.dataset.id),row]));
  let next=body.firstElementChild;
  for(const id of visibleDropRows.keys()){
    const row=nodes.get(id);
    if(row!==next)body.insertBefore(row,next);
    next=row.nextElementSibling;
  }
}
function render(rebuild=true) {
  const c=inputConditions();
  showConditions(c);
  $('settingBrief').textContent=$('conditions').textContent;
  const results=[...places.values()].map(place=>details(place,c));
  const byName = new Map(results.map(row=>[row.place.name,row]));
  $('first').value=$('place').value;
  $('firstCard').innerHTML = comparisonCard(byName.get($('first').value),c);
  $('secondCard').innerHTML = comparisonCard(byName.get($('second').value),c);
  if($('ranks').open && window.renderCatalogRanking)window.renderCatalogRanking(c);
  const detail = byName.get(activeGround('drops'));
  $('dropsCurrent').textContent = detail.place.name;
  $('simCurrent').textContent = activeGround('sim');
  $('detailStatus').textContent=[detail.place.name,detail.rows.length+'품목',confidence132(detail.rows)].filter(Boolean).join(' · ');
  $('dropPeriod').textContent=c.invalid?'예상수익':c.hours+'시간 예상수익';
  $('dropTotal').textContent=c.invalid?'—':money(detail.total);
  $('dropRate').hidden=c.invalid||c.hours===1;
  $('dropRate').textContent=c.invalid?'':'시간당 '+money(detail.total/c.hours);
  $('monsters').innerHTML = '<p class="hint">한 부대 기준</p><ul>'+detail.formation.map(([name,count])=>'<li>'+escapeHtml(name)+' × '+count+'</li>').join('')+'</ul>';
  if(window.huntXp){
    const el=$('formation');
    let host=$('groundXp');
    if(!host){host=document.createElement('div');host.id='groundXp';el.before(host);}
    const id=JSON.stringify([detail.place.name,detail.formation]);
    if(host.dataset.key!==id){host.replaceChildren(window.huntXp.panel(detail.place.name,detail.formation,true));host.dataset.key=id;}
  }
  const live=liveMeta.get(detail.place.name);
  const stamp=at=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})+' KST';
  const source=live?.source==='browser'&&live.at?'내 브라우저에서 거타 조회 '+stamp(live.at):
    live?.source==='saved'&&live.at?'저장된 편성 · '+stamp(live.at):
    live&&!live.source&&live.at?'거타 조회 '+stamp(live.at):
    window.priceSnapshot?'저장된 주작 시세 · '+stamp(window.priceSnapshot.at):'기본 단가';
  $('liveInfo').textContent=[live?.location,source,live?.missing?.length?'확률 미확인 · '+live.missing.join(', '):''].filter(Boolean).join(' · ');
  $('qtyHeader').textContent=c.hours+'시간 기대량';
  showDropRows(detail,c,rebuild);
  window.updateItemRanking?.();
  window.updateTrial?.();
  window.refreshSim?.();
}

function updateHours(){
  const field=$('hours');
  field.setAttribute('aria-invalid',String(!field.validity.valid));
  if(field.validity.valid){lastHours=field.value;save();}
  render();
}
$('hours').addEventListener('input',updateHours);
for(const button of document.querySelectorAll('button[data-hours]')){
  button.addEventListener('click',()=>{$('hours').value=button.dataset.hours;updateHours();});
}
for (const id of controls) $(id).addEventListener('change',()=>{if(id==='first')$('place').value=$('first').value;save();render();});
for (const id of ['pace','sample','mix','clearSec','searchSec']) $(id).addEventListener('input',()=>render());
for (const id of ['search','itemSearch']) $(id).addEventListener('input',()=>render());
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-place]');
  if(!button)return;
  if(button.dataset.groupId){loadGroup(button.dataset.groupId.startsWith('m:')?button.dataset.groupId:Number(button.dataset.groupId),button.dataset.place);return;}
  resetGroundFinder('drops');
  tabGrounds.drops=button.dataset.place;
  $('place').value=button.dataset.place;
  $('itemSearch').value='';
  save();
  render();
  openHuntView('drops',true,true);
  $('dropFinder').focus({preventScroll:true});
});
function change(id,field,value) {
  const itemEdit = edits[id] || {};
  if(value===undefined) delete itemEdit[field];
  else itemEdit[field]=value;
  if (Object.keys(itemEdit).length) edits[id]=itemEdit;
  else delete edits[id];
  save();
  $('copyText').hidden=true;
}
function applyPrice(control,id){
    const raw=control.value.replace(/[,\s]/g,'');
    const value=raw===''?null:Number(raw);
    if(raw!==''&&(!/^\d+$/.test(raw)||!Number.isSafeInteger(value)||value<0)){
      control.setAttribute('aria-invalid','true');
      $('storageStatus').textContent='냥 단위로 0 이상의 정수를 입력하세요.';
      return false;
    }
    const field=control.dataset.price;
    const baseline=['w','u'].includes(field)?undefined:DATA.items[id][field==='s'?1:2];
    change(id,field,value===baseline?undefined:value);
    if(field==='u')change(id,'mode',value!=null?'u':(edits[id]?.mode==='u'?undefined:edits[id]?.mode));
    control.removeAttribute('aria-invalid');
    return true;
}
$('items').addEventListener('input',event=>{
 const control=event.target;
 if(!control.dataset.price)return;
 const row=control.closest('[data-id]');
 if(!applyPrice(control,Number(row.dataset.id)))return;

 render(false);
});
$('items').addEventListener('change',event=>{
  const control=event.target;
  const id=Number(control.closest('[data-id]').dataset.id);
  if(control.dataset.price) {
    if(!applyPrice(control,id))return;
  } else return;
  render(false);
  if(control.dataset.price && control.value.trim()!=='')control.value=currency.format(Number(control.value.replace(/[,\s]/g,'')));
  control.removeAttribute('aria-invalid');
  reorderDropNodes();
});
$('items').addEventListener('click',event=>{
 const control=event.target;
 if(control.matches('[data-sale]')){
   const id=Number(control.closest('[data-id]').dataset.id);
   change(id,'mode',control.dataset.sale);
   if(control.dataset.sale==='m'&&edits[id]?.ignore)change(id,'ignore',undefined);
   render(false);
   reorderDropNodes();
   return;
 }
 if(!control.matches('[data-undo]'))return;
 change(Number(event.target.closest('[data-id]').dataset.id),'mode',undefined);
 render();
});
$('weaponPrices').onchange=()=>render();
$('copy').onclick=async()=>{
  const lines=Object.entries(edits).flatMap(([id,edit])=>{
    const name=DATA.items[id][0];
    return [edit.mode&&name+' 판매 '+labels[edit.mode],...['s','m','w','u'].map(mode=>Object.hasOwn(edit,mode)&&name+' '+labels[mode]+' 단가 '+(edit[mode]==null?'미확인':money(edit[mode]))),edit.ignore&&name+' 육의전 호가 제외'].filter(Boolean);
  });
  if(!lines.length){$('storageStatus').textContent='기본값에서 수정한 품목이 없습니다.';return;}
  $('copyText').value=lines.join('\n');
  $('copyText').hidden=false;
  try{await navigator.clipboard.writeText(lines.join('\n'));$('storageStatus').textContent='수정 내역을 복사했습니다.';}
  catch{$('copyText').focus();$('copyText').select();$('storageStatus').textContent='선택된 내용을 복사하세요.';}
};
$('reset').onclick=()=>{
  if(!window.confirm('이 브라우저에서 수정한 판매 방식과 단가를 기본값으로 복원할까요?')) return;
  edits={};
  $('copyText').hidden=true;
  save();
  render();
};
window.addEventListener('gersang:catalog',()=>render(true));
render();
