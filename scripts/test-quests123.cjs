const fs=require('fs'),vm=require('vm'),path=require('path');
process.chdir(path.resolve(__dirname,'..'));
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const db=JSON.parse(read('Catalog/catalog.json')),canon=n=>n.normalize('NFKC').replace(/[\s_]/g,''),ctx={window:{GersangCatalog:{current:{db}}},canon,URL,URLSearchParams,Request,Response,console,fetch(){throw Error('offline')}};
vm.runInNewContext(read('api-core.js').replace('window.__gersangApi = worker;', 'Object.assign(window,{collectUses,canonicalItem,usageKey,storedUses,usageCatalog});'),ctx);
vm.runInNewContext(read('item-bases.js'),ctx);
const s=read('item-usage.js');
vm.runInNewContext(s.slice(s.indexOf(' const entryIds='),s.indexOf(' function catalogNodeFor'))+'\nthis.lib={supplement,prepareUses};',ctx);
const {collectUses,canonicalItem,usageKey}=ctx.window,{prepareUses,supplement}=ctx.lib;

const {storedUses,usageCatalog}=ctx.window;
const records=new Map(), fail=[],missing=new Set();
for(const [key,rs] of storedUses)for(const r of rs)if(r.kind==='quest')records.set(JSON.stringify([key,r.name,r.qty]),key);
for(const [key,rs] of Object.entries(usageCatalog.materials))for(const [kind,name,qty,,foreign] of rs)if(kind==='quest'&&!foreign)records.set(JSON.stringify([key,name,qty]),key);
const ids=new Map(Object.values(db.items).map(r=>[usageKey(r.name),r]));
for(const [sig,k] of records){
 const [,name,qty]=JSON.parse(sig),r=ids.get(k);
 if(!r)missing.add(k);
 const rows=collectUses(r?usageKey(canonicalItem(r.name)||r.name):k,null,r?.name||k).rows;
 if(!prepareUses({rows},supplement(r)).rows.some(x=>x.kind==='quest'&&usageKey(x.name)===usageKey(name.replace(/^자경대원_현 · /,''))&&(qty==null||x.qty===qty)))fail.push(sig);
}
console.log('Quest tuples, source-only names, failures:',records.size,missing.size,fail.length,fail.slice(0,4));
if(!read('usage-rules.js').includes('바유의부서진투구')||fail.length)process.exitCode=1;

for(const [key,task] of [['바유의부서진투구','위험한임무2'],['야차의부서진창','미궁속으로'],['루드라의끊어진활','미궁속으로'],['건달바의부서진시타르','원망의성']]){
 const rows=collectUses(key,null,ids.get(key).name).rows;
 if(!rows.some(x=>x.kind==='quest'&&x.name===task&&x.qty===1)||!read('usage-rules.js').includes(key))throw Error(key);
 if(key==='바유의부서진투구'&&rows.some(x=>x.kind==='craft'&&x.qty===20))throw Error('unrelated helmet');
}
