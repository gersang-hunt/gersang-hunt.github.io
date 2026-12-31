// Offline catalog integrity test. Read only the local checkout, never follow source URLs.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const db=JSON.parse(read('Catalog/catalog.json')),ctx={window:{GersangCatalog:{current:{db}}},canon:n=>n.normalize('NFKC').replace(/[\s_]/g,'')};
vm.runInNewContext(read('item-bases.js'),ctx);
const s=read('item-usage.js');
vm.runInNewContext(s.slice(s.indexOf(' const entryIds='),s.indexOf(' function catalogNodeFor'))+'\nthis.lib={supplement,prepareUses};',ctx);
const {supplement,prepareUses}=ctx.lib,{rows,sockets,art}=ctx.window.itemBases;
let icons=0,refs=0,missing=[],materials=0;
const reverse=new Map(),cache=new Map();
for(const [id,item] of Object.entries(db.items)){
 const r=supplement(item);
 if(r.image){
  const [name,x,y,size]=r.image;
  assert(/^i\d+\.png$/.test(name)&&size===60&&x>=0&&y>=0&&x%size===0&&y%size===0);
  if(!cache.has(name))cache.set(name,fs.readFileSync('Catalog/images/'+name));const png=cache.get(name);
  assert(x+size<=png.readUInt32BE(16)&&y+size<=png.readUInt32BE(20));
  icons++;
 }else if(r.ownIcon){
  assert.equal(Buffer.from(r.ownIcon.split(',')[1],'base64').subarray(1,4).toString(),'PNG');icons++;
 }else missing.push(id);
 if(rows[id]){
  assert.equal(r.localId,id);
  assert(r.description);assert.equal(r.baseName,db.items[r.baseId].name);
  if(!art[id])refs++;
 }
 const uses=prepareUses({rows:[]},r).rows;
 for(const [,target,qty] of item.recipes||[]){
  assert(uses.some(x=>x.targetId===target&&x.qty===qty),id+' → '+target);materials++;
 }
 reverse.set(id,new Set(uses.map(x=>x.targetId)));
}
for(const [target,[source,needed,name]] of Object.entries(sockets)){
 assert.equal(db.items[needed].name,name);
 for(const id of [source,needed])assert(reverse.get(id).has(target),id+' → '+target);
}
for(const kind of ['use','craft_material','reward','drop']){
 const result=prepareUses({rows:[{kind,name:'테스트',qty:3}]},null);
 assert.equal(result.rows[0].kind,'other');assert.equal(result.rows[0].qty,3);
}
console.log({items:Object.keys(db.items).length,icons,refs,materials,sockets:Object.keys(sockets).length,missing});

assert(missing.every(id=>['13335','13336','13337','13348','13599','13620'].includes(id)), 'New missing icon '+missing.join(','));
