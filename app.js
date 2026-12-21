import { API, METHODS, analyze, historicalPE, latestCatalog, normalize, normalizeInputs, reportText, resolveStock, taipeiYear, validateSnapshot } from './analysis.js?v=20261207-engine1';
import { exportWorkbook } from './excel.js?v=20261208-auto7';
import { createCalculator } from './calculator.js?v=20261210-pdf12';
import { createResearchControls } from './research-ui.js?v=20261207-engine1';
import { formatNumber, newestFirst } from './format.js?v=20261207-engine1';
import { reportMarkup } from './report.js?v=20261210-win13';
import { bindWeeklyChart } from './weekly-chart.js?v=20261209-weekly11';
import { createInstitutionReferences } from './institutional-ui.js?v=20261208-general9';
import * as storage from './storage.js';
import {createAccount} from './account.js?v=20261207-engine1';
let account;
const localStore={...storage,scope:'local'};
const repository=()=>account?.getStore()||localStore;
let storageEpoch=0;
let activeStore=localStore, unsavedInputs=false;
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const format = formatNumber;
const dateFormat = value => new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
const marketName = m => ({ twse: '上市', tpex: '上櫃', emerging: '興櫃' }[m] || '台灣市場');
let active = null, analysis = null, token = '', catalogPromise = null, library = [], requestId = 0, saveQueue = Promise.resolve(), inputTimer;
let searchController;
const calculator = createCalculator({ getHistoryPE: () => analysis?.summary, onChange: (inputs, immediate = false) => {
  clearTimeout(inputTimer);
  $('valuation-save-status').textContent = '';
  $('valuation-save-status').removeAttribute('data-state');
  if (!active) {
    if (immediate) { $('valuation-save-status').textContent = '請先查詢或開啟個股，再儲存試算假設。'; $('valuation-save-status').dataset.state = 'error'; toast('請先查詢或開啟個股，再儲存試算假設。'); }
    return;
  }
  active.inputs = inputs;
  unsavedInputs=true;
  researchControls.render();
  institutionReferences.render();
  if (document.body.dataset.view === 'report') renderFullReport();
  const snapshot = active;
  if (immediate) {
    const button = $('save-assumptions');
    button.disabled = true; button.setAttribute('aria-busy', 'true');
    $('valuation-save-status').textContent = '儲存中…';
    $('valuation-save-status').dataset.state = 'saving';
    persist(snapshot).then(success => {
      if (active === snapshot) {
        $('valuation-save-status').textContent = success ? `已儲存至${activeStore.scope==='local'?'這台裝置':'登入帳號'}。` : '未能儲存，請下載個股檔案備份。';
        $('valuation-save-status').dataset.state = success ? 'saved' : 'error';
        if (success) toast('試算假設已儲存');
      }
    }).finally(() => { button.disabled = false; button.removeAttribute('aria-busy'); });
  }
  else inputTimer = setTimeout(() => { if (active === snapshot) persist(snapshot); }, 500);
} });
const researchControls = createResearchControls({ getSnapshot: () => active, getResult: () => analysis, request: fm, repaint: () => { calculator.render(); if (document.body.dataset.view === 'report') renderFullReport(); } });
const institutionReferences = createInstitutionReferences({ getSnapshot: () => active, getInputs: () => calculator.getInputs(),getAuthHeaders:()=>account?.getSearchHeaders()||Promise.resolve({}),applyEPS:({stockId,index,year,value})=>active?.stock.id===stockId&&calculator.applyForecastEPS(index,value,year) });
const lastFullYear = taipeiYear() - 1;
const phoneLayout = matchMedia('(max-width: 700px)');
function positionStatistics() {
  const statistics = document.querySelector('.statistics-panel'), forecast = document.querySelector('.forecast-panel');
  if (phoneLayout.matches) forecast.before(statistics);
  else forecast.after(statistics);
}
phoneLayout.addEventListener('change', positionStatistics);
positionStatistics();
for (let year = lastFullYear; year >= Math.max(2004, lastFullYear - 15); year--) $('end-year').add(new Option(`${year - 1911} 年`, year));
$('method-text').textContent = METHODS;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { $('toast').hidden = true; }, 5000); }
function error(message) { $('error-message').textContent = message; $('error-message').hidden = !message; }
function setView() {
  const view = ['overview', 'valuation', 'report', 'library'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
  document.body.dataset.view = view;
  for (const section of document.querySelectorAll('.view')) section.hidden = section.id !== `view-${view}`;
  for (const link of document.querySelectorAll('[data-view]')) { if (link.dataset.view === view) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); }
  $('breadcrumb-view').textContent = { overview: '五年統計', valuation: '評價試算', report: '總結報表', library: '我的個股檔案' }[view];
  if (view === 'library') refreshLibrary();
  if (view === 'report') renderFullReport();
}
window.addEventListener('hashchange', setView);
// FinMind requests are independent of the stock-name catalog.
async function fm(dataset, id, start, signal) {
  const u = new URL(API); u.searchParams.set('dataset', dataset);
  if (id) u.searchParams.set('data_id', id);
  if (start) u.searchParams.set('start_date', start);
  // The documented query parameter avoids Authorization CORS preflight failures.
  // The token stays in this tab's memory and is sent only to FinMind over HTTPS.
  if (token) u.searchParams.set('token', token);
  const timeout = dataset === 'TaiwanStockInfo' ? 8000 : 30000;
  for (let attempt=0; attempt<2; attempt++) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, {once:true});
    const timer = setTimeout(abort, timeout);
    try {
      const response = await fetch(u, {signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer'});
      let j;
      try { j = await response.json(); } catch { j = {}; }
      const status = Number(j.status);
      if (response.ok && status === 200 && Array.isArray(j.data)) return j.data;
      if ([401,402,403,429].includes(response.status) || [401,402,403,429].includes(status) || /token|limit|login|額度/i.test(j.msg || '')) {
        throw Object.assign(new Error(`FinMind ${dataset} 認證或額度限制（${response.status}/${j.status ?? '未知'}）。請在「資料連線設定」填入自己的 Token，或稍後重試。`),{permanent:true});
      }
      if (response.status < 500 && !(status >= 500)) throw Object.assign(new Error(`FinMind ${dataset} 查詢失敗（HTTP ${response.status}／API ${j.status ?? '未知'}）。請確認資料權限及設定。`),{permanent:true});
      throw new Error(`FinMind ${dataset} 服務暫時異常（HTTP ${response.status}）。`);
    } catch(e) {
      if (signal?.aborted) throw new DOMException('查詢取消','AbortError');
      if (e.permanent) throw e;
      if (attempt === 1 || dataset === 'TaiwanStockInfo') throw new Error(e.name==='AbortError' || e instanceof TypeError ? `FinMind ${dataset} 連線失敗或逾時。可重新查詢，或開啟已儲存的個股資料（非即時）。` : e.message);
    } finally { clearTimeout(timer); signal?.removeEventListener('abort',abort); }
    await new Promise(resolve=>setTimeout(resolve,600));
  }
}
const CATALOG_KEY='pe-lab-stock-catalog-v1';
let catalogIncomplete=false, catalogRetryAt=0;
function readCatalogCache() {
  try { const v=JSON.parse(localStorage.getItem(CATALOG_KEY)||'null'); return Array.isArray(v?.data)?latestCatalog(v.data):[]; } catch { return []; }
}
function cacheCatalog(list) {
  try { localStorage.setItem(CATALOG_KEY,JSON.stringify({at:Date.now(),data:list})); } catch { /* optional cache */ }
}
async function officialCatalog() {
  const sources=[
    ['https://openapi.twse.com.tw/v1/opendata/t187ap03_L','twse'],
    ['https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O','tpex'],
    ['https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL','twse'],
    ['https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes','tpex']
  ];
  const responses=await Promise.allSettled(sources.map(async ([url,type])=>{
    const c=new AbortController(), timer=setTimeout(()=>c.abort(),6500);
    try {
      const response=await fetch(url,{signal:c.signal,cache:'no-store'});
      if(!response.ok)throw new Error('官方名單無法取得');
      const rows=await response.json();
      if(!Array.isArray(rows))return [];
      return rows.flatMap(x=>{
        const stock_id=String(x['公司代號']??x.SecuritiesCompanyCode??x.CompanyCode??x.Code??x['股票代號']??x['代號']??'').trim();
        const stock_name=String(x['公司簡稱']??x.CompanyAbbreviation??x.CompanyShortName??x.Name??x.SecuritiesCompanyName??x.CompanyName??x['股票名稱']??x['名稱']??'').trim();
        return /^\d{4,6}[A-Z]{0,2}$/.test(stock_id)&&stock_name?[{stock_id,stock_name,type,industry_category:''}]:[];
      });
    } finally {clearTimeout(timer);}
  }));
  return latestCatalog(responses.flatMap(r=>r.status==='fulfilled'?r.value:[]));
}
async function catalog() {
  if(catalogIncomplete && Date.now() >= catalogRetryAt) catalogPromise=null;
  if (!catalogPromise) { catalogRetryAt=Date.now()+5*60*1000; catalogPromise=(async()=>{
    try {
      const list=latestCatalog(await fm('TaiwanStockInfo'));
      if(!list.length)throw new Error('股票名單暫時為空');
      catalogIncomplete=false; cacheCatalog(list); return list;
    } catch(e) {
      catalogIncomplete=true;
      const cached=readCatalogCache();
      if(cached.length)return cached;
      const list=await officialCatalog();
      if(list.length){cacheCatalog(list);return list;}
      return [];
    }
  })().catch(e=>{catalogPromise=null;throw e;}); }
  return catalogPromise;
}
async function lookupStock(query) {
  const list=await catalog();
  try{return resolveStock(query,list);}
  catch(e){
    const code=normalize(query).split(/\s+/)[0];
    if(catalogIncomplete && /^\d{4,6}[A-Z]{0,2}$/.test(code)){
      const saved=active?.stock.id===code?active.stock:null;
      return {stock_id:code,stock_name:saved?.name||code,type:saved?.market||'',industry_category:saved?.industry||''};
    }
    if(catalogIncomplete && !list.length)throw new Error('股票名稱名單暫時無法取得，請直接輸入股票代號（例如 2330），仍可嘗試查詢行情。');
    throw e;
  }
}
let suggestionRequest = 0, suggestionIndex = -1, suggestionItems = [], composingQuery = false;
function closeSuggestions() {
  ++suggestionRequest; suggestionIndex = -1; suggestionItems = [];
  $('stock-suggestions').hidden = true; $('stock-suggestions').replaceChildren();
  $('stock-query').setAttribute('aria-expanded', 'false'); $('stock-query').removeAttribute('aria-activedescendant');
}
async function suggestStocks(event) {
  closeSuggestions();
  const query = normalize($('stock-query').value), request = suggestionRequest;
  if (event?.isComposing || composingQuery || query.length < 2) return;
  try {
    const list = await catalog();
    if (request !== suggestionRequest || normalize($('stock-query').value) !== query || document.activeElement !== $('stock-query') || composingQuery) return;
    suggestionItems = list.filter(x => x.stock_id.includes(query) || normalize(x.stock_name).includes(query)).sort((a, b) => Number(b.stock_id.startsWith(query)) - Number(a.stock_id.startsWith(query)) || a.stock_id.localeCompare(b.stock_id)).slice(0, 8);
    if (!suggestionItems.length) return;
    $('stock-suggestions').innerHTML = suggestionItems.map((x, i) => `<button type="button" role="option" aria-selected="false" tabindex="-1" id="stock-option-${i}" data-stock-option="${i}"><strong>${escape(x.stock_id)}</strong><span>${escape(x.stock_name)}</span></button>`).join('');
    $('stock-suggestions').hidden = false; $('stock-query').setAttribute('aria-expanded', 'true');
  } catch { /* Submit exposes connection errors and lets the user retry. */ }
}
function chooseSuggestion(index) {
  const item = suggestionItems[index]; if (!item) return;
  $('stock-query').value = item.stock_id; closeSuggestions(); $('stock-query').focus();
}
$('stock-query').addEventListener('input', suggestStocks);
$('stock-query').addEventListener('compositionstart', () => { composingQuery = true; closeSuggestions(); });
$('stock-query').addEventListener('compositionend', () => { composingQuery = false; suggestStocks(); });
$('stock-query').addEventListener('blur', closeSuggestions);
$('stock-query').addEventListener('keydown', event => {
  if (event.isComposing || composingQuery) return;
  if (event.key === 'Escape' || event.key === 'Tab') { closeSuggestions(); return; }
  if ($('stock-suggestions').hidden) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    suggestionIndex = suggestionIndex < 0 ? (event.key === 'ArrowDown' ? 0 : suggestionItems.length - 1) : (suggestionIndex + (event.key === 'ArrowDown' ? 1 : -1) + suggestionItems.length) % suggestionItems.length;
    [...$('stock-suggestions').children].forEach((el, i) => el.setAttribute('aria-selected', String(i === suggestionIndex)));
    const option = $('stock-suggestions').children[suggestionIndex]; $('stock-query').setAttribute('aria-activedescendant', option.id); option.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter' && suggestionIndex >= 0) { event.preventDefault(); chooseSuggestion(suggestionIndex); }
});
$('stock-suggestions').addEventListener('mousedown', event => { if (event.target.closest('[data-stock-option]')) event.preventDefault(); });
$('stock-suggestions').addEventListener('click', event => { const option = event.target.closest('[data-stock-option]'); if (option) chooseSuggestion(Number(option.dataset.stockOption)); });
document.addEventListener('pointerdown', event => { if (!event.target.closest('.search-field')) closeSuggestions(); });

// Independent exchange price fallback: unadjusted daily OHLCV, never adjusted close.
async function exchangePrices(stock,start,signal,onProgress) {
  if(stock.type==='emerging')throw new Error('興櫃暫無官方歷史備援');
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const months=[];
  for(let y=Number(start.slice(0,4)),m=Number(start.slice(5,7)); y*12+m<=Number(today.slice(0,4))*12+Number(today.slice(5,7)); m++){if(m===13){y++;m=1;} if(y*12+m>Number(today.slice(0,4))*12+Number(today.slice(5,7)))break;months.push([y,m]);}
  const code=stock.stock_id, pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const numeric=v=>{const t=String(v??'').trim().replaceAll(',','');return /^[+-]?\d+(?:\.\d+)?$/.test(t)?Number(t):null;};
  async function month(market,y,m){
    if(signal?.aborted)throw new DOMException('查詢取消','AbortError');
    const mm=String(m).padStart(2,'0'), u=market==='tpex'?new URL('https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock'):new URL('https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY');
    u.searchParams.set('date',market==='tpex'?`${y}/${mm}/01`:`${y}${mm}01`);u.searchParams.set(market==='tpex'?'code':'stockNo',code);u.searchParams.set('response','json');
    const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,10000);
    signal?.addEventListener('abort',abort,{once:true});
    try{
      const response=await fetch(u,{signal:c.signal,cache:'no-store'});
      if(!response.ok)throw new Error(`交易所 HTTP ${response.status}`);
      const j=await response.json(), table=market==='tpex'?j.tables?.[0]:j, rows=table?.data, fields=table?.fields;
      if(!Array.isArray(rows)||!Array.isArray(fields))throw new Error('交易所未回傳可驗證的日行情');
      const find=(re)=>fields.findIndex(x=>re.test(String(x)));
      const dateIndex=find(/日期/),vol=find(/成交股數|成交仟股|成交千股|成交張數|成交量/),op=find(/開盤/),hi=find(/最高/),lo=find(/最低/),cl=find(/收盤/);
      if([dateIndex,vol,op,hi,lo,cl].some(x=>x<0))throw new Error('交易所行情欄位格式不同，已停止以免誤算');
      const multiplier=/仟股|千股|張/.test(String(fields[vol]))?1000:1;
      return rows.flatMap(v=>{
        const d=String(v[dateIndex]??'').match(/(\d{2,4})\/(\d{1,2})\/(\d{1,2})/); if(!d)return [];
        const yy=Number(d[1])<1911?Number(d[1])+1911:Number(d[1]), date=`${yy}-${d[2].padStart(2,'0')}-${d[3].padStart(2,'0')}`;
        if(yy!==y||Number(d[2])!==m||date<start||date>today)return [];
        const volume=numeric(v[vol]),open=numeric(v[op]),max=numeric(v[hi]),min=numeric(v[lo]),close=numeric(v[cl]);
        if([volume,open,max,min,close].some(n=>n===null))return [];
        return [{date,stock_id:code,Trading_Volume:volume*multiplier,open,max,min,close,source:market==='tpex'?'TPEx':'TWSE'}];
      });
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  let market=stock.type==='tpex'?'tpex':'twse',first;
  const recent=months.at(-1);if(!recent)throw new Error('行情日期範圍無效');
  // First probe one recent month; do not flood exchange endpoints when blocked.
  try{first=await month(market,...recent);if(!first.length)throw new Error('近期無行情');}
  catch(e){if(signal?.aborted)throw e;if(stock.type==='twse'||stock.type==='tpex')throw e;market=market==='twse'?'tpex':'twse';first=await month(market,...recent);if(!first.length)throw new Error('近期無行情');}
  const all=[...first];
  for(let i=months.length-2;i>=0;i--){
    await pause(400); if(signal?.aborted)throw new DOMException('查詢取消','AbortError');
    onProgress?.(months.length-i,months.length);
    const rows=await month(market,...months[i]); all.push(...rows);
  }
  return {rows:all,source:market==='tpex'?'櫃買中心 TPEx':'證交所 TWSE'};
}

async function search(event) {
  event?.preventDefault();
  closeSuggestions();
  const query = $('stock-query').value.trim();
  if (!query) { error('請輸入股票代號或名稱。'); $('stock-query').focus(); return; }
  const id = ++requestId; searchController?.abort(); searchController = new AbortController(); const signal = searchController.signal;
  error(''); $('search-button').disabled = true; $('search-button').textContent = '查詢中…'; $('search-card')?.setAttribute('aria-busy', 'true');
  $('search-status').textContent = '正在確認股票名稱與資料範圍…';
  try {
    const found = await lookupStock(query);
    if (id !== requestId) return;
    const endYear = Number($('end-year').value), start = `${endYear - 4}-01-01`;
    $('search-status').textContent = `正在取得 ${found.stock_id} ${found.stock_name} 的行情、EPS 與公司行動資料…`;
    const specs = [['prices', 'TaiwanStockPrice', found.stock_id], ['financials', 'TaiwanStockFinancialStatements', found.stock_id], ['dividends', 'TaiwanStockDividend', found.stock_id], ['splits', 'TaiwanStockSplitPrice', null], ['parChanges', 'TaiwanStockParValueChange', null]];
    const raw = {}, checks = {}, warnings = [];
    let priceSource='FinMind';
    try {
      raw.prices=await fm('TaiwanStockPrice',found.stock_id,start,signal);
      if(!raw.prices.length)throw new Error('FinMind 未回傳股價');
    }catch(e){
      if(signal.aborted)throw e;
      $('search-status').textContent='FinMind 行情無法取得，正在檢查官方交易所備援…';
      try{
        const official=await exchangePrices(found,start,signal,(n,total)=>{if(id===requestId)$('search-status').textContent=`官方交易所歷史行情 ${n}/${total} 個月…`;});
        raw.prices=official.rows; priceSource=official.source;
        if(!raw.prices.length)throw new Error('官方備援沒有行情');
        warnings.push(`歷史股價改用 ${priceSource} 未還原日行情；EPS 與公司行動仍由 FinMind 取得。`);
      }catch(backupError){
        if(signal.aborted)throw backupError;
        const savedKey=storage.keyFor({stock:{id:found.stock_id},endYear});
        let saved=active&&storage.keyFor(active)===savedKey?active:null;
        if(!saved)try{saved=(await repository().get(savedKey))?.snapshot;}catch{}
        if(id!==requestId)return;
        if(saved){openSnapshot(validateSnapshot(saved),'saved');location.hash='overview';error(`即時行情更新失敗：${e.message}；官方備援：${backupError.message}。已開啟原存檔，非最新行情。`);$('search-status').textContent='已保留原始存檔，未覆蓋資料。';return;}
        throw new Error(`${e.message} 官方交易所備援亦未完成（${backupError.message}）。目前無可用存檔；請確認網路或 FinMind Token，未產生估值。`);
      }
    }
    if(id!==requestId)return;
    checks.prices=true;
    raw.prices=raw.prices.filter(x=>x.stock_id===found.stock_id);
    // Avoid competing with the main long-range price request.
    const remaining=specs.slice(1);
    const fetched=await Promise.allSettled(remaining.map(([,ds,stockId])=>fm(ds,stockId,start,signal)));
    if(id!==requestId)return;
    fetched.forEach((r,i)=>{const key=remaining[i][0];raw[key]=r.status==='fulfilled'?r.value.filter(x=>!x.stock_id||x.stock_id===found.stock_id):[];checks[key]=r.status==='fulfilled';if(r.status==='rejected')warnings.push(`${remaining[i][1]} 未完成：${r.reason.message}`);});
    if(!raw.prices.length)throw new Error('此標的沒有通過代號檢核的行情');
    const snapshot = validateSnapshot({ schema: 'pe-lab/1', stock: { id: found.stock_id, name: found.stock_name, industry: found.industry_category, market: found.type }, endYear, fetchedAt: new Date().toISOString(), raw, checks, warnings, inputs: {} });
    const result = analyze(snapshot);
    if (!result.prices.length) throw new Error('取得的行情沒有通過價格與成交量檢核，因此未產生估值。');
    const key = storage.keyFor(snapshot);
    let previous = active && storage.keyFor(active) === key ? active : null;
    if (!previous) { try { previous = (await repository().get(key))?.snapshot; } catch { /* Saving errors are exposed by persist. */ } }
    if(id!==requestId)return;
    snapshot.inputs = { ...normalizeInputs(previous?.inputs), current: result.latest?.close ?? null };
    openSnapshot(snapshot, 'live'); location.hash = 'overview';
    if(previous && Object.values(checks).some(v=>!v)){ $('save-status').textContent='部分資料未取得，已保留舊存檔，未自動覆蓋。'; } else await persist(snapshot);
    if(id===requestId)$('search-status').textContent=Object.values(checks).some(v=>!v)?`股價來源：${priceSource}；部分 EPS／公司行動資料未取得，受影響的 PE 已停用。請查看資料檢核。`:`查詢完成，股價來源：${priceSource}，已依檢核規則重新計算。`;
  } catch (e) { if (id === requestId && e.name !== 'AbortError') { error(e.message); $('search-status').textContent = ''; } }
  finally { if (id === requestId) { $('search-button').disabled = false; $('search-button').textContent = '查詢個股'; $('search-card')?.removeAttribute('aria-busy'); } }
}
$('search-form').addEventListener('submit', search);
$('clear-query').onclick = () => { $('stock-query').value = ''; closeSuggestions(); $('stock-query').focus(); };
$('example-search').onclick = () => { $('stock-query').value = '3037'; search(); };
// These actions do not change network policy or create a market-data proxy.
async function openExistingResearch() {
  const query=normalize($('stock-query').value), endYear=Number($('end-year').value);
  if(!query){error('請輸入股票代號或名稱。');return;}
  const button=$('open-saved-research'), source=repository(), epoch=storageEpoch;
  const id=++requestId;searchController?.abort();closeSuggestions();
  error('');button.disabled=true;
  $('search-status').textContent='正在尋找目前儲存位置的研究檔案（不連線 FinMind）…';
  try{
    let record;
    const code=query.split(/\s+/)[0];
    if(/^\d{4,6}[A-Z]{0,2}$/.test(code))record=await source.get(storage.keyFor({stock:{id:code},endYear}));
    else{
      const records=(await source.list()).filter(x=>Number(x.endYear)===endYear);
      const candidates=records.filter(x=>normalize(x.stock?.name||'')===query);
      if(candidates.length>1)throw Error('有多個相符的研究檔案，請改用股票代號。');
      if(candidates.length===1)record=await source.get(candidates[0].key);
    }
    if(epoch!==storageEpoch||id!==requestId)return;
    if(!record?.snapshot)throw Error('目前儲存位置找不到這個截止年度的個股檔案。請到「我的個股檔案」切換登入帳號或匯入檔案。');
    openSnapshot(validateSnapshot(record.snapshot),'saved');
    location.hash='overview';
    $('search-status').textContent='已開啟既有研究快照；未向 FinMind 請求，並非最新行情。';
  }catch(e){if(id===requestId&&epoch===storageEpoch){error(e.message);$('search-status').textContent='';}}
  finally{button.disabled=false;if(id===requestId){$('search-button').disabled=false;$('search-button').textContent='查詢個股';$('search-card')?.removeAttribute('aria-busy');}}
}
async function diagnoseFinMind() {
  const button=$('diagnose-finmind'), out=$('connection-diagnostic');
  button.disabled=true;out.hidden=false;out.textContent='正在測試 FinMind 直接連線（公開短期行情，不使用 Token）…';
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),12000);
  const start=new Date(Date.now()-7*86400000).toISOString().slice(0,10);
  const u=new URL(API);u.searchParams.set('dataset','TaiwanStockPrice');u.searchParams.set('data_id','2454');u.searchParams.set('start_date',start);
  const begin=performance.now();
  try{
    const response=await fetch(u,{signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer'});
    const j=await response.json().catch(()=>null), ms=Math.round(performance.now()-begin);
    if(response.ok&&Number(j?.status)===200&&Array.isArray(j.data))out.textContent=`直接連線正常：HTTP ${response.status}／API ${j.status}，${j.data.length} 筆行情，${ms} ms。若完整查詢仍失敗，請檢查長區間資料或其他資料集。`;
    else out.textContent=`直接連線已回應但未成功：HTTP ${response.status}／API ${j?.status??'未知'}，${ms} ms。請向資訊部門或資料商確認權限、額度及回應。`;
  }catch(e){
    out.textContent=e.name==='AbortError'?'直接連線超過 12 秒未完成；可能為網路、代理、防火牆或服務延遲。請由資訊部門確認。':'瀏覽器未取得可讀取的回應；可能為 DNS、代理、防火牆、TLS 或 CORS。此測試無法單獨判定是哪一項。請由資訊部門確認。';
  }finally{clearTimeout(timer);button.disabled=false;}
}
$('open-saved-research').addEventListener('click',openExistingResearch);
$('diagnose-finmind').addEventListener('click',diagnoseFinMind);

// Quote card only: never change valuation inputs or saved historical data.
let quoteTimer, quoteAbort, quoteGeneration=0;
function startQuoteCard(snapshot, latest) {
  clearTimeout(quoteTimer); quoteAbort?.abort();
  const generation=++quoteGeneration, code=String(snapshot.stock.id);
  const fallback=()=>{ $('metric-quote-title').textContent='最近收盤價'; $('metric-close').textContent=format(latest?.close); $('metric-date').textContent=latest?`${latest.date} 收盤 · 非即時報價`:'查無有效價格'; };
  fallback();
  if(!/^\d{4,6}[A-Z]{0,2}$/.test(code))return;
  async function refresh(){
    if(generation!==quoteGeneration||active!==snapshot)return;
    if(document.hidden){quoteTimer=setTimeout(refresh,30000);return;}
    const c=new AbortController();quoteAbort=c;const timeout=setTimeout(()=>c.abort(),8000);
    try{
      const market=String(snapshot.stock.market||'').toLowerCase();
      const channels=market==='twse'?'tse_'+code+'.tw':market==='tpex'?'otc_'+code+'.tw':'tse_'+code+'.tw|otc_'+code+'.tw';
      const u=new URL('https://mis.twse.com.tw/stock/api/getStockInfo.jsp');u.searchParams.set('ex_ch',channels);u.searchParams.set('json','1');u.searchParams.set('delay','0');u.searchParams.set('_',String(Date.now()));
      const response=await fetch(u,{signal:c.signal,cache:'no-store'});
      if(!response.ok)throw Error('quote unavailable');
      const j=await response.json();
      const q=j.msgArray?.find(x=>String(x.c)===code&&Number(x.z)>0&&/^\d{8}$/.test(x.d)&&/^\d{2}:\d{2}:\d{2}$/.test(x.t));
      if(!q)throw Error('no trade');
      const date=q.d.slice(0,4)+'-'+q.d.slice(4,6)+'-'+q.d.slice(6,8);
      if(latest?.date&&date<latest.date)throw Error('older quote');
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      if(date<today)throw Error('stale MIS quote');
      const stamp=Date.parse(date+'T'+q.t+'+08:00'), age=Date.now()-stamp;
      if(!Number.isFinite(stamp)||age< -60000)throw Error('invalid quote time');
      if(generation!==quoteGeneration||active!==snapshot)return;
      $('metric-quote-title').textContent='最新成交價';
      $('metric-close').textContent=Number(q.z).toLocaleString('zh-TW',{maximumFractionDigits:4});
      $('metric-date').textContent=date+' '+q.t+' · '+(age<=120000?'近期成交':'最近成交（非即時）')+' · TWSE MIS';
     }catch{
      // Daily close fallback is independent of the intraday MIS endpoint.
      try{
        const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        const official=async()=>{
          const urls=['https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date='+day.replaceAll('-','')+'&stockNo='+encodeURIComponent(code)+'&response=json','https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock?date='+day.replaceAll('-','/')+'&code='+encodeURIComponent(code)+'&response=json'];
          const results=await Promise.allSettled(urls.map(async url=>{
            const response=await fetch(url,{signal:AbortSignal.timeout(8000),cache:'no-store'});
            if(!response.ok)throw Error('official HTTP '+response.status);
            const j=await response.json(), table=j.tables?.[0]||j;
            const fields=table.fields||[], di=fields.findIndex(x=>/日期/.test(x)), ci=fields.findIndex(x=>/收盤/.test(x));
            if(di<0||ci<0||!Array.isArray(table.data))return [];
            return table.data.flatMap(x=>{
              const m=String(x[di]).match(/^(\d{2,4})\/(\d{1,2})\/(\d{1,2})$/);
              if(!m)return [];
              const y=Number(m[1]),date=(y<1911?y+1911:y)+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'),close=Number(String(x[ci]).replaceAll(',',''));
              return date<=day&&close>0?[{stock_id:code,date,close,quoteSource:url.includes('tpex.org')?'TPEx':'TWSE'}]:[];
            });
          }));
          return results.flatMap(x=>x.status==='fulfilled'?x.value:[]);
        };
        const results=await Promise.allSettled([official(),fm('TaiwanStockPrice',code,new Date(Date.now()-10*86400000).toISOString().slice(0,10),undefined)]);
        const rows=results.flatMap(x=>x.status==='fulfilled'?x.value:[]);
        const row=rows.filter(x=>String(x.stock_id)===code&&Number(x.close)>0&&x.date<=day).sort((a,b)=>b.date.localeCompare(a.date))[0];
        if(generation!==quoteGeneration||active!==snapshot)return;
        if(row&&(!latest?.date||row.date>=latest.date)){
          $('metric-quote-title').textContent='最近收盤價';
          $('metric-close').textContent=format(Number(row.close));
          $('metric-date').textContent=row.date+' 收盤 · '+(row.quoteSource||'FinMind')+'（日行情）';
        }else fallback();
      }catch{if(generation===quoteGeneration&&active===snapshot)fallback();}
    }
    finally{clearTimeout(timeout);if(generation===quoteGeneration&&active===snapshot)quoteTimer=setTimeout(refresh,30000);}
  }
  refresh();
}
function openSnapshot(snapshot, origin = 'saved') {
  active = snapshot; activeStore=repository(); unsavedInputs=false; analysis = analyze(snapshot);
  document.body.classList.add('has-research');
  $('welcome').hidden = true; $('research').hidden = false;
  $('stock-query').value = snapshot.stock.id;
  if (![...$('end-year').options].some(o => Number(o.value) === snapshot.endYear)) $('end-year').add(new Option(`${snapshot.endYear - 1911} 年`, snapshot.endYear));
  $('end-year').value = snapshot.endYear;
  document.title = `${snapshot.stock.id} ${snapshot.stock.name}｜本益比計算器`;
  $('stock-title').textContent = `${snapshot.stock.id} ${snapshot.stock.name}`;
  $('stock-avatar').textContent = snapshot.stock.name.slice(0, 1);
  $('stock-industry').textContent = snapshot.stock.industry || marketName(snapshot.stock.market);
  $('stock-meta').textContent = `${marketName(snapshot.stock.market)} · ${origin === 'live' ? '本次擷取' : origin === 'import' ? '匯入檔案' : '儲存快照'} ${dateFormat(snapshot.fetchedAt)}`;
  $('valuation-stock').textContent = `${snapshot.stock.id} ${snapshot.stock.name}`;
  $('save-status').textContent = origin === 'saved' ? `已開啟${repository().scope==='local'?'裝置':'帳號'}快照；資料不會自動更新，按「查詢個股」可重新擷取。` : origin === 'import' ? '已重新檢核匯入資料；這是檔案快照，非即時行情。' : `正在儲存到${repository().scope==='local'?'此瀏覽器':'登入帳號'}…`;
  const { rows, summary: s, audit, latest } = analysis;
  const peReference=historicalPE(s);
  startQuoteCard(snapshot, latest);
  $('metric-eps').textContent = format(s.avgEps); $('metric-eps-note').textContent = `原始各期合計 · 有效 ${s.epsYears} / 5 年`;
  $('metric-pe').textContent = `${format(s.avgL, 1)} / ${format(s.avgH, 1)}`; $('metric-pe-note').textContent = `採用 ${s.peYears} 個全年正 EPS 且通過檢核年度`; $('metric-pe-mean').textContent = `高低 PE 均值之平均價：${format(s.meanPE)} 倍${peReference.capped?"；估值參考45倍（原均值超過45倍）":""}`;
  const excluded = audit.filter(a => a.source === '股價').length;
  $('metric-quality').textContent = excluded ? `排除 ${excluded} 筆行情` : '未見異常行情';
  if (snapshot.warnings.length) $('metric-quality').textContent = '部分資料待補';
  $('period-label').textContent = `民國 ${snapshot.endYear - 4 - 1911}–${snapshot.endYear - 1911} 年 / ${snapshot.endYear - 4}–${snapshot.endYear}`;
  $('statistics-body').innerHTML = newestFirst(rows, 'year').map(r => `<tr><td><span class="year-label">${r.roc}</span><small>${r.year}</small></td><td>${format(r.eps)}${!r.completeEPS ? '<span class="quality-note">不足全年</span>' : ''}</td><td>${format(r.hi)}</td><td class="low-cell">${format(r.lo)}</td><td>${format(r.peH, 1)}</td><td>${format(r.peL, 1)}</td><td><span class="quality-label ${r.notes.length || r.excluded ? 'warn' : ''}">${r.notes.length ? '須留意' : r.excluded ? `排除 ${r.excluded} 筆` : '可供參考'}</span>${r.notes.length ? `<span class="quality-note">${escape(r.notes.join('；'))}</span>` : ''}</td></tr>`).join('');
  $('statistics-foot').innerHTML = `<tr><td>有效年度均值</td><td>${format(s.avgEps)}</td><td>${format(s.avgHi)}</td><td>${format(s.avgLo)}</td><td>${format(s.avgH, 1)}</td><td>${format(s.avgL, 1)}</td><td>${s.peYears} 年納入 PE</td></tr><tr><td colspan="4">高低 PE 均值之平均價（倍）</td><td colspan="2">${format(s.meanPE)}</td><td>有效高低 PE 均值相加 ÷ 2</td></tr><tr class="statistics-extremes"><td>最大 / 最小</td><td>${format(s.maxEps)}</td><td>${format(s.maxP)}</td><td>${format(s.minP)}</td><td>${format(s.maxPE, 1)}</td><td>${format(s.minPE, 1)}</td><td>依有效資料計算</td></tr>`;
  if(peReference.capped)$('statistics-foot').insertAdjacentHTML('beforeend',`<tr class="pe-reference-notice"><td colspan="7">${escape(peReference.referenceNote)}</td></tr>`);
  renderMobileStatistics();
  $('average-note').textContent = `EPS 平均採 ${s.epsYears} 個全年年度；價格平均採 ${s.priceYears} 個涵蓋 12 個月的年度；PE 平均採 ${s.peYears} 個有效年度。`;
  $('current-price-note').textContent = latest ? `帶入 ${latest.date} 收盤價，可自行調整。` : '請自行輸入目前股價。';
  calculator.setInputs(snapshot.inputs);
  researchControls.render();
  institutionReferences.render();
  $('export-pdf').disabled = false;
  renderPriceChart(); renderSummary(); renderFullReport();
  try { if(repository().scope==='local') localStorage.setItem('pe-lab-last', storage.keyFor(snapshot)); } catch { /* IndexedDB status is reported separately. */ }
}
function renderMobileStatistics() {
  const { rows: historyRows, summary: s } = analysis;
  const rows = newestFirst(historyRows, 'year');
  const range = (high, low, digits = 2) => `<div class="compact-range"><span>高</span><span class="compact-range-value">${format(high, digits)}</span></div><div class="compact-range"><span>低</span><span class="compact-range-value low-cell">${format(low, digits)}</span></div>`;
  $('statistics-compact').innerHTML = `<table id="compact-statistics-table" aria-label="五年 EPS、股價與 PE 橫向比較"><colgroup><col class="compact-year-col"><col class="compact-eps-col"><col class="compact-price-col"><col class="compact-pe-col"></colgroup><thead><tr><th scope="col">年度</th><th scope="col">EPS</th><th scope="col">股價（元）</th><th scope="col">PE（倍）</th></tr></thead><tbody>${rows.map(r => `<tr data-stat-year="${r.year}"><th scope="row">${r.roc}${r.notes.length || r.excluded ? '<span class="compact-check-mark" aria-label="此年度有資料須留意">＊</span>' : ''}</th><td class="compact-eps">${format(r.eps)}${!r.completeEPS ? '<span class="compact-check-mark" aria-label="EPS 不足全年">＊</span>' : ''}</td><td>${range(r.hi, r.lo)}</td><td>${range(r.peH, r.peL, 1)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">均值</th><td class="compact-eps">${format(s.avgEps)}</td><td>${range(s.avgHi, s.avgLo)}</td><td>${range(s.avgH, s.avgL, 1)}</td></tr><tr><th scope="row" colspan="3">高低 PE 均值之平均價（倍）</th><td>${format(s.meanPE)}</td></tr><tr class="statistics-extremes"><th scope="row">極值</th><td class="compact-eps">${format(s.maxEps)}</td><td>${range(s.maxP, s.minP)}</td><td>${range(s.maxPE, s.minPE, 1)}</td></tr></tfoot></table>`;
  $('statistics-extra-values').innerHTML = newestFirst(rows, 'year').map(r => `<section class="compact-audit-row"><h4>${r.roc} 年 <small>（${r.year}）</small></h4><p>有效行情 ${r.days} 筆 · EPS ${r.periods} 期 · 排除 ${r.excluded} 筆行情</p><p class="${r.notes.length || r.excluded ? 'compact-audit-warning' : ''}">${escape(r.notes.join('；') || (r.excluded ? `已排除 ${r.excluded} 筆異常行情，統計採用有效資料。` : '可供 PE 參考。'))}</p></section>`).join('');
  const peReference=historicalPE(s);
  if(peReference.capped)$('statistics-compact').querySelector('tfoot').insertAdjacentHTML('beforeend',`<tr class="pe-reference-notice"><td colspan="4">${escape(peReference.referenceNote)}</td></tr>`);
}
function renderPriceChart() {
  const rows = newestFirst(analysis.rows, 'year');
  const max = Math.max(...rows.map(x => x.hi || 0)) * 1.08 || 1;
  const left = 50, right = 440, x = n => left + (right - left) * n / max;
  const grid = Array.from({ length: 5 }, (_, i) => { const value = max * i / 4; const px = x(value); return `<path d="M${px} 13V218" stroke="#edf1ed"/><text x="${px}" y="240" text-anchor="middle" fill="#93a396" font-size="12">${Math.round(value)}</text>`; }).join('');
  $('price-chart').innerHTML = `<svg viewBox="0 0 500 255" aria-hidden="true">${grid}${rows.map((r, i) => { const y = 32 + i * 40; return `<text x="5" y="${y + 4}" fill="#7a9180" font-size="14">${r.roc}</text>${r.lo === null ? `<text x="${left}" y="${y + 4}" fill="#9ba69e" font-size="12">無有效行情</text>` : `<rect x="${x(r.lo)}" y="${y - 7}" width="${Math.max(2, x(r.hi) - x(r.lo))}" height="14" rx="7" fill="#e1ede1"/><path d="M${x(r.lo)} ${y}H${x(r.hi)}" stroke="#8aaf8b" stroke-width="2"/><circle cx="${x(r.lo)}" cy="${y}" r="4" fill="#468161"/><circle cx="${x(r.hi)}" cy="${y}" r="4" fill="#8db28b"/><text x="${x(r.lo) - 9}" y="${y + 4}" text-anchor="end" fill="#55765e" font-size="12">${format(r.lo, 1)}</text><text x="${x(r.hi) + 9}" y="${y + 4}" fill="#55765e" font-size="12">${format(r.hi, 1)}</text>`}`; }).join('')}</svg>`;
}
function renderSummary() {
  const s = analysis.summary, peReference=historicalPE(s);
  $('report-summary').innerHTML = `<p>在這五年間，最高為 <strong>${format(s.maxP)} 元</strong>，最低為 <strong>${format(s.minP)} 元</strong>。</p><p>全年 EPS 合計平均 <strong>${format(s.avgEps)} 元</strong>。以 ${s.peYears} 個通過檢核的年度計算，PE 低／高均值為 <strong>${format(s.avgL, 1)}／${format(s.avgH, 1)} 倍</strong>。</p><p>高低 PE 均值之平均價為 <strong>${format(s.meanPE)} 倍</strong>；預期 PE 無條件進位為 <strong>${peReference.valid ? Math.ceil(peReference.reference) : "—"} 倍</strong>，${peReference.capped?escape(peReference.referenceNote):"用原始中心與間距涵蓋低／高 PE 區間；間距大於 4 時減半一次並增加檔數。"}</p>${analysis.audit.length ? `<p class="report-warnings">共 ${analysis.audit.length} 筆行情或 EPS 紀錄被排除。異常值未納入上述統計。</p>` : ''}${active.warnings.length ? '<p class="report-warnings">部分資料尚未取得，受影響的歷史 PE 不予計算。</p>' : ''}<p class="report-warnings">EPS 為原始單季合計；歷史區間與自訂 PE 情境不能視為未來價格保證。</p>`;
}
async function persist(snapshot) {
  // Capture an independent value so later edits cannot change a queued save.
  const copy = structuredClone(snapshot), key = storage.keyFor(copy), destination=activeStore,epoch=storageEpoch;
  const task = saveQueue.catch(() => {}).then(async () => { if(epoch!==storageEpoch)throw new Error('儲存位置已變更，這次操作已停止。'); await destination.save(copy); if (epoch===storageEpoch && active && storage.keyFor(active) === key) $('save-status').textContent = `已儲存於${destination.scope==='local'?'此瀏覽器':'登入帳號'} · 資料擷取 ${dateFormat(copy.fetchedAt)} · 下載個股檔案可另行備份。`; if(epoch===storageEpoch)await refreshLibrary(); });
  saveQueue = task;
  try { await task; if(epoch===storageEpoch&&active&&storage.keyFor(active)===key&&JSON.stringify(active.inputs)===JSON.stringify(copy.inputs))unsavedInputs=false; return true; } catch (e) { if(epoch===storageEpoch){$('save-status').textContent = e.message; toast(e.message);} return false; }
}
function syncInputs() { if (active) active.inputs = calculator.getInputs(); }
const weeklyViews = new Map();
// Report-only refresh; never change the saved snapshot or valuation statistics.
const weeklyRefreshes = new WeakMap();
function refreshReportWeekly(snapshot,base){
  const old=weeklyRefreshes.get(snapshot),now=Date.now();
  if(old?.pending||now-(old?.attemptedAt||0)<15*60*1000||now-Date.parse(snapshot.fetchedAt)<15*60*1000)return;
  const entry={result:old?.result||base,attemptedAt:now,pending:true,status:'正在補查最新週線行情…'};
  weeklyRefreshes.set(snapshot,entry);
  const epoch=storageEpoch,first=`${snapshot.endYear+1}-01-01`,previousLast=entry.result.prices.at(-1)?.date;
  fm('TaiwanStockPrice',snapshot.stock.id,first).then(raw=>{
    const latest=analyze({...snapshot,fetchedAt:new Date().toISOString(),raw:{...snapshot.raw,prices:raw}}).prices.filter(p=>p.date>=first);
    if(!latest.length)throw Error('尚無可用的新行情');
    const combined=new Map(entry.result.prices.map(p=>[p.date,p]));
    for(const p of latest)combined.set(p.date,p);
    entry.result={...base,prices:[...combined.values()].sort((a,b)=>a.date.localeCompare(b.date))};
    entry.status='週線已補查至 '+entry.result.prices.at(-1).date;
    if(active===snapshot&&epoch===storageEpoch&&entry.result.prices.at(-1)?.date!==previousLast){
      const key=storage.keyFor(snapshot),state=weeklyViews.get(key);
      if(state)weeklyViews.set(key,{settings:state.settings});
    }
  }).catch(()=>{entry.status='最新行情補查未完成，保留原有週線及實際資料日期。';}).finally(()=>{
    entry.pending=false;
    if(active===snapshot&&epoch===storageEpoch&&document.body.dataset.view==='report')renderFullReport();
  });
}
function renderFullReport(printing = false) {
  if (!active || !analysis) return;
  syncInputs();
  if(!printing&&document.body.dataset.view==='report')refreshReportWeekly(active,analysis);
  const key = storage.keyFor(active), state = weeklyViews.get(key) || {}, refreshed=weeklyRefreshes.get(active), weeklyResult=refreshed?.result||analysis;
  $('report-document').innerHTML = reportMarkup(active, analysis, undefined, { ...researchControls.getAnnualEPS(), weekly: state.settings, weeklyView: state.view, printing, weeklyResult,weeklyRefreshStatus:refreshed?.status,smile:{source:$('export-pe-source').value,steps:Number($('smile-steps').value),year:$('smile-year').value} });
  if (!printing) bindWeeklyChart($('report-document').querySelector('[data-weekly-report]'), active, weeklyResult, state, next => weeklyViews.set(key, next));
}
let titleBeforePrint;
$('export-pdf').onclick = () => {
  if (!active) return;
  renderFullReport(true);
  titleBeforePrint = document.title;
  document.title = `${active.stock.id}_${active.stock.name}_本益比總結報表`;
  window.print();
};
window.addEventListener('beforeprint', () => renderFullReport(true));
window.addEventListener('afterprint', () => { if (titleBeforePrint) { document.title = titleBeforePrint; titleBeforePrint = null; } renderFullReport(); });
function download(data, filename, type) { const blob = new Blob([data], { type }); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
function filename(ext) { return `${active.stock.id}_${active.stock.name.replace(/[\\/:*?"<>|]/g, '')}_${active.endYear - 4 - 1911}-${active.endYear - 1911}.${ext}`; }
$('export-excel').onclick = async () => {
  if (!active) return;
  syncInputs(); const epoch=storageEpoch,snapshot = structuredClone(active), result = analysis, name = filename('xlsx'), button = $('export-excel'), buttonHTML = button.innerHTML;
  button.disabled = true; button.setAttribute('aria-busy', 'true');
  button.textContent = '準備分析中…';
  toast('正在準備Excel與補充分析資料…');
  try {
    const [context, institutional] = await Promise.all([researchControls.prepare(snapshot, result),institutionReferences.forExport(snapshot)]);
    context.institutional=institutional;
    if(epoch!==storageEpoch)return;
    download(exportWorkbook(snapshot, result, context), name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Excel已產生：含四面向研究摘要、年度EPS對應PE與分層微笑曲線。');
  } catch (e) { toast(`Excel產生失敗：${e.message}`); }
  finally { button.innerHTML = buttonHTML; button.disabled = false; button.removeAttribute('aria-busy'); }
};
$('save-file').onclick = () => { if (!active) return; syncInputs(); download(JSON.stringify(validateSnapshot(active), null, 2), filename('json'), 'application/json;charset=utf-8'); toast('已下載個股檔案，可在其他裝置匯入。'); };
$('download-report').onclick = () => { if (active) download(reportText(active, analysis), filename('txt'), 'text/plain;charset=utf-8'); };
$('copy-report').onclick = async () => { if (!active) return; try { await navigator.clipboard.writeText(reportText(active, analysis)); toast('已複製完整研究摘要。'); } catch { download(reportText(active, analysis), filename('txt'), 'text/plain;charset=utf-8'); toast('此瀏覽器無法複製，已改為下載摘要。'); } };
async function refreshLibrary() {
  const source=repository(),epoch=storageEpoch;
  try { const records=await source.list();if(epoch!==storageEpoch)return;library=records; renderLibrary(); }
  catch (e) { if(epoch!==storageEpoch)return; $('library-list').innerHTML = `<p class="empty-library">${escape(e.message)}</p>`; }
}
function renderLibrary() {
  $('library-count').textContent = library.length;
  $('recent-list').innerHTML = library.slice(0, 5).map(r => `<button class="recent-item" data-open="${escape(r.key)}"><span class="recent-symbol">${escape(r.stock.id)}</span><span><strong>${escape(r.stock.name)}</strong><small>${r.endYear - 4 - 1911}–${r.endYear - 1911} 年研究</small></span></button>`).join('') || '<p class="sidebar-hint">從一檔股票開始，<br>累積自己的研究資料庫。</p>';
  const q = normalize($('library-filter').value);
  const matches = library.filter(r => normalize(r.stock.id + r.stock.name).includes(q));
  $('library-list').innerHTML = matches.map(r => `<article class="library-card"><span class="tag">${escape(marketName(r.stock.market))}</span><h3 style="margin-top:14px">${escape(r.stock.id)} ${escape(r.stock.name)}</h3><p>民國 ${r.endYear - 4 - 1911}–${r.endYear - 1911} 年<br>擷取 ${escape(dateFormat(r.fetchedAt))}</p><div class="card-actions"><button class="button" data-open="${escape(r.key)}">開啟研究</button><button class="text-button" data-download="${escape(r.key)}">下載檔案</button><button class="text-button delete-button" data-delete="${escape(r.key)}" aria-label="刪除 ${escape(r.stock.id)} ${r.endYear - 1911} 年研究">刪除</button></div></article>`).join('') || `<div class="empty-library">${q ? '找不到符合的已存個股。' : '還沒有個股檔案。查詢第一檔股票後，研究結果會自動出現在這裡。'}</div>`;
}
$('library-filter').addEventListener('input', renderLibrary);
document.addEventListener('click', async event => {
  const open = event.target.closest('[data-open]'), del = event.target.closest('[data-delete]'), dl = event.target.closest('[data-download]');
  try {
    if (open) {
      ++requestId; searchController?.abort(); $('search-button').disabled = false; $('search-button').textContent = '查詢個股';
      const source=repository(),epoch=storageEpoch; const found = await source.get(open.dataset.open); if(epoch!==storageEpoch)return; if (!found) throw new Error('此檔案已不存在。'); openSnapshot(validateSnapshot(found.snapshot)); error(''); $('search-status').textContent = ''; location.hash = 'overview';
    }
    if (del && confirm(`確定刪除${repository().scope==='local'?'此瀏覽器':'目前登入帳號'}中的這份個股研究？已下載的檔案不受影響。`)) { await repository().remove(del.dataset.delete); await refreshLibrary(); toast('已刪除此筆儲存紀錄。'); }
    if (dl) { const epoch=storageEpoch; const found = await repository().get(dl.dataset.download); if(epoch!==storageEpoch)return; if (!found) throw new Error('此檔案已不存在。'); const s = validateSnapshot(found.snapshot); download(JSON.stringify(s, null, 2), `${s.stock.id}_${s.endYear - 1911}_PE-Lab.json`, 'application/json;charset=utf-8'); }
  } catch (e) { toast(e.message); }
});
$('import-button').onclick = () => $('import-file').click();
$('import-file').onchange = async event => {
  const epoch=storageEpoch;
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 15 * 1024 * 1024) throw new Error('檔案超過 15 MB，請確認是否為 PE Lab 個股 JSON 檔案。');
    let parsed; try { parsed = JSON.parse(await file.text()); } catch { throw new Error('無法讀取 JSON，請選擇由 PE Lab 下載的個股檔案。'); }
    if(epoch!==storageEpoch)return;
    const snapshot = validateSnapshot(parsed), result = analyze(snapshot);
    if (!result.prices.length) throw new Error('匯入檔案沒有通過檢核的行情。');
    const existing = await repository().get(storage.keyFor(snapshot));
    if(epoch!==storageEpoch)return;
    if (existing && !confirm('此個股與年度已有儲存紀錄，要以匯入檔案覆蓋嗎？')) return;
    ++requestId; searchController?.abort(); $('search-button').disabled = false; $('search-button').textContent = '查詢個股';
    openSnapshot(snapshot, 'import'); error(''); $('search-status').textContent = ''; await persist(snapshot); location.hash = 'overview'; toast('個股檔案已匯入，所有統計已重新計算。');
  } catch (e) { toast(e.message); } finally { event.target.value = ''; }
};
$('settings-button').onclick = () => $('settings-dialog').showModal();
// A mobile-accessible settings control belongs beside the connection source.
const mobileSettings = document.createElement('button'); mobileSettings.type = 'button'; mobileSettings.className = 'text-button connection-settings'; mobileSettings.textContent = '連線設定'; mobileSettings.onclick = () => $('settings-dialog').showModal(); document.querySelector('.topbar-meta').prepend(mobileSettings);
$('settings-form').onsubmit = event => { event.preventDefault(); token = $('finmind-token').value.trim(); $('finmind-token').value = ''; catalogPromise = null; catalogRetryAt=0; catalogIncomplete=false; $('settings-dialog').close(); toast(token ? '已套用 Token，僅在目前分頁有效。' : '已切換為公開 API。'); };
for (const button of document.querySelectorAll('.close-dialog')) button.onclick = () => button.closest('dialog').close();
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', event => { if (event.target === dialog && (event.clientX < dialog.getBoundingClientRect().left || event.clientX > dialog.getBoundingClientRect().right || event.clientY < dialog.getBoundingClientRect().top || event.clientY > dialog.getBoundingClientRect().bottom)) dialog.close(); });
$('open-audit').onclick = () => {
  if (!analysis) return;
  $('audit-description').textContent = `${active.stock.id} ${active.stock.name} · 擷取 ${dateFormat(active.fetchedAt)}。以下為查詢起日至擷取日的排除紀錄，包含當年資料。`;
  const notes = [...active.warnings, ...analysis.rows.filter(x => x.notes.length).map(x => `${x.roc} 年：${x.notes.join('；')}`)];
  $('audit-warnings').innerHTML = notes.length ? `<div class="warn-box">${notes.map(escape).join('<br>')}</div>` : '';
  $('audit-body').innerHTML = newestFirst(analysis.audit).map(a => `<tr><td>${escape(a.date)}</td><td>${escape(a.source)}</td><td>${escape(a.source === 'EPS' ? a.raw.value : a.raw.min)}</td><td>${escape(a.reason)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty-table">未發現需排除的紀錄。</td></tr>';
  $('audit-dialog').showModal();
};
async function changeStorage(){
  const pendingLocal=active&&activeStore.scope==='local'&&unsavedInputs ? structuredClone(active) : null;
  ++storageEpoch;++requestId;searchController?.abort();clearTimeout(inputTimer);weeklyViews.clear();
  active=null;analysis=null;library=[];calculator.setInputs({});researchControls.clearSession();
  institutionReferences.clear();
  document.body.classList.remove('has-research');$('welcome').hidden=false;$('research').hidden=true;
  $('valuation-stock').textContent='可直接輸入試算';$('save-status').textContent='';$('search-status').textContent='';error('');
  $('report-document').innerHTML='<div class="empty-library">請從目前個股庫開啟研究。</div>';$('export-pdf').disabled=true;
  $('search-button').disabled=false;$('search-button').textContent='查詢個股';document.title='本益比計算器｜PE Lab';
  unsavedInputs=false;closeSuggestions();$('search-card').removeAttribute('aria-busy');
  renderLibrary();if(pendingLocal)await localStore.save(pendingLocal);await refreshLibrary();
}
account=await createAccount({local:localStore,onChange:changeStorage,toast});
$('copy-to-account').onclick=async()=>{
  if(!active){toast('請先開啟要複製的裝置個股。');return;}
  if(repository().scope!=='local'||!account.isSignedIn())return;
  syncInputs();const snapshot=structuredClone(active),cloud=account.getCloudStore(),epoch=storageEpoch,button=$('copy-to-account');button.disabled=true;
  try{const existing=await cloud.get(storage.keyFor(snapshot));if(epoch!==storageEpoch)return;
    if(existing&&!confirm('帳號中已有此個股與年度，確定以目前裝置版本更新帳號版本？裝置原檔會保留。'))return;
    await cloud.save(snapshot);toast('已複製到登入帳號，裝置原檔保留。');
  }catch(e){toast(e.message)}finally{button.disabled=false;}
};
setView();
await refreshLibrary();
try { const last = localStorage.getItem('pe-lab-last'); if (repository().scope==='local' && last && requestId === 0) { const found = await repository().get(last); if (found && requestId === 0) openSnapshot(validateSnapshot(found.snapshot)); } } catch { /* The library and import remain available without localStorage. */ }
