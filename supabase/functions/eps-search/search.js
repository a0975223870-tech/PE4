import {parseEPSArticle,safeSourceUrl,searchQueries,searchStatus,cleanText,matchesEPSIssuer} from '../../../public/eps-engine.js';
import {evidenceExcerpt} from './ai-eps.js';
import {parseGoogleResult} from './google-eps.js';
const aliases={'3037':'Unimicron','2330':'Taiwan Semiconductor Manufacturing TSMC','2454':'MediaTek','2383':'Taiwan Union Technology','3017':'Asia Vital Components AVC','2368':'Gold Circuit Electronics','2308':'Delta Electronics','3711':'ASE Technology Holding'};
// Known publisher mirrors point to the same public article ID.
function canonicalCnyes(value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['news.cnyes.com','m.cnyes.com','gfe-desktop.cnyes.com','anuenews.cnyes.com','gfemobile.cnyes.com'].includes(u.hostname))return null;
 const match=u.pathname.match(/^\/news\/id\/(\d+)\/?$/);return match?'https://news.cnyes.com/news/id/'+match[1]:null;}catch{return null;}
}
const decodeHTML=s=>String(s).replace(/\\u([0-9a-f]{4})/gi,(_,n)=>String.fromCharCode(parseInt(n,16))).replace(/&(lt|gt|quot|apos|amp|nbsp);/g,(_,k)=>({lt:'<',gt:'>',quot:'"',apos:"'",amp:'&',nbsp:' '})[k]);
export async function searchEPS({stock,years,mode='normal',fetcher=fetch,tavilySearch=null,maxRequests=24,priorReports=[],cachedDiscovery=[]}){
 stock={...stock,englishName:stock.englishName||aliases[stock.id]||''};const started=Date.now(),obtainedAt=new Date().toISOString(),reports=[],failures=[],queries=[],discoveryLinks=[],evidenceInputs=[],publicLeads=[],seen=new Set();let requests=0;
 const hasValue=(r,y)=>r.verified&&r.years.some(f=>f.year===y&&[f.median,f.mean,f.max,f.min,f.reportedValue].some(Number.isFinite));
 const covered=y=>publicLeads.some(x=>x.year===y)||[...reports,...priorReports].some(r=>hasValue(r,y));
 const addLink=(url,title,year,provider='一般公開搜尋')=>{
  const old=discoveryLinks.find(x=>x.url===url);
  if(old){if(year&&!old.searchYears.includes(year))old.searchYears.push(year);}
  else if(discoveryLinks.length<36)discoveryLinks.push({url,title:cleanText(title).slice(0,180),provider,verified:false,searchYears:year?[year]:[]});
 };
 const addEvidence=raw=>{
  if(evidenceInputs.length>=18)return;
  const item=evidenceExcerpt({...raw,stock});
  if(!item||evidenceInputs.some(x=>x.url===item.url&&x.text===item.text))return;
  evidenceInputs.push(item);
 };
 const archiveLimit=Math.min(maxRequests,Math.max(1,Math.floor(maxRequests*0.4))),keywordLimit=Math.min(maxRequests,Math.max(archiveLimit,Math.floor(maxRequests*0.65)));let phaseLimit=archiveLimit;
 async function request(url,options={}){
  if(requests>=phaseLimit)throw Object.assign(Error('本次搜尋請求上限'),{status:'quota_exceeded'});requests++;
  const u=new URL(url),res=await fetcher(u,{...options,redirect:'manual',signal:AbortSignal.timeout(6500)});
  if(res.status>=300&&res.status<400)throw Object.assign(Error('來源要求轉址，尚未驗證'),{status:'unverified'});
  if(!res.ok)throw Object.assign(Error(`來源 HTTP ${res.status}`),{status:res.status===429?'quota_exceeded':'connection_error'});
  const text=await res.text();if(text.length>2400000)throw Object.assign(Error('來源內容超過安全解析範圍'),{status:'parse_error'});return text;
 }
 function failed(source,error,extra={}){failures.push({source,status:error.status||'connection_error',reason:error.message||String(error),...extra});}
 async function articles(candidates){
  for(const c of candidates){
   if(!c.html&&requests>=phaseLimit)break;
   const url=canonicalCnyes(c.url)||safeSourceUrl(c.url);if(!url||seen.has(url))continue;
   try{
    const html=c.html||await request(url),parsed=parseEPSArticle({html,url,stock,obtainedAt,publicationOverride:c.publishedAt||null});
    if(parsed.reports.length){seen.add(url);reports.push(...parsed.reports);}else {
     if(!c.html)seen.add(url);failures.push({source:url,status:parsed.errors.some(x=>/未找到可驗證|報導日期不在近一年|股票|標題/.test(x))?'unverified':'parse_error',reason:parsed.errors.join('；')});
     // Only the existing public publisher fetch, never new restricted sites.
     if(canonicalCnyes(url)){
      const title=cleanText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||c.title||'');
      const date=c.publishedAt||html.match(/<meta[^>]+(?:property|name)=["']article:published_time["'][^>]+content=["']([^"']+)["']/i)?.[1]||html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1]||null;
      if(date&&Number.isFinite(Date.parse(date))&&Date.parse(date)<=Date.now()&&Date.now()-Date.parse(date)<=365*86400000){
       const paragraphs=[...String(html).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(p=>cleanText(p[1])).filter(p=>/EPS|每股(?:盈餘|純益|獲利)/i.test(p)&&/預估|預測|估計|預期|上看|將達/.test(p)).slice(0,5);
       for(const paragraph of paragraphs)addEvidence({url,title,text:paragraph,kind:'article',publishedAt:date});
      }
     }
    }
   }catch(e){failed(url,e);}
  }
 }
 function candidatesFromJSON(json){
  const out=[],queue=[json];let count=0;while(queue.length&&count++<3000){const v=queue.shift();if(!v||typeof v!=='object')continue;
   const id=v.newsId||v.news_id,headline=v.title||v.headline||'';
   if(id&&/^\d+$/.test(String(id))&&/Fact\s*Set|EPS|盈餘/i.test(headline)&&matchesEPSIssuer(headline,stock)){
    const stamp=v.publishAt||v.publish_at||v.publishedAt;let publishedAt=null;
    if(stamp){const numeric=Number(stamp),dt=new Date(Number.isFinite(numeric)?numeric*(numeric<1e12?1000:1):stamp);if(!Number.isNaN(dt.getTime()))publishedAt=dt.toISOString();}
    out.push({url:`https://news.cnyes.com/news/id/${id}`,publishedAt,title:headline});
   }
   for(const x of Object.values(v))if(x&&typeof x==='object')queue.push(x);
  }return out.sort((a,b)=>String(b.publishedAt).localeCompare(String(a.publishedAt)));
 }
 // The general search treats spaces as OR and returns unrelated latest news.
 // Query the public forecast category and parse its ORIGINAL article HTML,
 // then require a matching stock title and fiscal-year EPS table.
 const earliest=Math.floor(Date.now()/1000)-365*86400;let cursor=Math.floor(Date.now()/1000),archivePage=0,archiveStopped=false;
 // Publisher archive calls clamp a long date range. Walk backward by the
 // oldest returned publication time instead of assuming one page range is a year.
 async function scanArchive(limit,sourceLabel='鉅亨公開預估分類原文'){
 phaseLimit=limit;
 while(!archiveStopped&&requests<limit&&cursor>=earliest&&Date.now()-started<22000){
  const page=++archivePage;
  const url=new URL('https://api.cnyes.com/media/api/v1/newslist/category/tw_forecast');
  url.searchParams.set('startAt',String(earliest));url.searchParams.set('endAt',String(cursor));url.searchParams.set('page','1');url.searchParams.set('limit','100');
  queries.push({provider:sourceLabel,query:`${stock.id} ${stock.name} ${years.map(y=>`${y}年/${y+1911}`).join(' ')} EPS`,page});
  try{
   const json=JSON.parse(await request(url)),items=json.items?.data;if(!Array.isArray(items))throw Object.assign(Error('分類原文格式改變'),{status:'parse_error'});
   Object.assign(queries.at(-1),{sourceUrl:url.href,total:json.items.total,lastPage:json.items.last_page,actualPage:json.items.current_page});
   const candidates=items.filter(v=>!v.payment&&matchesEPSIssuer(v.title,stock)&&/Fact\s*Set|EPS|盈餘/i.test(v.title)).map(v=>{
    const publishedAt=new Date(Number(v.publishAt)*1000).toISOString(),body=decodeHTML(v.content||''),title=cleanText(v.title);
    return{url:`https://news.cnyes.com/news/id/${v.newsId}`,publishedAt,html:`<h1>${title}</h1><meta property="article:published_time" content="${publishedAt}">${body}`};
   });await articles(candidates);
   const dates=items.map(v=>Number(v.publishAt)).filter(Number.isFinite),oldest=dates.length?Math.min(...dates):cursor-30*86400;
   // This API rounds endAt to a Taiwan calendar day, not to the supplied
   // second. Advance to the preceding Taiwan day to avoid repeating a day.
   const nextCursor=Math.floor((oldest+8*3600)/86400)*86400-8*3600-1;
   if(nextCursor>=cursor)throw Object.assign(Error('來源日期游標未前進，避免重複請求'),{status:'parse_error'});cursor=nextCursor;
   if(reports.length>=(mode==='deep'?5:2)&&years.every(y=>reports.some(r=>r.years.some(f=>f.year===y))))break;
  }catch(e){failed(sourceLabel,e,{page});archiveStopped=true;break;}
 }
 }
 if(tavilySearch&&years.some(y=>!covered(y))){
  const missing=years.filter(y=>!covered(y)).sort((a,b)=>a-b);
  const cap=mode==='deep'||mode==='missing'?3:2;
  // One independent query per missing year BEFORE alternate or combined queries.
  const tasks=[...missing.map(year=>({year,english:false})),...missing.map(year=>({year,english:false,alternate:true})),...missing.map(year=>({year,english:true}))];
  let attempts=0;
  for(const task of tasks){
   if(attempts>=cap||years.every(covered)||Date.now()-started>22000)break;
   if(covered(task.year))continue;
   attempts++;
   const year=task.year,western=year+1911;
   const query=task.english?(stock.englishName||stock.name)+' '+stock.id+' Taiwan '+western+' EPS forecast':task.alternate?stock.name+' '+western+' EPS 法人預估':stock.name+' '+stock.id+' '+western+' EPS 預估';
   queries.push({provider:'Tavily 免費搜尋',query,year,language:task.english?'en':'zh'});
   try{
    const results=await tavilySearch(query),candidates=[];
    const parsed=parseGoogleResult({organic_results:results.map(x=>({title:x.title,snippet:x.content,link:x.url,date:x.published_date}))},stock,years,query,{provider:'Tavily',kind:'snippet'});
    for(const x of parsed.leads)if(!publicLeads.some(p=>p.year===x.year&&p.eps===x.eps&&p.sourceUrl===x.sourceUrl))publicLeads.push(x);
    for(const x of parsed.links)addLink(x.url,x.title,year,'Tavily');
    if(years.every(covered))break;
    for(const item of results){
     const title=cleanText(item.title||'');
     let url;try{url=new URL(item.url);}catch{continue;}
     if(url.protocol!=='https:'||url.username||url.password||url.port)continue;
     const canonical=canonicalCnyes(url.href),allowed=canonical||safeSourceUrl(url.href)||['statementdog.com','www.statementdog.com','www.richjourney.com.tw','richjourney.com.tw','www.marketscreener.com','marketscreener.com','www.tradingview.com','tw.tradingview.com','finance.yahoo.com','toalpha.tw','www.toalpha.tw','stockapy.com','www.stockapy.com','stockanalysis.com','www.stockanalysis.com','www.ftnn.com.tw','www.mirrormedia.mg','www.setn.com','setn.com','www.moneyweekly.com.tw','moneyweekly.com.tw','www.businesstoday.com.tw','www.wealth.com.tw','www.istock.tw','ec.ltn.com.tw','news.google.com'].includes(url.hostname);
     if(!allowed)continue;
     // Search results are NOT authoritative evidence. A generic headline
     // may be useful as a link if its snippet explicitly identifies this issuer.
     const titleMatches=matchesEPSIssuer(title,stock);
     const snippet=cleanText(item.content||'').normalize('NFKC');
     const name=String(stock.name||''),ticker=String(stock.id);
     const explicitIdentity=name!==ticker&&name.length>0&&(snippet.includes(name+'('+ticker+')')||snippet.includes(name+' ('+ticker+')')||snippet.includes(name+'('+ticker+'-TW)'));
     const t=title.normalize('NFKC'),titleIds=[...t.matchAll(/(?:\b(?:TPE|TWO|TPEx)\s*:\s*(\d{4,6})\b|(?:^|[^0-9A-Za-z])(\d{4,6}[A-Z]{0,2})(?:\s*[-.]\s*(?:TW|TWO)\b|(?=\s*\))))/gi)].map(m=>(m[1]||m[2]).toUpperCase());
     if(titleIds.some(id=>id!==ticker))continue;
     const parts=url.pathname.split('/').filter(Boolean);
     const issuerPage=(['toalpha.tw','www.toalpha.tw','stockapy.com','www.stockapy.com'].includes(url.hostname)&&parts[0]==='stock'&&parts[1]===ticker)||(['stockanalysis.com','www.stockanalysis.com'].includes(url.hostname)&&parts[0]==='quote'&&['tpe','tpex','two'].includes(parts[1])&&parts[2]===ticker);
     if(!titleMatches&&!explicitIdentity&&!issuerPage&&!titleIds.includes(ticker))continue;
     url.hash='';const href=canonical||url.href;
     addLink(href,title,year,'Tavily');
     addEvidence({url:href,title,text:[title,item.content||''].join('。'),kind:'snippet'});
     if(titleMatches&&canonical)candidates.push({url:canonical});
    }
    await articles(candidates.slice(0,2));
   }catch(e){failed('Tavily 免費搜尋',e,{query,year});break;}
  }
 }
 // The same public feed is available even when the optional search API is not.
 if(years.some(y=>!covered(y)))await scanArchive(Math.min(archiveLimit,mode==='deep'||mode==='missing'?16:10));
 const missingYears=years.filter(y=>!covered(y));
 phaseLimit=keywordLimit;
 // Publisher keyword search uses broad OR matching: try short issuer terms first.
 const allQueries=[stock.name,stock.id,...missingYears.map(y=>`${stock.name} ${y+1911} EPS`),...searchQueries(stock,years,mode)];
 // Each missing fiscal year receives a separate query even after another year succeeds.
 let keywordErrors=0;
 for(const query of [...new Set(allQueries)].slice(0,mode==='deep'||mode==='missing'?9:6)){
  if(requests>=keywordLimit||years.every(covered)||Date.now()-started>22000)break; // Reserve a separate budget for independent RSS.
  const covered=years.filter(y=>reports.some(r=>r.years.some(f=>f.year===y)));
  if(covered.length===years.length&&queries.length>=2)break;
  queries.push({provider:'鉅亨公開搜尋',query});
  const url=new URL('https://ess.api.cnyes.com/ess/api/v1/news/keyword');url.searchParams.set('q',query);url.searchParams.set('limit',mode==='deep'?'20':'12');url.searchParams.set('page','1');
  try{const json=JSON.parse(await request(url));keywordErrors=0;await articles(candidatesFromJSON(json));}catch(e){failed('鉅亨公開搜尋',e,{query});if(e.status==='quota_exceeded'||++keywordErrors>=2)break;}
 }
 phaseLimit=tavilySearch?Math.max(keywordLimit,maxRequests-6):maxRequests;
 if(years.some(y=>!covered(y))&&requests<phaseLimit&&Date.now()-started<22000){
  // Accept only explicit publisher article links; do not treat Google opaque
  // identifiers or snippets as verified earnings data.
  const missing=years.filter(y=>!covered(y));
  const rssQueries=[...missing.slice().sort((a,b)=>a-b).map(y=>'"'+stock.name+'" '+(y+1911)+' EPS when:1y'),'"'+stock.name+'" 明年 EPS when:1y','"'+stock.name+'" EPS 預估 when:1y'];
  for(const query of [...new Set(rssQueries)].slice(0,mode==='deep'||mode==='missing'?3:2)){
   if(requests>=phaseLimit-1||years.every(covered)||Date.now()-started>22000)break;
   const url=new URL('https://news.google.com/rss/search');url.searchParams.set('q',query);url.searchParams.set('hl','zh-TW');url.searchParams.set('gl','TW');url.searchParams.set('ceid','TW:zh-Hant');queries.push({provider:'Google News 公開RSS',query});
   try{
    const rss=await request(url),links=[];
    for(const item of rss.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
     const body=decodeHTML(item[1]),title=cleanText(body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'');
     if(!matchesEPSIssuer(title,stock))continue;
     for(const link of body.matchAll(/<link\b[^>]*>([\s\S]*?)<\/link>|<a\b[^>]*href=["']([^"']+)["']/gi)){
      const raw=cleanText((link[1]||link[2]||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1'));
      const date=cleanText(body.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1]||'');
      const safe=canonicalCnyes(raw);
      if(safe){links.push(safe);addLink(safe,title,null);addEvidence({url:safe,title,text:title,kind:'headline',publishedAt:date});continue;}
      try{const u=new URL(raw);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&((u.hostname==='news.google.com'&&/^\/(?:rss\/)?articles\//.test(u.pathname))||safeSourceUrl(u.href))){addLink(u.href,title,null);addEvidence({url:u.href,title,text:title,kind:'headline',publishedAt:date});}}catch{}

     }
    }
    if(links.length)await articles([...new Set(links)].map(url=>({url})));
    else if(!discoveryLinks.length)failures.push({source:'Google News 公開RSS',status:'unverified',reason:'索引未提供可直接驗證的原文網址；不採搜尋摘要數字'});
   }catch(e){failed('Google News 公開RSS',e);if(e.status==='quota_exceeded')break;}
  }
 }
 phaseLimit=maxRequests;
 // Recheck earlier original articles before spending optional API credits.
 const cachedArticles=cachedDiscovery.map(item=>canonicalCnyes(item?.url)).filter(Boolean);
 if(years.some(y=>!covered(y)))await articles([...new Set(cachedArticles)].slice(0,2).map(url=>({url})));

 // Optional API failure is not terminal. Continue the ordinary public
 // archive from its last cursor, without restarting or retrying a blocked site.
 if(years.some(y=>!covered(y))&&requests<maxRequests&&!archiveStopped&&Date.now()-started<22000){
  await scanArchive(maxRequests,'一般免費補查：鉅亨公開預估分類');
 }
 const distinct=new Map(reports.map(r=>[`${r.provider}|${r.sourceUrl}|${r.publishedAt}`,r]));
 if(years.some(y=>!covered(y))&&cursor>earliest)failures.push({source:'搜尋範圍',status:'unverified',reason:'本次已達分頁或請求預算，尚未遍歷全年全部來源；不代表網路上沒有資料，可改用深度搜尋或稍後補查。'});
 return{stock,years,reports:[...distinct.values()],discoveryLinks,evidenceInputs,publicLeads:publicLeads.slice(0,24),status:searchStatus([...distinct.values()],years,failures),failures,queries,attemptedAt:obtainedAt,metrics:{latencyMs:Date.now()-started,requests,paidRequests:0,searchApiCost:0}};
}
