// Pure source parsers shared by the browser, tests and the cloud search service.
export const EPS_METRICS=['median','mean','max','min'];
export const EPS_LABELS={median:'中位數',mean:'平均值',max:'最高值',min:'最低值'};
export const EPS_STATUS_LABELS={fresh:'已取得本次來源資料',partial:'已取得部分年度資料',cached:'使用歷史快取資料',not_found:'搜尋未發現有效資料',connection_error:'網站連線失敗',parse_error:'網頁解析失敗',quota_exceeded:'API或更新額度不足',unverified:'資料來源尚未驗證'};
export const SOURCE_HOSTS=['news.cnyes.com','m.cnyes.com','gfe-desktop.cnyes.com','www.moneydj.com','www.cmoney.tw','money.udn.com','www.ctee.com.tw','www.chinatimes.com','www.investor.com.tw','www.factset.com','tw.stock.yahoo.com','tw.news.yahoo.com'];
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
export const cleanText=value=>String(value??'').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,v)=>{const n=v[0].toLowerCase()==='x'?parseInt(v.slice(1),16):Number(v);return n>0&&n<=0x10ffff?String.fromCodePoint(n):''}).replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_,k)=>ENT[k]).replace(/\s+/g,' ').trim();
export function rocYear(value){const m=cleanText(value).normalize('NFKC').match(/(?:民國\s*)?(20\d{2}|1\d{2})\s*年?/);if(!m)return null;const n=Number(m[1]);return n>=2000?n-1911:n;}
export function epsNumber(value){
 const text=cleanText(value).normalize('NFKC').replaceAll(',','').replace(/[−﹣]/g,'-');
 const m=text.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*\(\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*\))?\s*(?:元)?$/);
 return m?{value:Number(m[1]),previous:m[2]===undefined?null:Number(m[2])}:null;
}
export function safeSourceUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&SOURCE_HOSTS.includes(u.hostname)?u.href:null;}catch{return null;}}
export function metricStats(values){const xs=values.filter(Number.isFinite).sort((a,b)=>a-b),n=xs.length;return n?{median:n%2?xs[(n-1)/2]:(xs[n/2-1]+xs[n/2])/2,mean:xs.reduce((a,b)=>a+b,0)/n,min:xs[0],max:xs.at(-1)}:{median:null,mean:null,min:null,max:null};}
export function searchQueries(stock,years,mode='normal'){
 const id=stock.id,name=stock.name||id,english=stock.englishName||'',queries=[`${id} ${name} FactSet EPS`,`${name} 法人預估 EPS 券商研究報告`];
 for(const y of years)queries.push(`${id} ${name} ${y+1911} ${y}年 EPS 預估 法人獲利預估`);
 if(mode==='deep')queries.push(`${id} EPS 上修 下修`,`${english||name} ${id} Earnings Consensus EPS Forecast`,`${name} 研究報告 每股盈餘 預估`);
 return [...new Set(queries)];
}
function articleBody(html){
 const next=String(html).match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
 if(next){try{const root=JSON.parse(next[1]),queue=[root];let scanned=0;while(queue.length&&scanned++<6000){const v=queue.shift();if(!v||typeof v!=='object')continue;for(const [k,x]of Object.entries(v)){if(typeof x==='string'&&/content|body/i.test(k)&&/市場預估\s*EPS/i.test(cleanText(x))&&/<table/i.test(x))return x;if(x&&typeof x==='object')queue.push(x);}}}catch{}}
 return String(html);
}
function publication(html){
 const meta=html.match(/<meta[^>]+(?:property|name)=["'](?:article:published_time|pubdate|datePublished)["'][^>]+content=["']([^"']+)/i)||html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']article:published_time/i);
 let raw=meta?.[1]||html.match(/"datePublished"\s*:\s*"([^"']+)"/)?.[1]||html.match(/<time[^>]+datetime=["']([^"']+)/i)?.[1];
 if(raw&&!Number.isNaN(Date.parse(raw)))return new Date(raw).toISOString();
 const plain=cleanText(html),m=plain.match(/(?:新聞中心|發布時間|發佈時間|更新時間|刊登時間)[^\d]{0,12}(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日|號)?\s*(?:(\d{1,2})[:點](\d{2}))?/);
 if(!m)return null;raw=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}T${(m[4]||'00').padStart(2,'0')}:${m[5]||'00'}:00+08:00`;return Number.isNaN(Date.parse(raw))?null:new Date(raw).toISOString();
}
const rowMetric=text=>/最高(?:值|估值)?/.test(text)?'max':/最低(?:值|估值)?/.test(text)?'min':/中位數/.test(text)?'median':/平均(?:值|數)?/.test(text)?'mean':null;
// A plain number in a title can be a price, not a ticker. Require issuer identity.
export function matchesEPSIssuer(title,stock){
 const t=cleanText(title).normalize('NFKC'),id=String(stock?.id??'').toUpperCase(),name=String(stock?.name??'').normalize('NFKC').trim();
 if(!/^\d{4,6}[A-Z]{0,2}$/.test(id))return false;
 // Reject titles referring to a different explicit ticker or multiple issuers.
 const tickers=[...t.matchAll(/(?:^|[^0-9A-Za-z])(\d{4,6}[A-Z]{0,2})(?:\s*[-.]\s*(?:TW|TWO)\b|(?=\s*\)))/gi)].map(m=>m[1].toUpperCase());
 if(tickers.length)return tickers.every(v=>v===id);
 // No explicit ticker: accept the resolved, nonnumeric issuer name in title.
 return !!name&&name!==id&&!/^\d+$/.test(name)&&t.includes(name);
}
// Explicit year/value pairs only; never infer missing annual values.
function explicitProseReports({raw,stock,publishedAt,sourceUrl,sourceTitle,obtainedAt}){
 const base=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric'}).format(new Date(publishedAt)))-1911;
 const firm='(?:摩根士丹利|摩根大通|高盛|瑞銀|美銀|花旗|里昂|匯豐|滙豐|麥格理|野村|[\\p{Script=Han}]{2,8}(?:證券|投顧|投信))';
 const anon='(?:未具名法人|不具名法人|本土投顧|國內投顧|本土券商|外資券商|某券商|某投顧|法人|券商)';
 const yt='(?:(?:20\\d{2}|1\\d{2})(?:年(?:度)?)?|今年|明年|後年)',num='[+-]?\\d+(?:\\.\\d+)?',sep='(?:、|，|,|及|和|與|以及)';
 const lead='(?:^|[，,；;。！？：:\\s])('+anon+'|'+firm+')(?:指出|表示|報告指出|在報告中)?[，,：:\\s]*(?:預估|預測|估計|預期)[\\s：:]*';
 const metric='(?:EPS|每股(?:純益|盈餘|獲利))';
 const list=new RegExp(lead+'('+yt+'(?:\\s*'+sep+'\\s*'+yt+'){1,4})\\s*'+metric+'\\s*(?:分別|依序)(?:為|達|是)\\s*('+num+'\\s*元?(?:\\s*'+sep+'\\s*'+num+'\\s*元?){0,3}\\s*'+sep+'\\s*'+num+'\\s*元)(?![\\d.])','giu');
 const single=new RegExp(lead+'('+yt+')\\s*'+metric+'\\s*(?:為|達|是|可達|將達|上看)\\s*('+num+')\\s*元(?![\\d.])','giu');
 const parseYear=t=>['今年','明年','後年'].includes(t)?base+['今年','明年','後年'].indexOf(t):rocYear(t);
 const blocked=/單季|累計|近四季|TTM|[QＱ][1-4]|第?[一二三四1-4]季|前[一二三四1234]季|上半年|下半年|美元|美金|人民幣|港幣|ADR|實際EPS|稀釋後/i;
 const groups=new Map();
 for(const match of String(raw).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)){
  const p=cleanText(match[1]).normalize('NFKC');
  const ids=[...p.matchAll(/(?:^|[^0-9A-Za-z])(\d{4,6}[A-Z]{0,2})(?:\s*[-.]\s*(?:TW|TWO)\b|(?=\s*\)))/gi)].map(x=>x[1].toUpperCase());
  if(ids.some(id=>id!==String(stock.id)))continue;
  for(const sentence of p.split(/[。！？；;\n]/u)){
   if(!sentence||blocked.test(sentence))continue;
   for(const [pattern,isList] of [[list,true],[single,false]])for(const m of sentence.matchAll(pattern)){
    const attribution=m[1],anonymous=new RegExp('^'+anon+'$','u').test(attribution);
    const institution=attribution.replace(/^(?:根據|國內|本土|據)+/u,'').trim();
    if(!anonymous&&(!institution||/某|未具名|不具名|一家|多家/.test(institution)||/^(?:法人|外資|投信|投顧|證券|分析師|券商)$/.test(institution)))continue;
    const tokens=isList?[...m[2].matchAll(new RegExp(yt,'gu'))].map(x=>x[0]):[m[2]],ys=tokens.map(parseYear);
    const values=isList?[...m[3].matchAll(new RegExp(num,'g'))].map(x=>Number(x[0])):[Number(m[3])];
    if(ys.length!==values.length||new Set(ys).size!==ys.length||ys.some(y=>!Number.isInteger(y)||y<base||y>base+5)||!values.every(Number.isFinite))continue;
    // Do not accept a partial match of an even longer numeric list.
    if(isList&&/^\s*(?:、|，|,|及|和|與|以及)\s*[+-]?\d/.test(sentence.slice(m.index+m[0].length)))continue;
    const provider=anonymous?'未具名法人（媒體引述）':institution,kind=anonymous?'reported':'named',key=kind+'|'+provider;
    const group=groups.get(key)||{provider,type:kind,values:new Map(),conflicts:new Set()};
    for(let i=0;i<ys.length;i++){const y=ys[i],v=values[i],old=group.values.get(y);if(old&&old.value!==v)group.conflicts.add(y);else group.values.set(y,{value:v,evidence:m[0].trim().slice(0,180)});}
    groups.set(key,group);
   }
  }
 }
 return [...groups.values()].map(g=>({stockId:stock.id,stockName:stock.name,provider:g.provider,type:g.type,publishedAt,sourceUrl,sourceTitle,obtainedAt,metric:'annual-eps',currency:'TWD',years:[...g.values].filter(([year])=>!g.conflicts.has(year)).map(([year,{value,evidence}])=>g.type==='reported'?{year,reportedValue:value,median:null,mean:null,min:null,max:null,previous:{},evidence:[evidence]}:{year,median:value,mean:value,min:value,max:value,previous:{},evidence:[evidence]}),verified:true})).filter(r=>r.years.length);
}
export function parseEPSArticle({html,url,stock,obtainedAt=new Date().toISOString(),publicationOverride=null}){
 const sourceUrl=safeSourceUrl(url),errors=[];if(!sourceUrl)return{reports:[],errors:['來源網址尚未驗證']};
 const title=cleanText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'');
 const raw=articleBody(html),plain=cleanText(raw),publishedAt=publication(html)||publicationOverride;
 if(!matchesEPSIssuer(title,stock))return{reports:[],errors:['文章標的不符：股票代號或公司名稱未通過驗證']};
 if(!publishedAt||!Number.isFinite(Date.parse(publishedAt)))return{reports:[],errors:['缺少可核對發布日期']};
 const age=Date.parse(obtainedAt)-Date.parse(publishedAt);if(age<0||age>365*86400000)return{reports:[],errors:['報導日期不在近一年範圍']};
 const providerText=title+' '+plain.slice(0,4500),provider=/Fact\s*Set/i.test(providerText)?'FactSet':/Refinitiv|LSEG/i.test(providerText)?'LSEG/Refinitiv':/Bloomberg|彭博/i.test(providerText)?'Bloomberg':null,reports=[],years=new Map();
 for(const match of raw.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
  const prefix=cleanText(raw.slice(Math.max(0,match.index-500),match.index)),context=prefix.slice(-160);
  if(!/(?:市場|法人|分析師|全年)?\s*(?:預估|預測)\s*EPS|EPS\s*(?:預估|預測)/i.test(context)||/(?:市場預估營收|歷史獲利|單季|累計|近四季|TTM)[^。]*$/i.test(context))continue;
  const rows=[...match[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c=>cleanText(c[1])));
  const head=rows.find(r=>r.slice(1).some(c=>rocYear(c)!==null));if(!head)continue;
  const columns=head.slice(1).map(rocYear);if(new Set(columns.filter(Boolean)).size!==columns.filter(Boolean).length){errors.push('表格年度重複');continue;}
  for(const row of rows){const metric=rowMetric(row[0]||'');if(!metric)continue;columns.forEach((year,i)=>{if(!year)return;const n=epsNumber(row[i+1]);if(!n)return;const item=years.get(year)||{year,median:null,mean:null,max:null,min:null,previous:{},evidence:[]};item[metric]=n.value;if(n.previous!==null)item.previous[metric]=n.previous;item.evidence.push(`${row[0]} ${head[i+1]} ${row[i+1]}`);years.set(year,item);});}
 }
 if(years.size&&provider){
  const values=[...years.values()].filter(y=>[y.median,y.mean,y.min,y.max].some(Number.isFinite)&&!(Number.isFinite(y.min)&&Number.isFinite(y.max)&&y.min>y.max));
  for(const y of values)for(const m of ['median','mean'])if(Number.isFinite(y[m])&&((Number.isFinite(y.min)&&y[m]<y.min)||(Number.isFinite(y.max)&&y[m]>y.max))){errors.push(`${y.year}年統計區間矛盾`);y[m]=null;}
  if(values.length)reports.push({stockId:stock.id,stockName:stock.name,provider,type:'consensus',publishedAt,sourceUrl,sourceTitle:title,obtainedAt,metric:'annual-eps',currency:'TWD',analystCount:Number(plain.match(/共\s*(\d+)\s*位分析師/)?.[1])||null,years:values,verified:true});
 }else if(years.size)errors.push('表格共識供應商未具名');
 if(!reports.length){
  const firm='(?:[\\p{Script=Han}]{2,10}(?:證券|投顧|投信)|摩根士丹利|摩根大通|高盛|瑞銀|美銀|花旗|里昂|匯豐|滙豐|麥格理|野村)',yearToken='(?:20\\d{2}|1\\d{2})年(?:度)?|今年|明年|後年';
  const pattern=new RegExp(`(${firm})[^。！？]{0,40}?(?:預估|預測|估計|預期)[^。！？]{0,25}?(${yearToken})[^。！？]{0,45}?(?:EPS|每股(?:純益|盈餘|獲利))[^0-9+\\-。！？]{0,12}([+-]?\\d+(?:\\.\\d+)?)\\s*元`,'giu');
  // Explicitly ordered multi-year EPS ranges; no inferred or missing values.
  const namedInstitution=raw=>{const name=raw.replace(/^(?:根據|報導指出|國內|本土|據)+/u,'').trim();return !name||/某|未具名|不具名|一家|多家/.test(name)||/^(?:法人|外資|投信|投顧|證券|分析師|市場共識|外資券商|本國券商|券商)$/.test(name)?null:name;};
  const annualValue=(year,value,evidence)=>({year,median:value,mean:value,min:value,max:value,previous:{},evidence:[evidence]});
  const rangePattern=new RegExp('('+firm+')[^。！？；]{0,30}?(?:預估|預測|估計|預期)[^。！？；]{0,40}?((?:20\\d{2}|1\\d{2}))\\s*年?\\s*(?:至|到|[-–—～~])\\s*((?:20\\d{2}|1\\d{2}))\\s*年(?:度)?([^。！？；]{0,160}?)(?:EPS|每股(?:純益|盈餘|獲利))\\s*(?:分別(?:為|達|是)|依序(?:為|達|是))\\s*([+-]?\\d+(?:\\.\\d+)?\\s*元?(?:\\s*(?:、|，|,|及|和|與|以及)\\s*[+-]?\\d+(?:\\.\\d+)?\\s*元?){1,5})(?![\\d.])','giu');
  const matchedRanges=[];
  for(const match of plain.matchAll(rangePattern)){
   const institution=namedInstitution(match[1]),from=rocYear(match[2]),to=rocYear(match[3]);
   const nums=[...match[5].matchAll(/[+-]?\d+(?:\.\d+)?/g)].map(m=>Number(m[0]));
   if(!institution||!from||!to||to-from<1||to-from>4||nums.length!==to-from+1||!nums.every(Number.isFinite)||/單季|累計|近四季|TTM|[QＱ][1-4]|第?[一二三四1-4]季|前[一二三四1234]季|上半年|下半年/i.test(match[0]))continue;
   const evidence=match[0].slice(0,160),values=nums.map((v,i)=>annualValue(from+i,v,evidence));
   reports.push({stockId:stock.id,stockName:stock.name,provider:institution,type:'named',publishedAt,sourceUrl,sourceTitle:title,obtainedAt,metric:'annual-eps',currency:'TWD',years:values,verified:true});
   matchedRanges.push([match.index,match.index+match[0].length]);
  }
  for(const match of plain.matchAll(pattern)){
   if(/分別|依序/.test(match[0])||matchedRanges.some(([start,end])=>match.index>=start&&match.index<end)||/單季|累計|近四季|TTM|[QＱ][1-4]|第?[一二三四1-4]季|前[一二三四1234]季|上半年|下半年|(?:20\d{2}|1\d{2})\s*年?\s*(?:至|到|[-–—～~])\s*(?:20\d{2}|1\d{2})\s*年/i.test(match[0]))continue;
   const base=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric'}).format(new Date(publishedAt)))-1911,token=match[2],year=/今年|明年|後年/.test(token)?base+(['今年','明年','後年'].indexOf(token)):rocYear(token),value=Number(match[3]);
   if(!year||!Number.isFinite(value))continue;
   const institution=namedInstitution(match[1]);
   if(!institution)continue;
   reports.push({stockId:stock.id,stockName:stock.name,provider:institution,type:'named',publishedAt,sourceUrl,sourceTitle:title,obtainedAt,metric:'annual-eps',currency:'TWD',years:[{year,median:value,mean:value,min:value,max:value,previous:{},evidence:[match[0].slice(0,160)]}],verified:true});
  }
 }
 if(!reports.some(r=>r.type==='consensus')){
  const prose=explicitProseReports({raw,stock,publishedAt,sourceUrl,sourceTitle:title,obtainedAt});
  const grouped=new Map();
  for(const r of [...reports,...prose]){
   const key=r.type+'|'+r.provider,g=grouped.get(key)||{report:r,years:new Map(),conflicts:new Set()};
   for(const y of r.years){const old=g.years.get(y.year),v=y.reportedValue??y.median,prev=old?.reportedValue??old?.median;
    if(old&&prev!==v)g.conflicts.add(y.year);else g.years.set(y.year,y);
   }grouped.set(key,g);
  }
  reports.splice(0,reports.length,...[...grouped.values()].map(g=>({...g.report,years:[...g.years.values()].filter(y=>!g.conflicts.has(y.year))})).filter(r=>r.years.length));
 }
 if(!reports.length)errors.push('未找到可驗證的全年EPS預估表格、具名機構或明確媒體引述');
 return{reports,errors};
}
export function namedReport(model,stock){
 const years=model.count?[{year:model.year,...metricStats(model.records.map(r=>r.eps)),previous:{},evidence:[]}]:[];
 return{stockId:stock.id,stockName:stock.name,provider:'具名券商集合',type:'named',publishedAt:model.records[0]?.reportDate?model.records[0].reportDate+'T00:00:00+08:00':null,obtainedAt:model.updatedAt||null,sourceUrl:model.records[0]?.sourceUrl||null,sourceTitle:'近一年具名券商預估',years,institutions:model.records,verified:!!model.count};
}
export function chooseReport(reports,year,preferred){
 const rank=r=>r.type==='consensus'?0:r.provider==='具名券商集合'?1:r.type==='named'?2:3;
 return reports.filter(r=>r.verified&&r.years.some(y=>y.year===year)&&(preferred?r.provider===preferred:true)).sort((a,b)=>rank(a)-rank(b)||String(b.publishedAt).localeCompare(String(a.publishedAt)))[0]||null;
}
export function referenceValue(report,year,metric='median'){const y=report?.years.find(y=>y.year===year);return report?.type==='reported'?y?.reportedValue??null:y?.[EPS_METRICS.includes(metric)?metric:'median']??null;}
export function revisionHistory(reports,year,provider,metric='median'){
 const list=reports.filter(r=>r.verified&&r.provider===provider&&r.provider!=='具名券商集合'&&r.type!=='reported'&&Number.isFinite(referenceValue(r,year,metric))).sort((a,b)=>String(a.publishedAt).localeCompare(String(b.publishedAt))),out=[];
 for(let i=0;i<list.length;i++){const r=list[i],y=r.years.find(y=>y.year===year),value=y[metric],previous=i?referenceValue(list[i-1],year,metric):y.previous?.[metric];if(Number.isFinite(previous)&&value!==previous)out.push({year,provider,metric,previous,value,change:value-previous,direction:value>previous?'up':'down',publishedAt:r.publishedAt,previousDate:i?list[i-1].publishedAt:null,sourceUrl:r.sourceUrl});}
 return out.reverse();
}
export function mergeNamedEstimates(legacy,reports,year){
 const key=name=>name.replace(/(?:綜合)?證券|投顧|投信/g,'').trim(),firms=new Map();
 const records=[...(legacy.records||[]),...reports.filter(r=>r.type==='named'&&r.provider!=='具名券商集合'&&r.verified&&r.years.some(y=>y.year===year)).map(r=>({stockId:r.stockId,year,institutionId:key(r.provider),institution:r.provider,eps:referenceValue(r,year),reportDate:r.publishedAt.slice(0,10),publishedAt:r.publishedAt,sourceUrl:r.sourceUrl,publisher:new URL(r.sourceUrl).hostname,sourceKind:'具名機構全年EPS預估',verifiedAt:r.obtainedAt.slice(0,10)}))];
 for(const r of records){const k=key(r.institution),old=firms.get(k);if(Number.isFinite(r.eps)&&(!old||String(r.publishedAt||r.reportDate)>String(old.publishedAt||old.reportDate)))firms.set(k,r);}
 const selected=[...firms.values()].sort((a,b)=>String(b.publishedAt||b.reportDate).localeCompare(String(a.publishedAt||a.reportDate))).slice(0,5),stats=metricStats(selected.map(r=>r.eps));
 return{...legacy,records:selected,count:selected.length,average:stats.mean,availableInstitutions:firms.size};
}
export function searchStatus(reports,years,failures=[]){
 const covered=years.filter(y=>reports.some(r=>r.verified&&r.years.some(x=>x.year===y&&(EPS_METRICS.some(m=>Number.isFinite(x[m]))||(r.type==='reported'&&Number.isFinite(x.reportedValue))))));
 if(covered.length===years.length)return'fresh';if(covered.length)return'partial';
 if(failures.some(f=>f.status==='quota_exceeded'))return'quota_exceeded';if(failures.some(f=>f.status==='connection_error'))return'connection_error';if(failures.some(f=>f.status==='parse_error'))return'parse_error';if(failures.some(f=>f.status==='unverified'))return'unverified';return'not_found';
}
