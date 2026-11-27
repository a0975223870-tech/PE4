import { API } from './analysis.js?v=20261127-research';

export function researchSheets(snapshot, result, model, research, h) {
  const { formula, styled, linked, priceFormula, yearValid } = h;
  const title = `${snapshot.stock.id} ${snapshot.stock.name}`;
  const sheet = (name, widths) => ({ name, widths, rows: [], merges: [], rowHeights: {}, plain: true, freeze: 0, defaultRowHeight: 23 });
  function row(s, values, style = 7) {
    s.rows.push(values.map(v => v && typeof v === 'object' ? v : styled(v, typeof v === 'number' ? 8 : style === 7 ? 20 : style === 6 ? 21 : style)));
    const lines = values.map((v, i) => typeof v !== 'string' ? 1 : Math.max(1, Math.ceil([...v].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0) / Math.max(8, s.widths[i] - 2))));
    s.rowHeights[s.rows.length] = Math.max(23, Math.max(...lines) * 16 + 6);
    return s.rows.length;
  }
  function wide(s, text, style = 11, height = 36, last = 'E') { const r = row(s, [text], style); s.merges.push(`A${r}:${last}${r}`); s.rowHeights[r] = height; }
  function heading(s, text, cols = 'E') { wide(s, text, 5, 36, cols); }
  const numeric = (value, percent = false) => styled(value, percent ? 18 : 8);
  const t = research.technical, c = research.chips, f = research.fundamental;

  const short = sheet('短線分析（初步）', [25, 23, 22, 23, 34, 18, 22, 18]);
  heading(short, `${title}｜短線分析（初步）`);
  wide(short, `分析擷取 ${research.fetchedAt}；行情截至 ${t.date || '無可用資料'}。股價採未還原日收盤，與手動試算股價分開。`);
  row(short, ['個股盤勢強弱', t.strength, '判讀條件', '收盤 > MA20 > MA60 為偏強；反向為偏弱，其餘整理。']);
  row(short, ['指標', '數值', '單位／算法', '資料日期', '檢核'], 6);
  [
    ['有效收盤價', t.close, '元', t.date, '非即時價格'],
    ['5日均線', t.ma5, '元／最近5筆有效收盤', t.date, '不足5筆留白'],
    ['20日均線', t.ma20, '元／最近20筆有效收盤', t.date, '不足20筆留白'],
    ['60日均線', t.ma60, '元／最近60筆有效收盤', t.date, '不足60筆留白'],
    ['近5交易日價差', numeric(t.change5, true), '收盤／5筆前收盤－1', t.date, t.abnormal ? '近期有超過25%單日價差，停用價差判讀' : '未含股利'],
    ['近20交易日價差', numeric(t.change20, true), '收盤／20筆前收盤－1', t.date, '未含股利'],
    ['成交量比', t.volumeRatio, '最新成交股數／前20日均量', t.date, '不含當日的20筆均量'],
    ['相對0050強弱', numeric(t.relative20, true), '同期間個股價差－0050價差', t.relativeDate, t.relativeStart ? `共同交易日 ${t.relativeStart} 起算` : '不足21個共同日期或價差異常'],
  ].forEach(values => row(short, values));
  wide(short, '短線為均線與價差的初步規則分析。未還原價格受除權息、減資或分割影響；不將此處價差當作含息總報酬。');
  if (t.staleDays > 7) wide(short, `行情距擷取日已 ${t.staleDays} 天，僅供歷史判讀。`);
  wide(short, `來源：${API}?dataset=TaiwanStockPrice&data_id=${snapshot.stock.id}；參考標的 0050。`);
  row(short, ['未來民國年度', '預估EPS（元）', '手動目前股價（元）', '目前PE（倍）', '性質'], 6);
  model.forecasts.forEach((v, i) => {
    const eps = `'五年統計'!$I$${3 + i * 2}`;
    row(short, [styled(v.year, 19), linked(eps, v.eps, 8), linked("'五年統計'!$A$12", model.current, 8), yearValid(v, model.forecasts) ? formula(`IF(AND(ISNUMBER(${eps}),${eps}>0,ISNUMBER('五年統計'!$A$12),'五年統計'!$A$12>0),'五年統計'!$A$12/${eps},"")`, v.pe, 8, true) : styled(null, 8), v.reason || '使用者預估，非已公告EPS']);
  });
  wide(short, '下列為短線分析實際採用的有效行情；被排除資料與原因見「資料檢核」。');
  row(short, ['日期', '開盤', '最高', '最低', '收盤', '成交股數', '標的'], 6);
  t.prices.forEach(p => row(short, [p.date, p.open, p.max, p.min, p.close, p.Trading_Volume, snapshot.stock.id]));
  row(short, ['0050參考行情日期', '開盤', '最高', '最低', '收盤', '成交股數', '標的'], 6);
  t.benchmark.forEach(p => row(short, [p.date, p.open, p.max, p.min, p.close, p.Trading_Volume, '0050']));

  const chip = sheet('籌碼面數據', [23, 23, 23, 24, 24, 24, 22]);
  heading(chip, `${title}｜籌碼面數據`);
  wide(chip, `法人資料截至 ${c.date || '未取得'}；融資融券截至 ${c.marginDate || '未取得'}。法人彙總單位：張＝股數÷1,000。`);
  row(chip, ['交易日數', '外資（不含外資自營）', '外資自營商', '投信', '自營商', '合計', '期末日'], 6);
  c.windows.forEach(w => row(chip, [styled(w.days, 19), w.foreign, w.foreignDealer, w.trust, w.dealer, w.total, w.to]));
  wide(chip, '以個股最近1／5／20筆有效行情日期對齊法人資料；任一日或法人分類缺值，該項合計留白。自營商合併／拆分不重複加總。', 11, 42);
  row(chip, ['融資餘額', c.marginBalance, '當日增減', c.marginChange, '原始單位', c.marginDate]);
  row(chip, ['融券餘額', c.shortBalance, '當日增減', c.shortChange, '原始單位', c.marginDate]);
  wide(chip, '融資融券保留 FinMind 資料原始單位，未與法人股數直接混合；缺值不當成0。');
  wide(chip, '來源與分類說明：https://finmind.github.io/tutor/TaiwanMarket/Chip/');
  row(chip, ['法人日期', '原始分類', '買進（股）', '賣出（股）', '買賣超（股）'], 6);
  c.institutions.forEach(p => row(chip, [p.date, p.name, Number(p.buy), Number(p.sell), Number(p.buy) - Number(p.sell)]));
  row(chip, ['融資融券日期', '融資今日餘額', '融資昨日餘額', '融券今日餘額', '融券昨日餘額'], 6);
  c.margin.forEach(p => row(chip, [p.date, Number(p.MarginPurchaseTodayBalance), Number(p.MarginPurchaseYesterdayBalance), Number(p.ShortSaleTodayBalance), Number(p.ShortSaleYesterdayBalance)]));

  const fundamental = sheet('基本面自動摘要', [28, 24, 26, 26, 35]);
  heading(fundamental, `${title}｜基本面自動摘要`);
  f.summary.forEach(text => wide(fundamental, text, 11, text.length > 70 ? 48 : 36));
  row(fundamental, ['指標', '數值', '期間', '計算基準', '資料檢核'], 6);
  [
    ['單季EPS', f.eps, f.quarter, 'FinMind原始單季', '元／股'],
    ['去年同期EPS', f.previousEPS, f.quarter, '上年同季', '非正值基期不計百分比成長'],
    ['近四季EPS合計', f.ttmEPS, f.quarter, '連續四個季度合計', '股數基準需另行核對'],
    ['單季營收', f.revenueQuarter, f.quarter, '原始財報金額（元）', '非月營收加總'],
    ['單季營收年增', numeric(f.revenueQuarterYoY, true), f.quarter, '本季／去年同季－1', '基期須為正值'],
    ['毛利率', numeric(f.grossMargin, true), f.quarter, '同季毛利／營收', '分母須為正值'],
    ['營業利益率', numeric(f.operatingMargin, true), f.quarter, '同季營業利益／營收', '分母須為正值'],
    ['淨利率', numeric(f.netMargin, true), f.quarter, '同季稅後淨利／營收', '分母須為正值'],
    ['最新月營收', f.monthlyRevenue, f.month, '元', '月份≠公告日'],
    ['月營收月增', numeric(f.revenueMoM, true), f.month, '本月／上月－1', '缺比較期留白'],
    ['月營收年增', numeric(f.revenueYoY, true), f.month, '本月／去年同月－1', '缺比較期留白'],
    ['年初至今營收', f.ytdRevenue, f.month, '同年1月至最新月份（元）', '缺任一月留白'],
    ['累計營收年增', numeric(f.ytdYoY, true), f.month, '相同月份累計比較', '兩年度月份均須齊全'],
  ].forEach(values => row(fundamental, values));
  wide(fundamental, '來源：https://finmind.github.io/tutor/TaiwanMarket/Fundamental/；本頁為數據自動摘要，無需AI帳號，不產生未來獲利保證。');
  row(fundamental, ['營收月份', '營收（元）', '資料日期', '股票代號', '原始國別'], 6);
  f.revenue.forEach(p => row(fundamental, [`${p.revenue_year}-${String(p.revenue_month).padStart(2, '0')}`, Number(p.revenue), p.date, p.stock_id, p.country || '']));
  row(fundamental, ['財報期末', '原始科目', '原始金額／數值', '原始名稱', '股票代號'], 6);
  f.financials.forEach(p => row(fundamental, [p.date, p.type, Number(p.value), p.origin_name || '', p.stock_id]));

  const smile = sheet('微笑曲線', [23, 16, 17, 17, 17, 3, 18, 18, 16, 16, 16, 16, 16, 16]);
  heading(smile, `${title}｜PE微笑曲線`);
  wide(smile, '估值示意，橫軸為情境位置，並非時間或股價走勢。', 11, 32);
  row(smile, ['低PE', linked("'五年統計'!$H$7", result.summary.minPE, 15), '五年最低PE']);
  row(smile, ['預期PE', linked("'五年統計'!$G$8", model.middle, 15), '五年高低PE均值之均值']);
  row(smile, ['高PE', linked("'五年統計'!$H$6", result.summary.maxPE, 15), '五年最高PE']);
  row(smile, ['上下各幾檔', styled(model.steps, 19), '每側含對應極值']);
  wide(smile, `本次匯出採${model.source === 'history' ? '歷史微笑曲線' : '原自訂PE情境'}；原自訂試算保留於「評價試算」。`);
  if (!model.validScenario) model.errors.forEach(error => wide(smile, error));
  row(smile, ['情境', 'PE（倍）', ...model.forecasts.map(p => `${p.year ?? '未填'}年價格（元）`)], 6);
  const firstData = smile.rows.length + 1;
  model.rows.forEach((r, i) => {
    const peRow = 13 + i, rowNumber = smile.rows.length + 1;
    row(smile, [r.representative ? (i === 0 ? '低PE' : i === model.rows.length - 1 ? '高PE' : '預期PE') : r.zone, linked(`'五年統計'!$B$${peRow}`, r.pe, 15), ...r.results.map((p, j) => yearValid(model.forecasts[j], model.forecasts) && model.validScenario ? formula(priceFormula(`B${rowNumber}`, `'五年統計'!$I$${3 + j * 2}`), p.price, 8, true) : styled(null, 8))]);
  });
  if (model.validScenario && model.rows.length) {
    while (smile.rows.length < Math.max(24, firstData + model.rows.length + 2)) smile.rows.push([]);
    wide(smile, '曲線資料：高PE往低PE，再回到高PE；可編輯的原生Excel圖表引用下表。');
    row(smile, ['情境位置', 'PE（倍）'], 6);
    const start = smile.rows.length + 1;
    const indices = [...model.rows.keys()].reverse().concat([...model.rows.keys()].slice(1));
    const x = indices.map((index, i) => model.high > model.low ? Math.sqrt(Math.max(0, (model.rows[index].pe - model.low) / (model.high - model.low))) * (i < model.rows.length - 1 ? -1 : 1) : (i - model.rows.length + 1) / Math.max(1, model.rows.length - 1));
    indices.forEach((index, i) => row(smile, [x[i], linked(`B${firstData + index}`, model.rows[index].pe, 15)]));
    smile.chart = { sheet: smile.name, start, end: smile.rows.length, x, y: indices.map(i => model.rows[i].pe) };
  }
  return [short, chip, fundamental, smile];
}
