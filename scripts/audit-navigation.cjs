const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{
const p=await browser.newPage(),errors=[],dir=path.resolve(__dirname,'..');
p.on('pageerror',e=>errors.push(e.message.slice(0,120)));
await p.route('**/*',async r=>{let u=new URL(r.request().url()),f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
if(u.hostname!=='board.test'||!f.startsWith(dir+path.sep)||!fs.existsSync(f))return r.abort();return r.fulfill({path:f})});
const assert=require('node:assert/strict');
for(const [name,mob,view,depth] of [['독침','무고귀','codex',0],['청룡의 반지','잠식귀','codex',1],['독침','무고귀','drops',0]]){
await p.goto('http://board.test/?item='+encodeURIComponent(name)+'#'+view);
const click=()=>p.locator('.drop-card-btn').filter({hasText:mob}).first().click({timeout:5000});
await click();
if(depth){
 await p.locator('#usageBack').click();
 await click();
}
await p.locator('#usageContent .monster-ground-btn').first().click({timeout:5000});
await p.waitForTimeout(800);
const read=()=>p.evaluate(()=>[location.hash,document.body.dataset.view,activeGround('drops'),gsOverlay.depth('usage'),document.querySelector('dialog[open]')?.id,location.search]);
await p.locator('#drops').getByText(name,{exact:true}).first().waitFor({state:'visible',timeout:3000});const x=await read();console.log(x,errors);assert.equal(x[0],'#drops');assert.equal(x[1],'drops');assert(x[2].includes(mob));assert(!x[3]&&!x[4]&&!x[5]);
if(view==='codex'){
 await p.goBack();await p.waitForTimeout(200);assert.equal((await read())[1],view);
 await p.goForward();await p.waitForTimeout(200);assert.equal((await read())[1],'drops');
}
await p.reload();await p.waitForTimeout(700);assert.equal((await read())[4],undefined);
}
assert.deepEqual(errors,[]);}finally{await browser.close()}})()


