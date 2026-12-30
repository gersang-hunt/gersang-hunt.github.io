function connect(){document.documentElement.dataset.jujakUnified=chrome.runtime.id;}
if(document.documentElement)connect();else document.addEventListener('DOMContentLoaded',connect,{once:true});

chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&changes.jujak116)document.dispatchEvent(new Event('hunt-price-cache'));
});
