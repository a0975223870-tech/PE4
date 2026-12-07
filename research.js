import { analyze, historicalPE, mean, multiValuation, number } from './analysis.js?v=20261207-estimates';
import { formatNumber } from './format.js?v=20261207-estimates';

export const RESEARCH_SOURCES = {
  recentPrices: 'TaiwanStockPrice', institutions: 'TaiwanStockInstitutionalInvestorsBuySell',
  margin: 'TaiwanStockMarginPurchaseShortSale', revenue: 'TaiwanStockMonthRevenue',
  financials: 'TaiwanStockFinancialStatements', benchmark: 'TaiwanStockPrice',
  news: 'TaiwanStockNews',
};
export function smileValuation(inputs, summary, settings = {}) {
  const base = multiValuation(inputs), source = settings.source === 'custom' ? 'custom' : 'history';
  const history = historicalPE(summary), steps = source === 'custom' ? base.inputs.scenario.steps : history.steps ?? 5;
  const middle = history.middle;
  let low = null, center = null, high = null, levels = [], errors = [];
  if (source === 'custom') {
    levels = [...base.inputs.scenario.levels].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
    low = levels[0] ?? null; high = levels.at(-1) ?? null; center = base.inputs.scenario.center;
    errors = [...base.errors];
  } else {
    if (!history.valid) errors.push('尚無足夠且通過檢核的歷史 PE，無法建立歷史微笑曲線。');
    if (!errors.length) { levels = history.levels.map(r => r.pe); low = levels[0]; center = levels[steps]; high = levels.at(-1); }
  }
  const validScenario = errors.length === 0;
  const rawRows = levels.map((pe, i) => ({
    pe, offset: source === 'history' ? i - steps : null, rawPE: source === 'history' ? history.levels[i].raw : pe,
    zone: i === 0 ? '低 PE' : i === levels.length - 1 ? '高 PE' : (source === 'history' ? i === steps : pe === center) ? '預期 PE' : (source === 'history' ? i < steps : pe < center) ? '低 PE 區間' : '高 PE 區間',
    representative: i === 0 || i === levels.length - 1 || (source === 'history' ? i === steps : pe === center),
    results: base.forecasts.map(f => { const price = validScenario && f.valid ? pe * f.eps : null; return { year: f.year, price, change: Number.isFinite(price) && base.currentValid ? (price - base.current) / base.current : null }; }),
  }));
  const unique = new Map();
  for (const row of rawRows) if (!unique.has(row.pe) || row.offset === 0) unique.set(row.pe, row);
  const rows = [...unique.values()].map(row => ({ ...row, representative: [low, center, high].includes(row.pe), zone: row.pe === center ? '預期 PE' : row.pe === low ? '低 PE' : row.pe === high ? '高 PE' : row.pe < center ? '低 PE 區間' : '高 PE 區間' }));
  return { ...base, source, steps, low, high, center, middle, reference:history.reference, capped:source==='history'&&history.capped===true, referenceNote:source==='history'?history.referenceNote:'', step: source === 'history' ? history.step : base.inputs.scenario.step, rawStep: source === 'history' ? history.rawStep : null, stepAdjusted: source === 'history' && history.stepAdjusted === true, rawLow: history.low, rawHigh: history.high, centerIndex: rows.findIndex(r => r.pe === center), errors, validScenario, rows, rawRows, representatives: [...new Set([low, center, high].filter(Number.isFinite))], inputs: { ...base.inputs, scenario: { ...base.inputs.scenario, center, levels: rows.map(r => r.pe) } } };
}
export function smileBands(model) {
  const rows = model.rows.filter(r => Number.isFinite(r.pe));
  return [model.high, model.center, model.low].map((pe, i) => {
    const index = i === 0 ? rows.length - 1 : i === 2 ? 0 : model.centerIndex;
    return { label: ['高 PE', '預期', '低 PE'][i], pe, from: rows[Math.max(0, index - 1)]?.pe ?? null, to: rows[Math.min(rows.length - 1, index + 1)]?.pe ?? null };
  });
}
export const REVENUE_HISTORY_START = '2002-02-01';
export function revenueRecords(revenue, fullHistory = false) {
  let highest = -Infinity, previousMonth = null, continuous = true;
  const byYear = new Map(), records = new Map();
  for (const row of [...revenue].sort((a,b) => Number(a.revenue_year)-Number(b.revenue_year) || Number(a.revenue_month)-Number(b.revenue_month))) {
    const year = Number(row.revenue_year), month = Number(row.revenue_month), value = number(row.revenue), serial = year * 12 + month;
    if (!Number.isFinite(value) || value < 0) continue;
    if (previousMonth !== null && serial !== previousMonth + 1) continuous = false;
    const earlier = byYear.get(year) || [];
    const annual = month > 1 && earlier.length === month - 1 && value > Math.max(...earlier);
    const historical = fullHistory && continuous && highest > -Infinity && value > highest;
    const label = [annual ? '創當年新高' : '', historical ? '創歷史新高' : ''].filter(Boolean).join('、');
    records.set(`${year}-${String(month).padStart(2,'0')}`, label);
    earlier.push(value); byYear.set(year, earlier); highest = Math.max(highest,value); previousMonth = serial;
  }
  return records;
}
export function annualEPSAssumption(snapshot, settings = {}) {
  const year = number(settings.annualEPSYear) ?? Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric'}).format(new Date())) - 1911;
  const matches = (snapshot.inputs?.forecasts || []).filter(f => number(f.year) === year);
  const eps = number(settings.annualEPS) ?? (matches.length === 1 ? number(matches[0].eps) : null);
  return {year,eps};
}
export function epsProgress(snapshot, research, settings = {}) {
  const {year,eps:target} = annualEPSAssumption(snapshot, settings);
  const financials = research.fundamental.financials.filter(r => r.type === 'EPS' && Number(r.date.slice(0,4)) === year + 1911);
  const quarters = financials.length ? Math.max(...financials.map(r => Number(r.date.slice(5,7)) / 3)) : 0;
  const complete = quarters > 0 && financials.length === quarters && Array.from({length:quarters},(_,i)=>i+1).every(q=>financials.some(r=>Number(r.date.slice(5,7))/3===q));
  const ytdEPS = complete ? financials.reduce((sum,r)=>sum + number(r.value),0) : null;
  const remainingQuarters = complete ? 4 - quarters : null;
  const reason = !(target > 0) ? '請輸入全年預估 EPS' : !complete ? '該年度已公告 EPS 不完整，暫不計算差額' : '';
  const gap = !reason ? target - ytdEPS : null;
  const neededEPS = Number.isFinite(gap) ? Math.max(0, gap) : null;
  return {year,target,quarters,ytdEPS,remainingQuarters,neededEPS,gap,perQuarter:remainingQuarters > 0 && Number.isFinite(neededEPS) ? neededEPS / remainingQuarters : null,reason};
}
const dateOK = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const ratio = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b : null;
const growth = (a, b) => { const r = ratio(a, b); return r === null ? null : r - 1; };
const f = (value, digits = 2) => formatNumber(value, digits, '無可用資料');
const percent = value => Number.isFinite(value) ? `${formatNumber(value * 100, 1)}%` : '無可用資料';
const nonnegative = value => number(value) !== null && number(value) >= 0;

export function analyzeResearch(snapshot, original, bundle = {}) {
  const asOf = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(bundle.fetchedAt || snapshot.fetchedAt)), raw = bundle.raw || {}, audit = [];
  function clean(source, data, key, validate) {
    const groups = new Map();
    for (const r of data || []) {
      const reason = r.stock_id !== snapshot.stock.id ? '股票代號不符' : !dateOK(r.date) || r.date > asOf ? '日期無效或晚於擷取日' : validate(r);
      if (reason) { audit.push({ source, date: String(r.date || ''), reason, raw: r }); continue; }
      const id = key(r), values = groups.get(id) || []; values.push(r); groups.set(id, values);
    }
    const out = [];
    for (const values of groups.values()) {
      const signatures = values.map(r => JSON.stringify(Object.keys(r).sort().map(k => [k, r[k]])));
      if (new Set(signatures).size > 1) { values.forEach(r => audit.push({ source, date: r.date, reason: '同一日期／科目有衝突，整組排除', raw: r })); continue; }
      out.push(values[0]); values.slice(1).forEach(r => audit.push({ source, date: r.date, reason: '重複紀錄已排除', raw: r }));
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  const priced = raw.recentPrices ? analyze({ ...snapshot, fetchedAt: bundle.fetchedAt || snapshot.fetchedAt, raw: { ...snapshot.raw, prices: raw.recentPrices } }) : original;
  const prices = priced.prices, latest = prices.at(-1), asOfPrice = latest?.date ?? '';
  if (raw.recentPrices) audit.push(...priced.audit.filter(a => a.source === '股價').map(a => ({ ...a, source: '短線行情' })));
  const moving = n => prices.length >= n ? mean(prices.slice(-n).map(p => p.close)) : null;
  const roc = n => prices.length > n ? growth(latest.close, prices.at(-n - 1).close) : null;
  const ma5 = moving(5), ma10 = moving(10), ma20 = moving(20), ma60 = moving(60), ma240 = moving(240);
  const volumeBase = prices.length >= 21 ? mean(prices.slice(-21, -1).map(p => p.Trading_Volume)) : null;
  const abnormal = prices.slice(-61).some((p, i, a) => i && Math.abs(p.close / a[i - 1].close - 1) > .25);
  let strength = !latest || ma20 === null || ma60 === null ? '資料不足' : abnormal ? '價差異常，暫不判定' : latest.close > ma20 && ma20 > ma60 ? '偏強' : latest.close < ma20 && ma20 < ma60 ? '偏弱' : '整理';
  const staleDays = latest ? Math.round((Date.parse(asOf) - Date.parse(latest.date)) / 86400000) : null;
  if (staleDays > 7) strength = `歷史判讀：${strength}（資料非近期）`;
  let benchmark = [], relative20 = null, relativeDate = '', relativeStart = '';
  if (raw.benchmark?.length) {
    const b = analyze({ ...snapshot, stock: { ...snapshot.stock, id: '0050' }, fetchedAt: bundle.fetchedAt || snapshot.fetchedAt, raw: { ...snapshot.raw, prices: raw.benchmark, financials: [] } });
    benchmark = b.prices; audit.push(...b.audit.filter(a => a.source === '股價').map(a => ({ ...a, source: '0050參考行情' })));
    const byDate = new Map(benchmark.map(p => [p.date, p.close]));
    const common = prices.filter(p => byDate.has(p.date)).slice(-21);
    if (common.length === 21 && !abnormal && !common.some((p, i) => i && Math.abs(byDate.get(p.date) / byDate.get(common[i - 1].date) - 1) > .25)) {
      relative20 = growth(common.at(-1).close, common[0].close) - growth(byDate.get(common.at(-1).date), byDate.get(common[0].date));
      relativeDate = common.at(-1).date; relativeStart = common[0].date;
    }
  }
  const technical = { date: asOfPrice, close: latest?.close ?? null, ma5, ma10, ma20, ma60, ma240, change5: abnormal ? null : roc(5), change20: abnormal ? null : roc(20), volumeRatio: ratio(latest?.Trading_Volume, volumeBase), relative20, relativeDate, relativeStart, strength, staleDays, abnormal, prices, benchmark };

  const names = ['Foreign_Investor', 'Foreign_Dealer_Self', 'Investment_Trust', 'Dealer', 'Dealer_self', 'Dealer_Hedging'];
  const institutions = clean('法人', raw.institutions, r => `${r.date}:${r.name}`, r => !names.includes(r.name) || !nonnegative(r.buy) || !nonnegative(r.sell) ? '法人分類或買賣股數無效' : '');
  const institutionDates = new Map();
  for (const r of institutions) { const day = institutionDates.get(r.date) || {}; day[r.name] = number(r.buy) - number(r.sell); institutionDates.set(r.date, day); }
  const daily = [...institutionDates].map(([date, d]) => {
    const dealer = Number.isFinite(d.Dealer) && !Number.isFinite(d.Dealer_self) && !Number.isFinite(d.Dealer_Hedging) ? d.Dealer : !Number.isFinite(d.Dealer) && Number.isFinite(d.Dealer_self) && Number.isFinite(d.Dealer_Hedging) ? d.Dealer_self + d.Dealer_Hedging : null;
    const parts = [d.Foreign_Investor, d.Foreign_Dealer_Self, d.Investment_Trust, dealer];
    return { date, foreign: d.Foreign_Investor ?? null, foreignDealer: d.Foreign_Dealer_Self ?? null, trust: d.Investment_Trust ?? null, dealer, total: parts.every(Number.isFinite) ? parts.reduce((a, b) => a + b, 0) : null };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const dailyMap = new Map(daily.map(d => [d.date, d]));
  const windows = [1, 5, 20].map(days => {
    const dates = prices.slice(-days).map(p => p.date), rows = dates.map(d => dailyMap.get(d));
    const sum = key => dates.length === days && rows.every(r => Number.isFinite(r?.[key])) ? rows.reduce((a, r) => a + r[key], 0) / 1000 : null;
    return { days, from: dates[0] || '', to: dates.at(-1) || '', foreign: sum('foreign'), foreignDealer: sum('foreignDealer'), trust: sum('trust'), dealer: sum('dealer'), total: sum('total') };
  });
  const margin = clean('融資融券', raw.margin, r => r.date, r => ['MarginPurchaseTodayBalance', 'MarginPurchaseYesterdayBalance', 'ShortSaleTodayBalance', 'ShortSaleYesterdayBalance'].some(k => !nonnegative(r[k])) ? '融資融券餘額缺值或為負值' : '');
  const marginLast = margin.at(-1);
  const chips = { institutions, daily, windows, margin, date: daily.at(-1)?.date || '', marginDate: marginLast?.date || '', marginBalance: number(marginLast?.MarginPurchaseTodayBalance), marginChange: marginLast ? number(marginLast.MarginPurchaseTodayBalance) - number(marginLast.MarginPurchaseYesterdayBalance) : null, shortBalance: number(marginLast?.ShortSaleTodayBalance), shortChange: marginLast ? number(marginLast.ShortSaleTodayBalance) - number(marginLast.ShortSaleYesterdayBalance) : null };

  const financials = clean('財報', raw.financials ?? snapshot.raw.financials, r => `${r.date}:${r.type}`, r => number(r.value) === null || !['03-31', '06-30', '09-30', '12-31'].includes(r.date.slice(5)) ? '財報數值或季末日期無效' : '');
  const financialMap = new Map(financials.map(r => [`${r.date}:${r.type}`, number(r.value)]));
  const quarter = financials.filter(r => r.type === 'EPS').at(-1)?.date || '';
  const get = (type, date = quarter) => financialMap.get(`${date}:${type}`) ?? null;
  const previousQuarterYear = quarter ? `${Number(quarter.slice(0, 4)) - 1}${quarter.slice(4)}` : '';
  const quarterDates = [];
  if (quarter) { const year = Number(quarter.slice(0, 4)), q = ['03-31', '06-30', '09-30', '12-31'].indexOf(quarter.slice(5)); for (let i = 3; i >= 0; i--) { const slot = q - i; quarterDates.push(`${year + Math.floor(slot / 4)}-${['03-31', '06-30', '09-30', '12-31'][(slot + 4) % 4]}`); } }
  const ttmValues = quarterDates.map(d => get('EPS', d));
  const ttmEPS = quarterDates.length === 4 && ttmValues.every(Number.isFinite) ? ttmValues.reduce((a, b) => a + b, 0) : null;
  const currentYearQuarters = quarter ? ['03-31', '06-30', '09-30', '12-31'].filter(d => d <= quarter.slice(5)).map(d => `${quarter.slice(0,4)}-${d}`) : [];
  const ytdValues = currentYearQuarters.map(d => get('EPS', d));
  const ytdEPS = ytdValues.length && ytdValues.every(Number.isFinite) ? ytdValues.reduce((a, b) => a + b, 0) : null;
  const revenue = clean('月營收', raw.revenue, r => `${r.revenue_year}-${r.revenue_month}`, r => !nonnegative(r.revenue) || !Number.isInteger(number(r.revenue_year)) || !(number(r.revenue_year) >= 1900 && number(r.revenue_year) <= Number(asOf.slice(0, 4))) || !Number.isInteger(number(r.revenue_month)) || !(number(r.revenue_month) >= 1 && number(r.revenue_month) <= 12) || `${r.revenue_year}-${String(r.revenue_month).padStart(2, '0')}` >= asOf.slice(0, 7) ? '營收金額、月份無效或期間尚未完成' : '').sort((a, b) => Number(a.revenue_year) - Number(b.revenue_year) || Number(a.revenue_month) - Number(b.revenue_month));
  const revenueMap = new Map(revenue.map(r => [`${r.revenue_year}-${r.revenue_month}`, number(r.revenue)]));
  const month = revenue.at(-1), monthYear = number(month?.revenue_year), monthNumber = number(month?.revenue_month);
  const previousMonth = monthNumber === 1 ? revenueMap.get(`${monthYear - 1}-12`) : revenueMap.get(`${monthYear}-${monthNumber - 1}`);
  const yearAgoMonth = month ? revenueMap.get(`${monthYear - 1}-${monthNumber}`) : null;
  const yearTotal = year => { if (!monthNumber) return null; const values = Array.from({ length: monthNumber }, (_, i) => revenueMap.get(`${year}-${i + 1}`)); return values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) : null; };
  const fundamental = { quarter, eps: get('EPS'), previousEPS: get('EPS', previousQuarterYear), ttmEPS, revenueQuarter: get('Revenue'), revenueQuarterYoY: growth(get('Revenue'), get('Revenue', previousQuarterYear)), grossMargin: ratio(get('GrossProfit'), get('Revenue')), operatingMargin: ratio(get('OperatingIncome'), get('Revenue')), netMargin: ratio(get('IncomeAfterTaxes'), get('Revenue')), month: month ? `${monthYear}-${String(monthNumber).padStart(2, '0')}` : '', monthlyRevenue: number(month?.revenue), revenueMoM: growth(number(month?.revenue), previousMonth), revenueYoY: growth(number(month?.revenue), yearAgoMonth), ytdRevenue: yearTotal(monthYear), ytdYoY: growth(yearTotal(monthYear), yearTotal(monthYear - 1)), financials, revenue };
  fundamental.revenueRecords = revenueRecords(revenue, bundle.revenueHistoryComplete === true && !audit.some(a => a.source === '月營收' && a.reason !== '重複紀錄已排除'));
  fundamental.revenueHistoryFrom = revenue.length ? `${revenue[0].revenue_year}-${String(revenue[0].revenue_month).padStart(2,'0')}` : '';
  fundamental.ytdEPS = ytdEPS;
  fundamental.ytdQuarters = currentYearQuarters.length;
  fundamental.summary = [
    `分析方式：依數據與固定規則產生的基本面摘要，非生成式 AI。`,
    quarter ? `最近財報期末 ${quarter}：單季 EPS ${f(fundamental.eps)} 元，去年同期 ${f(fundamental.previousEPS)} 元；近四季 EPS ${f(ttmEPS)} 元。` : '缺少有效 EPS 財報，無法判讀獲利。',
    month ? `${fundamental.month} 月營收 ${f(fundamental.monthlyRevenue / 1e8)} 億元，月增 ${percent(fundamental.revenueMoM)}，年增 ${percent(fundamental.revenueYoY)}；累計年增 ${percent(fundamental.ytdYoY)}。` : '月營收尚未取得，不據此推論成長。',
    `同季毛利率 ${percent(fundamental.grossMargin)}、營業利益率 ${percent(fundamental.operatingMargin)}、淨利率 ${percent(fundamental.netMargin)}。缺少對應財報欄位時留白。`,
    '未來 EPS 為使用者假設，不由歷史成長率直接推估。期末日與營收月份均非正式公告日；財報為原始季度資料。',
  ];
  const news = clean('題材新聞', (raw.news || []).map(r => ({ ...r, publishedAt: r.date, date: String(r.date || '').slice(0, 10) })), r => r.link, r => {
    if (typeof r.title !== 'string' || !r.title.trim() || r.title.length > 500) return '新聞標題無效';
    if (bundle.newsDates?.length && !bundle.newsDates.includes(r.date)) return '新聞日期超出本次查詢範圍';
    try { if (!['https:', 'http:'].includes(new URL(r.link).protocol)) return '新聞來源連結無效'; } catch { return '新聞來源連結無效'; }
    return '';
  }).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const checks = Object.entries(RESEARCH_SOURCES).map(([key, dataset]) => {
    const status = bundle.statuses?.[key], data = raw[key];
    const latestDate = key === 'news' ? news[0]?.date || '' : key === 'revenue' ? fundamental.month : key === 'financials' ? quarter : key === 'recentPrices' ? asOfPrice : key === 'benchmark' ? benchmark.at(-1)?.date || '' : key === 'institutions' ? chips.date : chips.marginDate;
    return { key, dataset, state: status?.state || (data ? '已取得' : '未補充'), count: data?.length ?? 0, latestDate, note: status?.error || (!data ? '本次未取得；已有快照只作具日期標示的參考。' : !data.length ? '回傳空資料，未補 0。' : '') };
  });
  return { fetchedAt: bundle.fetchedAt || snapshot.fetchedAt, asOf, technical, chips, fundamental, news, newsDates: bundle.newsDates || [], checks, audit };
}

export async function loadResearch(snapshot, request, signal) {
  const fetchedAt = new Date().toISOString(), today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const from = days => new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
  const specs = Object.entries(RESEARCH_SOURCES);
  const newsDates = [from(0), from(1), from(2)], newsFailures = [];
  const getNews = async () => {
    const responses = await Promise.allSettled(newsDates.map(date => request('TaiwanStockNews', snapshot.stock.id, date, signal)));
    responses.forEach((r, i) => { if (r.status === 'rejected') newsFailures.push(`${newsDates[i]}：${r.reason?.message || '連線失敗'}`); });
    if (responses.every(r => r.status === 'rejected')) throw new Error(newsFailures.join('；'));
    return responses.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  };
  const results = await Promise.allSettled(specs.map(([key, dataset]) => key === 'news' ? getNews() : request(dataset, key === 'benchmark' ? '0050' : snapshot.stock.id, key === 'revenue' ? REVENUE_HISTORY_START : from(key === 'financials' ? 1100 : key === 'institutions' || key === 'margin' ? 100 : 400), signal)));
  const raw = {}, statuses = {};
  results.forEach((r, i) => { const key = specs[i][0]; if (r.status === 'fulfilled') { raw[key] = r.value; statuses[key] = { state: r.value.length ? '已取得' : '無資料' }; } else { statuses[key] = { state: '未取得', error: r.reason?.message || '連線失敗' }; } });
  if (statuses.news?.state !== '未取得') statuses.news = { ...statuses.news, state: newsFailures.length ? '部分取得' : statuses.news.state, error: `${newsDates.at(-1)}–${newsDates[0]}（逐日查詢）；${newsFailures.join('；')}` };
  return { fetchedAt, raw, statuses, newsDates, revenueHistoryComplete: statuses.revenue?.state === '已取得' };
}
