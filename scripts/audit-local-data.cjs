// Offline consistency checks. No external links are followed.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const ctx={window:{},URL,URLSearchParams,Request,Response,console,fetch:async()=>{throw Error('offline')}};
vm.runInNewContext(read('client-tables.js'),ctx);
vm.runInNewContext(read('api-core.js').replace('window.__gersangApi = worker;', 'Object.assign(window,{craftRecipeFor,craftRecipes,usageKey,monsterDrops,dropMonstersFor,rateDropMonsters,itemReferenceLinks,dropIndex});'),ctx);
const {clientTables:{frames,unique,recipes,promotions},craftRecipes,craftRecipeFor,usageKey,monsterDrops,dropMonstersFor,rateDropMonsters,itemReferenceLinks}=ctx.window;
const craft=JSON.parse(read('crafting-data.json')),catalog=JSON.parse(read('Catalog/catalog.json'));
const key=s=>s.normalize('NFKC').replace(/[\s_]/g,'');
const mats=rows=>JSON.stringify(Array.from(rows,([name,q])=>[key(name),q]).sort());
let fees=0,legacy=0,local=0,direct=0,matched=0;
for(const [n,r] of Object.entries(recipes)){
 assert.equal(key(catalog.items[r.id].name),key(n),n);
 assert.equal(mats(r.mats),mats(craft.items[n].mats),n);
 if(r.fee!=null){assert.equal(r.fee,craft.items[n].fee,n);fees++}
 if(craft.items[n].src?.includes('gerniverse'))legacy++;
 const recipe=craftRecipeFor(n);
 assert(recipe.clientChecked,n);
 assert.equal(mats(r.mats),mats(recipe.materials.map(m=>[m.name,m.qty])),n);
}
for(const [n,row] of Object.entries(craft.items)){
 assert(craftRecipes[n],n);
 assert.equal(mats(row.mats),mats(craftRecipes[n].materials.map(m=>[m.name,m.qty])),n);
}
for(const [n,names] of Object.entries(promotions)){
 const row=craft.categories.find(c=>c.id==='mercenary').entries.find(x=>x.name===n);
 assert(names.every(t=>row.mats.some(([name,q])=>name===t&&q===1)),n);
}
for(const id of new Set(Object.values(frames))){
 const f=readPNG(id);
 assert(f.readUInt32BE(16)>0&&f.readUInt32BE(20)>0);
}
function readPNG(id){const f=fs.readFileSync('assets/portraits/'+id+'.png');assert.equal(f.toString('ascii',1,4),'PNG');return f}
for(const [n,base,img] of monsterDrops.m){
 if(frames[key(n)]!=null||unique[key(n)]!=null){local++;if(img&&!base)direct++}
}
for(const n of Object.keys(monsterDrops.i)){
 const names=new Set(rateDropMonsters(usageKey(n)).map(x=>key(x.name)));
 for(const row of dropMonstersFor(usageKey(n))){
  if(names.has(key(row.name)))matched++;
  for(const url of [row.image,row.image2])assert(!url||!url.includes('gerniverse'));
 }
}
assert(itemReferenceLinks('식혜').some(([label,url])=>label==='거니버스'&&new URL(url).hostname==='gerniverse.app'));
console.log({local,direct,matched,recipes:Object.keys(recipes).length,legacy,fees,promotions:Object.keys(promotions).length});
