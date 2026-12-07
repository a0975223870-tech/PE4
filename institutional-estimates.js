const validDate = value => typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const MAX_INSTITUTIONS=5;
export const FORECAST_LOOKBACK_DAYS=365;
export function forecastDateWindow(asOf=today()){
 if(!validDate(asOf))throw Error('法人預估查詢基準日無效');
 const from=new Date(`${asOf}T00:00:00Z`);from.setUTCDate(from.getUTCDate()-FORECAST_LOOKBACK_DAYS);
 return {from:from.toISOString().slice(0,10),to:asOf,days:FORECAST_LOOKBACK_DAYS};
}
export function institutionForecast(feed,stockId,year,asOf=today()){
 const rejected=[],firms=new Map(),window=forecastDateWindow(asOf);year=Number(year);
 for(const r of feed?.records||[]){
  if(!r||typeof r!=='object')continue;
  if(String(r.stockId)!==String(stockId)||Number(r.year)!==year)continue;
  let source;try{source=new URL(r.sourceUrl)}catch{}
  const reason=r.reviewed!==true?'來源尚未核對':r.metric!=='annual-eps'||r.currency!=='TWD'?'不是新台幣年度EPS':!Number.isFinite(r.eps)?'缺少明確EPS':!validDate(r.reportDate)||r.reportDate>asOf?'預估日期無效':!validDate(r.verifiedAt)||r.verifiedAt>asOf?'核對日期無效':typeof r.institutionId!=='string'||!r.institutionId.trim()||typeof r.institution!=='string'||!r.institution.trim()||/^(?:法人|外資|投信|本土投顧|分析師|市場共識|FactSet|Yahoo共識)$/.test(r.institution.trim())?'未具名機構':!source||source.protocol!=='https:'||source.username||source.password?'來源網址無效':'';
  if(reason){rejected.push({institution:r.institution||'未具名',reason});continue;}
  if(r.reportDate<window.from){rejected.push({institution:r.institution,reason:'公開預估資料日超過近一年範圍'});continue;}
  const key=r.institutionId.trim().toLowerCase();if(!firms.has(key))firms.set(key,[]);firms.get(key).push({...r,sourceUrl:source.href});
 }
 const latest=[];
 for(const list of firms.values()){
  list.sort((a,b)=>b.reportDate.localeCompare(a.reportDate)||b.verifiedAt.localeCompare(a.verifiedAt)||a.sourceUrl.localeCompare(b.sourceUrl));
  const newest=list.filter(r=>r.reportDate===list[0].reportDate);
  if(new Set(newest.map(r=>r.eps)).size>1){rejected.push({institution:list[0].institution,reason:'同一機構同日EPS不一致，暫不納入'});continue;}
  latest.push(list[0]);
 }
 latest.sort((a,b)=>b.reportDate.localeCompare(a.reportDate)||a.institutionId.localeCompare(b.institutionId));
 const records=latest.slice(0,MAX_INSTITUTIONS),count=records.length,average=count?records.reduce((n,r)=>n+r.eps,0)/count:null;
 return {stockId:String(stockId),year,records,count,average,rejected,availableInstitutions:latest.length,updatedAt:feed?.updatedAt||'',coverageNote:feed?.coverageNote||'採近一年公開報導；同機構、同年度取最近一筆，最多五家平均。',oldestDate:records.at(-1)?.reportDate||'',asOf,window};
}
let feedPromise;
export async function loadInstitutionFeed(force=false){
 if(force||!feedPromise)feedPromise=fetch(new URL('./institutional-eps.json',import.meta.url),{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('公開法人EPS參考資料暫時無法取得');const feed=await r.json();if(feed.schema!=='pe-lab/institutional-eps/1'||!Array.isArray(feed.records)||feed.records.length>20000)throw Error('法人EPS來源格式不正確');return feed;}).catch(e=>{feedPromise=null;throw e});
 return feedPromise;
}
export async function forecastsForExport(snapshot,force=false){
 try{const feed=await loadInstitutionFeed(force);return(snapshot.inputs?.forecasts||[]).map(f=>institutionForecast(feed,snapshot.stock.id,f.year));}
 catch(error){return(snapshot.inputs?.forecasts||[]).map(f=>({...institutionForecast(null,snapshot.stock.id,f.year),error:error.message}));}
}
