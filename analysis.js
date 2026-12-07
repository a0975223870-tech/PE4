import { formatNumber } from './format.js?v=20261207-estimates';
export const API = 'https://api.finmindtrade.com/api/v4/data';
export const PES = [10, 11, 13, 15, 17, 19, 21, 23, 25, 30];
export const METHODS = '價格採 FinMind 未還原日行情；排除非正值、無成交、缺值、OHLC 矛盾與衝突重複資料。EPS 是原始單季（或半年）數值合計，非重編年報 EPS。全年資料不足、EPS 非正值或公司行動未驗證的年度不納入 PE 統計。';
export function number(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim().replaceAll(',', ''))) return null;
  const n = Number(typeof value === 'string' ? value.trim().replaceAll(',', '') : value);
  return Number.isFinite(n) ? n : null;
}
export const mean = values => { const a = values.filter(Number.isFinite); return a.length ? a.reduce((s, n) => s + n, 0) / a.length : null; };
const extreme = (values, fn) => { const a = values.filter(Number.isFinite); return a.length ? fn(...a) : null; };
export const normalize = value => String(value).trim().normalize('NFKC').toUpperCase();
export const taipeiYear = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric' }).format(new Date()));
export const DEFAULT_SCENARIO = Object.freeze({ center: 20, step: 5, steps: 3 });
export const PE_REFERENCE_LIMIT = 45;
// Historical estimates use unrounded five-year means. Round each completed
// scenario independently; custom assumptions remain a separate saved model.
export function historicalPE(summary) {
  const low = summary?.avgL, high = summary?.avgH;
  const valid = summary?.peYears > 0 && Number.isFinite(low) && Number.isFinite(high) && low > 0 && high >= low;
  if (!valid) return { valid: false, middle: null, step: null, low: null, high: null, levels: [] };
  const middle = (high + low) / 2, rawStep = (high - low) / 10;
  const capped = middle > PE_REFERENCE_LIMIT, reference = capped ? PE_REFERENCE_LIMIT : middle;
  const stepAdjusted = !capped && rawStep > 4, step = capped ? 5 : stepAdjusted ? rawStep / 2 : rawStep;
  const steps = stepAdjusted ? 10 : 5;
  const scenarioLow = capped ? reference-step*steps : low, scenarioHigh = capped ? reference+step*steps : high;
  const levels = Array.from({ length: steps * 2 + 1 }, (_, i) => {
    const offset = i - steps;
    const raw = i === 0 ? scenarioLow : i === steps * 2 ? scenarioHigh : reference + step * offset;
    return { offset, raw, pe: Math.ceil(raw) };
  });
  const referenceNote = capped ? `因五年高低 PE 均值之均值 ${formatNumber(middle)} 倍超過 ${PE_REFERENCE_LIMIT} 倍，以 ${PE_REFERENCE_LIMIT} 倍作為估值參考；間距 5 倍、上下各五檔。原始歷史數據保留。` : '';
  return { valid: true, middle, reference, capped, referenceNote, rawStep, stepAdjusted, step, steps, low, high, scenarioLow, scenarioHigh, levels };
}
export function generatePEs({ center, step, steps }) {
  center = number(center); step = number(step); steps = number(steps);
  if (!(center > 0 && center <= 10000) || !(step > 0 && step <= 10000) || !Number.isInteger(steps) || steps < 1 || steps > 5 || center - step * steps <= 0) return null;
  return Array.from({ length: steps * 2 + 1 }, (_, i) => Math.round((center + (i - steps) * step) * 1000000) / 1000000);
}
export function normalizeInputs(input = {}, baseYear = taipeiYear() - 1911) {
  const legacy = !Array.isArray(input.forecasts) && number(input.forecast) !== null;
  const forecasts = Array.from({ length: 3 }, (_, i) => {
    const f = input.forecasts?.[i]; const y = f ? number(f.year) : baseYear + i;
    return { year: Number.isInteger(y) && y > 0 && y < 1000 ? y : null, eps: f ? number(f.eps) : i === 0 && legacy ? number(input.forecast) : null };
  });
  const config = input.scenario || DEFAULT_SCENARIO;
  const scenario = { center: number(config.center), step: number(config.step), steps: number(config.steps) };
  if (config.customized === true) scenario.customized = true;
  scenario.levels = Array.isArray(config.levels) ? config.levels.slice(0, 11).map(number) : generatePEs(scenario) || [];
  return { current: number(input.current), forecasts, scenario, notes: typeof input.notes === 'string' ? input.notes.slice(0, 600) : '', legacyForecast: input.legacyForecast === true || legacy };
}
export function multiValuation(rawInputs) {
  const inputs = normalizeInputs(rawInputs);
  const { current, scenario } = inputs;
  const currentValid = current > 0;
  const errors = [];
  if (!generatePEs(scenario)) errors.push('預期 PE、每階間距須為正值，上下各 1–5 檔，最低一檔也須大於 0。');
  if (!scenario.levels.length || scenario.levels.some(pe => !(pe > 0 && pe <= 10000)) || new Set(scenario.levels).size !== scenario.levels.length) errors.push('每列 PE 須為大於 0、不超過 10,000 且不重複的數字。');
  if (!scenario.levels.includes(scenario.center)) errors.push('情境表需保留預期 PE；可按「重設等距情境」重新產生。');
  const validScenario = errors.length === 0;
  const forecasts = inputs.forecasts.map(f => {
    const duplicate = f.year !== null && inputs.forecasts.filter(x => x.year === f.year).length > 1;
    const reason = f.year === null ? '請輸入有效民國年度' : duplicate ? '年度重複，請調整' : f.eps === null ? '尚未輸入 EPS' : f.eps <= 0 ? 'EPS 非正值，不適用 PE' : '';
    return { ...f, valid: !reason, reason, pe: !reason && currentValid ? current / f.eps : null };
  });
  const lower = scenario.levels.filter(p => p < scenario.center && p > 0), higher = scenario.levels.filter(p => p > scenario.center);
  const representatives = [lower.length ? Math.max(...lower) : null, scenario.center, higher.length ? Math.min(...higher) : null].filter(Number.isFinite);
  const rows = scenario.levels.map(pe => ({ pe, zone: pe === scenario.center ? '預期 PE' : pe < scenario.center ? '低 PE' : '高 PE', representative: representatives.includes(pe), results: forecasts.map(f => {
    const price = validScenario && f.valid ? pe * f.eps : null;
    return { year: f.year, price, change: Number.isFinite(price) && currentValid ? (price - current) / current : null };
  }) }));
  return { inputs, current, currentValid, forecasts, rows, representatives, validScenario, errors };
}
const taipeiDate = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
export function latestCatalog(records) {
  const map = new Map();
  for (const item of records) if (/^\d{4,6}[A-Z]{0,2}$/.test(item.stock_id) && typeof item.stock_name === 'string') {
    const old = map.get(item.stock_id);
    if (!old || String(item.date) > String(old.date)) map.set(item.stock_id, item);
  }
  return [...map.values()];
}
export function resolveStock(query, list) {
  const q = normalize(query).split(/\s+/)[0];
  const exact = list.find(x => normalize(x.stock_id) === q || normalize(x.stock_name) === normalize(query));
  if (exact) return exact;
  const candidates = list.filter(x => normalize(x.stock_name).includes(normalize(query)));
  if (!query.trim()) throw new Error('請輸入股票代號或名稱。');
  if (candidates.length === 1) return candidates[0];
  if (candidates.length > 1) throw new Error(`找到多個標的，請輸入代號：${candidates.slice(0, 8).map(x => `${x.stock_id} ${x.stock_name}`).join('、')}`);
  throw new Error('查無此股票，請確認代號或名稱（3037 為「欣興」）。');
}
export function validateSnapshot(input) {
  if (!input || !['pe-lab/1', 'pe-lab/2'].includes(input.schema) || !input.stock || !/^\d{4,6}[A-Z]{0,2}$/.test(input.stock.id) || typeof input.stock.name !== 'string' || input.stock.name.length > 60) throw new Error('不是有效的本益比計算器個股檔案。');
  if (!Number.isInteger(input.endYear) || input.endYear < 2000 || input.endYear >= taipeiYear()) throw new Error('檔案統計年度不正確。');
  if (!validDate(String(input.fetchedAt).slice(0, 10)) || !Number.isFinite(Date.parse(input.fetchedAt))) throw new Error('檔案缺少有效的擷取時間。');
  const raw = {};
  for (const key of ['prices', 'financials', 'dividends', 'splits', 'parChanges']) {
    if (!Array.isArray(input.raw?.[key]) || input.raw[key].length > 50000 || input.raw[key].some(x => !x || typeof x !== 'object' || Array.isArray(x))) throw new Error(`檔案的 ${key} 資料格式不正確。`);
    raw[key] = input.raw[key];
  }
  return { schema: 'pe-lab/2', stock: { id: input.stock.id, name: input.stock.name, industry: String(input.stock.industry || '').slice(0, 60), market: String(input.stock.market || '').slice(0, 20) }, endYear: input.endYear, fetchedAt: input.fetchedAt, raw, checks: { dividends: input.checks?.dividends === true, splits: input.checks?.splits === true, parChanges: input.checks?.parChanges === true, financials: input.checks?.financials === true }, warnings: Array.isArray(input.warnings) ? input.warnings.filter(x => typeof x === 'string').slice(0, 10).map(x => x.slice(0, 300)) : [], inputs: normalizeInputs(input.inputs) };
}
export function analyze(snapshot) {
  const { stock, raw, endYear } = snapshot;
  const startYear = endYear - 4;
  const audit = [];
  const groups = new Map();
  const reject = (row, reason, source = '股價') => audit.push({ source, date: String(row.date || ''), stock_id: String(row.stock_id || ''), reason, raw: row });
  for (const p of raw.prices) {
    if (p.stock_id !== stock.id) { reject(p, '股票代號不符'); continue; }
    if (!validDate(p.date)) { reject(p, '日期格式錯誤'); continue; }
    if (p.date > taipeiDate(snapshot.fetchedAt)) { reject(p, '日期晚於擷取日'); continue; }
    const parsed = Object.fromEntries(['open', 'max', 'min', 'close', 'Trading_Volume'].map(k => [k, number(p[k])]));
    if (Object.values(parsed).some(n => n === null)) { reject(p, '價格或成交量缺值'); continue; }
    if (parsed.min <= 0 || parsed.max <= 0 || parsed.open <= 0 || parsed.close <= 0) { reject(p, '價格為 0 或負值'); continue; }
    if (parsed.Trading_Volume <= 0) { reject(p, '沒有成交量'); continue; }
    if (parsed.min > parsed.max || parsed.open < parsed.min || parsed.open > parsed.max || parsed.close < parsed.min || parsed.close > parsed.max) { reject(p, 'OHLC 高低價關係矛盾'); continue; }
    const list = groups.get(p.date) || []; list.push({ ...p, ...parsed }); groups.set(p.date, list);
  }
  const prices = [];
  for (const list of groups.values()) {
    const signature = p => ['open', 'max', 'min', 'close', 'Trading_Volume'].map(k => p[k]).join('|');
    if (new Set(list.map(signature)).size > 1) { list.forEach(p => reject(p, '同日期有衝突的行情')); continue; }
    prices.push(list[0]); list.slice(1).forEach(p => reject(p, '完全重複的行情'));
  }
  prices.sort((a, b) => a.date.localeCompare(b.date));
  const epsGroups = new Map();
  const badEpsYears = new Set();
  for (const e of raw.financials.filter(e => e.type === 'EPS')) {
    if (e.stock_id !== stock.id || !validDate(e.date) || !['03-31', '06-30', '09-30', '12-31'].includes(e.date.slice(5)) || number(e.value) === null) {
      reject(e, 'EPS 代號、日期或數值不正確', 'EPS');
      if (e.stock_id === stock.id && /^\d{4}/.test(String(e.date))) badEpsYears.add(Number(e.date.slice(0, 4)));
      continue;
    }
    const list = epsGroups.get(e.date) || []; list.push({ ...e, value: number(e.value) }); epsGroups.set(e.date, list);
  }
  const epsRows = [];
  for (const list of epsGroups.values()) {
    if (new Set(list.map(x => x.value)).size > 1) { badEpsYears.add(Number(list[0].date.slice(0, 4))); list.forEach(e => reject(e, '同季 EPS 數值衝突', 'EPS')); continue; }
    epsRows.push(list[0]); list.slice(1).forEach(e => reject(e, '完全重複的 EPS', 'EPS'));
  }
  const actionVerified = ['dividends', 'splits', 'parChanges'].every(k => snapshot.checks[k]);
  const actionYears = new Set();
  for (const d of raw.dividends.filter(x => x.stock_id === stock.id)) if ((number(d.StockEarningsDistribution) || 0) + (number(d.StockStatutorySurplus) || 0) > 0) {
    const date = validDate(d.StockExDividendTradingDate) ? d.StockExDividendTradingDate : d.date;
    if (validDate(date)) actionYears.add(Number(date.slice(0, 4)));
    else for (let y = startYear; y <= endYear; y++) actionYears.add(y);
  }
  for (const a of [...raw.splits, ...raw.parChanges].filter(x => x.stock_id === stock.id)) if (validDate(a.date)) actionYears.add(Number(a.date.slice(0, 4)));
  const rows = [];
  for (let year = startYear; year <= endYear; year++) {
    const p = prices.filter(x => Number(x.date.slice(0, 4)) === year);
    const e = epsRows.filter(x => Number(x.date.slice(0, 4)) === year);
    const quarters = e.map(x => x.date.slice(5)).sort().join(',');
    const completeEPS = !badEpsYears.has(year) && (quarters === '03-31,06-30,09-30,12-31' || (stock.market === 'emerging' && quarters === '06-30,12-31'));
    const completePrice = new Set(p.map(x => x.date.slice(5, 7))).size === 12;
    const eps = e.length && !badEpsYears.has(year) ? Math.round(e.reduce((s, x) => s + x.value, 0) * 1000000) / 1000000 : null;
    const hi = extreme(p.map(x => x.max), Math.max), lo = extreme(p.map(x => x.min), Math.min);
    const notes = [];
    if (!completeEPS) notes.push(`EPS 不足全年（${e.length} 期）或有衝突`);
    if (!completePrice) notes.push('行情未涵蓋 12 個月');
    if (eps !== null && eps <= 0) notes.push('EPS 非正值，不計 PE');
    if (!actionVerified) notes.push('公司行動尚未完整驗證');
    if (actionYears.has(year)) notes.push('有配股／分割／面額變更，須核對 EPS 股數基準');
    const eligible = completeEPS && completePrice && eps > 0 && actionVerified && !actionYears.has(year);
    rows.push({ year, roc: year - 1911, eps, periods: e.length, hi, lo, peH: eligible ? hi / eps : null, peL: eligible ? lo / eps : null, days: p.length, excluded: audit.filter(a => a.source === '股價' && a.date.startsWith(String(year))).length, completeEPS, completePrice, eligible, notes, firstDate: p[0]?.date || '', lastDate: p.at(-1)?.date || '' });
  }
  const fullEps = rows.filter(x => x.completeEPS).map(x => x.eps);
  const fullPrices = rows.filter(x => x.completePrice);
  const summary = { avgEps: mean(fullEps), maxEps: extreme(fullEps, Math.max), avgHi: mean(fullPrices.map(x => x.hi)), avgLo: mean(fullPrices.map(x => x.lo)), maxP: extreme(rows.map(x => x.hi), Math.max), minP: extreme(rows.map(x => x.lo), Math.min), avgH: mean(rows.map(x => x.peH)), avgL: mean(rows.map(x => x.peL)), maxPE: extreme(rows.map(x => x.peH), Math.max), minPE: extreme(rows.map(x => x.peL), Math.min), epsYears: fullEps.length, priceYears: fullPrices.length, peYears: rows.filter(x => x.eligible).length };
  summary.meanPE = historicalPE(summary).middle;
  return { rows, summary, audit, prices, epsRows, latest: prices.at(-1) || null };
}
export function valuation(current, forecast) {
  const price = number(current), eps = number(forecast);
  if (!(price > 0) || !(eps > 0)) return null;
  return { current: price, eps, pe: price / eps, rows: PES.map(pe => ({ pe, price: pe * eps, change: (pe * eps - price) / price, zone: pe < 11 ? '參考 PE' : pe <= 15 ? '低 PE' : pe <= 21 ? '預期 PE' : '高 PE', representative: [13, 19, 25].includes(pe) })) };
}
export function reportText(snapshot, result, options = {}) {
  const { stock, fetchedAt, endYear } = snapshot, s = result.summary, peReference=historicalPE(s);
  const fmt = n => formatNumber(n, 2, '無可用資料');
  const price = n => formatNumber(n, options.priceDigits ?? 2, '無可用資料');
  return `${stock.id} ${stock.name}｜五年研究摘要\n統計期間：民國 ${endYear - 4 - 1911}–${endYear - 1911} 年（不含今年）\n擷取時間：${fetchedAt}\n五年最低價：${price(s.minP)} 元；最高價：${price(s.maxP)} 元。\n全年 EPS 合計平均：${fmt(s.avgEps)} 元（${s.epsYears} 年）。\n歷史 PE 低／高均值：${fmt(s.avgL)}／${fmt(s.avgH)} 倍（${s.peYears} 個有效年度）。\n高低 PE 均值之平均價：${fmt(s.meanPE)} 倍；預期 PE：${peReference.valid ? Math.ceil(peReference.reference) : "無可用資料"} 倍（無條件進位）。${peReference.capped?"\n"+peReference.referenceNote:""}\n排除異常與重複行情：${result.audit.filter(x => x.source === '股價').length} 筆（含查詢範圍內當年資料）；可於資料檢核查看原因。\n${result.rows.filter(r => r.notes.length).map(r => `${r.roc} 年：${r.notes.join('；')}`).join('\n')}\n${snapshot.warnings.join('\n')}\n\n${forecastSummaryText(snapshot.inputs,options)}\n\n${METHODS}\n不同年度未還原價格可能受公司行動影響，不宜直接視為同股數基準。PE 高低為當年度價格除以當年度 EPS 合計，並非當日公告的歷史本益比；報酬為情境價差，不含股利、手續費與稅。\n來源：${API}\n本摘要為資料與假設的整理，非獲利預測。`;
}
export function forecastSummaryText(inputs, options = {}) {
  const m = multiValuation(inputs), fmt = n => formatNumber(n);
  const price = n => formatNumber(n, options.priceDigits ?? 2);
  const center = m.rows.find(r => r.pe === m.inputs.scenario.center);
  const lines = [`多年 EPS 與自訂 PE 假設`, `目前輸入股價：${price(m.current)} 元。預期 PE：${fmt(m.inputs.scenario.center)} 倍。`, `情境 PE：${m.inputs.scenario.levels.map(fmt).join(' / ')} 倍。`];
  m.forecasts.forEach((f, i) => { const v = center?.results[i]; lines.push(`${f.year || '未填年度'} 年：預估 EPS ${fmt(f.eps)} 元，目前 PE ${fmt(f.pe)} 倍；預期情境價 ${price(v?.price)} 元，價差報酬 ${Number.isFinite(v?.change) ? fmt(v.change * 100) + '%' : '—'}。${f.reason}`); });
  if (m.errors.length) lines.push(...m.errors);
  if (m.inputs.legacyForecast) lines.push('舊版單一 EPS 已保留於第一組，須自行確認年度與預估值。');
  if (m.inputs.notes) lines.push(`報表備註：${m.inputs.notes}`);
  lines.push('年度 EPS 與 PE 均為使用者假設；情境價差不含股利、手續費與稅。');
  return lines.join('\n');
}
