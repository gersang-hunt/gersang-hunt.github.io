// Offline only. Stub both network endpoints before exercising either caller.
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
let now=Date.now(),storage={},counter=0,last=0,deny=false;
class Clock extends Date{static now(){return now}}
function boot(){
 const c={Date:Clock,chrome:{alarms:{onAlarm:{addListener(){}}},storage:{local:{get:async()=>structuredClone(storage),set:async s=>storage=structuredClone(s)}},runtime:{onStartup:{addListener(){}},onInstalled:{addListener(){}},onMessage:{addListener(){}},onMessageExternal:{addListener(){}}}},setTimeout:r=>{now+=3000;r()}};
 vm.runInNewContext(fs.readFileSync('browser-price/prices.js','utf8'),c);
 function hit(){assert(now-last>=3000);counter++;last=now;if(deny)throw Error('HTTP 403')}
 c.itemPrice=async m=>{hit();return {amount:m.name==='empty'?null:99,at:new Date(now).toISOString()}};
 c.groupPrice=async m=>{hit();return {items:[{name:'A',market:88},{name:'B',market:100}],at:new Date(now).toISOString()}};
 return (name,internal=false)=>new Promise(reply=>c.dispatch(typeof name==='string'?{name,type:'item-price'}:name,internal,reply));
}
(async()=>{
 let run=boot();
 await run({type:'hello',seed:[{name:'old',t:now-10*60000,amount:10}]},true);
 assert.equal((await run('old')).amount,10);
 await Promise.all(Array.from({length:100},(_,i)=>run('A',i%2)));
 assert.equal(counter,1);
 const group={type:'price',name:'group',id:1,names:['A','B','unlisted']};
 await run(group);await run(group);
 assert.equal((await run('A',true)).amount,99);assert.equal((await run('B',true)).amount,100);assert.equal(counter,2);
 await run('empty');await run('empty',true);assert.equal(counter,3);
 now+=3600000;run=boot();await run('A');assert.equal(counter,3);now+=5*3600000;await run('A');assert.equal(counter,4);
 deny=true;let q=await run('blocked',true);assert.equal(q.until-now,21600000);
 run=boot();now=q.until-1;assert((await run('new')).until);assert.equal(counter,5);
 now++;deny=false;await run('new');assert.equal(counter,6);
 console.log('PASS 100 duplicate requests -> 1 fetch, pacing, mixed caches, seed, expiry and shared 403 restart');
})().catch(e=>{console.error(e);process.exitCode=1});
