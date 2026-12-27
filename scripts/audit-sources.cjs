const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx={window:{},URL,URLSearchParams,Request,Response,console,fetch:()=>Promise.reject(Error('offline'))};
vm.runInNewContext(fs.readFileSync('api-core.js','utf8').replace('window.__gersangApi = worker;', 'Object.assign(window,{sourceRoutes,worker,monsterDrops,usageExamples,usageKey,elementSplitBases,rateRows,rateDropMonsters,dropIndex,monsterFacts,mergeMonsters,rates,norm,searchKey,aliases});'),ctx);
(async()=>{
const {sourceRoutes,worker,monsterDrops,usageExamples,usageKey,elementSplitBases,rateDropMonsters,dropIndex,monsterFacts,mergeMonsters,rates,norm,searchKey,aliases}=ctx.window;
let bad=[],all=0;
const clean=s=>usageKey(s).replace(/(?:\((?:솔로사냥|거래불가)\))+$/,'');
let ix=new Map();for(let n of [...dropIndex().names.map(r=>r[0]),...Object.keys(monsterDrops.i),...usageExamples.keys()])ix.set(usageKey(n),n);
const api=async(name,from)=> (await worker.fetch(new Request('https://local.test/api/item-usage?name='+encodeURIComponent(name)+(from?'&type=monster&from='+encodeURIComponent(from):'')))).json();
let solo=0, pending=[],count=0;
for(const rows of Object.values(rates))for(const [,name,w,s] of rows){assert(!name.includes('(솔로사냥)'));if(s)solo++}
assert.equal(solo,912);
for(const [key,n] of ix){
 const data=await api(n);
 for(const m of data.pendingSources||[])pending.push([n,m.name]);
 for(const m of data.monsters||[]){
  all++;const facts=(await api(m.name,n)).monster;
  if(!facts?.drops.some(d=>clean(d.name)===clean(n)))bad.push([n,m.name,facts?.name]);
  if(m.solo)count++;
 }
}
console.log({items:ix.size,all,solo,count,pending:pending.length,bad:bad.length},bad.slice(0,5));
assert(!bad.length);
for(const item of ['광목천왕의 팔보호구','증장천왕의 손목보호구','다문천왕의 손목보호대','지국천왕의 팔보호구']){
 const d=await api(item);
 assert(d.monsters.some(m=>m.solo&&m.name.includes('영혼흡수')),item);
}
assert((await api('라바나','봉인된힘의파편')).monster?.drops.every(d=>clean(d.name)!==clean('봉인된힘의파편')));
let resolved=0,unconfirmed=0;
for(const [item,routes] of Object.entries(sourceRoutes)){
 const data=await api(item);
 for(const [original,[confirmed,labels]] of Object.entries(routes)){
  assert.equal(data.pendingSources.some(m=>m.name===original),!confirmed,item+' '+original);
  confirmed?resolved++:unconfirmed++;
  for(const label of labels){
   assert(data.monsters.some(m=>m.name===label),item+' '+label);
   const monster=(await api(label,item)).monster;
   assert(monster.drops.some(d=>d.line&&usageKey(d.name)===usageKey(item)&&d.chance>0&&d.chance<=100));
  }
 }
}
assert.equal(resolved,62);assert.equal(unconfirmed,10);
const hat=async name=>(await api(name,'고독귀의삿갓')).monster.drops.find(d=>usageKey(d.name)==='고독귀의삿갓').chance;
assert(Math.abs(await hat('고독귀(水)')-0.9)<1e-8);
assert.equal(await hat('고독귀(水)-영혼흡수'),1);
console.log('PASS',resolved,unconfirmed);
})().catch(e=>{console.error(e);process.exitCode=1})
