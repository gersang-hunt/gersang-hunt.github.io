// Run with node scripts/audit-menu.cjs. MOBILE=1 checks the drawer. LIVE=1 checks Pages in a fresh context.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});try{
const p=await browser.newPage({viewport:process.env.MOBILE?{width:375,height:844}:{width:1440,height:960}}),errors=[],dir=path.resolve(__dirname,'..');
p.on('pageerror',e=>errors.push(e.message.slice(0,120)));
const live=process.env.LIVE==='1';
await p.route('**/*',async r=>{let u=new URL(r.request().url()),f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
if(live)return u.hostname==='gersang-hunt.github.io'?r.continue():r.abort();
if(u.hostname!=='board.test'||!f.startsWith(dir+path.sep)||!fs.existsSync(f))return r.abort();return r.fulfill({path:f})});
const log=(...a)=>{console.log(...a)},assert=require('assert/strict');
p.on('dialog',d=>d.accept());
await p.goto(live?'https://gersang-hunt.github.io/':'https://board.test/',{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.priceSnapshot?.total&&window.GersangCatalog?.findItem('식혜'));
p.setDefaultTimeout(live?12000:5000);
const l=s=>p.locator(s).first(),click=async s=>{await l(s).click();await p.waitForTimeout(90)},fill=(s,v)=>l(s).fill(v),ev=f=>p.evaluate(f);
const pages=['hunt','drops','item-ranking','ranks','sim','verify','codex','craft','settings'];
const go=async v=>{if(process.env.MOBILE)await click('#menuToggle');await click('nav a[href="#'+v+'"]');await p.waitForFunction(v=>document.body.dataset.view===v,v)};
const inventory=()=>ev(()=>[...new Set([...document.querySelectorAll('button,input,select,summary,a')].filter(x=>x.getClientRects().length).map(x=>x.id||x.getAttribute('href')?.slice(0,25)||x.className||x.outerHTML.split('>')[0].slice(0,45)))]);
const open=async id=>{if(await l('#'+id+'>summary').isVisible()&&!await l('#'+id).evaluate(x=>x.open))await click('#'+id+'>summary')};
const check=async(name,fn)=>{if(process.env.ONLY&&!new RegExp(process.env.ONLY).test(name))return;
try{await fn();assert.deepEqual(errors.splice(0),[]);log('PASS',name)}catch(e){process.exitCode=1;log('FAIL',name,e.message.split('\n').slice(0,3).join(' '),p.url());await p.reload();await p.waitForTimeout(450)}};
const many=async s=>{for(let i=0;i<await p.locator(s).count();i++){await p.locator(s).nth(i).click();await p.waitForTimeout(90)}};
const options=async(...ids)=>{for(let id of ids){let el=l('#'+id);for(let i=0;i<Math.min(6,await el.locator('option').count());i++)await el.selectOption({index:i})}};
const dest=async()=>{await p.waitForFunction(()=>document.body.dataset.view==='drops'&&location.hash==='#drops');await p.waitForTimeout(400);assert.equal(await ev(()=>document.body.dataset.view),'drops')};
log(new Date().toISOString(),process.env.MOBILE?'mobile':'desktop');
for(let v of pages)await check('nav-'+v,async()=>{await go(v);assert.equal(await ev(()=>location.hash),'#'+v);if(await ev(()=>document.documentElement.scrollWidth>innerWidth+2))log('overflow',v)});
await check('guide',async()=>{if(process.env.MOBILE){await click('#menuToggle');await click('#navClose');await click('#menuToggle');await click('#navGuide')}else await click('#guideStart');await click('#guideNext');await click('#guideBack');await click('#guideClose');if(process.env.MOBILE)await click('#menuToggle');await click(process.env.MOBILE?'#navGuide':'#guideStart');for(let i=0;i<25&&await l('#walkthrough').evaluate(d=>d.open);i++)await click('#guideNext');assert(!await l('#walkthrough').evaluate(d=>d.open))});
await check('hunt',async()=>{await go('hunt');await open('setup');await options('paceMode');await click('#resetConditions');await options('packs','bonus','round');assert(await l('#premium').isDisabled());assert.equal(await l('#premium').inputValue(),'15');await click('[data-hours="3"]');assert.equal(await l('#hours').inputValue(),'3');await click('[data-hours="1"]');await click('#resetConditions');await open('compare');await click('#compareOn');await options('first','second');await click('#resetView');await open('compare');await click('#compare [data-place]');await dest()});
for(let [v,id] of [['hunt','finder'],['sim','simFinder'],['drops','dropFinder']])await check('search-'+v,async()=>{await go(v);if(v==='hunt')await open('lookup');await fill('#'+id,'무고귀');await click('button:visible:has-text("무고귀")');if(v!=='sim')await dest();await p.waitForFunction(v=>activeGround(v).includes('무고귀'),v==='sim'?'sim':'drops')});
await check('drops',async()=>{await go('drops');await open('drops');await open('formation');await click('#weaponPrices');await many('[data-drop-sort]');await click('#resetDropOrder');const name=await l('.item-open').textContent();await fill('#itemSearch',name.trim());await click('.item-open');await click('#usageClose');await fill('#itemSearch','');await click('[data-sale="s"]');await click('[data-sale="m"]');await click('#resetView')});
await check('item-ranking',async()=>{await go('item-ranking');await open('item-ranking');await click('#goalExample');await p.waitForSelector('#goalRows button');await options('goalOrder','goalElement','goalSale');await click('#goalKeep');await click('#goalDry');await click('[data-remove]');await fill('#goalItem','독침');await click('#item-ranking form button');await click('#resetView');await open('item-ranking');await click('#goalExample');await click('#goalRows button.link');await dest()});
await check('ranks',async()=>{await go('ranks');await open('ranks');await options('scope','sort','element');await fill('#search','무고귀');await click('#resetView');await open('ranks');await click('.rankCard');await dest()});
await check('sim',async()=>{await go('sim');await open('sim');await click('#simPicked');await click('#simOptions button');for(let i of ['Fight','Session','Batch','Until','Times']){await click('#sim'+i);await p.waitForTimeout(200)}await click('#resetView')});
await check('verify',async()=>{await go('verify');await open('verify');await fill('#trialMinutes','30');await fill('#trialFights','45');await options('trialMode');if(await l('#trialCash').isVisible())await fill('#trialCash','100000');await click('#trialSave');assert.match(await l('#trialStatus').textContent(),/저장했습니다/);await click('#resetView')});
await check('codex',async()=>{await go('codex');await fill('#usageQuery','청룡의 반지');await click('#usageSearchForm button[type=submit]');await click('.drop-card-btn:has-text("잠식귀")');await click('#usageBack');await click('.drop-card-btn:has-text("잠식귀")');await click('.monster-ground-btn');await dest();await go('codex');await click('#resetView');assert.equal(await l('#usageQuery').inputValue(),'')});
await check('craft',async()=>{await go('craft');await p.waitForSelector('#craft [role=tab]');await many('#craft [role=tab]');await click('#craft [role=tab]');await fill('#craftSearch','가네샤');await click('#craft button[aria-current]');await click('.craft-mat-name');await click('#craftInfoClose');await click('[aria-label$="수량 늘리기"]');await click('.craft-reset');await click('[aria-label$="수량 줄이기"]');await click('.craft-toggle');await click('.craft-pill');await click('.craft-ghost');await click('#usageClose')});
await check('settings',async()=>{await go('settings');await open('settings');await open('releases');await click('#copy');await click('#reset');if(!process.env.MOBILE)await click('.release-link')});
await check('extended',async()=>{
await go('hunt');await open('lookup');
await click('.priceConnect summary');const [dl]=await Promise.all([p.waitForEvent('download'),click('a[href="jujak-prices.zip"]')]);assert.equal(dl.suggestedFilename(),'jujak-prices.zip');if(live)assert.equal(await dl.failure(),null);
await go('drops');await open('drops');await click('[data-sale="s"]');await go('settings');await open('settings');await click('#copy');assert(await l('#copyText').isVisible());await click('#reset');
await go('craft');await click('#craft [role=tab]:text-is("아이템")');await click('button.craft-price-value');await fill('.craft-price-input','-10000');await p.keyboard.press('Enter');assert(await l('.craft-price-input').isVisible());await fill('.craft-price-input','12345');await p.keyboard.press('Enter');await click('button:has-text("하위재료 모아보기")');await click('button:has-text("하위재료 접기")');
await go('verify');await open('verify');await fill('#trialMinutes','10');await fill('#trialFights','15');await options('trialMode');if(await l('#trialCash').isVisible())await fill('#trialCash','10000');await click('#trialSave');await p.reload();await open('verify');await click('#trialHistory summary');
});
await check('ledger',async()=>{
await go('item-ranking');await open('item-ranking');await fill('#goalItem','상급정수');await click('#item-ranking form button');await click('button[data-more]');await click('[data-ledger]:has(select[data-sale])>summary');await l('details[open] select[data-sale]').selectOption({index:2});await click('#resetSales');await click('#resetView');
});
for(const v of ['item-ranking','ranks'])await check('solo-'+v,async()=>{
 await go(v);await open(v);await click('#resetView');await open(v);
 if(v==='item-ranking'){await fill('#goalItem','엽전 꾸러미(100만냥)(거래불가)');await click('#item-ranking form button');await click('[data-goal-group^="m:"]')}
 else{await fill('#search','가짜 운영자');await click('[data-group-id^="m:"]')}
 await dest();assert.equal(await ev(()=>activeGround('drops')),'가짜 운영자')
});
await check('exe-codex-drops-hunt',async()=>{
 await p.goto((live?'https://gersang-hunt.github.io/':'https://board.test/')+'?item='+encodeURIComponent('백상회의 피 묻은 서신')+'#codex');
 await p.locator('.drop-card-btn').filter({hasText:'백상회_밀정'}).first().click();
 await click('#usageContent .monster-ground-btn');
 await p.waitForFunction(()=>document.querySelector('#dropsCurrent').textContent.includes('백상회_밀정'));
 assert(await l('#dropTotal').isVisible());
 assert.equal(await p.locator('#drops .price-health,#lookup .price-health').count(),0);
 const amount=await l('#dropTotal').innerText();
 assert.match(amount,/^[0-9,]+냥$/);
 await go('hunt');
 assert(await l('#firstCard .amount').isVisible());
 assert.match(await l('#first').inputValue(),/백상회_밀정/);
 assert.equal(await l('#firstCard .amount').innerText(),amount);
 await open('setup');await click('[data-hours="3"]');
 const next=await l('#firstCard .amount').innerText();
 assert.notEqual(next,amount);
 await go('drops');await open('drops');
 assert.equal(await l('#dropTotal').innerText(),next);
 assert.match(await l('#dropRate').innerText(),/시간당/);
 assert(await ev(()=>document.documentElement.scrollWidth<=innerWidth));
});
log('DONE')}finally{await browser.close()}})()
