(function(scope){
"use strict";
const BLANK_GIF="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const CACHE_TAG="75921";
const KEEP_PREFIX=/^(각성|각성된|무신의|선조의|개량된|어린|상급|중급|하급|최상급|전설|신수|신수부|고대|강화된|세공된|진|眞|무신)$/;
const HERO_ALIASES={
 "신수아이라바타":"T79",
 "티아메트":"F31",
 "수색병":"F32",
 "황소인간":"F33",
 "대장군김유신":"T33",
 "쇼군미나모토":"T34",
 "종주혼간지":"T32",
 "야수왕맹호":"T36"
};

function defaultCanon(s){
 return String(s||"").normalize("NFKC").replace(/[\s_]/g,"");
}

function open(db,base){
 if(!db?.meta||db.meta.schema!==1)throw Error("Unknown schema");
 const baseUrl=base instanceof URL?base:new URL(base||"./Catalog/",typeof document!=="undefined"?document.baseURI:"http://localhost/");
 const lookup=(group,id)=>Object.prototype.hasOwnProperty.call(db[group],String(id))?db[group][String(id)]:null;
 const item=id=>lookup("items",id);
 const hero=code=>lookup("heroes",code);
 const revTag=db.meta.revision?("v="+CACHE_TAG+"&r="+db.meta.revision):("v="+CACHE_TAG);

 function url(row){
  const [file]=row.image;
  if(!/^[ih]\d+\.png$/.test(file))throw Error("Bad atlas");
  return new URL("images/"+file+"?"+revTag,baseUrl).href;
 }

 function icon(row,size=52){
  if(!row?.image)return null;
  const [,x,y,s]=row.image,el=document.createElement("span");
  el.role="img";
  el.setAttribute("aria-label",row.name||"");
  Object.assign(el.style,{
   display:"inline-block",
   width:size+"px",
   height:size+"px",
   backgroundImage:'url("'+url(row)+'")',
   backgroundSize:(16*size)+"px "+(16*size)+"px",
   backgroundPosition:(-x*size/s)+"px "+(-y*size/s)+"px",
   backgroundRepeat:"no-repeat",
   verticalAlign:"middle"
  });
  return el;
 }

 function index(canonFn){
  const fn=typeof canonFn==="function"?canonFn:defaultCanon;
  const byName=new Map();
  for(const [id,r] of Object.entries(db.items)){
   const k=fn(r.name);
   if(!byName.has(k)){
    byName.set(k,r);
   }else{
    const prev=byName.get(k);
    // Keep unique sprite if one entry lacks an image or shares the identical atlas coordinate; null on true visual collision
    if(prev===null)continue;
    if(!prev.image&&r.image)byName.set(k,r);
    else if(prev.image&&!r.image)continue;
    else if(prev.image&&r.image&&prev.image.join(",")===r.image.join(","))continue;
    else byName.set(k,null);
   }
  }
  return byName;
 }

 // Fast cached lookup tables for zero-lag CSS percentage sprite rendering
 let itemExactMap=null,itemCanonMap=null,heroCodeUpper=null,heroCanonMap=null;
 function ensureMaps(){
  if(itemCanonMap)return;
  const fn=typeof scope.canon==="function"?scope.canon:defaultCanon;
  itemExactMap=new Map();
  for(const r of Object.values(db.items)){
   if(!itemExactMap.has(r.name))itemExactMap.set(r.name,r);
   else{
    const prev=itemExactMap.get(r.name);
    if(prev&&(!prev.image&&r.image))itemExactMap.set(r.name,r);
    else if(prev&&prev.image&&r.image&&prev.image.join(",")!==r.image.join(","))itemExactMap.set(r.name,null);
   }
  }
  itemCanonMap=index(fn);
  heroCodeUpper=new Map();
  heroCanonMap=new Map();
  for(const [code,r] of Object.entries(db.heroes)){
   heroCodeUpper.set(code.toUpperCase(),r);
   const k=fn(r.name);
   if(!heroCanonMap.has(k))heroCanonMap.set(k,r);
   else{
    const prev=heroCanonMap.get(k);
    if(prev&&!prev.image&&r.image)heroCanonMap.set(k,r);
   }
  }
 }

 function findItem(name,catalogId){
  if(catalogId!=null&&catalogId!==""){
   const byId=item(catalogId);
   if(byId)return byId;
  }
  const raw=String(name||"").trim();
  if(!raw)return null;
  ensureMaps();
  const fn=typeof scope.canon==="function"?scope.canon:defaultCanon;
  const exactHit=itemExactMap.get(raw);
  if(exactHit)return exactHit;
  if(exactHit===null)return null;
  const noTag=raw.replace(/^<[^>]+>\s*/,"");
  const candidates=[
   raw,
   noTag,
   noTag.replace(/\s*\(솔로사냥\)$/,"").trim(),
   noTag.replace(/\(거래불가\)$/,"").replace(/-거래불가$/,"").replace(/\(거불\)$/,"").trim()
  ];
  for(const c of candidates){
   if(!c)continue;
   const hit=itemCanonMap.get(fn(c));
   if(hit)return hit;
   if(hit===null)return null;
  }
  const words=noTag.split(/\s+/).filter(Boolean);
  if(words.length>1&&!KEEP_PREFIX.test(words[0])){
   const hit=itemCanonMap.get(fn(words.slice(1).join(" ")));
   if(hit)return hit;
  }
  return null;
 }

 function findHero(nameOrCode){
  const raw=String(nameOrCode||"").trim();
  if(!raw)return null;
  ensureMaps();
  const byCode=heroCodeUpper.get(raw.toUpperCase());
  if(byCode)return byCode;
  const fn=typeof scope.canon==="function"?scope.canon:defaultCanon;
  const k=fn(raw);
  const direct=heroCanonMap.get(k);
  if(direct)return direct;
  const aliasCode=HERO_ALIASES[k];
  if(aliasCode)return heroCodeUpper.get(aliasCode.toUpperCase())||null;
  const hired=heroCanonMap.get(fn(raw+"(고용)"));
  if(hired)return hired;
  return null;
 }

 function spriteStyle(row){
  if(!row?.image)return "";
  const [,x,y,s]=row.image;
  const col=x/s,rowIdx=y/s;
  const px=col===0?"0%":((col/15)*100).toFixed(4).replace(/\.?0+$/,"")+"%";
  const py=rowIdx===0?"0%":((rowIdx/15)*100).toFixed(4).replace(/\.?0+$/,"")+"%";
  return "background-image:url('"+url(row)+"');background-size:1600% 1600%;background-position:"+px+" "+py+";background-repeat:no-repeat;";
 }

 function spriteImgHtml(row,cls=""){
  const st=spriteStyle(row);
  if(!st)return "";
  const classAttr=cls?' class="'+cls+'"':"";
  return '<img'+classAttr+' loading="lazy" decoding="async" alt="" src="'+BLANK_GIF+'" style="'+st+'">';
 }

 function createSpriteImg(row,cls=""){
  const st=spriteStyle(row);
  if(!st)return null;
  const img=document.createElement("img");
  if(cls)img.className=cls;
  img.alt="";
  img.loading="lazy";
  img.decoding="async";
  applySpriteToImg(img,row);
  return img;
 }

 function applySpriteToImg(img,row){
  if(!img)return false;
  if(!row?.image){
   clearSpriteFromImg(img);
   return false;
  }
  const [,x,y,s]=row.image;
  const col=x/s,rowIdx=y/s;
  img.src=BLANK_GIF;
  img.style.backgroundImage='url("'+url(row)+'")';
  img.style.backgroundSize="1600% 1600%";
  img.style.backgroundPosition=((col/15)*100)+"% "+((rowIdx/15)*100)+"%";
  img.style.backgroundRepeat="no-repeat";
  img.dataset.gsSprite="1";
  return true;
 }

 function clearSpriteFromImg(img){
  if(!img)return;
  if(img.dataset?.gsSprite){
   img.style.backgroundImage="";
   img.style.backgroundSize="";
   img.style.backgroundPosition="";
   img.style.backgroundRepeat="";
   delete img.dataset.gsSprite;
  }
 }

 async function install(itemImages,canon){
  const unique=index(canon),pages=new Map(),urls=new Map();
  for(const [name,r] of unique){
   if(!r?.image)continue;
   const [f,x,y,s]=r.image,k=r.image.join(",");
   if(!pages.has(f))pages.set(f,[]);
   pages.get(f).push({r,name,k,x,y,s});
  }
  let count=0;
  for(const group of pages.values()){
   const img=new Image();img.src=url(group[0].r);
   try{await img.decode();}catch{continue;}
   const c=document.createElement("canvas"),ctx=c.getContext("2d");
   for(const {name,k,x,y,s} of group){
    if(!urls.has(k)){
     c.width=c.height=s;ctx.drawImage(img,x,y,s,s,0,0,s,s);
     try{urls.set(k,c.toDataURL());}catch{break;}
    }
    itemImages.set(name,urls.get(k));count++;
   }
  }
  return count;
 }

 return {
  db,
  item,
  hero,
  index,
  icon,
  install,
  findItem,
  findHero,
  spriteStyle,
  spriteImgHtml,
  createSpriteImg,
  applySpriteToImg,
  clearSpriteFromImg,
  BLANK_GIF
 };
}

let activeInstance=null;
let readyPromise=null;

async function load(base="./Catalog/"){
 const docBase=typeof document!=="undefined"?document.baseURI:"http://localhost/";
 const b=new URL(base,docBase);
 const jsonUrl=new URL("catalog.json?v="+CACHE_TAG,b);
 const res=await fetch(jsonUrl);
 if(!res.ok)throw Error(String(res.status));
 const inst=open(await res.json(),b);
 activeInstance=inst;
 return inst;
}

function bootAuto(){
 if(readyPromise||typeof window==="undefined"||typeof fetch!=="function")return readyPromise;
 readyPromise=load("./Catalog/").then(inst=>{
  try{window.dispatchEvent(new CustomEvent("gersang:catalog",{detail:inst}));}catch{}
  return inst;
 }).catch(()=>null);
 return readyPromise;
}

scope.GersangCatalog={
 BLANK_GIF,
 open,
 load,
 get current(){return activeInstance;},
 get ready(){return bootAuto();},
 item(id){return activeInstance?activeInstance.item(id):null;},
 hero(code){return activeInstance?activeInstance.hero(code):null;},
 findItem(name,catalogId){return activeInstance?activeInstance.findItem(name,catalogId):null;},
 findHero(nameOrCode){return activeInstance?activeInstance.findHero(nameOrCode):null;},
 spriteStyle(row){return activeInstance?activeInstance.spriteStyle(row):"";},
 spriteImgHtml(row,cls){return activeInstance?activeInstance.spriteImgHtml(row,cls):"";},
 createSpriteImg(row,cls){return activeInstance?activeInstance.createSpriteImg(row,cls):null;},
 applySpriteToImg(img,row){return activeInstance?activeInstance.applySpriteToImg(img,row):false;},
 clearSpriteFromImg(img){if(activeInstance)activeInstance.clearSpriteFromImg(img);else if(img?.dataset?.gsSprite){img.style.backgroundImage="";img.style.backgroundSize="";img.style.backgroundPosition="";img.style.backgroundRepeat="";delete img.dataset.gsSprite;}}
};

if(typeof window!=="undefined"&&typeof document!=="undefined"){
 bootAuto();
}
})(globalThis);
