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
function blocksOf(overview){
 const out=[];
 function visit(nodes,inherited='',inheritedRefs=[],depth=0){
  if(depth>5||!Array.isArray(nodes))return;
  let heading=inherited;
  for(const x of nodes.slice(0,40)){
   if(!x||out.length>=60)break;
   const own=Array.isArray(x.reference_indexes)?x.reference_indexes.filter(Number.isInteger):[],refs=own.length?own:inheritedRefs;
   const title=norm(x.title||''),snippet=norm(x.snippet||'');
   if(x.type==='heading'){heading=snippet||title;continue;}
   const local=title||heading;
   if(snippet||title)out.push({text:[title,snippet].filter(Boolean).join(' '),heading,refs});
   if(Array.isArray(x.list))visit(x.list,local,refs,depth+1);
   if(Array.isArray(x.text_blocks))visit(x.text_blocks,local,refs,depth+1);
   if(Array.isArray(x.table)&&x.table.length>=2){
    const table=x.table.slice(0,16),header=Array.isArray(table[0])?table[0].map(norm):[];
    const y=header.findIndex(v=>/年度|年份|year/i.test(v)),e=header.findIndex(v=>eps.test(v)&&!excluded.test(v));
    if(y>=0&&e>=0&&forecast.test(header[e]+' '+local)&&!header.some(v=>/公司|股票|代號|ticker|company/i.test(v))){
     for(const row of table.slice(1)){if(!Array.isArray(row))continue;const year=norm(row[y]),value=norm(row[e]);if(new RegExp('^'+yr+'年?$').test(year)&&new RegExp('^'+number+'\\s*(?:元|元/股)?$').test(value))out.push({text:year+' 預估EPS為'+value.replace(/元(?:\/股)?$/,'')+'元',heading:local,refs});}
    }
   }
  }
 }
 visit(overview?.text_blocks);return out;
}
export function parseGoogleResult(json,stock,years,query,{provider='Google 搜尋',kind='google_snippet'}={}){
 const links=[],leads=[],inputs=[],seenLinks=new Set(),seenLeads=new Set();
 const validDate=v=>{const s=String(v||'');if(!/^\d{4}[-/]\d{2}[-/]\d{2}(?:$|T|\s)/.test(s))return null;const ts=Date.parse(s);return Number.isFinite(ts)&&ts<=Date.now()?new Date(ts).toISOString():null;};
 const link=(raw,title,provider)=>{const url=publicUrl(raw);if(!url)return null;if(!seenLinks.has(url)&&links.length<30){seenLinks.add(url);links.push({url,title:norm(title).slice(0,180)||'Google 搜尋來源',provider,verified:false,searchYears:[]});}return url;};
 const add=(pairs,url,title,kind,date=null)=>{if(!url)return;for(const p of pairs){const key=[p.year,p.eps,url].join('|');if(seenLeads.has(key))continue;seenLeads.add(key);leads.push({stockId:String(stock.id),...p,sourceUrl:url,sourceTitle:norm(title).slice(0,160),publishedAt:date,evidenceKind:kind,method:kind==='google_ai_overview'?'Google AI 摘要':kind==='google_snippet'?'Google 搜尋摘要':provider+'公開摘要',verified:false});}};
 const overview=json?.ai_overview,blocks=blocksOf(overview),refs=Array.isArray(overview?.references)?overview.references.slice(0,60):[];
 const byIndex=new Map(refs.map((x,i)=>[Number.isInteger(x.index)?x.index:i,x]));
 const searchUrl='https://www.google.com/search?q='+encodeURIComponent(query)+'&hl=zh-TW&gl=tw';
 for(const b of blocks){
  if(conflict(b.text+' '+b.heading,stock))continue;
  const sources=b.refs.map(i=>byIndex.get(i)).filter(Boolean);
  if(sources.some(r=>conflict(norm(r.title)+' '+norm(r.snippet),stock)))continue;
  const own=identity(b.text+' '+b.heading,stock),identified=sources.filter(r=>identity(norm(r.title)+' '+norm(r.snippet),stock));
  if(!own&&!identified.length)continue;
  const pairs=forecastPairs(b.text,years,b.heading);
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
   add(forecastPairs(t,years,title),url,title,kind,date);
  }
  const item=!ambiguous?evidenceExcerpt({url,title,text:[title,snippet].join('。'),stock,kind:'snippet'}):null;
  if(item&&inputs.length<12)inputs.push(item);
 }
 // Existing extraction handles single-year explicit EPS with explicit identity.
 for(const x of explicitLeads(inputs,years,stock))add([{year:x.year,eps:x.eps}],x.sourceUrl,x.sourceTitle,kind,x.publishedAt);
 return{leads:leads.slice(0,24),links,inputs,overview:blocks.length>0};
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
