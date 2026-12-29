'use strict';
(async()=>{
 const note=document.querySelector('#note'),bar=document.querySelector('progress');
 const m=/^#(\d{4,5})-([a-f0-9]{32})(-117)?$/.exec(location.hash);
 if(!m||+m[1]<1024||+m[1]>65535)throw Error('수첩에서 시세를 확인할 때 열어 주세요.');
 const url='http://127.0.0.1:'+m[1]+'/'+m[2]+'/';
 history.replaceState(null,'',location.pathname);
 const hello=await chrome.runtime.sendMessage({type:'hello'});
 if(hello?.version!==117)throw Error('통합 확장을 새로고침해 주세요.');
 let status=m[3]?'ready117':'ready116';
 for(let i=0;i<2147483647;i++){
  const reply=await fetch(url+i+'/'+status,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(!reply.ok)throw Error('수첩과 연결이 끊겼어요.');
  const job=await reply.json();
  if(job.wait){
   note.textContent='첫 획득 대기 중 · 이 탭을 열어 두세요.';status='poll';continue;
  }
  if(job.seed){
   const synced=await chrome.runtime.sendMessage({type:'hello',seed:job.seed,until:job.until});
   if(synced?.version!==117)throw Error('캐시 연결을 확인해 주세요.');
   if(job.pair120){
    await chrome.storage.local.set({pair120:m[2]});
    await chrome.alarms.create('hunt-local-120',{periodInMinutes:0.5});
    status='paired120';
   }else status='synced';
   continue;
  }
  if(job.done){bar.value=bar.max;note.textContent=job.done;setTimeout(()=>window.close(),1800);return;}
  if(!job.name||job.name.length>150||(!job.live&&i>=200))throw Error('품목 정보를 확인해 주세요.');
  bar.max=job.total;bar.value=job.live?job.total-1:i;
  note.textContent=(job.live?'시세 조회 중':(i+1)+' / '+job.total)+'　'+job.name;
  const q=await chrome.runtime.sendMessage({type:'item-price',name:job.name});
  status=q?.until?'blocked~'+q.until:q?.error?'error':(q.amount===null?'empty':String(q.amount))+'~'+Date.parse(q.at);

 }
})().catch(e=>{document.querySelector('#note').textContent='조회 중단 · 기존 기록 유지 ('+e.message+')';});