import {searchEPS} from './search.js';
import {googleSearch,publicNewsCandidates,parsePublicNews,parseGoogleResult} from './google-eps.js';
import {GEMINI_MODEL,explicitLeads,geminiRead,selectNewsUrls,geminiReadUrls} from './ai-eps.js';
import {searchStatus} from '../../../public/eps-engine.js';
import {PUBLIC_KEY} from './public-key.ts';
import {publicCompany} from './company.js';
const API=Deno.env.get('SUPABASE_URL')!,KEY=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const cors={'Access-Control-Allow-Origin':'https://a0975223870-tech.github.io','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,x-pe-cron-secret','Access-Control-Allow-Methods':'POST,OPTIONS','Content-Type':'application/json'};
async function db(path:string,options:any={}){const r=await fetch(`${API}/rest/v1/${path}`,{...options,headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,'Content-Type':'application/json',Prefer:'return=representation',...options.headers}});if(!r.ok)throw Error(`參考庫讀寫失敗（${r.status}）`);const body=await r.text();return body?JSON.parse(body):null;}
const hash=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
async function budget(bucket:string,limit:number,period=today()){return await db('rpc/pe_eps_take_budget',{method:'POST',body:JSON.stringify({p_bucket:bucket,p_period:period,p_limit:limit})});}
const googleReady=()=>!!Deno.env.get('SERPAPI_API_KEY');
const geminiReady=()=>!!Deno.env.get('GEMINI_API_KEY')&&Deno.env.get('GEMINI_FREE_TIER_CONFIRMED')==='true';
async function limits(){return(await db('pe_eps_config?name=eq.limits&select=value'))[0].value;}
// Normal opens reuse recent per-year results and retry missing years only.
const WEEK=7*86400000,RETRY=30*60000,FORECAST_PARSER_VERSION=2;
function recentAge(value:any,now:number){const ts=Date.parse(value||'');return Number.isFinite(ts)&&ts<=now?now-ts:Infinity;}
function autoSearchYears(years:number[],prior:any[],leads:any[],attempts:Record<string,string>,now:number){
 return years.filter(year=>{
  const age=recentAge(attempts[String(year)],now);
  const verified=prior.some(r=>r.verified&&r.years.some((f:any)=>f.year===year&&[f.mean,f.median,f.min,f.max,f.reportedValue].some(Number.isFinite)));
  const lead=leads.some(x=>x.year===year&&x.verified===false&&Number.isFinite(x.eps)&&recentAge(x.observedAt,now)<WEEK&&(!x.publishedAt||recentAge(x.publishedAt,now)<=365*86400000));
  return age>=(verified||lead?WEEK:RETRY);
 });
}
async function run(stock:any,years:number[],mode:string,actor:string,allowPaid=false){
 const settings=await limits(),old=(await db(`pe_eps_cache?stock_id=eq.${stock.id}&select=*`))[0];
 const prior=(await db(`pe_eps_reports?stock_id=eq.${stock.id}&select=payload&order=published_at.desc&limit=150`)).map((r:any)=>r.payload).filter((r:any)=>Date.parse(r.publishedAt)<=Date.now()&&Date.now()-Date.parse(r.publishedAt)<=365*86400000);
 const requestedYears=[...years],now=Date.now();
 const priorLeads=(old?.payload?.aiLeads||[]).filter((x:any)=>x.stockId===stock.id&&x.verified===false&&Number.isFinite(x.eps)&&recentAge(x.observedAt,now)<=30*86400000&&(!x.publishedAt||recentAge(x.publishedAt,now)<=365*86400000));
 const yearAttempts:Record<string,string>={};
 for(const [year,value] of Object.entries(old?.payload?.yearAttempts||{})){if(/^\d{3}$/.test(year)&&typeof value==='string'&&recentAge(value,now)<=30*86400000)yearAttempts[year]=value;}
 // Legacy caches have only the last requested years and attempt timestamp.
 if(!old?.payload?.yearAttempts&&old?.attempted_at)for(const year of old.years||[])yearAttempts[String(year)]=old.attempted_at;
 const googleAttempts:Record<string,string>={};
 for(const [year,value] of Object.entries(old?.payload?.googleAttempts||{})){if(/^\d{3}$/.test(year)&&typeof value==='string'&&recentAge(value,now)<=30*86400000)googleAttempts[year]=value;}
 const due=mode==='normal'?years.filter(year=>(old?.payload?.forecastParserVersion!==FORECAST_PARSER_VERSION&&!priorLeads.some((x:any)=>x.year===year)&&!prior.some((r:any)=>r.verified&&r.years.some((y:any)=>y.year===year)))||autoSearchYears([year],prior,priorLeads,yearAttempts,now).length>0||(allowPaid&&googleReady()&&!prior.some((r:any)=>r.verified&&r.years.some((y:any)=>y.year===year))&&!googleAttempts[String(year)])):years;
 if(mode==='cached'||(mode==='normal'&&!due.length)){
  const states=years.map(year=>({year,status:prior.some((r:any)=>r.years.some((f:any)=>f.year===year))?'cached':priorLeads.some((x:any)=>x.year===year)?'unverified':old?.payload?.yearStates?.find((s:any)=>s.year===year)?.status||'not_found'}));
  return{...(old?.payload||{stock,failures:[]}),years,reports:prior,aiLeads:priorLeads,status:states.every(s=>s.status==='cached')?'cached':states.some(s=>s.status==='cached')?'partial':states.some(s=>s.status==='unverified')?'unverified':'not_found',yearStates:states,yearAttempts,googleAttempts,lastSuccessAt:old?.successful_at||null,cached:true,metrics:{requests:0,paidRequests:0,searchApiCost:0,latencyMs:0,aiRequests:0,tavilyCreditsReserved:0}};
 }
 years=due;
 const actorLimit=allowPaid?Math.max(settings.actor_daily_runs,120):settings.actor_daily_runs;
 const actorAllowed=await budget('actor:'+actor,actorLimit);
 const globalAllowed=actorAllowed?await budget('global:free',settings.daily_free_runs):false;
 if(!actorAllowed||!globalAllowed){
  const reason=actorAllowed?'已達全站今日 '+settings.daily_free_runs+' 次更新上限':'已達個人今日 '+actorLimit+' 次更新上限';
  const savedLeads=priorLeads;
  const yearStates=requestedYears.map(year=>({year,status:prior.some((r:any)=>r.years.some((f:any)=>f.year===year))?'cached':savedLeads.some((x:any)=>x.year===year&&x.stockId===stock.id)?'unverified':'quota_exceeded'}));
  return{stock,years:requestedYears,reports:prior,discoveryLinks:old?.payload?.discoveryLinks||[],aiLeads:savedLeads,aiStatus:'lookup_limited',status:yearStates.every(s=>s.status==='cached')?'cached':yearStates.some(s=>s.status!=='quota_exceeded')?'partial':'quota_exceeded',yearStates,cached:!!prior.length,lastSuccessAt:old?.successful_at||null,failures:[{source:'PE Lab 更新額度',status:'quota_exceeded',reason:reason+'，保留上次有效資料及公開參考值。'}]};
 }
 // Tavily uses its own free-only budget. No paid-provider path is enabled.
 let tavilyCount=0,usage:any=null,blocked=false;
 const tavily=Deno.env.get('TAVILY_API_KEY');
 const tavilyReserve=async()=>{
  if(blocked)throw Object.assign(Error('Tavily 已停止本次搜尋'),{status:'quota_exceeded'});
  try{
   if(!usage){
    const u=await fetch('https://api.tavily.com/usage',{headers:{Authorization:'Bearer '+tavily},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!u.ok)throw Object.assign(Error('Tavily 用量驗證失敗 HTTP '+u.status),{status:u.status===429?'quota_exceeded':'connection_error'});
    usage=await u.json();
   }
   const a=usage?.account,k=usage?.key;
   // Null PAYGO limit is unknown, not proof of disabled billing. Only permit a confirmed free plan with zero PAYGO usage, known remaining free credits, and a 100-credit buffer plus pre-reserved quotas. Positive or unknown non-null PAYGO limits are blocked.
   if(!a||!k||String(a.current_plan).toLowerCase()!=='researcher'||(a.paygo_limit!==0&&a.paygo_limit!==null)||a.paygo_usage!==0||!Number.isInteger(a.plan_usage)||a.plan_usage<0||!Number.isFinite(a.plan_limit)||a.plan_limit!==1000||a.plan_usage+tavilyCount>=900||!Number.isFinite(k.usage)||(k.limit!==null&&k.limit!==undefined&&(!Number.isFinite(k.limit)||k.usage+tavilyCount>=k.limit)))throw Object.assign(Error('Tavily 免費方案或超額付費狀態未通過驗證，已停止搜尋'),{status:'quota_exceeded'});
   const period=today(),month=period.slice(0,7);
   if(!await budget('tavily:global:day',90,period))throw Object.assign(Error('已達全站每日 90 Credits 免費上限'),{status:'quota_exceeded'});
   if(!await budget('tavily:global:month',900,month))throw Object.assign(Error('已達全站每月 900 Credits 免費上限'),{status:'quota_exceeded'});
   tavilyCount++;
  }catch(error){blocked=true;throw error;}
 };
 const tavilySearch=allowPaid&&tavily?async(query:string)=>{
  await tavilyReserve();
  try{
   const r=await fetch('https://api.tavily.com/search',{method:'POST',headers:{Authorization:'Bearer '+tavily,'Content-Type':'application/json'},redirect:'error',body:JSON.stringify({query,search_depth:'basic',auto_parameters:false,max_results:8,include_answer:false,include_raw_content:false,include_usage:true}),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Object.assign(Error('Tavily 搜尋 HTTP '+r.status),{status:[429,432,433].includes(r.status)?'quota_exceeded':'connection_error'});
   const json=await r.json();
   if(json.usage?.credits!==undefined&&json.usage.credits!==1)throw Object.assign(Error('Tavily 單次額度異常，已停止'),{status:'quota_exceeded'});
   return Array.isArray(json.results)?json.results:[];
  }catch(error){blocked=true;throw error;}
 }:null;
 const lookupStarted=Date.now(),attemptedAt=new Date(lookupStarted).toISOString();
 let google:any={leads:[],links:[],inputs:[],overview:false,requests:0,failures:[]};
 if(allowPaid&&googleReady()){
  const period=today(),month=period.slice(0,7);
  google=await googleSearch({key:Deno.env.get('SERPAPI_API_KEY')!,stock,years,reserve:async()=>{
   if(!await budget('serpapi:global:day',16,period))return false;
   return await budget('serpapi:global:month',225,month);
  }});
  for(const year of years)googleAttempts[String(year)]=attemptedAt;
 }
 const publicLeads:any[]=[];
 let extractRequests=0,extractCount=0;
 const missingGoogle=years.filter(year=>!google.leads.some((x:any)=>x.year===year));
 const newsCandidates=publicNewsCandidates([...(google.links||[]),...(old?.payload?.discoveryLinks||[])],stock,missingGoogle);
 // Search discovery and news reading are distinct. Use the documented basic Extract API, with one credit reserved within the existing Tavily ceiling.
 if(allowPaid&&tavily&&missingGoogle.length&&newsCandidates.length&&Date.now()-lookupStarted<30000){
  try{
   await tavilyReserve();extractRequests=1;
   const response=await fetch('https://api.tavily.com/extract',{method:'POST',headers:{Authorization:'Bearer '+tavily,'Content-Type':'application/json'},redirect:'error',body:JSON.stringify({urls:newsCandidates.map((x:any)=>x.url),extract_depth:'basic',format:'markdown',include_images:false,include_usage:true,timeout:8}),signal:AbortSignal.timeout(10000)});
   if(!response.ok){if([429,432,433].includes(response.status))blocked=true;throw Object.assign(Error('Tavily 原文讀取 HTTP '+response.status),{status:[429,432,433].includes(response.status)?'quota_exceeded':'connection_error'});}
   const result=await response.json();if(result.usage?.credits!==undefined&&(!Number.isFinite(result.usage.credits)||result.usage.credits>1)){blocked=true;throw Object.assign(Error('Tavily 原文讀取額度異常'),{status:'quota_exceeded'});}
   const articles=Array.isArray(result.results)?result.results:[];extractCount=articles.length;
   publicLeads.push(...parsePublicNews(articles,newsCandidates,stock,years));
  }catch(error){google.failures.push({source:'Tavily 公開新聞原文',status:(error as any)?.status||'connection_error',reason:'原文讀取暫時無法完成，繼續其他搜尋。'});}
 }
 const fallbackYears=years.filter(year=>![...google.leads,...publicLeads].some((x:any)=>x.year===year));
 let found:any;
 if(!fallbackYears.length)found={stock,years,reports:[],status:'unverified',failures:[],queries:[],discoveryLinks:[],evidenceInputs:[],attemptedAt,metrics:{requests:0,latencyMs:0,paidRequests:0,searchApiCost:0}};
 else try{found=await searchEPS({stock,years:fallbackYears,mode,maxRequests:google.requests?10:mode==='deep'||mode==='missing'?24:14,tavilySearch,priorReports:mode==='normal'?[]:prior,cachedDiscovery:[...(google.links||[]),...(old?.payload?.discoveryLinks||[])]});}catch(error){found={stock,years,reports:[],status:'connection_error',failures:[{source:'搜尋服務',status:'connection_error',reason:'公開搜尋暫時無法完成'}],queries:[],attemptedAt,metrics:{requests:0,latencyMs:0,paidRequests:0,searchApiCost:0}};}
 found.attemptedAt=attemptedAt;
 found.failures=[...google.failures,...(found.failures||[])];
 found.queries=[...(google.query?[{provider:'SerpApi Google',query:google.query}]:[]),...(found.queries||[])];
 found.discoveryLinks=[...(found.discoveryLinks||[]),...google.links];
 found.evidenceInputs=[...google.inputs,...(found.evidenceInputs||[])];
 found.googleStatus=!googleReady()?'setup_required':!allowPaid?'login_required':google.leads.length?'ready':google.failures.length?'fallback':google.overview?'no_match':'no_overview';
 found.metrics.serpapiRequests=google.requests;found.metrics.googleOverview=google.overview;
 found.metrics.googleLeadCount=google.leads.length;found.metrics.googleDiagnostics=google.diagnostics||null;found.metrics.newsExtractRequests=extractRequests;found.metrics.newsExtractCount=extractCount;found.metrics.newsLeadCount=publicLeads.length;
 found.metrics.latencyMs=Date.now()-lookupStarted;

 // AI is supplementary: retain deterministic results and prior data on errors.
 // Only bounded public excerpts are sent, never user snapshots or credentials.
 const evidence=found.evidenceInputs||[];delete found.evidenceInputs;
 const deterministic=[...google.leads,...publicLeads,...(found.publicLeads||[]),...explicitLeads(evidence,fallbackYears,stock)];delete found.publicLeads;
 const missing=fallbackYears.filter(year=>!deterministic.some((x:any)=>x.year===year)&&![...prior,...found.reports].some((r:any)=>r.verified&&r.years.some((y:any)=>y.year===year&&[y.mean,y.median,y.min,y.max,y.reportedValue].some(Number.isFinite))));
 const publicLinks=[...(found.discoveryLinks||[]),...(old?.payload?.discoveryLinks||[])];
 const urlCandidates=selectNewsUrls(publicLinks,stock,missing);
 let aiStatus='not_needed',aiRequests=0,aiLeads=deterministic;
 if(missing.length){
  if(!geminiReady())aiStatus='setup_required';
  else if(!allowPaid)aiStatus='login_required';
  else if(!evidence.length&&!urlCandidates.length)aiStatus='no_evidence';
  else if(Date.now()-lookupStarted>30000)aiStatus='unavailable';
  else {
   try{
    const period=today(),month=period.slice(0,7);
    if(!await budget('gemini:global:day',15,period)||!await budget('gemini:global:month',300,month))aiStatus='free_limit';
    else{
     aiRequests=1;
     const key=Deno.env.get('GEMINI_API_KEY')!;
     const suggested=urlCandidates.length?await geminiReadUrls({key,stock,years:missing,links:urlCandidates}):await geminiRead({key,stock,years:missing,inputs:evidence});
     const dedup=new Map([...aiLeads,...suggested].map((x:any)=>[[x.sourceUrl,x.year,x.eps].join('|'),x]));
     aiLeads=[...dedup.values()];
     aiStatus=suggested.length?'ready':'no_match';
    }
   }catch(error){aiStatus='unavailable';const message=String((error as Error)?.message||'');const safe=/^Gemini (?:URL Context )?HTTP \d{3}$/.test(message)?message:/^Gemini (?:未成功讀取指定公開網址|URL Context 回應不完整|URL Context JSON 格式異常|回應不完整|JSON 格式異常)$/.test(message)?message:'AI 閱讀暫時無法完成';found.failures.push({source:'Gemini AI 閱讀',status:'unverified',reason:safe+'，保留一般搜尋結果。'});}
  }
 }
 const leadMap=new Map<string,any>();
 for(const item of [...(old?.payload?.aiLeads||[]),...aiLeads.map((x:any)=>({...x,observedAt:found.attemptedAt}))]){
  if(item.stockId!==stock.id||item.verified!==false||!Number.isInteger(item.year)||!Number.isFinite(item.eps)||!item.sourceUrl||!item.observedAt||Date.now()-Date.parse(item.observedAt)>30*86400000||!Number.isFinite(Date.parse(item.observedAt)))continue;
  leadMap.set([item.sourceUrl,item.year,item.eps].join('|'),item);
 }
 found.aiLeads=[...leadMap.values()].slice(-24);
 found.aiStatus=aiStatus;found.aiConfigured=geminiReady();found.metrics.aiRequests=aiRequests;found.metrics.aiUrlCandidates=urlCandidates.length;found.metrics.aiEvidenceInputs=evidence.length;
 found.metrics.latencyMs=Math.max(found.metrics.latencyMs||0,Date.now()-Date.parse(found.attemptedAt));
 found.metrics.paidRequests=0;found.metrics.tavilyCreditsReserved=tavilyCount;found.metrics.searchApiCost=0;
 const resultFailures=found.failures.filter((f:any)=>!['Tavily 免費搜尋','Gemini AI 閱讀','SerpApi 免費搜尋','Google AI 摘要','Tavily 公開新聞原文'].includes(f.source));
 for(const r of found.reports){const reportId=await hash(JSON.stringify([r.stockId,r.provider,r.publishedAt,r.sourceUrl,r.years]));await db('pe_eps_reports?on_conflict=report_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({report_id:reportId,stock_id:stock.id,provider:r.provider,published_at:r.publishedAt,obtained_at:r.obtainedAt,payload:r})});}
 for(const year of years)yearAttempts[String(year)]=found.attemptedAt;
 found.yearAttempts=yearAttempts;found.googleAttempts=googleAttempts;found.forecastParserVersion=FORECAST_PARSER_VERSION;
 const searchedYears=[...years];years=requestedYears;found.years=years;found.searchedYears=searchedYears;
 const fetched=found.reports,merged=new Map([...prior,...fetched].map((r:any)=>[`${r.provider}|${r.sourceUrl}|${r.publishedAt}`,r]));found.reports=[...merged.values()];
 const lastSuccessAt=fetched.length?found.attemptedAt:old?.successful_at||null;
 found.yearStates=years.map(year=>({year,status:fetched.some((r:any)=>r.years.some((y:any)=>y.year===year))?'fresh':prior.some((r:any)=>r.years.some((y:any)=>y.year===year))?'cached':!searchedYears.includes(year)?old?.payload?.yearStates?.find((s:any)=>s.year===year)?.status||'not_found':searchStatus([], [year],resultFailures)}));
 if(!fetched.length&&prior.length)found.status=years.every(year=>prior.some((r:any)=>r.years.some((y:any)=>y.year===year)))?'cached':searchStatus(prior,years,resultFailures);
 else found.status=searchStatus(found.reports,years,resultFailures);
 if(found.aiLeads.some((x:any)=>years.includes(x.year))&&!years.every(y=>found.reports.some((r:any)=>r.years.some((f:any)=>f.year===y)))){if(!found.reports.length)found.status='unverified';found.yearStates=found.yearStates.map((s:any)=>s.status!=='fresh'&&s.status!=='cached'&&found.aiLeads.some((x:any)=>x.year===s.year)?{...s,status:'unverified'}:s);}
 // Preserve earlier discovery links when a later request hits rate limits or times out.
 const linkMap=new Map<string,any>();
 for(const item of [...(old?.payload?.discoveryLinks||[]),...(found.discoveryLinks||[])]){
  if(!item?.url||typeof item.url!=='string')continue;
  const previous=linkMap.get(item.url);
  linkMap.set(item.url,{...previous,...item,searchYears:[...new Set([...(previous?.searchYears||[]),...(item.searchYears||[])])]});
 }
 found.discoveryLinks=[...linkMap.values()].slice(-36);
 const payload={...found,lastSuccessAt,cached:found.status==='cached',paidSearchEnabled:false,tavilyEnabled:!!tavilySearch,tavilyFallback:found.failures.some((f:any)=>f.source==='Tavily 免費搜尋')};
 await db('pe_eps_cache?on_conflict=stock_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({stock_id:stock.id,stock,years,payload,attempted_at:found.attemptedAt,successful_at:lastSuccessAt})});
 await db('pe_eps_runs',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({stock_id:stock.id,mode,status:found.status,latency_ms:found.metrics.latencyMs,requests:found.metrics.requests,paid_requests:0,failures:found.failures,queries:found.queries})});
 return payload;
}
Deno.serve(async req=>{
 const requestOrigin=req.headers.get('origin')||'',allowed=['https://a0975223870-tech.github.io','http://127.0.0.1:4185','http://localhost:4185'],headers={...cors,'Access-Control-Allow-Origin':allowed.includes(requestOrigin)?requestOrigin:allowed[0]};
 const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return response({error:'請使用POST'},405);
 if(req.headers.get('apikey')!==PUBLIC_KEY)return response({error:'連線金鑰無效'},401);
 try{
  const text=await req.text();if(text.length>8000)return response({error:'查詢內容過長'},413);const body=JSON.parse(text),mode=['normal','deep','missing','cached','scheduled','health'].includes(body.mode)?body.mode:'normal';
  if(mode==='health'){
   const result:any={ready:true,paidSearchConfigured:false,tavilyConfigured:!!Deno.env.get('TAVILY_API_KEY'),geminiConfigured:!!Deno.env.get('GEMINI_API_KEY'),geminiEnabled:geminiReady(),geminiModel:GEMINI_MODEL,geminiLimits:{daily:15,monthly:300},tavilyLimits:{monthly:900,daily:90,actorDaily:null},authenticatedDailyRuns:120,automaticCacheDays:7,missingRetryMinutes:30,forecastParserVersion:FORECAST_PARSER_VERSION,serpapiConfigured:googleReady(),serpapiLimits:{daily:16,monthly:225,maxPerLookup:2},limits:await limits()};
   // Only the existing internal cron credential can request account-level diagnostics.
   const secret=req.headers.get('x-pe-cron-secret'),key=Deno.env.get('TAVILY_API_KEY');
   if(secret&&key){const expected=(await db('pe_eps_config?name=eq.cron_sha256&select=value'))[0]?.value;
    if(expected&&await hash(secret)===expected){
     const u=await fetch('https://api.tavily.com/usage',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(6000)});
     result.tavilyUsageStatus=u.status;
     if(u.ok){const v=await u.json(),a=v?.account,k=v?.key;
      result.tavilyUsage={plan:a?.current_plan,planUsage:a?.plan_usage,planLimit:a?.plan_limit,paygoUsage:a?.paygo_usage,paygoLimit:a?.paygo_limit,keyUsage:k?.usage,keyLimit:k?.limit};}
    }
   }
   return response(result);
  }
  if(mode==='scheduled'){
   const secret=req.headers.get('x-pe-cron-secret'),expected=(await db('pe_eps_config?name=eq.cron_sha256&select=value'))[0]?.value;
   if(!secret||!expected||await hash(secret)!==expected)return response({error:'排程驗證失敗'},403);
   const settings=await limits(),stocks=await db(`pe_eps_cache?select=stock_id,stock,years&order=attempted_at.asc.nullsfirst&limit=${Math.min(20,settings.daily_stocks)}`);
   const job=(async()=>{const start=Date.now();for(let i=0;i<stocks.length&&Date.now()-start<95000;i+=2)await Promise.all(stocks.slice(i,i+2).map((s:any)=>run(s.stock,s.years,'normal','scheduled')));})();
   EdgeRuntime.waitUntil(job);return response({scheduled:true,stocks:stocks.length});
  }
  const stock=body.stock,years=[...new Set((body.years||[]).map(Number))].filter((n:any)=>Number.isInteger(n)&&n>90&&n<300).slice(0,3) as number[];
  if(!stock||!/^\d{4,6}[A-Z]{0,2}$/.test(stock.id)||!years.length)return response({error:'股票與民國年度格式無效'},400);
  let uid=null;const auth=req.headers.get('authorization');if(auth?.startsWith('Bearer eyJ')){const r=await fetch(API+'/auth/v1/user',{headers:{apikey:PUBLIC_KEY,Authorization:auth}});if(r.ok)uid=(await r.json()).id;}
  const actor=uid||await hash(req.headers.get('x-forwarded-for')?.split(',')[0]||'anonymous');
  const issuer=mode==='cached'?{id:stock.id,name:stock.id}:await publicCompany(stock.id);
  const internalSecret=req.headers.get('x-pe-cron-secret');
  const internalExpected=internalSecret?(await db('pe_eps_config?name=eq.cron_sha256&select=value'))[0]?.value:null;
  const internal=!!(internalSecret&&internalExpected&&await hash(internalSecret)===internalExpected);
  return response(await run(issuer,years,mode,actor,!!uid||internal));
 }catch(error){console.error('EPS search failure',String(error));return response({status:'connection_error',error:'法人搜尋服務暫時無法完成，原有有效參考資料保留。'},503);}
});
