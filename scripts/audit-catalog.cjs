// Install Playwright and Chrome, then run node scripts/audit-catalog.cjs [checkpoint.ndjson].
// Uses local static files and isolated contexts. Set IDS=887,4540 to check selected codes.
// Create a file called pause13 in the working directory to stop after the current item.
// Remove the pause marker and run the same command to resume. Use a new checkpoint after edits.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http'),dir=path.resolve(__dirname,'..');
const items=JSON.parse(fs.readFileSync(dir+'/Catalog/catalog.json')).items;
const server=http.createServer((req,res)=>{
 let file=path.resolve(dir,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));

 if(!file.startsWith(dir+path.sep)||path.relative(dir,file).split(path.sep).some(s=>s.startsWith('.'))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',({'html':'text/html; charset=utf-8','js':'application/javascript','json':'application/json','css':'text/css','png':'image/png'})[file.split('.').pop()]||'application/octet-stream');res.setHeader('Cache-Control','max-age=600');fs.createReadStream(file).pipe(res)
});
const file=process.argv[2]||path.join(require('os').tmpdir(),'board-'+require('crypto').createHash('sha256').update(['api-core.js','Catalog/catalog.json','item-usage.js','prices-latest.json','search.js','app.js','index.html'].map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('')).digest('hex').slice(0,16)+'.ndjson'),done=new Map();
if(fs.existsSync(file))for(let line of fs.readFileSync(file,'utf8').split('\n'))if(line)try{const r=JSON.parse(line);done.set(r.id,r)}catch{}
console.log('Checkpoint',file,done.size);
const shard=process.env.SHARD==null?null:Number(process.env.SHARD);
if(shard!==null&&(!Number.isInteger(shard)||shard<0||shard>=8))throw Error('Invalid shard');
const expected=Object.keys(items).filter((_,index)=>shard===null||index%8===shard);
const jobs=expected.filter(i=>!done.has(i)&&(!process.env.IDS||process.env.IDS.split(',').includes(i))).slice(0,Number(process.env.MAX||20000));
const inspect=async id=>{
 const q=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s)),db=GersangCatalog.current.db.items,r=db[id],name=r.name;
 const norm=s=>s.normalize('NFKC').replace(/[\s_]/g,''),clean=s=>norm(s).replace(/-?(\(거래불가\)|거래불가)$/,'');
 const dialog=q('#usageDialog'),content=q('#usageContent'),out={id,name,issues:[],links:[]};
 const wait=async(fn,desc)=>{let t=performance.now();while(!fn()){if(performance.now()-t>16000)throw Error(desc);await new Promise(f=>setTimeout(f,8))}};
 const read=async action=>{
 const old=content.firstChild;action();
 await wait(()=>dialog.open&&old!==content.firstChild&&!content.textContent.includes('사용처를 불러오는 중'),'open');
 if(!content.querySelector('section,.usage-categories'))throw Error('content '+content.textContent.slice(0,45));
 };
 const open=async()=>{
 if(document.body.dataset.view!=='codex')q('nav a[href="#codex"]').click();
 q('#usageQuery').value=name;await read(()=>q('#usageSearchForm button[type=submit]').click());
 const sel=q('#usageContent select[aria-label="같은 이름의 항목 선택"]');
 if(sel){const opt=[...sel.options].find(o=>o.text.startsWith('아이템 '+id+' ·'));if(!opt)throw Error('id');await read(()=>{sel.value=opt.value;sel.dispatchEvent(new Event('change',{bubbles:true}))});out.selected=true}
 };
 const close=async()=>{q('#usageClose').click();await wait(()=>!dialog.open&&!history.state?.gsOverlay&&!gsOverlay.depth('usage'),'close')};
 try{
 await open();
 if(q('#usageTitle').textContent!==(['10886','10889'].includes(id)?name+' ['+id+']':name)||!q('#usageGround').textContent.includes('품목'))out.issues.push('title');
 if(r.description&&!norm(content.textContent).includes(norm(r.description)))out.issues.push('desc');
 if(r.effect&&!norm(content.textContent).includes(norm(r.effect)))out.issues.push('effect');
 if(r.image){
 const [file,x,y,s]=r.image,icon=q('#usageIcon'),pos=icon.style.backgroundPosition.split(' ').map(parseFloat);
 if(icon.hidden||!icon.style.backgroundImage.includes('/'+file)||Math.abs(pos[0]-x/s/15*100)>.01||Math.abs(pos[1]-y/s/15*100)>.01)out.issues.push('icon')
 }
 out.pending=q('#usageContent details.usage-note summary')?.textContent;
 out.prices=q('#usagePrices').textContent.slice(0,65);
 out.cards=all('#usageContent .drop-card-btn').map(b=>b.querySelector('strong').textContent);
 out.uses=all('#usageContent .usage-next').length;
 if(!out.cards.length)await close();
 for(let i=0;i<out.cards.length;i++){
 if(i)await open();
 const btn=all('#usageContent .drop-card-btn')[i],label=out.cards[i],alt=[...btn.querySelectorAll('small')].find(n=>/^(관련 품목|조회 기준) · /.test(n.textContent))?.textContent.split(' · ').slice(1).join(' · ');
 let link={label,alt};out.links.push(link);
 await read(()=>btn.click());
 link.target=q('#usageTitle').textContent;
 const ds=all('#usageContent .usage-next').map(x=>x.textContent);
 link.hit=ds.find(x=>[name,name+" ["+id+"]",alt].filter(Boolean).some(n=>clean(n)===clean(x)));
 if(!link.hit)link.drops=ds;
 const jump=all('#usageContent .monster-ground-btn').find(x=>x.textContent.includes('예상수익'));
 if(!jump){link.note=content.textContent.includes('확인하지 못해')||content.textContent.includes('계산할 수 없습니다');await close();continue}
 q('#dropFinder').value='';
 jump.click();await wait(()=>location.hash==='#drops'&&document.body.dataset.view==='drops'&&q('#dropFinder').value&&q('#drops').open,'jump '+label);
 link.ground=activeGround('drops');
 const rows=all('#items .item-open').map(x=>x.textContent.trim());
 link.row=rows.find(n=>[name,alt,link.hit].filter(Boolean).some(m=>clean(n)===clean(m)));
 if(!link.row)link.rows=rows;
 link.match=ds.find(x=>norm(x)===norm(alt||name));
 link.visible=!!q('#items .item-open')?.getClientRects().length;
 }
 }catch(e){out.error=e.message}
 return out;
};

server.listen(0,'127.0.0.1',async()=>{
const host='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-back-forward-cache','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
let count=0;
const retried=new Set();
try{
await Promise.all(Array.from({length:4},async()=>{
 while(jobs.length&&!fs.existsSync('pause13')){
 const p=await browser.newPage();const cdp=await p.context().newCDPSession(p);
 await cdp.send('Network.enable');await cdp.send('Network.setBlockedURLs',{urls:['https://*']});
 let used=100,budget=85;
 while(jobs.length&&budget-->0&&!fs.existsSync('pause13')){
 if(used>=40){
 await p.goto(host+'/index.html#codex',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.priceSnapshot?.total&&window.GersangCatalog?.current?.db);
 used=0;
 }
 const id=jobs.shift();if(!id)break;
 let r;
 try{r=await p.evaluate(inspect,id)}
 catch(e){
  // The browser may evict a history entry while closing a deep sequence.
  // Retry on a fresh document, never count an interrupted click as a pass.
  if(!e.message.includes('Execution context was destroyed')||retried.has(id))throw e;
  retried.add(id);jobs.unshift(id);break;
 }
 fs.appendFileSync(file,JSON.stringify(r)+'\n');done.set(id,r);
 used+=r.error?100:1+r.links.length*3;
 if(++count%500===0)console.log(count,jobs.length);
 }
 await p.context().close()}
}));const failed=[...done.values()].filter(r=>r.error||r.issues.length||r.links.some(l=>!l.hit||(l.ground?(!l.row||!l.visible):!l.note)));
console.log('Checked',done.size,'of',expected.length,'Failures',failed.length,failed.slice(0,20).map(x=>x.id));
if(failed.length||(!process.env.IDS&&(done.size!==expected.length||expected.some(id=>!done.has(id)))))process.exitCode=1;
}finally{await browser.close();server.close()}
})
