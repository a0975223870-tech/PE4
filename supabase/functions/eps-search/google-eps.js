// Google results are unverified reference leads, not broker consensus.
import {cleanText,matchesEPSIssuer} from '../../../public/eps-engine.js';
import {evidenceExcerpt,explicitLeads} from './ai-eps.js';
const norm=s=>cleanText(String(s??'')).normalize('NFKC').trim();
const eps=/(?:\bEPS\b|每股(?:稅後)?(?:盈餘|純益|獲利|收益))/i;
const forecast=/預估|預測|估計|預期|法人估|上看|將達|將衝|挑戰|forecast|estimate|consensus|project|expect/i;
const excluded=/單季|近四季|TTM|累計|上半年|下半年|\bQ[1-4]\b|第[一二三四1-4]季|美元|美金|港幣|人民幣|\bUSD\b|\bADR\b|目標價|本益比|市盈率|target price|P\/E|成長率|年增率|YoY|%/i;
const yr='(?:20\\d{2}|(?:民國\\s*)?1\\d{2}\\s*年)';
const number='[+-]?\\d+(?:\\.\\d+)?';
const fiscal=s=>{const v=Number(String(s).match(/\d{3,4}/)?.[0]);return v>=2000?v-1911:v;};
function conflict(text,stock){
 const ids=[...norm(text).matchAll(/(?:\b(?:TPE|TWO|TPEx)\s*:\s*(\d{4,6})\b|\((\d{4,6}[A-Z]{0,2})(?:[-.](?:TW|TWO))?\)|\b(\d{4,6}[A-Z]{0,2})[-.](?:TW|TWO)\b)/gi)].map(m=>(m[1]||m[2]||m[3]).toUpperCase());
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
export function forecastPairs(text,years,heading=''){
 const s=norm(text),h=norm(heading),allowed=new Set(years),out=[],seen=new Set();
 if(!s||excluded.test(s)||/區間|[~～]|(?:\d)\s*至\s*\d/.test(s)||!eps.test(s+' '+h)||!forecast.test(s+' '+h))return [];
 const add=(token,n)=>{const year=fiscal(token),value=Number(n),k=year+'|'+value;if(!allowed.has(year)||!Number.isFinite(value)||Math.abs(value)>10000||seen.has(k))return;seen.add(k);out.push({year,eps:value});};
 const list=s.match(new RegExp('('+yr+'(?:\\s*年?\\s*[、,，/及和與]\\s*'+yr+'){1,4})\\s*年?\\s*(?:的)?\\s*(?:全年)?\\s*(?:預估|預測|估計|預期)?\\s*(?:EPS|每股(?:稅後)?(?:盈餘|純益|獲利))\\s*(?:預估|預測|估計|預期)?\\s*(?:分別為|依序為|分別是)\\s*('+number+'\\s*元?(?:\\s*[、,，/及和與]\\s*'+number+'\\s*元?){1,4})','i'));
 if(list){const ys=list[1].match(new RegExp(yr,'g'))||[],vs=list[2].match(new RegExp(number,'g'))||[];if(ys.length===vs.length)ys.forEach((y,i)=>add(y,vs[i]));return out;}
 const parts=s.split(new RegExp('[、，,。；;\\n](?=\\s*'+yr+')','u'));
 for(const p of parts){
  if(/實際|已公布|已公告|歷史|去年|今年|明年|後年/.test(p)||excluded.test(p))continue;
  if([...p.matchAll(new RegExp(yr,'g'))].length!==1)continue;
  const m=p.match(new RegExp('('+yr+')\\s*年?(?:度)?\\s*[:：]?\\s*(?:(?:全年|法人|預估|預測|估計|預期|的|EPS|每股(?:稅後)?(?:盈餘|純益|獲利|收益)|為|是|約|上看|將達|將衝|挑戰|達|[:：])\\s*){0,9}('+number+')\\s*(?:元(?:[／/]股)?|(?=$|[，,。；;]))','i'));
  if(m&&!/^\d{4}$/.test(m[2]))add(m[1],m[2]);
 }
 return out;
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
export function parseGoogleResult(json,stock,years,query){
 const links=[],leads=[],inputs=[],seenLinks=new Set(),seenLeads=new Set();
 const link=(raw,title,provider)=>{const url=publicUrl(raw);if(!url)return null;if(!seenLinks.has(url)&&links.length<30){seenLinks.add(url);links.push({url,title:norm(title).slice(0,180)||'Google 搜尋來源',provider,verified:false,searchYears:[]});}return url;};
 const add=(pairs,url,title,kind,date=null)=>{if(!url)return;for(const p of pairs){const key=[p.year,p.eps,url].join('|');if(seenLeads.has(key))continue;seenLeads.add(key);leads.push({stockId:String(stock.id),...p,sourceUrl:url,sourceTitle:norm(title).slice(0,160),publishedAt:date,evidenceKind:kind,method:kind==='google_ai_overview'?'Google AI 摘要':'Google 搜尋摘要',verified:false});}};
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
  const url=link(r.link,title,'Google 搜尋');if(!url)continue;
  for(const t of [title,snippet])add(forecastPairs(t,years,title),url,title,'google_snippet');
  const item=evidenceExcerpt({url,title,text:[title,snippet].join('。'),stock,kind:'snippet'});
  if(item&&inputs.length<12)inputs.push(item);
 }
 // Existing extraction handles single-year explicit EPS with explicit identity.
 for(const x of explicitLeads(inputs,years,stock))add([{year:x.year,eps:x.eps}],x.sourceUrl,x.sourceTitle,'google_snippet',x.publishedAt);
 return{leads:leads.slice(0,24),links,inputs,overview:blocks.length>0};
}
export async function googleSearch({key,stock,years,reserve,fetcher=fetch}){
 const query=stock.id+' '+stock.name+' '+years.slice().sort((a,b)=>a-b).map(y=>y+1911).join(' ')+' EPS 法人預估';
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
  if(!parsed.overview&&typeof initial.ai_overview?.page_token==='string'&&initial.ai_overview.page_token.length<=16000){
   try{const more=await call({engine:'google_ai_overview',page_token:initial.ai_overview.page_token});Object.assign(result,parseGoogleResult({...initial,ai_overview:more.ai_overview||{}},stock,years,query));}
   catch(e){result.failures.push(safeFailure('Google AI 摘要',e));}
  }
 }catch(e){result.failures.push(safeFailure('SerpApi 免費搜尋',e));}
 return result;
}
