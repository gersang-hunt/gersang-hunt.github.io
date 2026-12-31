const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const text=fs.readFileSync('app.js','utf8');
const now=Date.now(),observed132=new Map(),ctx={observed132,canon:x=>x};
vm.runInNewContext(text.slice(text.indexOf('function confidence132('),text.indexOf('function comparisonCard(')),ctx);
const item={name:'A',applied:'m',price:700000,edit:{}};
const run=row=>ctx.confidence132([Object.assign({},item,row)],now);
assert.equal(run({}),'이전 시세 1종');
for(const [age,label] of [[0,'6시간 내'],[21599999,'6시간 내'],[21600000,'이전 시세'],[-1,'이전 시세']]){
 observed132.set('A',[700000,now-age]);
 assert.equal(run({}),label+' 1종');
}
observed132.set('A',[700000,now]);
assert.equal(run({price:600000}),'이전 시세 1종');
assert.equal(run({unknown:true}),'미확인 1종');
assert.equal(run({price:null}),'미확인 1종');
assert.equal(run({unavailable:true}),'수익 제외 1종');
assert.equal(run({edit:{m:700000}}),'직접 지정 1종');
assert.equal(run({applied:'s'}),'상재 1종');
assert.equal(run({applied:'u'}),'직접 지정 1종');
console.log('12 price evidence cases OK');
