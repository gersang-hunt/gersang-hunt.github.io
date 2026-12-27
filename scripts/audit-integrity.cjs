// Run from the board root. Does not contact price providers.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const read=n=>fs.readFileSync(n,'utf8').replace(/^\uFEFF/,'');
const ctx={window:{},URL,URLSearchParams,Request,Response,console,fetch:async()=>{throw Error('offline')}};
vm.runInNewContext(read('api-core.js').replace('window.__gersangApi = worker;',
 'Object.assign(window,{rates,aliases,tableDrops,monsterFacts,worker,rateRows,bundledGroups});'),ctx);
const {rates,aliases,tableDrops,monsterFacts,worker,rateRows,bundledGroups}=ctx.window;
const history=JSON.parse(read('scripts/drop-reconciliation.json'));
const prices=JSON.parse(read('prices-latest.json'));
const bound=s=>/거래불가|계정귀속|\(거불\)/.test(s);
assert.equal(prices.server.name,'주작');
for(const [a,t] of Object.entries(prices.aliases)){
 assert.equal(bound(a),bound(t),a);
 assert(Object.hasOwn(prices.items,t),t);
}
for(const [n,v] of Object.entries(prices.items)){
 assert(v.length===3&&[0,1].includes(v[1])&&[v[0],v[2]].every(p=>p===null||Number.isInteger(p)&&p>=0),n);
}
const rows=new Set();
for(const [label,entry] of Object.entries(history)){
 assert.equal(JSON.stringify(rates[label]),JSON.stringify(entry.after),label);
 for(const [line,row] of entry.excel){
  assert(!rows.has(line));rows.add(line);
  assert(entry.after.some(x=>JSON.stringify(x)===JSON.stringify(row)),label+' '+line);
 }
}
assert.equal(rows.size,304);
for(const n of ['잠식된 백록궁','잠식된 짐조궁'])assert(rateRows({name:n,elementType:'EARTH'}).length,n);
for(const table of Object.values(rates))for(const [,n,w] of table){
 assert(Number.isInteger(w)&&w>=0&&w<=100000,n);
 if(bound(n))assert(bound(aliases[n]||n),n);
}
(async()=>{
 for(const [label,table] of Object.entries(rates)){
  const response=await monsterFacts(label);
  assert(response,label);
  const expected=tableDrops(label==='운일조-사망시 주변 회복'?table.filter(x=>x[0]==='O36'):table);
  const key=rows=>JSON.stringify(rows.map(r=>[r.name,r.chance,r.solo]));
  assert.equal(key(response.drops),key(expected),label);
 }
 const api=async(n,opt='')=>(await worker.fetch(new Request('https://localhost/api/item-usage?name='+encodeURIComponent(n)+opt))).json();
 assert(!(await api('송편')).monster);
 assert((await api('송편','&type=monster')).monster);
 const ring=await api('청룡의 반지');
 assert(ring.monsters.some(m=>m.name.normalize('NFKC')==='잠식귀(雷)'));
 assert(!ring.monsters.some(m=>m.name==='잠식귀(火)'));
 console.log('PASS',Object.keys(rates).length,'tables,',rows.size,'reconciled rows,',Object.keys(prices.items).length,'prices');
})().catch(e=>{console.error(e);process.exitCode=1});
