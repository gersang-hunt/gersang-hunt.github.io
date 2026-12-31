'use strict';
(() => {
 const dialog=$('usageDialog'), content=$('usageContent');
 let ticket=0, current=null, afterClose=null;
 const trail=[];
 let restoring=false;  // 뒤로가기(popstate)로 이전 품목을 되돌리는 중 — history 엔트리를 새로 쌓지 않는다
 function element(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
 }
 function link(label,url) {
  const a=element('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
 }
 function image(src) {
  const img=element('img');img.alt='';img.loading='lazy';img.src=src;img.onerror=()=>img.remove();return img;
 }
 // Validate both fields. Brackets in names such as 열쇠[1] are literal.
 function codedDrop(name){
  const m=String(name).match(/^(.+?)\s+\[(\d+)\]$/);
  const entry=m&&window.GersangCatalog?.current?.db.items[m[2]];
  return entry&&canon(entry.name)===canon(m[1])?{id:m[2],name:entry.name}:null;
 }
 // Keep code-specific facts separate from prices and usage records keyed by name.
 const entryIds=new WeakMap();
 let indexedDb;
 function itemId(r){
  const db=window.GersangCatalog?.current?.db;
  if(!db||!r)return null;
  if(indexedDb!==db){
   for(const [id,v] of Object.entries(db.items))entryIds.set(v,id);
   indexedDb=db;
  }
  return entryIds.get(r);
 }
 function supplement(row){
  if(!row||row.image)return row;
  const id=itemId(row),source=window.itemBases,db=indexedDb?.items;
  const info=source?.rows[id];
  if(!info||info[0]!==row.name||db[info[1]]?.name!==info[2])return row;
  const [,base,name,detail,kind]=info;
  let pic=db[base];
  for(let level=0;level<3&&!pic.image;level++){
   const b=source.rows[itemId(pic)];
   if(!b||b[0]!==pic.name||db[b[1]]?.name!==b[2])break;
   pic=db[b[1]];
  }
  const own=source.art[id];
  return {...row,localId:id,image:own?undefined:pic.image,ownIcon:own,baseId:base,baseName:name,
   description:row.description||[kind+' · '+name,detail].filter(Boolean).join(' · '),
   effect:row.effect||(!own&&pic.image?'기본 장비 이미지 참고':'')};
 }
  const socketUses=new Map();
 let socketDb;
 function sockets(db){
  if(socketDb!==db){
   socketDb=db;socketUses.clear();
   for(const [product,[source,needed,neededName]] of Object.entries(window.itemBases?.sockets||{})){
    const row=window.itemBases.rows[product],prev=window.itemBases.rows[source];
    if(!row||db[product]?.name!==row[0]||db[needed]?.name!==neededName)continue;
    if(source!==row[1]&&(!prev||prev[1]!==row[1]||prev[0]!==db[source]?.name))continue;
    for(const id of [source,needed]){
     if(!socketUses.has(id))socketUses.set(id,[]);
     socketUses.get(id).push(product);
    }
   }
  }
  return socketUses;
 }
 function addSocketUses(rows,entry,db){
  if(!db||!entry)return;
  for(const targetId of sockets(db).get(entry.localId||itemId(entry))||[]){
   const name=db[targetId].name;
   const same=rows.find(r=>r.kind==='craft'&&canon(r.target||r.name)===canon(name)&&!r.inheritedFrom&&(!r.targetId||r.targetId===targetId));
   const [,material,gem]=window.itemBases.sockets[targetId];
   const detail=window.itemBases.rows[targetId][4]+' · '+(material===String(entry.localId||itemId(entry))?db[window.itemBases.sockets[targetId][0]].name:gem);
   if(same){
    same.targetId=targetId;
    if(!same.detail?.includes(gem))same.detail=[same.detail,detail].filter(Boolean).join(' · ');
   }else rows.push({kind:'craft',name,target:name,targetId,qty:null,detail});
  }
 }
 function socketInfo(box,entry){
  const id=entry?.localId,values=window.itemBases?.sockets?.[id],db=indexedDb?.items;
  if(!values||!db||!sockets(db).get(values[0])?.includes(id))return;
  const line=element('p',null,'usage-note');
  line.append(element('strong','가공 재료 · '));
  for(const part of values.slice(0,2)){
   const btn=element('button',db[part].name,'usage-next');
   btn.type='button';btn.onclick=()=>{trail.push(current);openItem({name:db[part].name,catalogId:part},true,true);};
   if(part!==values[0])line.append(' + ');
   line.append(btn);
  }
  box.append(line);
 }


 // Merge only corroborating records. Keep separate exchanges, batch sizes and upgrade paths.
 function combineUses(rows){
  const kings={항삼세명왕:'火',대위덕명왕:'風',금강야차명왕:'水',군다리명왕:'雷'};
  const skip=new Set();
  for(const extra of rows){
   if(extra.qty==null)continue;
   const name=extra.name.normalize('NFKC');
   const king=name.match(/^명왕 각성 · (.+명왕)\(([火風水雷])\) 각성$/);
   const common=name==='명왕 각성 · 4명왕 공통 재료';
   let targets=[];
   if(extra.kind==='mercenary'&&king&&kings[king[1]]===king[2])targets=['각성 '+king[1]];
   else if(extra.kind==='mercenary'&&common)targets=Object.keys(kings).map(n=>'각성 '+n);
   else if(extra.kind==='craft'&&extra.target&&/^(?:명왕 각성|인연|각성\/전직\/레벨확장|진법\/진형) · .+ (?:통합)?제작$/.test(name)){
    const label=name.split(' · ')[1].replace(/ (?:통합)?제작$/,'');
    if(canon(label)!==canon(extra.target))continue;
    targets=[extra.target];
   }else continue;
   const hits=targets.map(n=>rows.filter(r=>r!==extra&&r.kind===extra.kind&&r.qty===extra.qty&&
    canon(r.name)===canon(n)&&(!r.target||canon(r.target)===canon(n))&&
    (!extra.targetId||!r.targetId||r.targetId===extra.targetId)&&
    (r.inheritedFrom||'')===(extra.inheritedFrom||'')));
   if(!hits.every(set=>set.length===1))continue;
   for(const [row] of hits){
    const note=extra.detail?.replace(/카탈로그 가격표 표기는 뇌 속성만 雷 사용\./g,'').replace(/\(1차 행\)/g,'').replace(/1차 미검증 행\(수량 미확인\)을 이 행으로 대체\./g,'').trim();
    if(king){
     const condition=note?.split('. ')[0];
     row.detail=[row.detail,condition].filter(Boolean).join(' · ');
     row.moreInfo=note?.slice((condition?.length||0)+2).trim();
    }else if(note&&!common&&!/^명왕 각성 · 여명의 유물/.test(name)&&!row.detail?.includes(note))row.moreInfo=note;
    if(extra.targetId)row.targetId=extra.targetId;
    row.sources=[...new Set([...(row.sources||[]),row.source,extra.source].filter(Boolean))];
   }
   skip.add(extra);
  }
  return rows.filter(r=>!skip.has(r));
 }
 // Same result alone is insufficient: separate exchange routes and incompatible fees stay visible.
 function reviewedUses(rows){
  const buckets=new Map(),remove=new Set();
  for(const row of rows){
   if(!row.target&&!row.name||row.qty==null||!['craft','quest'].includes(row.kind))continue;
   const key=JSON.stringify([row.kind,canon(row.target||row.name),row.qty,row.targetId||'',row.inheritedFrom||'']);
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push(row);
  }
  for(const pair of buckets.values()){
   if(pair.length!==2)continue;
   const a=pair.find(r=>r.target&&r.name!==r.target);
   if(!a)continue;
   const b=pair.find(r=>r!==a);
   if(canon(b.name)!==canon(a.target))continue;
   const dest=canon(b.name),note=a.detail||'',detail=b.detail||'';
   const batch=a.name.match(/^(.+?) \((\d+)개\) 제작$/);
   let extra='',prefix='';
   if(a.kind==='quest'){
    if(a.name!=='자경대원_현 · '+b.name||detail!=='의뢰인 자경대원_현')continue;
   }else if(batch&&canon(batch[1])===dest&&a.source&&a.source===b.source&&detail.includes('공방')){
    const explicit=detail.match(/완성품 (\d+)개/);
    if(explicit&&explicit[1]!==batch[2])continue;
    if(!explicit)prefix='공방 1회 '+batch[2]+'개 생산';
   }else if(/^통합제작\/NPC교환 · 마사무네 (확률 )?변환 → /.test(a.name)){
    const fee=note.match(/([\d,]+)만\s*냥/),cost=detail.match(/수수료 ([\d,]+)냥/);
    if(!b.fromRecipe||!fee||!cost||!/^제작 재료 · (마사무네 · |수수료 )/.test(detail)||
       Number(fee[1].replaceAll(',',''))*10000!==Number(cost[1].replaceAll(',',''))){
     const flag=detail.includes('통합 제작')?'제작 경로 다름':dest==='혼의결정'?'재료 확인 필요':'수수료 확인 필요';
     a.review=b.review=flag;
     continue;
    }
    if(!detail.includes('마사무네'))prefix='마사무네';
    if(a.name.includes('확률 변환')&&!detail.includes('확률'))prefix=[prefix,'확률 변환'].filter(Boolean).join(' · ');
    extra=note;
   }else if(a.fromRecipe&&b.fromRecipe&&a.name.endsWith('사신의인장')&&note===detail&&detail.includes('장과로')&&canon(a.name)===dest.replace(/\([火水風雷]\)$/,'')){
    // The alias already resolves to the elemental product.
   }else if(a.name==='진법/진형 · 속성의가루 10개 제작'&&note.includes('속성사_완')&&detail==='기본 품목 봉황의깃털 기준'){
    prefix='속성사_완 · 10개 제작 · 수수료 1,000,000냥';
    extra=note;
   }else if(a.name==='계승 · 파괴와 혼돈의 이야기(土) 제작'&&note.includes('장과로')&&detail.includes('장과로')){
    extra=note;
   }else if(/^(적운혼|녹영혼|청명혼) 제작$/.test(a.name)&&note.includes('1,000만 냥')&&detail.includes('10,000,000냥')){
    extra=note;
   }else continue;
   b.detail=[prefix,detail].filter(Boolean).join(' · ');
   b.moreInfo=[b.moreInfo,a.moreInfo,extra].filter(Boolean).join(' · ');
   b.sources=[...new Set([b.source,a.source,...b.sources||[],...a.sources||[]].filter(Boolean))];
   b.target=a.target;
   b.image=b.image||a.image;
   b.preview=b.preview||a.preview;
   remove.add(a);
  }
  return rows.filter(r=>!remove.has(r));
 }
 function prepareUses(data,entry){
  const labels={use:'직접 사용',craft_material:'제작에 필요한 재료',reward:'보상',drop:'드랍 정보'};
  const rows=data.rows.map(r=>{
   if(['craft','mercenary','system','quest','other'].includes(r.kind))return r;
   return {...r,kind:'other',detail:[labels[r.kind]||r.kind,r.detail].filter(Boolean).join(' · ')};
  });
  // A client recipe identifies the material and the product by ID, including refinement.
  const db=window.GersangCatalog?.current?.db.items;
  for(const [,targetId,qty,grade,,batch] of entry?.recipes||[]){
   const product=db[targetId];
   if(!product||!Number.isSafeInteger(qty)||qty<=0)continue;
   const extra=[+grade?'재료 +'+grade+'강':'',+batch>1?'한 번에 '+batch+'개 생산':''].filter(Boolean).join(' · ');
   const same=rows.find(r=>r.kind==='craft'&&canon(r.target||r.name)===canon(product.name)&&r.qty===qty&&!r.inheritedFrom&&(!r.targetId||r.targetId===targetId));
   if(same){
    same.targetId=targetId;
    if(extra&&!same.detail?.includes(extra))same.detail=[same.detail,extra].filter(Boolean).join(' · ');
   }else rows.push({kind:'craft',name:product.name,target:product.name,targetId,qty,detail:['설치 자료',extra].filter(Boolean).join(' · ')});
  }
  addSocketUses(rows,entry,db);
  return {...data,rows:reviewedUses(combineUses(rows))};
 }


 function catalogNodeFor(name,preferHero=false,targetId=null) {
  const gc=window.GersangCatalog;
  if(!gc)return null;
  const code=codedDrop(name);
  const hit=targetId?gc.item(targetId):code?gc.findItem(code.name,code.id):preferHero?(gc.findHero(name)||gc.findItem(name)):(gc.findItem(name)||gc.findHero(name));
  const entry=supplement(hit);return entry?.ownIcon?image(entry.ownIcon):entry?.image?gc.createSpriteImg(entry):null;
 }
 function paintLinks(links) {
  $('usageLinks').replaceChildren(element('span','외부 링크'),...links.map(([name,url])=>link(name,url)));
 }
 function section(title,rows,empty) {
  const box=element('section'),heading=element('h3',title);box.append(heading);
  if(!rows.length){box.append(element('p',empty,'usage-note'));return box;}
  const grouped=groupUses(rows);
  const total=grouped.sets.length+grouped.rest.length;
  heading.append(element('small',total+'건'+(total!==rows.length?' · 세부 '+rows.length+'건':'')));
  const wrap=element('div'),more=element('button',null,'use-more'),search=element('input',null,'use-search');
  search.type='search';search.placeholder='사용처 검색 · 장비명, 효과, 제작처';search.setAttribute('aria-label','사용처 검색');
  let limit=12;
  function render(){
   const terms=search.value.trim().split(/\s+/).map(t=>canon(t)).filter(Boolean),q=terms.length;
   const match=r=>terms.every(t=>canon([r.name,r.detail,r.preview].join(' ')).includes(t));
   const {sets,rest}=q?groupUses(rows.filter(match)):grouped;
   wrap.replaceChildren(...sets.slice(0,limit).map(useSummary));
   if(!sets.length&&!rest.length)wrap.append(element('p','일치하는 사용처가 없어요.','usage-note'));
   if(rest.length){
    const list=element('ul',null,rest.length>12?'use-grid use-compact':'use-grid');
    for(const row of rest.slice(0,Math.max(0,limit-sets.length)))list.append(useCard(row));
    wrap.append(list);
   }
   more.hidden=rest.length+sets.length<=limit;
   more.textContent='더 보기 · '+Math.max(0,rest.length+sets.length-limit)+'건 남음';
  }
  search.oninput=()=>{limit=12;render();};
  more.type='button';more.onclick=()=>{limit+=24;render();};
  if(rows.length>12)box.append(search);
  box.append(wrap,more);render();return box;
 }
 function useCard(row){

   const li=element('li'),info=element('div');
   const lookupName=row.target||row.name;
   const sprite=catalogNodeFor(lookupName,row.kind==='mercenary',row.targetId);
   if(sprite)li.append(sprite);
   else{
    const icon=row.image||itemImages.get(canon(lookupName));
    if(icon)li.append(image(icon));
   }
   const target=row.target || (row.kind==='craft' && !/→| · |제작$|제작 재료$|주술비법 적용|주술 적용/.test(row.name) ? row.name : null);
   if(target){
    const next=element('button',row.name,'usage-next');
    next.type='button';next.setAttribute('aria-label',target+' 가격과 사용처 보기');
    next.onclick=()=>{trail.push(current);openItem({name:target,catalogId:row.targetId},true,true);};info.append(next);
   }else info.append(element('strong',row.name));
   if(row.qty!=null || !['other','system'].includes(row.kind))info.append(element('span',row.qty==null?'필요 수량 미확인':currency.format(row.qty)+'개 필요','use-qty'));
   if(row.review)info.append(element('small',row.review,'use-qty'));
   if(row.preview)info.append(element('small',row.preview,'result-effect'));
   if(row.detail)info.append(element('small',row.detail));
   if(row.moreInfo||row.sources?.length>1){
    const details=element('details');
    details.append(element('summary',row.moreInfo?'상세 · 출처':'출처 '+row.sources.length+'곳'));
    if(row.moreInfo)details.append(element('small',row.moreInfo));
    for(const [i,url] of row.sources.entries())details.append(link('출처 '+(i+1),url),document.createTextNode(' '));
    info.append(details);
   }else if(row.source||row.sources?.length)info.append(link('출처',row.source||row.sources[0]));
   li.append(info);return li;
 }
 function groupUses(rows){
  const groups=new Map(),rest=[];
  for(const row of rows){
   const grade=row.kind==='craft' && (row.name.match(/^(.+?)\s*\(\+(\d+)\)(.*)$/)||row.name.match(/^(.+?)\s+(\d+)강()$/));
   const hit=grade?[null,grade[1]+grade[3],'강화 단계','+'+grade[2]]:row.kind==='craft' && row.name.match(/^(.+?)\s*\(([^()]+)\)\s*\(([+-]?\d+(?:\.\d+)?%?)\)$/);
   if(!hit){rest.push(row);continue;}
   const [,base,effect,value]=hit;
   const key=JSON.stringify([base,row.detail,row.preview,row.qty]);
   if(!groups.has(key))groups.set(key,{base,example:row,effects:new Map()});
   const g=groups.get(key),id=effect+'|'+value.endsWith('%');
   if(!g.effects.has(id))g.effects.set(id,{effect,options:[]});
   g.effects.get(id).options.push({value,row});
  }
  const sets=[];
  for(const g of groups.values()){
   const parts=[...g.effects.values()];
   if(!parts.some(e=>e.options.length>1)){for(const e of parts)rest.push(...e.options.map(x=>x.row));continue;}
   for(const e of parts)e.options.sort((a,b)=>parseFloat(a.value)-parseFloat(b.value));
   sets.push(g);
  }
  return {sets,rest};
 }
 function valueSummary(options){
  const values=options.map(x=>x.value);
  const nums=values.map(parseFloat),step=nums[1]-nums[0];
  if(values.length>3 && step>0 && nums.every((n,i)=>Math.abs(n-nums[0]-i*step)<1e-7)){
   const suffix=values[0].endsWith('%')?'%':'';
   return values[0]+'~'+values.at(-1)+(step===1?'':' · '+Number(step.toFixed(5))+suffix+'씩');
  }
  if(values.length>4)return values[0]+'~'+values.at(-1)+' ('+values.length+'종)';
  return values.join(' · ');
 }
 function useSummary(g){
  const box=element('details',null,'use-family'),head=element('summary'),r=g.example;
  const icon=catalogNodeFor(r.target||r.name)||catalogNodeFor(g.base);
  if(icon)head.append(icon);
  head.append(element('strong',g.base),element('span',g.effects.size===1?valueSummary([...g.effects.values()][0].options):'효과 '+g.effects.size+'종'),element('b',r.qty==null?'수량 미확인':'각 '+currency.format(r.qty)+'개'));
  box.append(head);
  box.addEventListener('toggle',()=>{
   if(!box.open||box.childElementCount>1)return;
   if(r.detail||r.preview)box.append(element('p',[r.detail,r.preview].filter(Boolean).join(' · '),'usage-note'));
   const table=element('table'),titles=table.createTHead().insertRow(),body=table.createTBody();
   for(const label of ['효과','수치 범위','상세'])titles.append(element('th',label));
   for(const {effect,options} of g.effects.values()){
    const tr=body.insertRow(),btn=element('button','보기');
    btn.type='button';btn.setAttribute('aria-label',effect+' 수치별 품목과 출처');btn.setAttribute('aria-expanded','false');
    tr.insertCell().textContent=effect;tr.insertCell().textContent=valueSummary(options);tr.insertCell().append(btn);
    const sub=body.insertRow(),cell=sub.insertCell();cell.colSpan=3;sub.hidden=true;
    btn.onclick=()=>{
     sub.hidden=!sub.hidden;btn.textContent=sub.hidden?'보기':'접기';btn.setAttribute('aria-expanded',String(!sub.hidden));
     if(cell.childElementCount)return;
     const shared=options[0].row.source && options.every(x=>x.row.source===options[0].row.source) && options[0].row.source;
     for(const {row,value} of options){
      const tag=element('span',null,'use-choice'),next=element('button',value,'usage-next');
      next.type='button';next.title=row.name;next.setAttribute('aria-label',row.name);
      next.onclick=()=>{trail.push(current);openItem({name:row.target||row.name,catalogId:row.targetId},true,true);};
      tag.append(next);if(!shared&&row.source)tag.append(link('출처',row.source));cell.append(tag);
     }
     if(shared)cell.append(link('출처',shared));
    };
   }
   box.append(table);
  });
  return box;
 }

 function factBlock(fact) {
  const box=element('div',null,'knowledge-fact');
  box.append(element('p',fact.text));
  if(fact.detail)box.append(element('p',fact.detail,'usage-note'));
  if(fact.source)box.append(link('설명 출처',fact.source));
  return box;
 }
 function gearPanel(gear) {
  const box=element('section',null,'equipment-panel');
  box.append(element('h3','장비 정보'));
  function tags(title,values) {
   if(!values.length)return;
   const group=element('div',null,'equipment-group'), chips=element('div',null,'equipment-tags');
   group.append(element('h4',title));
   for(const value of values)chips.append(element('span',value));
   group.append(chips);box.append(group);
  }
  const effects=gear.notes?.length ? gear.notes : gear.options;
  const headline=gear.highlight || gear.skills.find(skill=>skill.detail)?.detail || effects[0];
  if(headline){
   const overview=element('section',null,'gear-overview');
   overview.append(element('h4','핵심 착용 효과'),element('p',headline));
   const lines=effects.filter(line=>line!==headline);
   if(lines.length){
    const more=element('details'),list=element('ul',null,'equipment-options');
    more.append(element('summary','적용 조건과 추가 효과 · '+lines.length+'건'));
    for(const line of lines)list.append(element('li',line));
    more.append(list);overview.append(more);
   }
   box.append(overview);
  }
  tags('착용 조건',gear.requirements);
  tags('능력치',gear.stats);
  if(gear.skills.length){
   box.append(element('h4','장착 스킬'));
   for(const skill of gear.skills){
    const card=element('article',null,'equipment-skill'),meta=element('dl');
    card.append(element('h5',skill.name));
    if(skill.detail && skill.detail!==headline)card.append(element('p',skill.detail));
    for(const [field,label] of [['cast','시전 방식'],['mp','소모 MP'],['cooldown','재사용'],['range','시전 거리'],['area','시전 범위'],['target','대상·범위']]){
     if(skill[field]==null || skill[field]==='')continue;
     const pair=element('div');pair.append(element('dt',label),element('dd',String(skill[field])));meta.append(pair);
    }
    if(meta.childElementCount)card.append(meta);
    if(skill.source)card.append(link('스킬 출처',skill.source));
    box.append(card);
   }
  }
  if(gear.notes?.length && gear.options.length){
   const list=element('ul',null,'equipment-options');box.append(element('h4','장착 옵션'));
   for(const text of gear.options)list.append(element('li',text));
   box.append(list);
  }
  if(gear.setInfo?.length)for(const info of gear.setInfo)box.append(setPanel(info));else tags('세트 효과',gear.sets);
  const refs=element('div',null,'equipment-refs');
  for(const url of gear.sources){
   const host=new URL(url).hostname.replace(/^www\./,'');
   refs.append(link(({'gersang.co.kr':'거상 공식','gerniverse.app':'거니버스','gersangjjang.com':'거상짱','gerinee.com':'거리니닷컴'})[host]||host,url));
  }
  if(refs.childElementCount)box.append(refs);
  return box;
 }

 function itemChip(name,note) {
  const chip=element('button',null,'item-chip');chip.type='button';
  // V0.52: 정확한 이름 우선, 앞 단어 떼기는 구분 키워드가 없을 때만 fallback
  const noTag=name.replace(/^<[^>]+>\s*/,'');
  const sprite=catalogNodeFor(noTag)||catalogNodeFor(name);
  if(sprite){
   chip.append(sprite);
  }else{
   let icon=itemImages.get(canon(noTag))||itemImages.get(canon(name));
   if(!icon){
    const words=noTag.split(/\s+/).filter(Boolean);
    if(words.length>1&&!/^(각성|각성된|무신의|선조의|개량된|어린|상급|중급|하급|최상급|전설|신수|신수부|고대|강화된|세공된|진|眞|무신)$/.test(words[0]))
     icon=itemImages.get(canon(words.slice(1).join(' ')));
   }
   if(icon)chip.append(image(icon));
  }
  chip.append(element('span',name));
  if(note)chip.append(element('small',note));
  chip.onclick=()=>{trail.push(current);openItem({name},true,true);};
  return chip;
 }
 function setPanel(info) {
  const box=element('section',null,'set-panel');
  const head=element('div',null,'set-head');
  head.append(element('h4','세트 정보'),element('span',info.name+' 세트','set-badge'));
  box.append(head);
  const others=info.members.filter(name=>canon(name)!==canon(current.row.name.replace(/^<[^>]+>\s*/,'')));
  box.append(element('h5','세트 구성 · 다른 부위 '+others.length+'부위'));
  const members=element('div',null,'item-chip-grid');
  for(const name of others)members.append(itemChip(name));
  box.append(members);
  box.append(element('h5','세트 효과'));
  if(info.totals.length){
   const total=element('div',null,'set-total');
   total.append(element('strong','합'));
   for(const t of info.totals){
    const cell=element('div');cell.append(element('small',t.label),element('strong',t.value+t.unit));total.append(cell);
   }
   box.append(total);
  }
  const tiers=element('div',null,'set-tiers');
  const max=Math.max(...info.tiers.map(t=>t.count),2);
  for(let count=2;count<=max+1;count++){
   const tier=info.tiers.find(t=>t.count===count);
   const cell=element('div',null,'set-tier'+(tier?'':' empty'));
   cell.append(element('strong',count+'세트'),element('span',tier?tier.effect:'없음'));
   tiers.append(cell);
  }
  box.append(tiers);
  if(info.spellGroups.length){
   box.append(element('h5','주술 부여 장비'));
   for(const group of info.spellGroups){
    const groupBox=element('div',null,'spell-group');
    groupBox.append(element('strong',group.prefix+' '+group.items.length+'부위'));
    const grid=element('div',null,'item-chip-grid');
    for(const name of group.items)grid.append(itemChip(name));
    groupBox.append(grid);box.append(groupBox);
   }
  }
  return box;
 }
 function knowledgePanel(data,catEntry) {
  const box=element('section',null,'knowledge-panel');
  box.append(element('h3','품목 설명과 효과'));
  const {primary,description,reference}=data.knowledge||{};
  const catDesc=catEntry?.description?.trim()||'';
  const catMeta=[catEntry?.category,catEntry?.effect].filter(Boolean).join(' · ');
  socketInfo(box,catEntry);
  if(catEntry?.baseId&&!window.itemBases?.sockets?.[catEntry.localId]){const btn=element('button',(catEntry.description.includes('관련 장비 참고')?'관련 장비 보기 · ':'기본 품목 보기 · ')+catEntry.baseName,'usage-next');btn.type='button';btn.onclick=()=>{trail.push(current);openItem({name:catEntry.baseName,catalogId:catEntry.baseId},true,true)};box.append(btn);}
  if(primary)box.append(factBlock(primary));
  if(description && description.text!==primary?.text)box.append(factBlock(description));
  if(catDesc && catDesc!==primary?.text && catDesc!==description?.text){
   box.append(factBlock({text:catDesc,detail:catMeta||null}));
  }else if(catMeta){
   box.append(element('p',catMeta,'usage-note'));
  }
  if(!primary && !description && !catDesc && !data.equipment){
   const first=data.rows.find(row=>row.kind!=='other');
   if(first){
    const verbs={craft:'제작·강화에',mercenary:'고용·전직·각성에',quest:'퀘스트에',system:'콘텐츠에'};
    // V0.57: 같은 사용처가 여러 건이면 하나만 말하지 않고 '등 N종'으로 적는다(예: 심연의 유기체 4종).
    const same=data.rows.filter(row=>row.kind===first.kind&&row.qty===first.qty);
    const label=same.length>1?first.name+' 등 '+same.length+'종':first.name;
    box.append(element('p',label+' '+verbs[first.kind]+(first.qty==null?' 사용됩니다.':' '+currency.format(first.qty)+'개'+(same.length>1?'씩':'')+' 필요합니다.')));
    if(first.source)box.append(link('사용처 출처',first.source));
   } else box.append(element('p','국내 자료에서 이 품목의 효과를 아직 확인하지 못했어요.','usage-note'));
  }
  if(reference){
   const more=element('details');more.append(element('summary','해외 도감 장비 정보'),factBlock(reference));box.append(more);
  }
  return box;
 }
 const craftMethods={npc:'NPC 제작',facility:'생산시설',artisan:'장인 제작',mixture:'조합',mix:'조합'};
 function recipeBody(r,first) {
  const box=element('div',null,first?null:'recipe-alt');
  const meta=[r.npc,r.place].filter(Boolean).join(' · ');
  if(meta)box.append(element('p',meta,'usage-note'));
  const method=[craftMethods[r.method]||null,r.probability?'확률 제작':null].filter(Boolean).join(' · ');
  if(method)box.append(element('p','제작 방식 '+method,'usage-note'));
  if(r.cost!=null)box.append(element('p','제작 비용 '+currency.format(r.cost)+'냥','usage-note'));
  if(r.outputQty>1)box.append(element('p','1회 제작 시 '+r.outputQty+'개','usage-note'));
  const chips=element('div',null,'item-chip-grid');
  for(const m of r.materials||[]){
   const chip=itemChip(m.name,'×'+m.qty);
   if(!/거래불가|계정귀속|\(거불\)/.test(m.name)){
    const price=element('small');price.dataset.material123=m.name;
    chip.append(price);
   }
   chips.append(chip);
  }
  box.append(chips);
  if(r.note)box.append(element('p',r.note,'usage-note'));
  if(r.source)box.append(link('출처',r.source));
  return box;
 }
 function recipePanel(r) {
  const box=element('section',null,'set-panel');
  const head=element('div',null,'set-head');
  const badge=r.clientChecked?'설치 자료 · 재료 대조':({'gerniverse':'거니버스 제작 정보','gersangjjang':'거상짱 제작 정보','catalog-kr':'국내 도감 자료','catalog-overseas':'해외 도감 자료'})[r.origin]||(r.confirmed===false?'도감 자료 기준':'제작 정보');
  head.append(element('h4','제작 정보'),element('span',badge,'set-badge'));
  box.append(head,recipeBody(r,true));
  const alts=(r.alternatives||[]).filter(alt=>alt&&Array.isArray(alt.materials)&&alt.materials.length);
  if(alts.length){
   const more=element('details');
   more.append(element('summary','다른 제작 방법 '+alts.length+'가지 더 보기'));
   for(const alt of alts)more.append(recipeBody(alt,false));
   box.append(more);
  }
  return box;
 }
 function monsterPanel(monster){
  const box=element('section',null,'set-panel');
  const head=element('div',null,'set-head');
  head.append(element('h4','몬스터 정보'),element('span',[monster.element&&monster.element!=='미확인'&&monster.element+'속성',monster.source].filter(Boolean).join(' · '),'set-badge'));
  box.append(head);
  if(monster.location)box.append(element('p','출현지 · '+monster.location,'usage-note'));
  if(monster.group)box.append(element('p','편성 · '+monster.group,'usage-note'));
  if(monster.formation?.length)box.append(element('p','출현 구성 · '+monster.formation.map(([name,count])=>name+' × '+count).join(', '),'usage-note'));
  if(window.huntXp)box.append(window.huntXp.panel(monster.name,monster.formation));
  if(monster.groundNote)box.append(element('p',monster.groundNote,'usage-note'));
  if(monster.groupId!=null && typeof loadGroup==='function'){
   const jump=element('button','사냥터 드랍 표·예상수익에서 보기 →','monster-ground-btn');
   jump.type='button';
   jump.onclick=()=>{
    // Wait for the entire item trail to unwind before changing tabs.
    afterClose=()=>{
     const url=new URL(location.href);
     url.searchParams.delete('item');
     history.replaceState(history.state,'',url);
     openHuntView('drops',true,true);
     loadGroup(monster.groupId,monster.groupName||monster.name,'drops');
    };
    dialog.close();
   };
   box.append(jump);
  }
  const drops=monster.drops||[];
  if(!drops.length&&['탁록귀','괴조귀'].includes(monster.name)){
   box.append(element('p','아래 형태는 별도 확률표예요. 현재 편성의 수익에는 포함하지 않아요.','usage-note'));
   for(const suffix of ['(弱)','(弱)-사망시 주변 회복']){
    const name=monster.name+suffix,btn=element('button',name,'monster-ground-btn');
    btn.type='button';btn.onclick=()=>{trail.push(current);openItem({name,isMonster:true},true,true);};
    box.append(btn);
   }
  }
  const list=element('ul',null,'use-grid');
  for(const drop of drops){
   const li=element('li'),info=element('div');
   const sprite=catalogNodeFor(drop.name);
   if(sprite)li.append(sprite);
   else{
    const icon=itemImages.get(canon(drop.name));
    if(icon)li.append(image(icon));
   }
   const next=element('button',drop.name,'usage-next');
   next.type='button';next.setAttribute('aria-label',drop.name+' 가격과 사용처 보기');
   next.onclick=()=>{trail.push(current);openItem({name:drop.name},true,true);};
   info.append(next);
   if(drop.solo)info.append(element('small','솔로사냥','use-qty'));
   if(drop.line)info.append(element('small','원본 '+drop.line+'행','usage-note'));
   info.append(element('span',drop.chance!=null?drop.chance.toLocaleString('ko-KR',{maximumFractionDigits:3})+'%':'확률 미확인', 'use-qty'));
   const stored=snapOf(drop.name);
   const mkt=stored.at?stored.market:drop.market;
   const shp=stored.at?stored.shop:(drop.shop!=null?(drop.bonus?Math.floor(drop.shop*1.3):drop.shop):null);
   const code=codedDrop(drop.name);
   const shared=code?snapOf(code.name).shop:null;
   const priceText=drop.unavailable?'거래불가':(autoMarket123(drop.name,shp,mkt)?'육의전 '+currency.format(mkt)+'냥':(shp!=null?'상재 '+currency.format(shp)+'냥':shared!=null?'동명 상재 참고 '+currency.format(shared)+'냥':'시세 미확인'));
   const unit=element('small',priceText);
   if(!drop.unavailable)unit.dataset.material123=drop.name;
   info.append(unit);
   li.append(info);list.append(li);
  }
  box.append(drops.length?list:element('p','확률표에 등록된 드랍 품목이 없어요.','usage-note'));
  return box;
 }
 let matchDB,byCatalogName;
 function catalogMatches(db,name){
  if(matchDB!==db){
   byCatalogName=new Map();
   for(const [type,table] of [['아이템',db.items],['장수',db.heroes]]){
    for(const [id,r] of Object.entries(table)){
     const key=canon(r.name);
     if(!byCatalogName.has(key))byCatalogName.set(key,[]);
     byCatalogName.get(key).push({type,id,r});
    }
   }
   matchDB=db;
  }
  return [...(byCatalogName.get(canon(name))||[])];
 }
 function refreshDialog123(){
  if(!dialog.open||!current)return;
  for(const node of content.querySelectorAll('[data-material123]')){
   const n=node.dataset.material123;
   if(snapshotPrices.has(canon(n)))node.textContent=(basis123(n)||'단가 미확인')+' · '+date123(n);
  }
  if(!$('usagePrices').hidden&&snapshotPrices.has(canon(current.row.name))){
   const r=current.row;
   paintPrices({...r,auction:edits[r.id]?.m??snapOf(r.name).market},current.fromCatalog,current.data123?.prices);
  }
 }
 window.addEventListener('gersang:prices',refreshDialog123);
 function paint(data) {
  if(data.monster && !(data.rows||[]).length && !data.equipment && !data.recipe){
   $('usagePrices').hidden=true;
   content.replaceChildren(monsterPanel(data.monster),
    element('p','몬스터 이름으로 찾았어요. 품목 이름을 누르면 사용처와 시세를 볼 수 있습니다.','usage-note'));
   return;
  }
  const groups=kind=>data.rows.filter(row=>row.kind===kind);
  const list=element('div',null,'usage-categories');
  const panels=element('div');
  const kinds=[['craft','아이템 제작·강화'],['mercenary','용병 고용·전직·각성'],['quest','퀘스트 제출'],['system','콘텐츠·시스템']];
  if(groups('other').length)kinds.push(['other','기타·직접 사용']);
  let first=kinds.some(pair=>pair[0]===current.kind)&&current.kind || kinds.find(([kind])=>groups(kind).length)?.[0]||'craft';
  const buttons=new Map();
  const select=kind=>{
    current.kind=kind;
    for(const [key,btn] of buttons)btn.setAttribute('aria-pressed', String(key===kind));
    const domestic=groups(kind), refs=(data.references||[]).filter(row=>row.kind===kind);
    panels.replaceChildren(section(kinds.find(pair=>pair[0]===kind)[1],domestic,'국내 자료에서 확인한 사용처가 아직 없어요.'));
    if(refs.length){
      const more=element('details');more.append(element('summary','해외 도감 참고 '+refs.length+'건 · 주작 서버 미확인'));
      more.append(section('해외 서버 자료',refs,''));panels.append(more);
    }
  };
  list.setAttribute('role','group');list.setAttribute('aria-label','사용처 분류');
  for(const [kind,title] of kinds){
    const {sets,rest}=groupUses(groups(kind));
    const button=element('button',title+' '+(sets.length+rest.length));
    button.type='button';button.addEventListener('click',()=>select(kind));buttons.set(kind,button);list.append(button);
  }
  const sections=[];
  if(data.monster)sections.push(monsterPanel(data.monster));
  if(data.variant)sections.push(element('p','기본 품목 '+data.variant.name+'의 정보를 함께 표시했어요. 강화·주술·거래불가 여부에 따라 실제 능력치와 가격은 다를 수 있어요.','usage-note'));
  if(data.equipment)sections.push(gearPanel(data.equipment));
  if(data.recipe)sections.push(recipePanel(data.recipe));
  const catEntry=current.row.heroCode?window.GersangCatalog?.current?.db.heroes[current.row.heroCode]:!data.monster?supplement(window.GersangCatalog?.findItem(current?.row?.name,current?.row?.catalogId)):null;
  if(!data.equipment || data.knowledge?.description || data.knowledge?.reference || data.knowledge?.primary || catEntry?.description)sections.push(knowledgePanel(data,catEntry));
  content.replaceChildren(...sections,list,panels);select(first);
  const db=window.GersangCatalog?.current?.db, row=current.row;
  if(db){
   const matches=catalogMatches(db,row.baseName||row.name);
   if(row.name==='송편')matches.push({type:'몬스터',id:'',r:row});
   if(matches.length>1){
    const choices=element('section',null,'drop-sources');
    choices.append(element('strong','같은 이름의 항목 · 시세와 사용처는 이름 기준'));
    const select=element('select');
    select.setAttribute('aria-label','같은 이름의 항목 선택');
    select.append(new Option('코드로 구분하기',''));
    matches.forEach(({type,id,r},i)=>{
     const selected=id===String(row.catalogId??row.heroCode??'-');
     select.append(new Option(type+' '+id+' · '+r.name+(supplement(r)?.baseName?' · '+supplement(r).baseName:''),String(i),false,selected));
     if(selected)choices.append(element('p',type+' '+id+' · '+r.name,'usage-note'));
    });
    select.onchange=()=>{
     if(!select.value)return;
     const {type,id,r}=matches[Number(select.value)];
     trail.push(current);
     openItem({name:row.baseName&&type==='아이템'?r.name+' ['+id+']':r.name,catalogId:type==='아이템'?id:null,heroCode:type==='장수'?id:null,isMonster:type==='몬스터'},true,true);
    };
    choices.append(select);content.prepend(choices);
   }
  }
  for(const related of [false,true]){
   const cards=(data.monsters||[]).filter(m=>!!m.alternate===related);
   if(!cards.length)continue;
   const box=element('section',null,'drop-sources');
   const head=element('div',null,'drop-head');
   head.append(element('h3',(related?'관련 품목의 획득처 · ':'획득처 · 드랍 몬스터 ')+cards.length+'종'));
   head.append(element('p',related?'품목명이나 거래 조건이 달라요. 카드에 표시된 실제 드랍 품목을 확인하세요.':'몬스터 카드를 누르면 해당 몬스터의 드랍 품목과 확률을 볼 수 있어요.','usage-note'));
   const list=element('ul',null,'drop-grid');
   const parentItemName=current?.row?.name||'';
   for(const m of cards){
    const li=element('li',null,'drop-card');
    const btn=element('button',null,'drop-card-btn');
    btn.type='button';
    btn.setAttribute('aria-label',m.name+' 드랍 품목 보기');
    btn.onclick=()=>{
     trail.push(current);
     openItem({name:m.name,isMonster:true,fromItem:m.alternate||data.lookupName||parentItemName},true,true);
    };
    const portrait=typeof monsterPortrait==='function'?monsterPortrait(m.name):null;
    const rawImgs=[m.image,m.image2].filter(Boolean);
    const sources=[...new Set([localPortrait(m.name),...rawImgs,portrait].filter(u=>u&&!/(^|\.)gerniverse\.app$/i.test(new URL(u,location.href).hostname)))];
    const fallbackTile=()=>element('span',(m.name||'?').trim().charAt(0),'drop-ph');
    if(sources.length){
     let idx=0;
     const pic=image(sources[0]);pic.referrerPolicy='no-referrer';
     pic.onerror=()=>{
      idx++;
      if(idx<sources.length)pic.src=sources[idx];
      else pic.replaceWith(fallbackTile());
     };
     btn.append(pic);
    }
    else btn.append(fallbackTile());
    const info=element('div',null,'drop-info');
    info.append(element('strong',m.name));
    if(m.alternate)info.append(element('small','관련 품목 · '+m.alternate));
    else if(canon(parentItemName)!==canon(data.lookupName||parentItemName))info.append(element('small','조회 기준 · '+data.lookupName));
    if(m.solo)info.append(element('small',m.mixed?'솔로사냥 · 조건 미표기 혼재':'솔로사냥'));
    if(m.location)info.append(element('small',m.location));
    btn.append(info);
    li.append(btn);
    list.append(li);
   }
   const wrap=element('div',null,cards.length>12?'drop-scroll':'drop-flat');
   wrap.append(list);
   box.append(head,wrap);content.append(box);
  }
  if(data.pendingSources?.length){
   const note=element('details',null,'usage-note');
   note.append(element('summary','획득처 확인 필요 · '+data.pendingSources.length+'건'),
    element('p','도감과 드랍표가 일치하지 않아 연결을 보류했어요.'),
    element('p',data.pendingSources.map(m=>m.name).join(' · ')));
   content.append(note);
  }
  if(data.audit&&!current.row.baseName&&!catEntry)content.append(element('p',data.audit.registered?'전체 품목 대조 대상 · 숫자는 국내 자료에서 확인한 사용처 수입니다.':'이 이름은 대조한 도감 목록에서 확인되지 않았습니다.','usage-note'));
  if(!data.live&&!current.row.baseName&&!catEntry)content.append(element('p',data.rows.length?'외부 도감 조회가 되지 않아 확인해 둔 자료를 표시했어요.':'외부 도감에서 이 품목의 사용처를 확인하지 못했어요.','usage-note'));
  paintLinks(data.links);
 }
 function snapOf(name) {
  try {
   const entry=snapshotPrices.get(canon(name));
   if(!entry)return {shop:null,market:null,at:null};
   return {shop:($('bonus').value==='0'?entry[0]:snapshotShop(entry))??DATA.items[ids.get(canon(name))]?.[1]??null,market:entry[2]!=null?Number(entry[2]):null,at:quoteTimes.get(canon(name))||priceSnapshot?.at||null};
  }catch{return {shop:null,market:null,at:null};}
 }
 function paintPrices(row,catalog,prices) {
  const box=$('usagePrices');box.hidden=false;box.replaceChildren();
  const listing=prices?.listing;
  const liveListing=listing && validQuoteStamp131(Date.parse(listing.asOf)) && Date.parse(listing.asOf)>=(quoteTimes.get(canon(row.name))||0) ? listing : null;
  const base=$('bonus').value==='0';
  const id=ids.get(canon(row.name)),local=id==null?null:DATA.items[id];
  const exactLocal=local && useKey(local[0])===useKey(row.name);
  const stored=snapOf(row.name);
  const hasSnapshot=snapshotPrices.has(canon(row.name));
  const shared=row.baseName?snapOf(row.baseName).shop:null;
  const shop=catalog?hasSnapshot?stored.shop:((base?prices?.base:prices?.shop)??(!base&&exactLocal?local[1]:null)??stored.shop):row.shop;
  const importedMarket=exactLocal && livePrices.has(id)?local[2]:null;
  const fallbackMarket=hasSnapshot?stored.market:((exactLocal?local[2]:null)??listing?.amount??null);
  const market=liveListing?liveListing.amount:catalog?(hasSnapshot?stored.market:(importedMarket??fallbackMarket)):row.auction;
  for(const [label,value,mode] of [['상재가',shop,'s'],['육의전가',market,'m']]){
   const useShared=mode==='s'&&value==null&&shared!=null&&!row.unavailable;
   const part=element('div');part.append(element('small',useShared?'상재가 · 동명 품목 참고':label),element('strong',useShared?money(shared):row.unavailable?'거래불가':value==null?(catalog&&liveListing&&mode==='m'?'등록가 없음':'미확인'):money(value),mode));
   if(mode==='m' && (liveListing||market!=null)){
    const srcLabel=liveListing?.source||(stored.at>priceSnapshot?.at?'브라우저 조회 시세':stored.at?'저장된 주작 시세':(listing?.source||'계산기에 저장된 시세'));
    const time=liveListing?.asOf?new Date(liveListing.asOf):(stored.at?new Date(stored.at):null);
    part.append(element('small',srcLabel+(time && Number.isFinite(+time)?' · '+time.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):'')));
   }
   if(mode==='m'&&!row.unavailable&&!row.heroCode&&!row.isMonster&&!window.unified116?.()){
    const enabled=$('share116')?.checked;
    part.append(element('small',enabled?'통합 확장 연결 안 됨':'웹 자동 조회 꺼짐 · 예상수익에서 설정'));
   }
   box.append(part);
  }
 }
 async function openItem(row, fromCatalog=false, continuing=false, kind=null) {
  const token=++ticket, fromHistory=restoring;
  await window.GersangCatalog?.ready?.catch(()=>null);
  if(token!==ticket)return;
  if(row.catalogId&&!row.baseName&&row.name==='가면 파편'&&['10886','10889'].includes(String(row.catalogId)))row={...row,name:row.name+' ['+row.catalogId+']'};
  const code=!row.isMonster&&!row.heroCode&&codedDrop(row.name);
  if(code)row={...row,baseName:code.name,catalogId:code.id};
  if(/거래불가|계정귀속|\(거불\)/.test(row.name))row={...row,unavailable:true};
  const fresh=!dialog.open;                        // 팝업이 닫혀 있으면 새로 연다
  const step=continuing&&!fresh;                    // 열린 팝업에서 이전 품목·관련 품목으로 이동
  if(!step)trail.length=0;
  current={row,fromCatalog,kind};
  $('usageBack').hidden=!trail.length;
  $('usageTitle').textContent=row.name;$('usageGround').textContent=row.isMonster?'몬스터 도감 · 드랍 품목':(fromCatalog?'전체 품목 도감':activeGround('drops'));
  const nKey=canon(row.name);
  const catItem=row.heroCode?window.GersangCatalog?.current?.db.heroes[row.heroCode]:!row.isMonster?(supplement(window.GersangCatalog?.findItem(row.name,row.catalogId))||window.GersangCatalog?.findHero(row.name)):null;
  const hasItemImg=!row.isMonster&&(Boolean(catItem?.image)||icons.has(row.id)||itemImages.has(nKey)||itemImages.has(nKey.replace(/^(?:옥형|천추|천선|천기|천권|개양|요광|북두칠성)\s*/,'').replace(/^<[^>]+>\s*/,'')));
  const earlyPortrait=!hasItemImg&&typeof monsterPortrait==='function'?monsterPortrait(row.name):null;
  const icon=$('usageIcon');
  window.GersangCatalog?.clearSpriteFromImg(icon);
  if(catItem?.ownIcon){icon.src=catItem.ownIcon;icon.hidden=false;icon.onerror=null;}
  else if(catItem?.image&&!row.isMonster){
   window.GersangCatalog.applySpriteToImg(icon,catItem);
   icon.hidden=false;
   icon.onerror=null;
  }else{
   const src=row.isMonster?earlyPortrait:(earlyPortrait||iconUrl(row));
   icon.hidden=!src;icon.onerror=()=>{icon.hidden=true;};
   if(src)icon.src=src;else icon.removeAttribute('src');
  }
  if(row.isMonster)$('usagePrices').hidden=true;
  else paintPrices(row,fromCatalog,null);
  // V0.60: 도감에서 연 품목은 확장 프로그램(jujak-prices 1.0.2+)에 거타 육의전 최저가를 바로 요청한다.
  const ext=window.unified116?.();
  const quotePromise=(window.GersangCatalog?.findItem?.(row.name)||snapshotPrices.has(canon(row.name))) && !row.heroCode && !row.unavailable && !row.isMonster && ext && window.chrome?.runtime?.sendMessage
   ? query123(row.name)
   : null;
  const fromQuote=quote=>!quote || quote.error || quote.amount===undefined ? null : {...quote,amount:quote.amount==null?null:Number(quote.amount),asOf:quote.asOf||quote.at,source:quote.source||'내 브라우저에서 거타 조회'};
  const applyQuote=(data,quote)=>{
   const listing=fromQuote(quote);
   if(!window.unified116?.())return;
   if(!listing||!Number.isSafeInteger(listing.amount)||listing.amount<=0||listing.amount>1e12||!validQuoteStamp131(Date.parse(listing.asOf))){
    if(quotePromise)$('usagePrices').lastElementChild?.append(element('small',quote?.until?'자동 조회 일시 중단 · 기존 정보 유지':'새 시세 미확인 · 기존 정보 유지'));
    return;
   }
   // 도감에서 확인한 최신 시세를 도감·제작 계산기·사냥터가 함께 쓰도록 기억한다.
   if(typeof rememberLivePrices==='function')rememberLivePrices([{name:row.name,market:listing.amount}],Date.parse(listing.asOf));
   paintPrices(row,fromCatalog,{...(data?.prices||{}),listing});
  };
  $('usageMonsters').parentElement.hidden=fromCatalog;
  if(!fromCatalog)$('usageMonsters').textContent=dropSourceLabel(row,DATA.composition[activeGround('drops')]);
  paintLinks(itemReferenceLinks(row.name));
  content.replaceChildren(element('p','사용처를 불러오는 중…','usage-note'));
  if(fresh)dialog.showModal();
  // V0.58: 팝업이 열릴 때·다른 품목으로 넘어갈 때마다 history 엔트리를 하나씩 쌓는다.
  // 뒤로가기는 이전 품목으로 되돌아가고, 첫 품목에서 뒤로가면 팝업을 닫는다.
  if(!fromHistory)gsOverlay.push('usage',step?stepBackByHistory:()=>dialog.close());
  dialog.querySelector('.usage-scroll').scrollTop=0;
  try{
   const apiUrl='/api/item-usage?v=362&name='+encodeURIComponent(row.name)+(row.isMonster?'&type=monster':catItem||row.catalogId?'&type=item':'')+(row.fromItem?'&from='+encodeURIComponent(row.fromItem):'');
   const response=await fetch(apiUrl);
   if(!response.ok)throw Error();
   const data=await response.json();
   if(dialog.open&&token===ticket){
    if(data.monster?.name){
     $('usageTitle').textContent=data.monster.name;
     $('usageGround').textContent='몬스터 도감 · 드랍 품목';
    }
    paintPrices(row,fromCatalog,data.prices);
    if(Array.isArray(data.links)&&data.links.length)paintLinks(data.links);
    const lateCat=row.heroCode?catItem:!row.isMonster&&!data.monster?(supplement(window.GersangCatalog?.findItem(row.name,row.catalogId))||window.GersangCatalog?.findHero(row.name)):null;
    if(lateCat?.image){
     window.GersangCatalog.applySpriteToImg(icon,lateCat);
     icon.hidden=false;icon.onerror=null;
    }else{
     const fallbackIcon=data.image||(data.monster&&typeof monsterPortrait==='function'?monsterPortrait(data.monster.name||row.name,data.monster.element):null);
     if((icon.hidden||(!hasItemImg&&data.monster))&&fallbackIcon){
      window.GersangCatalog?.clearSpriteFromImg(icon);
      icon.hidden=false;icon.src=fallbackIcon;
     }
    }
    if(data.rows.length && !confirmedUseKeys.has(useKey(row.name))){
     recordItemUse(row.name);render();
    }
    current.data123=data;
    paint(prepareUses(data,lateCat));
    refreshDialog123();
    const visible123=()=>dialog.open&&token===ticket;
    const readList123=()=>list123([...content.querySelectorAll('[data-material123]')].filter(x=>!x.closest('details:not([open])')).map(x=>x.dataset.material123),visible123);
    readList123();
    for(const d of content.querySelectorAll('details'))d.addEventListener('toggle',()=>{if(d.open&&visible123())readList123()});
    if(quotePromise)quotePromise.then(quote=>{if(dialog.open&&token===ticket)applyQuote(data,quote);});
   }
  }catch{
   if(dialog.open&&token===ticket){
    content.replaceChildren(element('p','조회에 실패했어요. 아래 도감 링크에서 확인할 수 있어요.'));
    if(quotePromise)quotePromise.then(quote=>{if(dialog.open&&token===ticket)applyQuote(null,quote);});
   }
  }
 }
 $('items').addEventListener('click',event=>{
  const trigger=event.target.closest('[data-usage]');
  if(trigger){const row=visibleDropRows.get(Number(trigger.dataset.usage));if(row)openItem(row);}
 });
 const query=$('usageQuery'), options=$('usageOptions');
 const usageSuggestBox=window.gsSuggest?.attach(query,{
  id:'usageQuerySuggest',
  label:'도감 검색 추천',
  actionLabel:'열기 ↵',
  onSelect:name=>{query.value=name;openItem({name},true);}
 });
 let timer, suggestSeq=0;
 function requestUsageSuggest(){
  clearTimeout(timer);
  const term=query.value.trim();
  options.replaceChildren();
  if(!term){usageSuggestBox?.close();return;}
  const seq=++suggestSeq;
  timer=setTimeout(async()=>{
   try{
    const res=await fetch('/api/item-usage-names?q='+encodeURIComponent(term));
    if(!res.ok)return;
    const names=await res.json();
    if(seq===suggestSeq && query.value.trim()===term)usageSuggestBox?.show(names,term);
   }catch{}
  },60);
 }
 query.addEventListener('input',requestUsageSuggest);
 query.addEventListener('focus',()=>{if(query.value.trim())requestUsageSuggest();});
 $('usageSearchForm').addEventListener('reset',()=>{suggestSeq++;clearTimeout(timer);usageSuggestBox?.close();});
 $('usageSearchForm').addEventListener('submit',event=>{
  event.preventDefault();usageSuggestBox?.close();const name=query.value.trim();if(name)openItem({name},true);
 });
 const linkedItem=new URLSearchParams(location.search).get('item');
 if(linkedItem?.trim() && linkedItem.length<=100)openItem({name:linkedItem.trim()},true);
 // 뒤로가기(popstate)가 위 품목 차례를 만났을 때: '이전 품목'처럼 한 단계 되돌린다.
 function stepBackByHistory(){
  const previous=trail.pop();
  if(!previous){dialog.close();return;}
  restoring=true;
  openItem(previous.row,previous.fromCatalog,true,previous.kind);
  restoring=false;
 }
 $('usageBack').onclick=()=>{
  // 이전 품목은 history 엔트리로도 쌓여 있어서 뒤로가기와 같은 길로 되돌린다.
  if(gsOverlay.depth('usage')>1){history.back();return;}
  const previous=trail.pop();
  if(previous){restoring=true;openItem(previous.row,previous.fromCatalog,true,previous.kind);restoring=false;}
 };
 $('usageClose').onclick=()=>dialog.close();
 window.openItemUsage=name=>openItem({name:String(name)},true,true);
 dialog.addEventListener('close',()=>{
  ticket++;
  trail.length=0;
  current=null;
  const next=afterClose;afterClose=null;
  gsOverlay.close('usage',next);  // ✕·ESC·배경 클릭·'계산기에서 열기' 등 화면에서 직접 닫힘 — 쌓인 엔트리 정리(뒤로가기로 이미 닫혔으면 할 일 없음)
 });
 gsOverlay.closeOnBackdrop(dialog);
})();
