import {searchEPS} from './search.js';
import {searchStatus} from '../../../public/eps-engine.js';
import {PUBLIC_KEY} from './public-key.ts';
import {publicCompany} from './company.js';
const API=Deno.env.get('SUPABASE_URL')!,KEY=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const cors={'Access-Control-Allow-Origin':'https://a0975223870-tech.github.io','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,x-pe-cron-secret','Access-Control-Allow-Methods':'POST,OPTIONS','Content-Type':'application/json'};
async function db(path:string,options:any={}){const r=await fetch(`${API}/rest/v1/${path}`,{...options,headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,'Content-Type':'application/json',Prefer:'return=representation',...options.headers}});if(!r.ok)throw Error(`參考庫讀寫失敗（${r.status}）`);const body=await r.text();return body?JSON.parse(body):null;}
const hash=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
async function budget(bucket:string,limit:number){return await db('rpc/pe_eps_take_budget',{method:'POST',body:JSON.stringify({p_bucket:bucket,p_period:today(),p_limit:limit})});}
async function limits(){return(await db('pe_eps_config?name=eq.limits&select=value'))[0].value;}
async function run(stock:any,years:number[],mode:string,actor:string,allowPaid=false){
 const settings=await limits(),old=(await db(`pe_eps_cache?stock_id=eq.${stock.id}&select=*`))[0];
 const prior=(await db(`pe_eps_reports?stock_id=eq.${stock.id}&select=payload&order=published_at.desc&limit=150`)).map((r:any)=>r.payload).filter((r:any)=>Date.parse(r.publishedAt)<=Date.now()&&Date.now()-Date.parse(r.publishedAt)<=365*86400000);
 if(mode==='cached'||(mode==='normal'&&old?.successful_at&&years.every(y=>prior.some((r:any)=>r.years.some((f:any)=>f.year===y)))&&Date.now()-Date.parse(old.attempted_at||0)<settings.cache_minutes*60000))return{...(old?.payload||{stock,years,reports:prior,failures:[]}),years,reports:prior,status:prior.length?'cached':old?.payload?.status||'not_found',yearStates:years.map(year=>({year,status:prior.some((r:any)=>r.years.some((f:any)=>f.year===year))?'cached':old?.payload?.yearStates?.find((s:any)=>s.year===year)?.status||'not_found'})),lastSuccessAt:old?.successful_at||null,cached:true,metrics:{requests:0,paidRequests:0,searchApiCost:0,latencyMs:0}};
 if(!await budget('global:free',settings.daily_free_runs)||!await budget('actor:'+actor,settings.actor_daily_runs))return{stock,years,reports:prior,status:'quota_exceeded',cached:!!prior.length,lastSuccessAt:old?.successful_at||null,failures:[{source:'搜尋額度',status:'quota_exceeded',reason:'已達今日更新上限，保留上次有效資料'}]};
 let paidCount=0;const brave=Deno.env.get('BRAVE_SEARCH_API_KEY'),tavily=Deno.env.get('TAVILY_API_KEY');
 const paidSearch=allowPaid&&(brave||tavily)?async(query:string)=>{
  if(!await budget('global:paid',settings.daily_paid_requests))throw Object.assign(Error('付費搜尋額度未啟用或今日額度用盡'),{status:'quota_exceeded'});paidCount++;
  const r=brave?await fetch('https://api.search.brave.com/res/v1/web/search?'+new URLSearchParams({q:query,count:'8'}),{headers:{'X-Subscription-Token':brave},signal:AbortSignal.timeout(8000)}):await fetch('https://api.tavily.com/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:tavily,query,max_results:8,search_depth:'basic',include_raw_content:false}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Object.assign(Error(`搜尋API HTTP ${r.status}`),{status:r.status===429?'quota_exceeded':'connection_error'});const json=await r.json();return brave?json.web?.results||[]:json.results||[];
 }:null;
 let found;
 try{found=await searchEPS({stock,years,mode,maxRequests:mode==='deep'?30:18,paidSearch});}catch(error){found={stock,years,reports:[],status:'connection_error',failures:[{source:'搜尋服務',status:'connection_error',reason:String(error)}],queries:[],attemptedAt:new Date().toISOString(),metrics:{requests:0,latencyMs:0,paidRequests:0,searchApiCost:0}};}
 found.metrics.paidRequests=paidCount;found.metrics.searchApiCost=paidCount?null:0;
 for(const r of found.reports){const reportId=await hash(JSON.stringify([r.stockId,r.provider,r.publishedAt,r.sourceUrl,r.years]));await db('pe_eps_reports?on_conflict=report_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({report_id:reportId,stock_id:stock.id,provider:r.provider,published_at:r.publishedAt,obtained_at:r.obtainedAt,payload:r})});}
 const fetched=found.reports,merged=new Map([...prior,...fetched].map((r:any)=>[`${r.provider}|${r.sourceUrl}|${r.publishedAt}`,r]));found.reports=[...merged.values()];
 const lastSuccessAt=fetched.length?found.attemptedAt:old?.successful_at||null;
 found.yearStates=years.map(year=>({year,status:fetched.some((r:any)=>r.years.some((y:any)=>y.year===year))?'fresh':prior.some((r:any)=>r.years.some((y:any)=>y.year===year))?'cached':searchStatus([], [year],found.failures)}));
 if(!fetched.length&&prior.length)found.status='cached';
 const payload={...found,lastSuccessAt,cached:found.status==='cached',paidSearchEnabled:!!paidSearch};
 await db('pe_eps_cache?on_conflict=stock_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({stock_id:stock.id,stock,years,payload,attempted_at:found.attemptedAt,successful_at:lastSuccessAt})});
 await db('pe_eps_runs',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({stock_id:stock.id,mode,status:found.status,latency_ms:found.metrics.latencyMs,requests:found.metrics.requests,paid_requests:paidCount,failures:found.failures,queries:found.queries})});
 return payload;
}
Deno.serve(async req=>{
 const requestOrigin=req.headers.get('origin')||'',allowed=['https://a0975223870-tech.github.io','http://127.0.0.1:4185','http://localhost:4185'],headers={...cors,'Access-Control-Allow-Origin':allowed.includes(requestOrigin)?requestOrigin:allowed[0]};
 const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return response({error:'請使用POST'},405);
 if(req.headers.get('apikey')!==PUBLIC_KEY)return response({error:'連線金鑰無效'},401);
 try{
  const text=await req.text();if(text.length>8000)return response({error:'查詢內容過長'},413);const body=JSON.parse(text),mode=['normal','deep','missing','cached','scheduled','health'].includes(body.mode)?body.mode:'normal';
  if(mode==='health')return response({ready:true,paidSearchConfigured:!!(Deno.env.get('BRAVE_SEARCH_API_KEY')||Deno.env.get('TAVILY_API_KEY')),limits:await limits()});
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
  return response(await run(issuer,years,mode,actor,!!uid));
 }catch(error){console.error('EPS search failure',String(error));return response({status:'connection_error',error:'法人搜尋服務暫時無法完成，原有有效參考資料保留。'},503);}
});
