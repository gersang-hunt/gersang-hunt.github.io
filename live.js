const liveKey='jujak-geota-groups-v1';
let imported=[];
let badGroups131=false;
function validGroup131(g){
 return !!g&&typeof g.name==='string'&&g.name.trim()&&Array.isArray(g.formation)&&g.formation.every(m=>Array.isArray(m)&&typeof m[0]==='string'&&Number.isFinite(m[1]))&&
  Array.isArray(g.items)&&g.items.every(it=>it&&typeof it.name==='string'&&Array.isArray(it.profile)&&it.profile.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])));
}
try{
 const data=JSON.parse(localStorage.getItem(liveKey)||'[]');
 imported=data.filter(validGroup131);badGroups131=imported.length!==data.length;
}catch{badGroups131=true;}
function saveGroups131(){
 // Keep unreadable entries intact. Merge other tabs by ID when their observations are newer.
 const saved=JSON.parse(localStorage.getItem(liveKey)||'[]');
 if(!Array.isArray(saved))throw Error('invalid history');
 const byID=new Map(imported.map(row=>[row.id,row]));
 const merged=saved.map(old=>{
  if(!validGroup131(old)||!byID.has(old.id))return old;
  const next=byID.get(old.id);byID.delete(old.id);
  return Date.parse(old.at)>Date.parse(next.at)?old:next;
 });
 localStorage.setItem(liveKey,JSON.stringify(merged.concat([...byID.values()])));
}
if(badGroups131&&document.getElementById('storageStatus'))document.getElementById('storageStatus').textContent='읽지 못한 사냥터 기록은 그대로 보관했어요.';
const canon=s=>s.normalize('NFKC').replace(/[\s_]/g,'');
for(const item of DATA.items)if(/거래불가|계정귀속|\(거불\)/.test(item[0]))item[3]='x';
const ids=new Map(DATA.items.map((x,i)=>[canon(x[0]),i]));
const modes=new Map(Object.entries(DATA.defaults).map(([n,m])=>[canon(n),m]));
for(const [, , ,rows] of DATA.places)for(const [id,,fixed] of rows){
 if(fixed&&!modes.has(canon(DATA.items[id][0])))modes.set(canon(DATA.items[id][0]),fixed==='상재'?'s':'m');
}
for(const [n,m] of [['비영신검','s'],['철질려','s']])modes.set(canon(n),m);
const liveMeta=new Map(),icons=new Map(),livePrices=new Map(),rawPrices=new Map();
function integrate(g){
 const existing=DATA.places.find(p=>canon(p[0])===canon(g.name));
 const name=existing?.[0]||g.name;
 const duplicate=liveMeta.has(name)&&liveMeta.get(name).id!==g.id;
 const label=duplicate?g.name+' · '+g.location+' #'+g.id:name;
 const old=DATA.places.find(p=>p[0]===label);
 const rows=g.items.map(it=>{
  const k=canon(it.name);let id=ids.get(k);
  if(id==null){id=DATA.items.length;ids.set(k,id);DATA.items.push([it.name,null,null,'']);}
  const item=DATA.items[id];
  if(it.image)icons.set(id,it.image);
  if(!g.source || (['saved','browser','snapshot'].includes(g.source) && !(livePrices.get(id)>(it.quoteAt||Date.parse(g.at))))){
   if(it.shop!=null)item[1]=it.shop;
   if(it.market!=null)item[2]=it.market;livePrices.set(id,it.quoteAt||Date.parse(g.at));
   if(it.rawShop!=null)rawPrices.set(id,[it.rawShop,it.bonus]);
  }
  if(it.unavailable||/거래불가|계정귀속|\(거불\)/.test(it.name))item[3]='x';
  else if(/반지|가락지|지환/.test(it.name)&&!/제조서|거래불가|깨진|상자|조각|금강석가락지/.test(it.name))item[3]='r';
  if(modes.has(k))DATA.defaults[item[0]]=modes.get(k);
  // V0.57: profile[3]은 '(솔로사냥)' 확률 행 표시(1). 화면에서 표기를 붙이려면 그대로 넘긴다.
  return [id,it.profile.map(([w,c,m,solo])=>[w,c,m,solo]),'',[],it.profile.length===0,it.monsterNames];
 });
 const rec=[label,g.element,g.air,rows];
 if(old)Object.assign(old,rec);else DATA.places.push(rec);
 DATA.composition[label]=g.formation;
 liveMeta.set(label,g);
 return label;
}
for(const g of imported)integrate(g);

function autoMarket123(name,sell,buy){
 const key=canon(name);
 return !/거래불가|계정귀속|\(거불\)/.test(name)&&usage123.has(key)&&modes.get(key)!=='s'&&buy>0&&buy*100>=(sell||0)*115;
}
function date123(name){
 const stamp=quoteTimes.get(canon(name));
 if(!stamp)return '시세 일자 미확인';
 const d=new Date(stamp+32400000).toISOString();
 return (stamp>(priceSnapshot?.at||0)?'조회 ':'저장 ')+d.slice(0,10)+' '+d.slice(11,16);
}
function basis123(name){
 const row=snapshotPrices.get(canon(name));
 if(!row||/거래불가|계정귀속|\(거불\)/.test(name))return '';
 const shop=snapshotShop(row)??DATA.items[ids.get(canon(name))]?.[1],market=row[2],auction=autoMarket123(name,shop,market);
 const value=auction?market:shop;
 return value>0?(auction?'육의전 ':'상재 ')+money(value):'단가 미확인';
}
