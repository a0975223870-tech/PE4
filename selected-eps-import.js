// Browser-only, user-selected text; no network requests or external AI.
export const IMPORT_KEY='pe-lab-imported-eps-v1';
export const TARGET_KEY='pe-lab-eps-import-target-v1';
const norm=v=>String(v??'').normalize('NFKC').replace(/[−﹣]/g,'-').trim();
const eps=/(?:\bEPS\b|每股(?:稅後)?(?:盈餘|純益|獲利|收益))/i;
const forecast=/預估|預測|估計|預期|法人估|上看|將達|將衝|展望|forecast|estimate|consensus|project|expect/i;
const bad=/單季|近四季|累計|上半年|下半年|\bQ[1-4]\b|第[一二三四1-4]季|美元|美金|港幣|人民幣|\bUSD\b|\bADR\b|目標價|本益比|市盈率|成長率|年增率|YoY|%/i;
const Y='(?:20\\d{2}|民國\\s*1\\d{2}|1\\d{2}\\s*年|今年|明年|後年)';
const N='[+-]?\\d+(?:\\.\\d+)?';
export function sourceLink(value){
 try{const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  u.hash='';
  if(['www.google.com','www.google.com.tw','google.com','google.com.tw'].includes(u.hostname)){
   if(u.pathname!=='/search')return null;
   const q=u.searchParams.get('q');if(!q)return null;
   u.search='';u.searchParams.set('q',q.slice(0,200));
  }else if(['tw.search.yahoo.com','search.yahoo.com'].includes(u.hostname)){
   if(!/^\/search\/?$/.test(u.pathname))return null;
   const p=u.searchParams.get('p');if(!p)return null;
   u.search='';u.searchParams.set('p',p.slice(0,200));
  }else if(['tw.stock.yahoo.com','tw.news.yahoo.com','finance.yahoo.com'].includes(u.hostname)){u.search='';}
  else if(!/^\/[^/]/.test(u.pathname))return null;
  else u.search='';
  return u.href;
 }catch{return null;}
}
export function explicitTickerConflict(text,stockId,url=''){
 const t=norm(text),id=String(stockId);
 const ids=[...t.matchAll(/(?:\b(?:TPE|TWO|TPEx)\s*:\s*(\d{4,6})\b|\((\d{4,6}[A-Z]{0,2})(?:[-.](?:TW|TWO))?\)|\b(\d{4,6}[A-Z]{0,2})[-.](?:TW|TWO)\b)/gi)].map(m=>(m[1]||m[2]||m[3]).toUpperCase());
 try{const u=new URL(url),m=u.pathname.match(/^\/quote\/(\d{4,6}[A-Z]{0,2})\.(?:TW|TWO)(?:\/|$)/i);if(m)ids.push(m[1].toUpperCase());}catch{}
 return ids.some(x=>x!==id.toUpperCase());
}
function rocYear(token,publicationDate){
 const t=norm(token);
 if(/今年|明年|後年/.test(t)){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(publicationDate||''))return null;
  const stamp=Date.parse(publicationDate+'T00:00:00+08:00');if(!Number.isFinite(stamp)||stamp>Date.now())return null;
  return Number(publicationDate.slice(0,4))-1911+['今年','明年','後年'].indexOf(t);
 }
 const m=t.match(/\d{3,4}/);if(!m)return null;
 const n=Number(m[0]);return n>=2000?n-1911:n;
}
export function parseSelectedEPS(text,{publicationDate='',years=[]}={}){
 const s=norm(text).slice(0,6000),out=[],keys=new Set();
 if(!eps.test(s)||!forecast.test(s))return [];
 const allowed=new Set(years.map(Number));
 const add=(token,raw)=>{
  const year=rocYear(token,publicationDate),value=Number(raw);
  if(!Number.isInteger(year)||year<90||year>200||(allowed.size&&!allowed.has(year))||!Number.isFinite(value)||Math.abs(value)>10000)return;
  const k=year+'|'+value;if(keys.has(k))return;keys.add(k);out.push({year,eps:value});
 };
 // Explicit single-year clauses. No quarter, price, percentages or actual-only rows.
 const lines=s.split(/[\n。！？；;]+/u);
 for(const line of lines){
  if(!line.trim()||bad.test(line)||/實際|已公布|已公告|歷史|去年/.test(line)&&!forecast.test(line))continue;
  // Multiple ordered years with a clearly stated corresponding EPS list.
  const list=line.match(/((?:20\d{2}|民國\s*1\d{2}|1\d{2}\s*年)(?:\s*年?\s*[、,，/及和與]\s*(?:20\d{2}|民國\s*1\d{2}|1\d{2}\s*年)){1,5})\s*年?\s*(?:的)?\s*(?:全年)?\s*(?:預估|預測|估計|預期)?\s*(?:EPS|每股(?:稅後)?(?:盈餘|純益|獲利))\s*(?:預估|預測|估計|預期)?\s*(?:分別為|依序為|分別是)\s*([+-]?\d+(?:\.\d+)?\s*元?(?:\s*[、,，/及和與]\s*[+-]?\d+(?:\.\d+)?\s*元?){1,5})/i);
  if(list){const ys=list[1].match(/20\d{2}|民國\s*1\d{2}|1\d{2}\s*年/g)||[],vs=list[2].match(/[+-]?\d+(?:\.\d+)?/g)||[];if(ys.length===vs.length)ys.forEach((y,i)=>add(y,vs[i]));continue;}
  const parts=line.split(/[、，,](?=\s*(?:20\d{2}|民國\s*1\d{2}|1\d{2}\s*年|今年|明年|後年))/u);
  for(const p of parts){
   if(bad.test(p)||/區間|至\s*\d|[~～]/.test(p))continue;
   const r=p.match(new RegExp('('+Y+')\\s*年?(?:度)?\\s*(?:[：:]\\s*)?(?:(?:全年|法人|預估|預測|估計|預期|的|EPS|每股(?:稅後)?(?:盈餘|純益|獲利|收益)|為|約|上看|將達|將衝|達|[:：])\\s*){0,8}('+N+')(?:\\s*元(?:[／/]股)?|(?=\\s*$))','i'));
   if(r&&!/^\d{4}$/.test(r[2]))add(r[1],r[2]);
  }
 }
 return out.sort((a,b)=>a.year-b.year||a.eps-b.eps).slice(0,30);
}
export function readImportedEPS(stockId,storage=globalThis.localStorage,now=Date.now()){
 try{
  const data=JSON.parse(storage.getItem(IMPORT_KEY)||'[]');
  return (Array.isArray(data)?data:[]).filter(x=>x&&x.stockId===String(stockId)&&x.verified===false&&x.evidenceKind==='user_import'&&Number.isInteger(x.year)&&Number.isFinite(x.eps)&&sourceLink(x.sourceUrl)&&Number.isFinite(Date.parse(x.observedAt))&&Date.parse(x.observedAt)<=now&&now-Date.parse(x.observedAt)<=30*86400000);
 }catch{return [];}
}
export function saveImportedEPS({stockId,rows,sourceUrl,sourceTitle,publicationDate='',selectedText='',confirmed=false},storage=globalThis.localStorage,now=Date.now()){
 const id=norm(stockId).toUpperCase(),url=sourceLink(sourceUrl);
 if(!confirmed||!/^\d{4,6}[A-Z]{0,2}$/.test(id)||!url)throw Error('請確認股票、來源網址及年度 EPS。');
 if(explicitTickerConflict(selectedText,id,url))throw Error('選取文字或來源含其他股票代號，請縮小選取範圍。');
 if(!Array.isArray(rows)||!rows.length||rows.length>6)throw Error('請至少選擇一個年度。');
 let date=null;if(publicationDate){if(!/^\d{4}-\d{2}-\d{2}$/.test(publicationDate))throw Error('發布日期格式錯誤。');const stamp=Date.parse(publicationDate+'T00:00:00+08:00');if(!Number.isFinite(stamp)||stamp>now||now-stamp>365*86400000)throw Error('來源日期不在近一年範圍。');date=new Date(stamp).toISOString();}
 const seen=new Set();
 const added=rows.map(r=>{const year=Number(r.year),value=typeof r.eps==='number'?r.eps:Number(r.eps);
  if(!Number.isInteger(year)||year<90||year>200||r.eps===''||r.eps==null||!Number.isFinite(value)||Math.abs(value)>10000||seen.has(year))throw Error('年度重複或 EPS 格式不正確。');seen.add(year);
  return{stockId:id,year,eps:value,verified:false,sourceUrl:url,sourceTitle:norm(sourceTitle).slice(0,120)||'使用者選取的公開來源',publishedAt:date,observedAt:new Date(now).toISOString(),evidenceKind:'user_import',method:'使用者匯入（待核實）'};
 });
 let old=[];try{old=JSON.parse(storage.getItem(IMPORT_KEY)||'[]');if(!Array.isArray(old))old=[];}catch{}
 const retained=old.filter(x=>x&&Number.isFinite(Date.parse(x.observedAt))&&now-Date.parse(x.observedAt)<=30*86400000&&!(x.stockId===id&&seen.has(x.year)));
 storage.setItem(IMPORT_KEY,JSON.stringify([...retained,...added].slice(-500)));
 return added;
}
