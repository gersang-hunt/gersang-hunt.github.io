// Offline release guard. Node 20+; use the actual previous deployment as the comparison base.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),desktop=fs.existsSync(path.join(root,'Hunt/Build.cmd'));
const catalog=(desktop?'Hunt/':'')+'Catalog/',file=catalog+'catalog.json'+(desktop?'.gz':'');
const read=f=>fs.readFileSync(path.join(root,f));
const parse=b=>JSON.parse((desktop?z.gunzipSync(b):b).toString().replace(/^\uFEFF/,''));
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,maxBuffer:128*1024*1024});
function check(previous,current){
 let n=0;
 for(const type of ['items','heroes']){
  const old=previous[type],next=current[type];
  assert(Object.keys(next).length>=(type==='items'?13252:443),type+' incomplete');
  for(const [id,r] of Object.entries(old)){
   const x=next[id],msg=type+' '+id;
   assert(x,msg+' removed');
   assert.equal(x.name,r.name,msg+' renamed, review required');
   for(const k of ['description','effect','image'])if(r[k])assert(x[k]&&String(x[k]).trim(),msg+' lost '+k);
   const left=new Map();
   for(const v of x.recipes||[]){const k=JSON.stringify(v);left.set(k,(left.get(k)||0)+1)}
   for(const v of r.recipes||[]){const k=JSON.stringify(v);assert(left.get(k)>0,msg+' lost recipe '+k);left.set(k,left.get(k)-1);n++}
  }
 }
 return n;
}
function images(db){
 const pages=new Map();
 for(const type of ['items','heroes'])for(const [id,row] of Object.entries(db[type])){
  assert(row.name&&row.name.trim(),type+' unnamed '+id);
  if(!row.image)continue;
  const [name,x,y,size]=row.image;
  assert(/^[ih]\d+\.png$/.test(name)&&[x,y,size].every(Number.isSafeInteger)&&x>=0&&y>=0&&size>0,id+' icon');
  if(!pages.has(name))pages.set(name,[]);
  pages.get(name).push([id,x,y,size]);
 }
 let count=0;
 for(const [name,tiles] of pages){
  const b=read(catalog+'images/'+name);
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);
  assert(w>0&&h>0&&w*h<=16777216&&b.subarray(24,29).toString('hex')==='0806000000',name);
  const parts=[];
  for(let i=8;i<b.length;){const len=b.readUInt32BE(i);assert(i+len+12<=b.length,name);
   if(b.toString('ascii',i+4,i+8)==='IDAT')parts.push(b.subarray(i+8,i+8+len));i+=12+len}
  const stride=4*w+1,p=z.inflateSync(Buffer.concat(parts),{maxOutputLength:stride*h});
  assert.equal(p.length,stride*h);
  // Decode only alpha. PNG filters predict each colour channel independently.
  for(let line=0;line<p.length;line+=stride){
   const mode=p[line];assert(mode<=4);
   for(let i=line+4;i<line+stride;i+=4){
    const a=i===line+4?0:p[i-4],b=line?p[i-stride]:0,c=line&&i>line+4?p[i-stride-4]:0;
    const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c);
    p[i]+=mode===0?0:mode===1?a:mode===2?b:mode===3?(a+b)>>1:da<=db&&da<=dc?a:db<=dc?b:c;
   }
  }
  for(const [id,x,y,size] of tiles){
   assert(x+size<=w&&y+size<=h,id+' outside atlas');
   let visible=false;
   for(let r=y;r<y+size&&!visible;r++)for(let col=x;col<x+size;col++)if(p[r*stride+4*col+4]){visible=true;break}
   assert(visible,id+' transparent tile');count++;
  }
 }
 return count;
}
function main(){
 const db=parse(read(file));
 let ref=process.argv[2]||'HEAD';
 assert(/^(HEAD|[a-f0-9]{7,40})$/.test(ref));
 const old=parse(git('show',ref+':'+file));
 const result={recipes:check(old,db),tiles:images(db),items:Object.keys(db.items).length,heroes:Object.keys(db.heroes).length};
 if(!desktop){
  const prev=JSON.parse(git('show',ref+':prices-latest.json')).items,now=JSON.parse(read('prices-latest.json')).items;
  for(const [name,v] of Object.entries(prev)){
   assert(Object.hasOwn(now,name),'missing price '+name);
   for(const i of [0,2])if(v[i]>0)assert(now[name][i]>0,'price lost '+name);
  }
  result.prices=Object.keys(now).length;
 }
 console.log('Data gate OK',result);
}
if(require.main===module)main();
module.exports={check,images};
