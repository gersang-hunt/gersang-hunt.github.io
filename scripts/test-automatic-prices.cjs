// Run from board root: node scripts/test-automatic-prices.cjs
const fs=require('node:fs'), assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8');
const DATA=eval(read('data.js')+';DATA'), snap=JSON.parse(read('prices-latest.json'));
const window={},canon=n=>n.normalize('NFKC').replace(/[\s_]/g,''), edits={}, livePrices=new Map(), rawPrices=new Map(),catalogShop=new Map(), ids=new Map();
const $=()=>({value:'1'}), app=read('app.js');
const live=read('live.js');
const modes=eval(live.slice(live.indexOf('const modes='),live.indexOf('modes.set(canon(n),m);')+'modes.set(canon(n),m);'.length)+';modes');
const usage123=eval(read('usage-rules.js')+';usage123');
const autoMarket123=eval('('+live.slice(live.indexOf('function autoMarket123'),live.indexOf('function date123')).trim()+')');
const details=eval('('+app.slice(app.indexOf('function details('),app.indexOf('function showConditions(')).trim()+')');
for(const n of Object.keys(snap.items))if(!DATA.items.some(([x])=>x===n))DATA.items.push([n,null,null,/거래불가|계정귀속|\(거불\)/.test(n)?'x':'']);
DATA.items.forEach(([n],i)=>ids.set(canon(n),i));
const {applySnapshot,getQuote}=eval(read('snapshot.js').split('(async()=>')[0]+';({applySnapshot,getQuote:()=>priceSnapshot})');
const baseline=DATA.items.map(x=>x[1]);assert(applySnapshot(snap)>0);const priceSnapshot=getQuote();
function calc(i,premium=0){
 return details({name:'test',formation:[['mob',1]],rows:[[i,[[100000,1]],'상재']]},{mode:'cycle',hours:1,premium,perHour:1,packsPerFight:1,exact:true}).rows[0];
}
let checked=0;
for(const [n,[s,bonus,m]] of Object.entries(snap.items)){
 const i=ids.get(canon(n)),row=calc(i);
 if(DATA.items[i][0]!==n && canon(DATA.items[i][0])!==canon(n))throw Error(n);
 const sell=s==null?baseline[i]:Math.floor(s*(bonus?1.3:1));
 assert.equal(row.income,row.unavailable?0:modes.get(canon(n))==="s"||!usage123.has(canon(n))||!m||m*100<(sell||0)*115?(sell||0):m,n);
 checked++;
}
for(const n of ['사신의 조각(風)','사신의 조각(土)','서방칠사의 청동판','도사의 혁대','곡식 주머니']){
 const j=ids.get(canon(n)); assert.equal(calc(j).applied,'s',n);
 edits[j]={mode:'m',m:999999};assert.equal(calc(j).income,999999);delete edits[j];
}
const i=DATA.items.push(['신규 품목',100,110,''])-1;
assert.equal(calc(i).income,100);
assert(!autoMarket123('부정한 가면',216665,950000));
assert(!autoMarket123('힘의기억',10000,11499));assert(autoMarket123('힘의기억',10000,11500));assert.equal(calc(i,15).income,100);
edits[i]={mode:'s'};assert.equal(calc(i).income,100);
edits[i]={mode:'u',u:7};assert.equal(calc(i).income,7);
edits[i]={mode:'m',m:50};assert.equal(calc(i).income,50);
edits[i]={ignore:true};assert.equal(calc(i).income,100);
assert.equal(applySnapshot({...snap,server:{id:1,name:'백호'}}),0);
console.log('Checked',checked,'quotes, premium, overrides, ignore, server');

