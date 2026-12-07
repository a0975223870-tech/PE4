import { formatNumber, newestFirst } from './format.js?v=20261207-estimates';
import { epsProgress } from './research.js?v=20261207-estimates';
import { historicalPE } from './analysis.js?v=20261207-estimates';
const fmt = (n, digits = 2) => formatNumber(n, digits, '未取得');
const pct = n => Number.isFinite(n) ? `${n >= 0 ? '+' : ''}${fmt(n * 100)}%` : '未取得';
const flow = n => !Number.isFinite(n) ? '資料不足' : n > 0 ? `買超 ${fmt(n, 0)} 張` : n < 0 ? `賣超 ${fmt(-n, 0)} 張` : '買賣超 0 張';
export function epsProgressText(progress) {
  const p = progress, prefix = `${p.year} 年全年預估 EPS ${fmt(p.target)} 元`;
  if (p.reason) return `${prefix}；${p.reason}。`;
  if (p.remainingQuarters === 0) return `${prefix}；全年已公告 EPS ${fmt(p.ytdEPS)} 元，${p.gap <= 0 ? '已達目標' : `距目標仍差 ${fmt(p.gap)} 元，四季皆已公告`}。`;
  return `${prefix}；前 ${p.quarters} 季累計 EPS ${fmt(p.ytdEPS)} 元，${p.neededEPS === 0 ? `已達目標，剩餘 ${p.remainingQuarters} 季` : `剩餘 ${p.remainingQuarters} 季合計仍需 EPS ${fmt(p.neededEPS)} 元（平均每季 ${fmt(p.perQuarter)} 元）`}。`;
}
export function researchSummary(snapshot, result, research, settings = {}) {
  const t = research.technical, c = research.chips, f = research.fundamental, peReference=historicalPE(result.summary);
  const price = value => fmt(value,settings.priceDigits ?? 2);
  const fundamental = [
    `高低 PE 均值之平均價 ${fmt(result.summary.meanPE)} 倍；五年有效高／低PE均值 ${fmt(result.summary.avgH)}／${fmt(result.summary.avgL)} 倍。`,
    ...(peReference.capped?[peReference.referenceNote]:[]),
    `${f.month || '最近月份'} 月營收 ${Number.isFinite(f.monthlyRevenue) ? fmt(f.monthlyRevenue / 1e8) + ' 億元' : '未取得'}，月增 ${pct(f.revenueMoM)}，年增 ${pct(f.revenueYoY)}。${(f.revenueRecords?.get(f.month) || '').replace('創歷史新高',`創歷史新高（${f.revenueHistoryFrom}起）`)}`,
    `${f.quarter || '最近一季'} 單季營收 ${Number.isFinite(f.revenueQuarter) ? fmt(f.revenueQuarter / 1e8) + ' 億元' : '未取得'}，年增 ${pct(f.revenueQuarterYoY)}。`,
    `單季EPS ${fmt(f.eps)} 元；${f.quarter ? Number(f.quarter.slice(0,4)) - 1911 + '年' : '當年'}前 ${f.ytdQuarters || '—'} 季累計EPS ${fmt(f.ytdEPS)} 元，近四季EPS ${fmt(f.ttmEPS)} 元。`,
    epsProgressText(epsProgress(snapshot, research, settings)),
    `毛利率 ${pct(f.grossMargin)}，營業利益率 ${pct(f.operatingMargin)}，淨利率 ${pct(f.netMargin)}。`,
  ];
  if (Number.isFinite(f.revenueYoY) && Number.isFinite(f.revenueQuarterYoY)) fundamental.push(f.revenueYoY > 0 && f.revenueQuarterYoY > 0 ? '最近月營收與單季營收均較去年同期成長；未據此保證未來EPS。' : f.revenueYoY < 0 && f.revenueQuarterYoY < 0 ? '最近月營收與單季營收均較去年同期減少。' : '最近月營收與單季營收的年增方向不一致，需分開觀察。');
  const chips = [20, 5].map(days => {
    const w = c.windows.find(r => r.days === days);
    return `近${days}日法人合計 ${flow(w?.total)}；外資 ${flow(w?.foreign)}、投信 ${flow(w?.trust)}、自營商 ${flow(w?.dealer)}。期間 ${w?.from || '—'}–${w?.to || '—'}。`;
  });
  const five = c.windows.find(r => r.days === 5), twenty = c.windows.find(r => r.days === 20);
  if (Number.isFinite(five?.total) && Number.isFinite(twenty?.total)) chips.push(twenty.total < 0 && five.total > 0 ? '近20日法人合計賣超，近5日轉為買超。' : twenty.total > 0 && five.total < 0 ? '近20日法人合計買超，近5日轉為賣超。' : twenty.total > 0 && five.total > 0 ? '近5日及近20日法人合計均為買超。' : twenty.total < 0 && five.total < 0 ? '近5日及近20日法人合計均為賣超。' : '近5日或近20日法人合計為零，未形成同向買賣超。');
  if (Number.isFinite(five?.foreign) && Number.isFinite(five?.trust) && five.foreign * five.trust < 0) chips.push('近5日外資與投信的買賣超方向相反。');
  chips.push(`融資餘額 ${fmt(c.marginBalance)}、當日增減 ${fmt(c.marginChange)}；融券餘額 ${fmt(c.shortBalance)}、當日增減 ${fmt(c.shortChange)}（FinMind原始單位）。`);
  const position = (ma, name) => Number.isFinite(t.close) && Number.isFinite(ma) ? `${name}${t.close > ma ? '之上' : t.close < ma ? '之下' : '附近'}` : `${name}資料不足`;
  const technical = [
    `行情截至 ${t.date || '未取得'}，收盤 ${price(t.close)} 元；盤勢判讀：${t.strength}。`,
    `五日線 ${price(t.ma5)}、十日線 ${price(t.ma10)}、月線（20日）${price(t.ma20)}、季線（60日）${price(t.ma60)}、年線（240日）${price(t.ma240)} 元。`,
    `目前收盤位於${position(t.ma5, '五日線')}、${position(t.ma10, '十日線')}、${position(t.ma20, '月線')}、${position(t.ma60, '季線')}、${position(t.ma240, '年線')}。`,
    `近5日價差 ${pct(t.change5)}、近20日價差 ${pct(t.change20)}；最新量能為前20日均量 ${fmt(t.volumeRatio)} 倍。`,
    '採未還原日行情；均線與價差是初步規則判讀，非含息總報酬或未來走勢預測。',
  ];
  const theme = [];
  if (settings.themeNotes?.trim()) theme.push({ date: settings.themeDate || '', text: `使用者補充${settings.themeDate ? '（' + settings.themeDate + '）' : ''}：${settings.themeNotes.trim()}`, source: settings.themeSource || '未附來源，尚未驗證' });
  const business = /法說|設備|訂單|產能|擴產|投資|研發|量產|客戶|伺服器|GPU|ASIC|AI|ABF/i;
  const news = newestFirst(research.news || [], 'publishedAt'), prioritized = [...news].sort((a,b) => b.date.localeCompare(a.date) || Number(business.test(b.title)) - Number(business.test(a.title)) || String(b.publishedAt).localeCompare(String(a.publishedAt)));
  theme.push(...prioritized.slice(0, 4).map(n => ({ date: n.publishedAt || n.date, text: `${n.date}｜${n.title}`, source: `${n.source || '新聞來源'}：${n.link}` })));
  if (!theme.length) theme.push({ text: '目前未取得可核對的題材新聞，未生成題材結論。可在App補充題材與來源。', source: '' });
  return { fundamental, chips, technical, theme: newestFirst(theme) };
}
