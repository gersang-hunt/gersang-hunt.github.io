// Gamma sampler for the beta-distributed middle order statistic of uniforms.
function simGamma(shape){
  const d=shape-1/3, scale=1/Math.sqrt(9*d);
  for(;;){
    const z=Math.sqrt(-2*Math.log(1-Math.random()))*Math.cos(2*Math.PI*Math.random());
    const v=(1+scale*z)**3;
    if(v<=0)continue;
    if(Math.log(1-Math.random())<0.5*z*z+d*(1-v+Math.log(v)))return d*v;
  }
}
function simGap(p){
  return p===1?1:1+Math.floor(Math.log1p(-Math.random())/Math.log1p(-p));
}
function simBinomial(n,p){
  n=Math.round(n);
  if(n<=0||p<=0)return 0;
  if(p>=1)return n;
  if(p>0.5)return n-simBinomial(n,1-p);
  if(n*p>24){
    const k=Math.floor(n/2)+1;
    const a=simGamma(k), b=simGamma(n+1-k), pivot=a/(a+b);
    return pivot<=p?k+simBinomial(n-k,(p-pivot)/(1-pivot)):simBinomial(k-1,p/pivot);
  }
  let successes=0;
  for(let i=simGap(p);i<=n;i+=simGap(p))successes++;
  return successes;
}
function simPacks(fights,rate){
  const base=Math.floor(rate);
  return base*fights+Math.round((rate-base)*fights);
}
function simHunt(result,packs,includeItems){
  let total=0,high=false;
  const items=[];
  for(const row of result.rows){
    let qty=0;
    for(const roll of row.rolls)qty+=simBinomial(roll.count*packs,roll.p);
    if(!qty)continue;
    const sales=row.unavailable||row.price==null?0:qty*row.price;
    total+=sales;
    if(row.high&&!row.unavailable)high=true;
    if(includeItems)items.push({row,qty,sales});
  }
  return {total,high,items};
}
// Merge success positions from each independent source until the target is reached.
function simTargetPack(rolls,goal){
  const streams=rolls.map(r=>({...r,next:simGap(r.p)}));
  let pack;
  for(let i=0;i<goal;i++){
    let first=streams[0];
    for(const s of streams)if(Math.ceil(s.next/s.count)<Math.ceil(first.next/first.count))first=s;
    pack=Math.ceil(first.next/first.count);
    first.next+=simGap(first.p);
  }
  return pack;
}
function simSchedule(result,c){
  const size=result.formation.reduce((a,[,n])=>a+n,0);
  const killMode=c.mode==='kills';
  const rate=killMode?c.perHour/size:c.perHour;
  const packs=killMode?1:c.packsPerFight;
  const fights=Math.floor(c.hours*rate);
  function hoursTo(pack){
    let n=Math.max(1,Math.floor(pack/packs));
    while(simPacks(n,packs)<pack)n++;
    return n/rate;
  }
  return {fights,packs:simPacks(fights,packs),one:simPacks(1,packs),hoursTo,unit:killMode?'부대':'전투'};
}
(()=>{
 let current,other,c,plan,singleCount=0,singleSales=0,singleItems=new Map();
 const esc=escapeHtml;
 const buttons=['simFight','simSession','simBatch','simUntil','simTimes'];
 const fmtHours=h=>h<1/60?(h*3600).toFixed(1)+'초':h<1?(h*60).toFixed(1)+'분':quantities.format(Number(h.toFixed(2)))+'시간';
 let selectedItem=null,candidates=[];
 function target(){return candidates.find(row=>row.id===selectedItem);}
 function drawTarget(row){
   const content=document.createDocumentFragment();
   const fallback=document.createElement('span');
   fallback.className='item-placeholder';fallback.textContent=row.name.slice(0,1);fallback.setAttribute('aria-hidden','true');
   const catRow=window.GersangCatalog?.findItem(row.name,row.catalogId);
   const spriteImg=catRow?.image?window.GersangCatalog.createSpriteImg(catRow):null;
   if(spriteImg){
     content.append(spriteImg);
   }else{
     const url=iconUrl(row);
     if(url){
       const img=document.createElement('img');img.src=url;img.alt='';
       img.addEventListener('error',()=>img.replaceWith(fallback),{once:true});content.append(img);
     }else content.append(fallback);
   }
   content.append(document.createTextNode(row.name));
   return content;
 }
 function paintPicker(){
   const active=target(),list=$('simOptions');
   $('simPicked').replaceChildren(active?drawTarget(active):'선택할 아이템 없음');
   const query=normal($('simFilter').value);
   const matches=candidates.filter(r=>normal(r.name).includes(query));
   list.replaceChildren(...matches.map(r=>{
     const button=document.createElement('button');button.type='button';button.dataset.item=r.id;
     button.setAttribute('aria-pressed',String(r===active));button.append(drawTarget(r));return button;
   }));
   if(!matches.length)list.textContent='조건에 맞는 아이템이 없어요.';
 }
 $('simOptions').onclick=event=>{
   const button=event.target.closest('button[data-item]');if(!button)return;
   selectedItem=Number(button.dataset.item);$('simPicker').open=false;$('simFilter').value='';
   paintPicker();status();$('simPicked').focus();
 };
 $('simFilter').oninput=paintPicker;
 function status(){
   const row=target(), goal=$('simGoal').valueAsNumber;
   const valid=row && $('simGoal').validity.valid && !c.invalid && c.perHour>0;
   $('simTimes').disabled=$('simUntil').disabled=!valid;
   $('simWait').textContent='';
   if(!valid){$('simOdds').textContent='확률이 확인된 아이템과 목표 수량을 선택하세요.';return;}
   const miss=row.rolls.reduce((a,r)=>a+r.count*Math.log1p(-r.p),0);
   $('simOdds').textContent=c.hours+'시간 내 1개 이상 획득 확률 '+percentage(plan.packs?-Math.expm1(plan.packs*miss):0)+(goal>1?' · 아래 시뮬레이션은 '+goal+'개 기준':'');
   if(goal===1 && miss<0){
     const wait=q=>plan.hoursTo(Math.max(1,Math.ceil(Math.log1p(-q)/miss)));
     const packs=c.mode==='kills'?1:c.packsPerFight;
     const average=Number.isInteger(packs)?'평균 '+fmtHours(plan.hoursTo(1)/-Math.expm1(packs*miss))+' · ':'';
     $('simOdds').textContent+=' · '+average+'50% 획득 '+fmtHours(wait(.5))+' · 90% 획득 '+fmtHours(wait(.9));
   }
 }
 let xpPlace='';
 function showXp(){
   const formation=liveMeta.get(current.place.name)?.formation||[];
   const monsters=current.formation.map(([name,count])=>[count,window.huntXp?.unit(name)??formation.find(m=>m[0]===name)?.[2]??confirmedXp[canon(name)]]);
   const known=monsters.every(([,exp])=>Number.isFinite(exp));
   const pack=known?monsters.reduce((n,[count,exp])=>n+count*exp,0):null;
   if(xpPlace!==current.place.name){$('xpPack').value='';xpPlace=current.place.name;}
   $('xpPack').placeholder=known?currency.format(pack):'직접 입력';
   const override=$('xpPack').value!=='';
   $('xpSource').textContent=override?'직접 입력한 1부대 경험치 적용':known?'편성 합산 기본 경험치 · '+currency.format(pack):'이 편성은 기본 경험치가 일부 미확인이에요. 1부대 합계를 입력하세요.';
   const fields=['xpPack','xpBase','xpMerc','xpMain','xpKills','xpRemaining'];
   if((!known&&!override)||c.invalid||fields.some(id=>!$(id).validity.valid)){$('xpResult').textContent='경험치 조건을 확인하세요.';return;}
   const perPack=(override?$('xpPack').valueAsNumber:pack)*$('xpBase').valueAsNumber/100;
   const perHour=perPack*plan.packs/c.hours;
   const goal=$('xpRemaining').valueAsNumber;
   const merc=$('xpMerc').valueAsNumber/100,main=$('xpMain').valueAsNumber/100;
   const rows=[['용병 격수',merc+$('xpKills').valueAsNumber/100],['비격수 용병',merc],['주인공 (직접 처치 제외)',main]];
   $('xpResult').innerHTML=rows.map(([name,mult])=>'<p><b>'+name+'</b> · 시간당 '+currency.format(perHour*mult)+(Number.isFinite(goal)&&perHour*mult>0?' · 목표까지 '+fmtHours(goal/(perHour*mult)):'')+'</p>').join('');
 }
 $('simXp').addEventListener('input',showXp);
 window.resetSimulation=()=>{
   selectedItem=null;singleCount=0;singleSales=0;singleItems.clear();xpPlace='';
   $('simResult').replaceChildren();$('simWait').textContent='';
   $('simFilter').value='';$('simPicker').open=false;$('simXp').open=false;
 };
 window.refreshSim=()=>{
   if(!$('sim').open)return;
   c=inputConditions();
   current=details(places.get(activeGround('sim')),c);
   other=$('compareOn').checked?details(places.get($('second').value),c):null;
   plan=simSchedule(current,c);
   showXp();
   candidates=current.rows.filter(r=>r.rolls.length).sort(byItemName);
   if(!target())selectedItem=candidates[0]?.id??null;
   paintPicker();
   $('simContext').textContent=current.place.name+' · '+c.hours+'시간 · '+plan.fights+plan.unit+' · '+plan.packs+'부대'+(other?' · 비교 대상 '+other.place.name:'')+(current.pending?' · 단가·확률 보류 '+current.pending+'품목':'');
   singleSales=singleCount=0;singleItems.clear();$('simResult').replaceChildren();
   for(const id of buttons)$(id).disabled=c.invalid||!Number.isFinite(c.perHour)||c.perHour<=0||!candidates.length;
   status();
 };
 $('sim').addEventListener('toggle',window.refreshSim);
 $('compareOn').addEventListener('change',window.refreshSim);
 $('simGoal').oninput=status;
 function draw(single){
   const packs=single?simPacks(singleCount+1,c.mode==='kills'?1:c.packsPerFight)-simPacks(singleCount,c.mode==='kills'?1:c.packsPerFight):plan.packs;
   const hunt=simHunt(current,packs,true);
   let items=hunt.items,total=hunt.total;
   if(single){
     singleCount++;singleSales+=total;total=singleSales;
     for(const entry of items){
       const prior=singleItems.get(entry.row.id);
       if(prior){prior.qty+=entry.qty;prior.sales+=entry.sales;}else singleItems.set(entry.row.id,entry);
     }
     items=[...singleItems.values()];
   }
   $('simResult').innerHTML='<article><h3>'+esc(current.place.name)+' · '+(single?'누적 '+singleCount+plan.unit:c.hours+'시간')+'</h3><strong class="amount">'+money(total)+'</strong><ul>'+items.sort((a,b)=>b.sales-a.sales).map(i=>'<li>'+esc(i.row.name)+' × '+i.qty+' · '+(i.row.unavailable?'거래불가':i.row.price==null?'단가 미확인':labels[i.row.applied]+' '+money(i.sales))+'</li>').join('')+'</ul>'+(items.length?'':'획득 품목 없음')+'</article>';
 }
 $('simFight').onclick=()=>draw(true);$('simSession').onclick=()=>draw(false);
 $('simBatch').onclick=()=>{
   const groups=other?[current,other]:[current];
   const samples=groups.map(g=>Array.from({length:1000},()=>simHunt(g,simSchedule(g,c).packs,false)));
   const cards=samples.map((runs,index)=>{
     const sorted=runs.map(x=>x.total).sort((a,b)=>a-b), dry=runs.filter(x=>!x.high);
     const avg=xs=>money(xs.reduce((a,b)=>a+b.total,0)/xs.length);
     const floor=sorted[0],span=sorted[999]-floor;
     const bins=new Array(span?8:1).fill(0);
     for(const value of sorted)bins[span?Math.min(7,Math.floor((value-floor)*8/span)):0]++;
     const peak=Math.max(...bins);
     const chart='<figure class="sim-chart"><figcaption>매출 분포 · 낮은 금액부터</figcaption><div>'+bins.map((n,i)=>{
       const title=money(floor+span*i/8)+'부터 '+n+'회';
       return '<span aria-label="'+title+'" title="'+title+'" style="height:'+Math.max(2,100*n/peak)+'%"></span>';
     }).join('')+'</div><small>'+money(floor)+' ~ '+money(sorted[999])+'</small></figure>';
     return '<article><h3>'+esc(groups[index].place.name)+'</h3><small>매출 중앙값</small><strong class="amount">'+money((sorted[499]+sorted[500])/2)+'</strong><p>평균 '+avg(runs)+'<br>하위 10% '+money(sorted[99])+' · 상위 10% 경계 '+money(sorted[899])+'</p><p>고가템 0개인 '+dry.length+'회 평균 '+(dry.length?avg(dry):'표본 없음')+'</p>'+chart+'</article>';
   }).join('');
   let wins='';
   if(other){const a=samples[0],b=samples[1];const win=a.filter((x,i)=>x.total>b[i].total).length,tie=a.filter((x,i)=>x.total===b[i].total).length;
   wins='<p>'+esc(current.place.name)+' 우세 '+win/10+'% · 동률 '+tie/10+'% · '+esc(other.place.name)+' 우세 '+(1000-win-tie)/10+'%</p>';}
   $('simResult').innerHTML='<div class="sim-cards">'+cards+'</div>'+wins;
 };
 function waitForGoal(batch){
   const row=target(),goal=$('simGoal').valueAsNumber;
   const times=Array.from({length:batch?1000:1},()=>plan.hoursTo(simTargetPack(row.rolls,goal))).sort((a,b)=>a-b);
   $('simWait').textContent=row.name+' '+goal+'개 · '+(batch?'1,000회 평균 '+fmtHours(times.reduce((a,b)=>a+b,0)/1000)+' · 절반은 '+fmtHours((times[499]+times[500])/2)+' 이내 · 90%는 '+fmtHours(times[899])+' 이내':'이번 모의 사냥에서 '+fmtHours(times[0])+' 만에 획득');
 }
 $('simUntil').onclick=()=>waitForGoal(false);$('simTimes').onclick=()=>waitForGoal(true);
 window.refreshSim();
})();
