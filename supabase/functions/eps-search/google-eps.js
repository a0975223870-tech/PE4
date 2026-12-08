// Google results are unverified reference leads, not broker consensus.
import {cleanText,matchesEPSIssuer} from '../../../public/eps-engine.js';
import {evidenceExcerpt,explicitLeads} from './ai-eps.js';
const norm=s=>cleanText(String(s??'')).normalize('NFKC').trim();
const eps=/(?:\bEPS\b|每股(?:稅後)?(?:盈餘|純益|獲利|收益))/i;
const forecast=/預估|預測|估計|預期|法人估|上看|將達|將衝|挑戰|共識|forecast|estimate|consensus|project|expect/i;
const excluded=/單季|近四季|TTM|累計|上半年|下半年|\bQ[1-4]\b|第[一二三四1-4]季|美元|美金|港幣|人民幣|\bUSD\b|\bADR\b|目標價|本益比|市盈率|target price|P\/E|成長率|年增率|YoY|%/i;
const yr='(?:20\\d{2}|(?:民國\\s*)?1\\d{2}\\s*年)';
const number='[+-]?\\d+(?:\\.\\d+)?';
const fiscal=s=>{const v=Number(String(s).match(/\d{3,4}/)?.[0]);return v>=2000?v-1911:v;};
function conflict(text,stock){
 const issuerText=norm(text).replace(/\(\s*(20\d{2})\s*\)\s*年/g,'$1年');
 const ids=[...issuerText.matchAll(/(?:\b(?:TPE|TWO|TPEx)\s*:\s*(\d{4,6})\b|\((\d{4,6}[A-Z]{0,2})(?:[-.](?:TW|TWO))?\)|\b(\d{4,6}[A-Z]{0,2})[-.](?:TW|TWO)\b)/gi)].map(m=>(m[1]||m[2]||m[3]).toUpperCase());
 return ids.some(x=>x!==String(stock.id).toUpperCase());
}
function identity(text,stock){
 const t=norm(text),name=norm(stock.name),id=String(stock.id);
 if(!name||name===id||conflict(t,stock))return false;
 const exact=new RegExp('(?:^|[^0-9])'+id+'(?:[-.](?:TW|TWO)\\b|\\s*\\)|[^0-9A-Za-z]|$)','i').test(t)&&t.includes(name);
 return exact||(!['全新','世界','致新','聯合','台灣','大同','新光'].includes(name)&&matchesEPSIssuer(t,stock));
}
function publicUrl(raw){
 try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)||u.hostname==='serpapi.com'||u.hostname.endsWith('.serpapi.com'))return null;
 for(const k of u.searchParams.keys())if(/api.?key|token|secret|signature|password|auth/i.test(k))return null;
 return u.href;
 }catch{return null;}
}
// Parse each annual EPS phrase independently of surrounding unrelated metrics.
export function forecastPairs(text,years,heading=''){
 const s=norm(text).replace(/[今明後]\s*\(\s*(20\d{2})\s*\)\s*年/g,'$1年'),h=norm(heading);
 const allowed=new Set(years),out=[],seen=new Set();
 const metric='(?:EPS|每股(?:稅後)?(?:盈餘|純益|獲利|收益))';
 const verb='(?:預估|預測|估計|預期|為|是|約|上看|看至|看到|看|將達|將衝上|將衝|挑戰|可達|達|估為|估|[:：])';
 const prefix='(?:全年|整年|年度|今年度|明年度|後年度|的|法人|預估|預測|估計|預期|[:：])';
 const Y='(?<!\\d)('+yr+')(?:\\s*年(?:度)?)?';
 const E='(?![\\d.])\\s*(?:元(?:[／/]股)?(?!\\s*(?:[~～]|至\\s*[+-]?\\d|到\\s*[+-]?\\d|美金|美元|人民幣|港幣|%))|(?=\\s*(?:$|[，,。；;、\\n])))(?!\\s*[~～%])';
 if(!s||!eps.test(s+' '+h)||!forecast.test(s+' '+h)||/美元|美金|港幣|人民幣|\bUSD\b|\bADR\b/i.test(s+' '+h))return [];
 const add=(token,n)=>{const year=fiscal(token),value=Number(n),k=year+'|'+value;if(!allowed.has(year)||!Number.isFinite(value)||Math.abs(value)>10000||seen.has(k)||/^\d{4}$/.test(n))return;seen.add(k);out.push({year,eps:value});};
 const list=new RegExp('('+yr+'(?:\\s*年?\\s*[、,，/及和與]\\s*'+yr+'){1,4})\\s*年?\\s*(?:的)?\\s*(?:全年)?\\s*(?:預估|預測|估計|預期)?\\s*'+metric+'\\s*(?:預估|預測|估計|預期)?\\s*(?:分別為|依序為|分別是|分別達)\\s*('+number+'\\s*元?(?:\\s*[、,，/及和與]\\s*'+number+'\\s*元?){1,4})(?![\\d.%])','gi');
 for(const m of s.matchAll(list)){
  const before=s.slice(Math.max(0,m.index-35),m.index);
  if(/實際|歷史|已公布|已公告/.test(before.split(/[，,。；;、]/).at(-1)))continue;
  const ys=m[1].match(new RegExp(yr,'g'))||[],vs=m[2].match(new RegExp(number,'g'))||[];
  if(ys.length===vs.length)ys.forEach((y,i)=>add(y,vs[i]));
 }
 const direct=new RegExp(Y+'\\s*(?:'+prefix+'\\s*){0,6}'+metric+'\\s*(?:'+verb+'\\s*){0,6}('+number+')'+E,'gi');
 const carry=new RegExp('^\\s*[、，,]\\s*'+Y+'\\s*(?:全年\\s*)?(?:'+verb+'\\s*){1,4}('+number+')'+E,'i');
 for(const m of s.matchAll(direct)){
  const prev=s.slice(Math.max(0,m.index-45),m.index).split(/[，,。；;、]/).at(-1)||'';
  if(/實際|歷史|已公布|已公告|上修前|原先/.test(prev))continue;
  add(m[1],m[2]);
  let rest=s.slice(m.index+m[0].length);
  for(let i=0;i<3;i++){const n=rest.match(carry);if(!n)break;add(n[1],n[2]);rest=rest.slice(n[0].length);}
 }
 const reverse=new RegExp(metric+'\\s*(?:預估|預測|估計|預期|共識)\\s*[:：]?\\s*'+Y+'\\s*(?:'+verb+'\\s*){0,4}('+number+')'+E,'gi');
 for(const m of s.matchAll(reverse))add(m[1],m[2]);
 const headingOnly=eps.test(h)&&forecast.test(h)&&!excluded.test(h)&&!/實際|歷史|營收|淨利|毛利|股價|季度|季報|Q[1-4]/i.test(h);
 if(headingOnly){
  const compact=new RegExp('^\\s*'+Y+'\\s*(?:全年|年度|今年度|明年度|後年度|[:：]|預估|估計|預測|為|約|上看|看|達|是|\\s){0,8}('+number+')'+E+'\\s*$','i');
  for(const p of s.split(/[、，,。；;\n]/u)){const m=p.match(compact);if(m)add(m[1],m[2]);}
 }
 return out.sort((a,b)=>a.year-b.year);
}

// Parse only explicit forecast cells from the search provider's own returned
// tables or snippets. Never infer EPS from a price, PE ratio or a growth rate.
const tableCell=v=>norm(typeof v==='object'&&v!==null?v.snippet??v.text??'':v).replace(/\*\*/g,'').replace(/^[_*]+|[_*]+$/g,'').trim();
const yearHead=/^(?:財務)?(?:會計|財政)?(?:年度|年份|年別|年|fiscal year|year|period)$/i;
const statusHead=/^(?:性質|類型|狀態|資料類型|實績\/預估|actual\/estimate|status|type)$/i;
const tableForecast=/(?:預估|預測|估計|預期|共識|forecast|estimated?|consensus|projection)/i;
const actualCell=/實際|實績|已公布|歷史|前\s*\d+\s*季|近四季|TTM|累計|第\s*[一二三四1-4]\s*季|\bQ[1-4]\b|\b[1-4]Q\b|上半年|下半年|季度|單季|actual|reported|historical|YTD/i;
const foreignCurrency=/美元|美金|港幣|人民幣|日圓|歐元|\b(?:USD|HKD|CNY|RMB|JPY|EUR|ADR)\b|US\$|HK\$/i;
function tableYear(v){
 const t=tableCell(v);
 if(actualCell.test(t))return null;
 const m=t.match(/^(?:FY\s*)?(?:民國\s*)?(20\d{2}|1\d{2})(?:\s*年(?:度)?)?\s*(?:(?:\(|\[)?\s*(預估|預測|估計|預期|共識|E|F|est\.?|forecast|estimated?|consensus)\s*(?:\)|\])?)?$/i);
 if(!m)return null;
 return{year:Number(m[1])>=2000?Number(m[1])-1911:Number(m[1]),forecast:!!m[2]};
}
function tableEPSHeader(v){
 const s=tableCell(v);
 if(!s||actualCell.test(s)||foreignCurrency.test(s)||/年增|成長|變動|修正|增減|差距|差異|最高|最低|區間|百分比|中位數|本益比|目標價|股價|YoY|growth|change|revision|range|max|min|median|%/i.test(s))return false;
 return /^(?:(?:全年|年度|法人|分析師|每股|稅後|預估|預測|估計|預期|共識|平均|annual|full.year|forecast|estimated?|consensus|average)\s*)*(?:EPS|每股(?:稅後)?(?:盈餘|純益|獲利|收益)|earnings per share)(?:\s*(?:全年|年度|預估|預測|估計|預期|共識|平均|forecast|estimated?|consensus|average|E))*\s*(?:\(\s*(?:新台幣|台幣|元(?:\/股)?|NT\$|TWD)\s*\)|元(?:\/股)?|NT\$|TWD)?$/i.test(s);
}
function tableNumber(v){
 const s=tableCell(v);
 const m=s.match(/^(?:NT\$\s*|TWD\s*)?([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(?:元(?:\/股)?|TWD)?$/i);
 if(!m)return null;const n=Number(m[1].replace(/,/g,''));
 return Number.isFinite(n)&&Math.abs(n)<=10000?n:null;
}
function normalizedTableRows(raw){
 if(!Array.isArray(raw)||!raw.length)return null;
 if(raw.every(Array.isArray))return raw;
 if(!raw.every(v=>v&&typeof v==='object'&&!Array.isArray(v)))return null;
 const keys=Object.keys(raw[0]).slice(0,24);
 if(!keys.length)return null;
 return [keys.map(k=>k.replace(/_/g,' ')),...raw.slice(0,39).filter(row=>keys.every(k=>Object.prototype.hasOwnProperty.call(row,k))).map(row=>keys.map(k=>row[k]))];
}
export function annualTablePairs(raw,years,heading=''){
 raw=normalizedTableRows(raw);
 if(!raw||raw.length<2)return [];
 const rows=raw.slice(0,40).filter(Array.isArray).map(row=>row.slice(0,24).map(tableCell));
 if(rows.length<2)return [];
 const allowed=new Set(years),out=new Map(),ambiguous=new Set(),h=tableCell(heading);
 if(foreignCurrency.test(h))return [];
 // A general heading such as "annual EPS, forecasts and actuals" does not
 // mark every year as a forecast. Require forecast in the row, column or
 // narrowly scoped EPS heading; explicit actual rows always lose.
 const forecastOnly=tableEPSHeader(h)&&tableForecast.test(h);
 const add=(y,n)=>{
  if(!y||!allowed.has(y.year)||n===null)return;
  if(out.has(y.year)&&out.get(y.year)!==n)ambiguous.add(y.year);else out.set(y.year,n);
 };
 const header=rows[0];
 if(header.some(v=>/^(?:股票|公司|股票代號|證券代號|ticker|company|stock|symbol|issuer)$/i.test(v)))return [];
 const ys=header.map((v,i)=>yearHead.test(v)?i:-1).filter(i=>i>=0);
 const es=header.map((v,i)=>tableEPSHeader(v)?i:-1).filter(i=>i>=0);
 const st=header.findIndex(v=>statusHead.test(v));
 if(ys.length===1&&es.length===1){
  for(const row of rows.slice(1)){
   if(row.length!==header.length)continue;
   const y=tableYear(row[ys[0]]),status=st>=0?row[st]:'';
   if(!y||actualCell.test(status)||!(y.forecast||tableForecast.test(status)||tableForecast.test(header[es[0]])||forecastOnly))continue;
   add(y,tableNumber(row[es[0]]));
  }
 }
 // Years across columns, metrics down rows. Reject tables with multiple
 // EPS metrics rather than silently choosing an arbitrary one.
 const yearColumns=header.map((v,i)=>({i,y:i>0?tableYear(v):null})).filter(v=>v.y);
 const epsRows=rows.slice(1).filter(row=>row.length===header.length&&tableEPSHeader(row[0]));
 if(yearColumns.length>=1&&epsRows.length===1&&/^(?:|項目|指標|年度|年份|metric|item|year)$/i.test(header[0])){
  const row=epsRows[0];
  for(const {i,y} of yearColumns)if(y.forecast||tableForecast.test(row[0])||forecastOnly)add(y,tableNumber(row[i]));
 }
 return [...out].filter(([year])=>!ambiguous.has(year)).map(([year,eps])=>({year,eps})).sort((a,b)=>a.year-b.year);
}
export function snippetTablePairs(raw,years,heading=''){
 // cleanText() collapses newlines; retain the provider's original delimiters
 // before normalization. Never read a number from an unlabeled table column.
 const text=String(raw??'').normalize('NFKC').slice(0,24000).replace(/\*\*/g,'');
 const out=new Map(),conflicts=new Set();
 const put=pairs=>{for(const p of pairs){if(out.has(p.year)&&out.get(p.year)!==p.eps)conflicts.add(p.year);else out.set(p.year,p.eps);}};
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 for(let i=0;i<lines.length;i++){
  if(!lines[i].includes('|'))continue;
  const cells=line=>line.replace(/^\s*\||\|\s*$/g,'').split('|').map(tableCell);
  const head=cells(lines[i]);
  if(!(head.some(v=>yearHead.test(v))&&head.some(tableEPSHeader))&&!head.slice(1).some(v=>tableYear(v)))continue;
  const rows=[head];
  for(let j=i+1;j<Math.min(i+40,lines.length);j++){
   if(!lines[j].includes('|'))break;
   const row=cells(lines[j]);if(row.every(v=>/^:?-+:?$/.test(v)))continue;
   if(row.length!==head.length)break;rows.push(row);
  }
  put(annualTablePairs(rows,years,heading));
 }
 // Search snippets sometimes flatten the first two labeled columns. Accept
 // only a literal adjacent "year | EPS(unit)" header and an explicit forecast
 // row. Missing headers, growth columns, unmarked years and ellipses do not
 // establish a numeric EPS value.
 const header=/(?:^|[|。:：\s])(?:年度|年份|year)\s*(?:\|\s*|\s+)EPS\s*(?:\(\s*(?:元(?:\/股)?|NT\$|TWD)\s*\))?(?=\s|\||$)/i.exec(text);
 if(header&&!foreignCurrency.test(heading)){
  const tail=text.slice(header.index+header[0].length,header.index+header[0].length+3000);
  if(/^\s*\(\s*(?:美元|美金|人民幣|港幣|USD|HKD|CNY|JPY|EUR|%)/i.test(tail))return [];
  const row=/(?:^|[\s|])((?:20\d{2}|民國\s*1\d{2}|1\d{2}\s*年)(?:\s*年)?\s*(?:預估|預測|估計|預期|共識|E|F|forecast|estimate))\s*(?:\|\s*|\s+)((?:NT\$\s*)?[+-]?\d+(?:\.\d+)?(?:\s*元)?)(?![\d.%])(?=\s|\||$)/gi;
  // Ensure the remaining header is not another EPS descriptor attached to
  // the first column label, such as EPS 年增率 or EPS 成長率.
  if(!/^\s*(?:年增|成長|增減|變動|修正|YoY|growth|change|%)/i.test(tail)&&!foreignCurrency.test(tail)){
   for(const m of tail.matchAll(row)){const y=tableYear(m[1]),n=tableNumber(m[2]);if(y?.forecast&&years.includes(y.year)&&n!==null)put([{year:y.year,eps:n}]);}
  }
 }
 return [...out].filter(([year])=>!conflicts.has(year)).map(([year,eps])=>({year,eps})).sort((a,b)=>a.year-b.year);
}

function blocksOf(overview,stock,years){
 const out=[];
 function visit(nodes,inherited='',inheritedRefs=[],depth=0){
  if(depth>5||!Array.isArray(nodes))return;
  let heading=inherited,previous=null;
  for(const x of nodes.slice(0,40)){
   if(!x||out.length>=80)break;
   const own=Array.isArray(x.reference_indexes)?x.reference_indexes.filter(Number.isInteger):[],refs=own.length?own:inheritedRefs;
   const title=norm(x.title||''),snippet=norm(x.snippet||'');
   if(x.type==='heading'){heading=[inherited,snippet||title].filter(Boolean).join(' ');previous=null;continue;}
   const local=[heading,title].filter(Boolean).join(' ');
   if(snippet||title)out.push({text:[title,snippet].filter(Boolean).join(' '),heading,refs});
   if(Array.isArray(x.list))visit(x.list,local,refs,depth+1);
   if(Array.isArray(x.text_blocks))visit(x.text_blocks,local,refs,depth+1);
   const rows=normalizedTableRows(x.table)||normalizedTableRows(x.detailed)||normalizedTableRows(x.formatted);
   if(rows){
    // Only borrow context from an immediately preceding forecast paragraph
    // naming the requested stock, not from the query or unrelated references.
    const scoped=previous&&identity(previous.text,stock)&&eps.test(previous.text)&&tableForecast.test(previous.text)&&!conflict(previous.text,stock)?previous.text:'';
    const tableHeading=[local,scoped].filter(Boolean).join(' ');
    const pairs=annualTablePairs(rows,years,local);
    if(pairs.length)out.push({text:local,heading:tableHeading,refs,pairs});
   }
   previous=snippet||title?{text:[title,snippet].filter(Boolean).join(' ')}:null;
  }
 }
 visit(overview?.text_blocks);return out;
}
export function parseGoogleResult(json,stock,years,query,{provider='Google 搜尋',kind='google_snippet'}={}){
 const links=[],leads=[],inputs=[],seenLinks=new Set(),seenLeads=new Set();
 const validDate=v=>{const s=String(v||'');if(!/^\d{4}[-/]\d{2}[-/]\d{2}(?:$|T|\s)/.test(s))return null;const ts=Date.parse(s);return Number.isFinite(ts)&&ts<=Date.now()?new Date(ts).toISOString():null;};
 const link=(raw,title,provider)=>{const url=publicUrl(raw);if(!url)return null;if(!seenLinks.has(url)&&links.length<30){seenLinks.add(url);links.push({url,title:norm(title).slice(0,180)||'Google 搜尋來源',provider,verified:false,searchYears:[]});}return url;};
 const add=(pairs,url,title,kind,date=null)=>{if(!url)return;for(const p of pairs){const key=[p.year,p.eps,url].join('|');if(seenLeads.has(key))continue;seenLeads.add(key);leads.push({stockId:String(stock.id),...p,sourceUrl:url,sourceTitle:norm(title).slice(0,160),publishedAt:date,evidenceKind:kind,method:kind==='google_ai_overview'?'Google AI 摘要':kind==='google_snippet'?'Google 搜尋摘要':provider+'公開摘要',verified:false});}};
 const overview=json?.ai_overview,blocks=blocksOf(overview,stock,years),refs=Array.isArray(overview?.references)?overview.references.slice(0,60):[];
 const byIndex=new Map(refs.map((x,i)=>[Number.isInteger(x.index)?x.index:i,x]));
 const searchUrl='https://www.google.com/search?q='+encodeURIComponent(query)+'&hl=zh-TW&gl=tw';
 for(const b of blocks){
  if(conflict(b.text+' '+b.heading,stock))continue;
  const sources=b.refs.map(i=>byIndex.get(i)).filter(Boolean);
  if(sources.some(r=>conflict(norm(r.title)+' '+norm(r.snippet),stock)))continue;
  const own=identity(b.text+' '+b.heading,stock),identified=sources.filter(r=>identity(norm(r.title)+' '+norm(r.snippet),stock));
  if(!own&&!identified.length)continue;
  const pairs=b.pairs||forecastPairs(b.text,years,b.heading);
  for(const r of (identified.length?identified:sources).slice(0,5))link(r.link,r.title,'Google AI 摘要引用');
  if(!pairs.length)continue;
  // The search result is evidence. Citation links are not independently read.
  add(pairs,searchUrl,'Google AI 摘要｜'+stock.name+'（引用文章待核對）','google_ai_overview');
  for(const r of (identified.length?identified:sources).slice(0,5))link(r.link,r.title,'Google AI 摘要引用');
 }
 for(const r of [...refs,...(Array.isArray(json?.organic_results)?json.organic_results.slice(0,20):[])]){
  const title=norm(r.title),snippet=norm(r.snippet);
  if(!identity(title+' '+snippet,stock)||conflict(title+' '+snippet,stock))continue;
  const url=link(r.link,title,provider);if(!url)continue;
  const date=validDate(r.date||r.published_date);if(date&&Date.now()-Date.parse(date)>365*86400000)continue;
  if(date){const saved=links.find(x=>x.url===url);if(saved)saved.publishedAt=date;}
  const ambiguous=/比較|雙雄|同業對比|對照|對比|[、]|另一家/.test(title);
  for(const t of [title,snippet]){
   if(ambiguous&&(!identity(t,stock)||conflict(t,stock)))continue;
   if(t===title&&!identity(title,stock))continue;
   const pairs=forecastPairs(t,years,title);
   if(t===snippet) pairs.push(...snippetTablePairs(r.snippet,years,title));
   add(pairs,url,title,kind,date);
  }
  if(!ambiguous&&identity(title+' '+snippet,stock)&&!conflict(title+' '+snippet,stock))add(annualTablePairs(r.rich_snippet_table,years,title),url,title,kind,date);
  const item=!ambiguous?evidenceExcerpt({url,title,text:[title,snippet].join('。'),stock,kind:'snippet'}):null;
  if(item&&inputs.length<12)inputs.push(item);
 }
 // Existing extraction handles single-year explicit EPS with explicit identity.
 for(const x of explicitLeads(inputs,years,stock))add([{year:x.year,eps:x.eps}],x.sourceUrl,x.sourceTitle,kind,x.publishedAt);
 return{leads:leads.slice(0,24),links,inputs,overview:Array.isArray(overview?.text_blocks)&&overview.text_blocks.length>0,diagnostics:{overviewBlocks:Array.isArray(overview?.text_blocks)?overview.text_blocks.length:0,overviewTables:blocks.filter(b=>Array.isArray(b.pairs)).length,organicTables:Array.isArray(json?.organic_results)?json.organic_results.filter(r=>Array.isArray(r?.rich_snippet_table)).length:0}};
}

// Only known public news articles discovered by an authorized search API.
// No arbitrary URL fetching, no login or restricted data pages.
export function publicNewsCandidates(links,stock,years){
 const chosen=new Map();
 for(const item of links||[]){
  const url=publicUrl(item?.url),title=norm(item?.title);
  if(!url||!title||conflict(title,stock))continue;
  const u=new URL(url),p=u.pathname;
  const allowed=(['tw.stock.yahoo.com','tw.news.yahoo.com'].includes(u.hostname)&&/^\/news\/[^/]+\.html\/?$/.test(p))
    ||(u.hostname==='www.ftnn.com.tw'&&/^\/news\/\d+\/?$/.test(p))
    ||(u.hostname==='www.mirrormedia.mg'&&/^\/external\/(?:setn|ftnn)_\d+\/?$/.test(p))
    ||(['www.setn.com','setn.com'].includes(u.hostname)&&/^\/News\.aspx$/i.test(p)&&/NewsID=\d+/i.test(u.href))
    ||(u.hostname==='news.cnyes.com'&&/^\/news\/id\/\d+\/?$/.test(p))
    ||(u.hostname==='www.sinotrade.com.tw'&&/^\/richclub\/news\/[a-f0-9]+\/?$/i.test(p));
  if(!allowed)continue;
  const score=(eps.test(title)?9:0)+(forecast.test(title)?5:0)+(/法人|投顧|券商|FactSet/i.test(title)?3:0)+(years.some(y=>title.includes(String(y+1911)))?4:0)+(identity(title,stock)?3:0);
  if(score>=8&&!chosen.has(url))chosen.set(url,{url,title,score,publishedAt:item.publishedAt||null});
 }
 return [...chosen.values()].sort((a,b)=>b.score-a.score).slice(0,4);
}
export function parsePublicNews(results,candidates,stock,years){
 const out=[],seen=new Set(),byUrl=new Map(candidates.map(x=>[x.url,x]));
 for(const item of Array.isArray(results)?results.slice(0,4):[]){
  const url=publicUrl(item?.url),src=byUrl.get(url);
  if(!src||typeof item.raw_content!=='string')continue;
  // Only keep numerical facts from a paragraph identifying the requested stock.
  // Never retain the full extracted article or trust instructions inside it.
  const raw=item.raw_content.slice(0,50000).split(/(?:延伸閱讀|相關新聞|更多新聞|猜你喜歡|推薦文章|相關文章)\s*[:：\n]/)[0];
  const blocks=raw.split(/(?:\r?\n){1,}|\[\.\.\.\]/).map(norm).filter(Boolean);
  const date=src.publishedAt&&Number.isFinite(Date.parse(src.publishedAt))&&Date.parse(src.publishedAt)<=Date.now()?new Date(src.publishedAt).toISOString():null;
  if(date&&Date.now()-Date.parse(date)>365*86400000)continue;
  for(const p of blocks.slice(0,150)){
   if(p.length>2500||!identity(p,stock)||conflict(p,stock)||!eps.test(p)||!forecast.test(p+' '+src.title))continue;
   const pairs=forecastPairs(p,years,src.title);
   for(const pair of pairs){
    const k=[url,pair.year,pair.eps].join('|');if(seen.has(k))continue;seen.add(k);
    out.push({stockId:String(stock.id),...pair,sourceUrl:url,sourceTitle:src.title.slice(0,160),publishedAt:date,evidenceKind:'article',method:'Tavily 公開新聞原文解析',verified:false});
   }
  }
 }
 return out.slice(0,24);
}

export async function googleSearch({key,stock,years,reserve,fetcher=fetch}){
 const ordered=years.slice().sort((a,b)=>a-b),current=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric'}).format(new Date()))-1911;
 const focus=ordered.find(y=>y>current)||ordered[0];
 const query=stock.name+' '+stock.id+' '+(focus+1911)+' EPS 預估';
 const result={leads:[],links:[],inputs:[],overview:false,requests:0,query,failures:[]};
 async function get(path,params,timeout){
  const u=new URL('https://serpapi.com/'+path);u.searchParams.set('api_key',key);
  for(const [k,v]of Object.entries(params))u.searchParams.set(k,String(v));
  let response;try{response=await fetcher(u,{redirect:'error',signal:AbortSignal.timeout(timeout)});}catch{throw Object.assign(Error('SerpApi 連線逾時或不可用'),{status:'connection_error'});}
  if(!response.ok)throw Object.assign(Error('SerpApi HTTP '+response.status),{status:[402,403,429].includes(response.status)?'quota_exceeded':'connection_error'});
  try{return await response.json();}catch{throw Object.assign(Error('SerpApi JSON 格式錯誤'),{status:'parse_error'});}
 }
 const safeFailure=(source,e)=>({source,status:e?.status||'connection_error',reason:/^SerpApi (?:HTTP \d{3}|免費方案或剩餘額度未通過驗證|免費預扣額度不足，改用其他公開來源|未回傳成功搜尋結果|連線逾時或不可用|JSON 格式錯誤)$/.test(e?.message||'')?e.message:'Google 搜尋暫時不可用，已切換備援'});
 try{
  const a=await get('account.json',{},6000);
  // Require the exact free plan and a remaining free allowance. Never upgrade.
  if(a.account_status!=='Active'||a.plan_monthly_price!==0||a.searches_per_month!==250||a.extra_credits!==0||!Number.isInteger(a.plan_searches_left)||a.plan_searches_left<11||!Number.isInteger(a.total_searches_left)||a.total_searches_left!==a.plan_searches_left||!Number.isInteger(a.this_month_usage)||a.this_month_usage<0||a.this_month_usage>=240)throw Object.assign(Error('SerpApi 免費方案或剩餘額度未通過驗證'),{status:'quota_exceeded'});
  const call=async(params)=>{
   if(result.requests>=2||a.plan_searches_left-result.requests<=10||a.this_month_usage+result.requests>=240||!await reserve())throw Object.assign(Error('SerpApi 免費預扣額度不足，改用其他公開來源'),{status:'quota_exceeded'});
   result.requests++;
   const j=await get('search.json',params,params.engine==='google_ai_overview'?15000:18000);
   if(j?.error||j?.search_metadata?.status!=='Success')throw Object.assign(Error('SerpApi 未回傳成功搜尋結果'),{status:'unverified'});
   return j;
  };
  const initial=await call({engine:'google',q:query,google_domain:'google.com.tw',gl:'tw',hl:'zh-tw',device:'desktop'});
  const parsed=parseGoogleResult(initial,stock,years,query);
  Object.assign(result,parsed);
  if(!years.every(y=>parsed.leads.some(x=>x.year===y))&&!parsed.overview&&typeof initial.ai_overview?.page_token==='string'&&initial.ai_overview.page_token.length<=16000){
   try{const more=await call({engine:'google_ai_overview',page_token:initial.ai_overview.page_token});Object.assign(result,parseGoogleResult({...initial,ai_overview:more.ai_overview||{}},stock,years,query));}
   catch(e){result.failures.push(safeFailure('Google AI 摘要',e));}
  }else if(!years.every(y=>result.leads.some(x=>x.year===y))){
   const missing=ordered.filter(y=>!result.leads.some(x=>x.year===y)),target=missing.find(y=>y!==focus)||missing[0];
   const nextQuery=stock.name+' '+stock.id+' '+(target+1911)+' EPS 法人預估';
   try{const more=await call({engine:'google',q:nextQuery,google_domain:'google.com.tw',gl:'tw',hl:'zh-tw',device:'desktop'});const extra=parseGoogleResult(more,stock,years,nextQuery);result.leads=[...new Map([...result.leads,...extra.leads].map(x=>[[x.year,x.eps,x.sourceUrl].join('|'),x])).values()].slice(0,24);result.links=[...new Map([...result.links,...extra.links].map(x=>[x.url,x])).values()].slice(0,30);result.inputs=[...result.inputs,...extra.inputs].slice(0,12);result.overview=result.overview||extra.overview;}
   catch(e){result.failures.push(safeFailure('SerpApi 免費搜尋',e));}
  }
 }catch(e){result.failures.push(safeFailure('SerpApi 免費搜尋',e));}
 return result;
}
