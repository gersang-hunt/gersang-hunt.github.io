const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx={window:{},URL,URLSearchParams,Request,Response,console,fetch:()=>Promise.reject(Error('offline'))};
vm.runInNewContext(fs.readFileSync('api-core.js','utf8').replace('window.__gersangApi = worker;', 'Object.assign(window,{worker,usageKey,elementSplitBases,rateRows,rateDropMonsters,dropIndex,monsterFacts,mergeMonsters,rates,norm,searchKey,aliases});'),ctx);
(async()=>{
const {worker,usageKey,elementSplitBases,rateDropMonsters,dropIndex,monsterFacts,mergeMonsters,rates,norm,searchKey,aliases}=ctx.window;
let total=0,bad=[],multi=0,missing=[],links=0,all=0;
const clean=s=>usageKey(s).replace(/(?:\((?:솔로사냥|거래불가)\))+$/,'');
const seen=new Set();
for(const [name] of dropIndex().names){
 const key=usageKey(name);const cards=mergeMonsters(key,[]);all+=cards.length;
 for(const row of rateDropMonsters(key)){
  let n=row.name,base=searchKey(n);
  if(!elementSplitBases.has(base)||!/\([火水雷風土武]\)$/.test(norm(n)))continue;
  if(seen.has(key+'|'+norm(n)))continue;seen.add(key+'|'+norm(n));
  if(!cards.some(m=>norm(m.name)===norm(n)))missing.push([name,n]);
 }
 for(const row of cards){
  const n=row.name,base=searchKey(n);
  if(!elementSplitBases.has(base))continue;
  total++;if(cards.filter(m=>searchKey(m.name)===base).length>1)multi++;
  const target=await monsterFacts(n,name);
  if(!target?.drops.some(x=>clean(x.name)===clean(name)))bad.push([name,n,'missing reward']);
  const expected=Array.from(new Set(rateDropMonsters(key).filter(m=>searchKey(m.name)===base).map(m=>norm(m.name))));
  if(expected.length)links++;
  if((expected.length&&!expected.includes(norm(target?.name)))||(/\([火水雷風土武]\)$/.test(norm(n))&&norm(target?.name)!==norm(n)))bad.push([name,n,target?.name,expected]);
 }
}
console.log({all,total,links,multi,bad:bad.length,missing:missing.length},bad.slice(0,4),missing.slice(0,4));
const api=async(name,from)=> (await worker.fetch(new Request('https://local.test/api/item-usage?name='+encodeURIComponent(name)+(from?'&type=monster&from='+encodeURIComponent(from):'')))).json();
const k='청룡의 반지',card=(await api(k)).monsters.find(m=>m.name.includes('잠식귀'));
assert.equal(norm(card.name),'잠식귀(雷)');
for(const n of [card.name,'잠식귀','잠식귀(雷)']){
 const m=(await api(n,k)).monster;assert.equal(m.element,'뇌');assert(m.drops.some(x=>clean(x.name)===clean(k)));
}
assert(!bad.length&&!missing.length);
const bird=await api('천둥새','번개맞은깃털');assert.equal(bird.monster.name,'천둥새');
const shared=(await api('악몽의 인장')).monsters.filter(m=>searchKey(m.name)==='잠식귀');
assert.equal(shared.length,4);
for(const m of shared)assert.equal(norm((await api(m.name,'악몽의 인장')).monster.name),norm(m.name));
})().catch(e=>{console.error(e.message);process.exitCode=1})
