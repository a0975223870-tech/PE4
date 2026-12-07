import { API } from './analysis.js?v=20261207-estimates';
import { epsProgress, smileBands } from './research.js?v=20261207-estimates';
import { epsProgressText, researchSummary } from './research-summary.js?v=20261207-estimates';
import { excelNumberText, formatNumber, newestFirst } from './format.js?v=20261207-estimates';

export function researchSheets(snapshot, result, model, research, h, settings = {}) {
  const { formula, styled, linked, priceFormula, yearValid } = h;
  const title = `${snapshot.stock.id} ${snapshot.stock.name}`;
  const sheet = (name, widths) => ({ name, widths, rows: [], merges: [], rowHeights: {}, plain: true, freeze: 0, defaultRowHeight: 23 });
  function row(s, values, style = 7) {
    s.rows.push(values.map(v => v && typeof v === 'object' ? v : styled(v, typeof v === 'number' ? 8 : style === 7 ? 20 : style === 6 ? 21 : style)));
    const lines = values.map((input, i) => { const v = input && typeof input === 'object' ? input.value : input; return typeof v !== 'string' ? 1 : Math.max(1, Math.ceil([...v].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0) / Math.max(8, s.widths[i] - 2))); });
    s.rowHeights[s.rows.length] = Math.max(23, Math.max(...lines) * 16 + 6);
    return s.rows.length;
  }
  function wide(s, text, style = 11, height = 36, last = 'E') { const r = row(s, [text], style); s.merges.push(`A${r}:${last}${r}`); s.rowHeights[r] = height; }
  function heading(s, text, cols = 'E') { wide(s, text, 5, 36, cols); }
  const numeric = (value, percent = false) => styled(value, percent ? 18 : 8);
  const num = value => formatNumber(value, 2, '未取得');
  const priceNum = value => formatNumber(value, 1, '未取得');
  function forecastBlock(s, includeTarget = false) {
    row(s, ['未來民國年度', '預估EPS（元）', '手動目前股價（元）', '目前PE（倍）', includeTarget ? '預期情境價（元）' : '性質'], 6);
    model.forecasts.forEach((v, i) => {
      const eps = `'五年統計'!$I$${3 + i * 2}`;
      const targetRow = Math.max(24, 13 + model.rows.length + 3) + 2 + i;
      row(s, [styled(v.year, 19), linked(eps, v.eps, 15), linked("'五年統計'!$A$12", model.current, 28), yearValid(v, model.forecasts) ? formula(`IF(AND(ISNUMBER(${eps}),${eps}>0,ISNUMBER('五年統計'!$A$12),'五年統計'!$A$12>0),'五年統計'!$A$12/${eps},"")`, v.pe, 15, true) : styled(null, 15), includeTarget ? linked(`'五年統計'!$I$${targetRow}`, model.rows[model.centerIndex]?.results[i]?.price, 28) : v.reason || '使用者預估，非已公告EPS']);
    });
    s.freeze = s.rows.length;
  }
  const chipNumber = value => styled(value, 24);
  const t = research.technical, c = research.chips, f = research.fundamental;

  const short = sheet('短線分析（初步）', [25, 23, 22, 23, 34, 18, 22, 18]);
  heading(short, `${title}｜短線分析（初步）`);
  forecastBlock(short);
  wide(short, `分析擷取 ${research.fetchedAt}；行情截至 ${t.date || '無可用資料'}。股價採未還原日收盤，與手動試算股價分開。`);
  row(short, ['個股盤勢強弱', t.strength, '判讀條件', '收盤 > MA20 > MA60 為偏強；反向為偏弱，其餘整理。']);
  row(short, ['指標', '數值', '單位／算法', '資料日期', '檢核'], 6);
  [
    ['收盤價', styled(t.close,27), '元', t.date, '非即時價格'],
    ['5日均線', styled(t.ma5,27), '元／最近5筆有效收盤', t.date, '不足5筆留白'],
    ['20日均線', styled(t.ma20,27), '元／最近20筆有效收盤', t.date, '不足20筆留白'],
    ['60日均線', styled(t.ma60,27), '元／最近60筆有效收盤', t.date, '不足60筆留白'],
    ['近5交易日價差', numeric(t.change5, true), '收盤／5筆前收盤－1', t.date, t.abnormal ? '近期有超過25%單日價差，停用價差判讀' : '未含股利'],
    ['近20交易日價差', numeric(t.change20, true), '收盤／20筆前收盤－1', t.date, '未含股利'],
    ['成交量比', t.volumeRatio, '最新成交股數／前20日均量', t.date, '不含當日的20筆均量'],
    ['相對0050強弱', numeric(t.relative20, true), '同期間個股價差－0050價差', t.relativeDate, t.relativeStart ? `共同交易日 ${t.relativeStart} 起算` : '不足21個共同日期或價差異常'],
  ].forEach(values => row(short, values));
  wide(short, '短線為均線與價差的初步規則分析。未還原價格受除權息、減資或分割影響；不將此處價差當作含息總報酬。');
  if (t.staleDays > 7) wide(short, `行情距擷取日已 ${t.staleDays} 天，僅供歷史判讀。`);
  wide(short, `來源：${API}?dataset=TaiwanStockPrice&data_id=${snapshot.stock.id}；參考標的 0050。`);
  wide(short, '下列為短線分析實際採用的有效行情；被排除資料與原因見「資料檢核」。');
  row(short, ['日期', '開盤', '最高', '最低', '收盤', '成交股數', '標的'], 6);
  newestFirst(t.prices).forEach(p => row(short, [p.date, ...[p.open,p.max,p.min,p.close].map(n=>styled(n,27)), p.Trading_Volume, snapshot.stock.id]));
  row(short, ['0050參考行情日期', '開盤', '最高', '最低', '收盤', '成交股數', '標的'], 6);
  newestFirst(t.benchmark).forEach(p => row(short, [p.date, ...[p.open,p.max,p.min,p.close].map(n=>styled(n,27)), p.Trading_Volume, '0050']));

  const chip = sheet('籌碼面數據', [23, 23, 23, 24, 24, 24, 22]);
  heading(chip, `${title}｜籌碼面數據`);
  row(chip, ['交易日數', '外資（不含外資自營）', '外資自營商', '投信', '自營商', '合計', '期末日'], 6);
  c.windows.forEach(w => row(chip, [styled(w.days, 19), ...[w.foreign, w.foreignDealer, w.trust, w.dealer, w.total].map(chipNumber), w.to]));
  chip.freeze = chip.rows.length;
  const progress = epsProgress(snapshot, research, settings);
  row(chip, ['民國年度','全年預估EPS','已公告累計EPS','已公告季數','剩餘季數','仍需EPS合計','剩餘每季平均EPS'],6);
  const progressRow = chip.rows.length + 1;
  const targetIndex = model.forecasts.filter(v => v.year === progress.year).length === 1 ? model.forecasts.findIndex(v => v.year === progress.year) : -1;
  const targetCell = settings.annualEPS == null && targetIndex >= 0 ? linked(`'五年統計'!$I$${3+targetIndex*2}`,progress.target,15) : styled(progress.target,15);
  row(chip,[styled(progress.year,19),targetCell,styled(progress.ytdEPS,15),styled(progress.quarters || null,19),Number.isFinite(progress.remainingQuarters) ? formula(`4-D${progressRow}`,progress.remainingQuarters,19,true) : styled(null,19),Number.isFinite(progress.ytdEPS) ? formula(`IF(AND(ISNUMBER(B${progressRow}),B${progressRow}>0),MAX(0,B${progressRow}-C${progressRow}),"")`,progress.neededEPS,15,true) : styled(null,15),Number.isFinite(progress.ytdEPS) ? formula(`IF(AND(ISNUMBER(F${progressRow}),ISNUMBER(E${progressRow}),E${progressRow}>0),F${progressRow}/E${progressRow},"")`,progress.perQuarter,15,true) : styled(null,15)]);
  const progressTextFormula = (prefix = '') => {
    const b=`${prefix}B${progressRow}`, c=`${prefix}C${progressRow}`, d=`${prefix}D${progressRow}`, e=`${prefix}E${progressRow}`, f=`${prefix}F${progressRow}`, g=`${prefix}G${progressRow}`;
    return `"${progress.year} 年全年預估 EPS "&IF(AND(ISNUMBER(${b}),${b}>0),${excelNumberText(b)}&" 元；"&IF(ISNUMBER(${c}),"前 "&${excelNumberText(d,0)}&" 季累計 EPS "&${excelNumberText(c)}&" 元，"&IF(${e}=0,IF(${b}<=${c},"全年已達目標","四季皆已公告，距目標仍差 "&${excelNumberText(f)}&" 元"),IF(${f}=0,"已達目標，剩餘 "&${excelNumberText(e,0)}&" 季","剩餘 "&${excelNumberText(e,0)}&" 季合計仍需 EPS "&${excelNumberText(f)}&" 元（平均每季 "&${excelNumberText(g)}&" 元）")),"該年度已公告 EPS 不完整，暫不計算差額"),"未填，請輸入全年預估 EPS")`;
  };
  wide(chip,formula(`${progressTextFormula()}&"。全年預估EPS可在B${progressRow}調整；資料缺值不補0。"`,`${epsProgressText(progress)} 全年預估EPS可在B${progressRow}調整；資料缺值不補0。`,11,true),11,44,'G');
  wide(chip, `法人資料截至 ${c.date || '未取得'}；融資融券截至 ${c.marginDate || '未取得'}。法人彙總單位：張＝股數÷1,000。`);
  wide(chip, '以個股最近1／5／20筆有效行情日期對齊法人資料；任一日或法人分類缺值，該項合計留白。自營商合併／拆分不重複加總。', 11, 42);
  row(chip, ['融資餘額', c.marginBalance, '當日增減', c.marginChange, '原始單位', c.marginDate]);
  row(chip, ['融券餘額', c.shortBalance, '當日增減', c.shortChange, '原始單位', c.marginDate]);
  wide(chip, '融資融券保留 FinMind 資料原始單位，未與法人股數直接混合；缺值不當成0。');
  wide(chip, '來源與分類說明：https://finmind.github.io/tutor/TaiwanMarket/Chip/');
  row(chip, ['法人日期', '原始分類', '買進（股）', '賣出（股）', '買賣超（股）'], 6);
  newestFirst(c.institutions).forEach(p => row(chip, [p.date, p.name, Number(p.buy), Number(p.sell), chipNumber(Number(p.buy) - Number(p.sell))]));
  row(chip, ['融資融券日期', '融資今日餘額', '融資昨日餘額', '融券今日餘額', '融券昨日餘額'], 6);
  newestFirst(c.margin).forEach(p => row(chip, [p.date, Number(p.MarginPurchaseTodayBalance), Number(p.MarginPurchaseYesterdayBalance), Number(p.ShortSaleTodayBalance), Number(p.ShortSaleYesterdayBalance)]));

  const fundamental = sheet('四面向研究摘要', [25, 24, 25, 24, 32]);
  const narrative = researchSummary(snapshot, result, research, {...settings,priceDigits:1});
  const reportLine = (text, style = 22) => {
    const units = [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2.5 : 1.15), 0);
    wide(fundamental, text, style, Math.max(30, Math.ceil(units / 124) * 21 + 8));
  };
  heading(fundamental, title);
  forecastBlock(fundamental, true);
  reportLine(`產業：${snapshot.stock.industry || '未提供'}｜${t.date || '未取得行情'}收盤 ${priceNum(t.close)} 元｜最近四季EPS對應收盤PE：${t.close > 0 && f.ttmEPS > 0 ? num(t.close / f.ttmEPS) + ' 倍' : '未取得'}`);
  reportLine(`近五年最高價 ${priceNum(result.summary.maxP)} 元、最低價 ${priceNum(result.summary.minP)} 元；平均高PE ${num(result.summary.avgH)} 倍、平均低PE ${num(result.summary.avgL)} 倍。`);
  const meanRow = row(fundamental, ['高低 PE 均值之平均價（倍）', linked("'五年統計'!$G$8", model.middle, 15), '預期PE（進位）', linked("'五年統計'!$J$8", Number.isFinite(model.reference) ? Math.ceil(model.reference) : null, 15), '五年有效高低PE均值之平均']);
  fundamental.rowHeights[meanRow] = 42;
  if(model.capped)reportLine(model.referenceNote,11);
  for (const [label, lines] of [['基本面', narrative.fundamental], ['籌碼面', narrative.chips], ['技術面', narrative.technical]]) {
    reportLine(label, 23);
    lines.filter(line => label !== '基本面' || !line.startsWith('高低 PE 均值之平均價')).forEach(line => {
      if (label === '基本面' && line.startsWith(`${progress.year} 年全年預估 EPS`)) wide(fundamental,formula(progressTextFormula("'籌碼面數據'!"),line,22,true),22,44);
      else reportLine(line);
    });
  }
  reportLine('題材面', 23);
  narrative.theme.forEach(item => {
    const chars = [...item.text];
    for (let i = 0; i < chars.length; i += 150) reportLine(chars.slice(i, i + 150).join(''));
    if (item.source) reportLine(item.source, 11);
  });
  reportLine('題材新聞僅作研究線索，需核對公司公告；使用者補充內容另標示來源。', 11);
  reportLine(`擷取 ${research.fetchedAt}；以上為資料自動摘要，非生成式AI。明細與檢核如下。`, 11);
  row(fundamental, []);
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
  ].sort((a,b) => String(b[2]).localeCompare(String(a[2]))).forEach(values => row(fundamental, values));
  wide(fundamental, '來源：https://finmind.github.io/tutor/TaiwanMarket/Fundamental/；本頁為數據自動摘要，無需AI帳號，不產生未來獲利保證。');
  wide(fundamental,`營收新高以FinMind可取得的歷史月營收比較（${f.revenueHistoryFrom || '未取得'}起）；當年比較須具備該年先前各月，歷史比較須完整擷取且期間無缺月。`);
  fundamental.widths.push(32);
  row(fundamental, ['營收月份', '營收（元）', '資料日期', '股票代號', '原始國別','新高備註'], 6);
  newestFirst(f.revenue.map(p => ({ ...p, period: `${p.revenue_year}-${String(p.revenue_month).padStart(2, '0')}` })), 'period').forEach(p => row(fundamental, [p.period, Number(p.revenue), p.date, p.stock_id, p.country || '',f.revenueRecords?.get(p.period) || '']));
  row(fundamental, ['財報期末', '原始科目', '原始金額／數值', '原始名稱', '股票代號'], 6);
  newestFirst(f.financials).forEach(p => row(fundamental, [p.date, p.type, Number(p.value), p.origin_name || '', p.stock_id]));

  function createSmile(selected, name = '微笑曲線') {
  const smile = sheet(name, [23, 16, 17, 17, 30, 3, 18, 18, 16, 16, 16, 16, 16, 16]);
  const forecast = model.forecasts[selected];
  heading(smile, `${title}｜${forecast.year ?? '未填年度'}年PE微笑曲線`);
  wide(smile, '橘色U線與三層橫線為估值分層示意，非等比例價格或走勢。', 11, 32);
  row(smile, ['情境', '代表PE', '情境價格（元）', 'PE區間', '圖上標籤'], 6);
  const epsRef = `'五年統計'!$I$${3 + selected * 2}`, bands = smileBands(model), diagramRows = [];
  bands.forEach(band => {
    const index = band.label === '高 PE' ? model.rows.length - 1 : band.label === '低 PE' ? 0 : model.centerIndex;
    const r = smile.rows.length + 1, lo = `'五年統計'!$B$${13 + Math.max(0, index - 1)}`, hi = `'五年統計'!$B$${13 + Math.min(model.rows.length - 1, index + 1)}`;
    const price = model.validScenario && forecast.valid ? band.pe * forecast.eps : null;
    const peText = num(band.pe), rangeText = `${num(band.from)}–${num(band.to)}`, priceText = `PE=${peText}，價格=${Number.isFinite(price) ? priceNum(price) + '元' : '未設定有效EPS'}`;
    const mainLow=h.historyBounds.low, mainHigh=h.historyBounds.high, mainMiddle=h.historyBounds.middle,mainStep="'五年統計'!$D$9";
    const stepCount=h.historyBounds.steps;
    const offset=band.label==='高 PE'?stepCount:band.label==='低 PE'?`-(${stepCount})`:'0';
    const rawPE=n=>`${mainMiddle}+${mainStep}*(${n})`;
    const representativePE=band.label==='高 PE'?mainHigh:band.label==='低 PE'?mainLow:mainMiddle;
    const historicalPE=`IF(COUNT(${mainLow},${mainHigh},${mainMiddle})=3,ROUNDUP(${representativePE},0),"")`;
    const from = band.label==='低 PE'?`ROUNDUP(${mainLow},0)`:`IF(${mainStep}<1,MAX(ROUNDUP(${mainLow},0),B${r}-1),ROUNDUP(${rawPE(`(${offset})-1`)},0))`;
    const to = band.label==='高 PE'?`ROUNDUP(${mainHigh},0)`:`IF(${mainStep}<1,MIN(ROUNDUP(${mainHigh},0),B${r}+1),ROUNDUP(${rawPE(`(${offset})+1`)},0))`;
    row(smile, [band.label, model.validScenario ? model.source==='history'?formula(historicalPE,band.pe,15,true):linked(`'五年統計'!$B$${13 + index}`, band.pe, 15) : styled(null,15), model.validScenario && yearValid(forecast, model.forecasts) ? formula(priceFormula(`B${r}`, epsRef), price, 28, true) : styled(null,28), model.validScenario ? formula(model.source==='history'?`IF(ISNUMBER(B${r}),${excelNumberText(from)}&"–"&${excelNumberText(to)},"")`:`IF(COUNT(${lo},${hi})=2,${excelNumberText(lo)}&"–"&${excelNumberText(hi)},"")`, rangeText, 20, true) : styled('未取得'), formula(`"PE="&IF(ISNUMBER(B${r}),${excelNumberText(`B${r}`)},"未取得")&"，價格="&IF(ISNUMBER(C${r}),${excelNumberText(`C${r}`,1)}&"元","未設定有效EPS")`, priceText, 20, true)]);
    diagramRows.push(r);
  });
  wide(smile, `${forecast.year ?? '未填年度'}年EPS假設；上下各${model.steps}檔計算後相同PE省略。PE區間取代表值的相鄰檔位。`);
  wide(smile, `本次採${model.source === 'history' ? '歷史微笑曲線' : '原自訂PE情境'}；原自訂試算保留於「評價試算」。`);
  if (model.source === 'history') wide(smile, model.capped ? model.referenceNote : `以五年高低PE均值計算中心與原始間距；間距大於4先減半一次，保留原本低／高端點並計算${model.rawRows.length}檔；無條件進位且相同PE省略後顯示${model.rows.length}檔。`);
  if (!model.validScenario) model.errors.forEach(error => wide(smile, error));
  row(smile, ['情境', 'PE（倍）', ...model.forecasts.map(p => `${p.year ?? '未填'}年價格（元）`)], 6);
  const firstData = smile.rows.length + 1;
  model.rows.forEach((r, i) => {
    const peRow = 13 + i, rowNumber = smile.rows.length + 1;
    row(smile, [r.representative ? (r.pe === model.center ? '預期PE' : i === 0 ? '低PE' : '高PE') : r.zone, linked(`'五年統計'!$B$${peRow}`, r.pe, 15), ...r.results.map((p, j) => yearValid(model.forecasts[j], model.forecasts) && model.validScenario ? formula(priceFormula(`B${rowNumber}`, `'五年統計'!$I$${3 + j * 2}`), p.price, 27, true) : styled(null, 27))]);
  });
  if (!forecast.valid) wide(smile, '此年度尚未完成有效年度與正值EPS，未產生年度曲線。');
  if (model.validScenario && model.rows.length && forecast.valid) {
    while (smile.rows.length < Math.max(24, firstData + model.rows.length + 2)) smile.rows.push([]);
    wide(smile, '以下為示意圖座標與標籤引用資料；座標高度不是實際PE或價格。');
    row(smile, ['情境位置', '示意高度'], 6);
    const series = [], addSeries = (x, y, options = {}) => {
      const start = smile.rows.length + 1;
      x.forEach((value, i) => row(smile, [value, y[i]]));
      series.push({ start, end: smile.rows.length, x, y, ...options });
    };
    const x = Array.from({ length: 41 }, (_, i) => -1 + i / 20);
    addSeries(x, x.map(value => 3.8 * value * value), { color: 'FB702B', width: 28000 });
    diagramRows.forEach((r, i) => addSeries([-1.18, 1.18], [3 - i, 3 - i], { color: '000000', width: 15000, labels: [{ index: 0, cell: `A${r}`, text: bands[i].label, position: 'l' }, { index: 1, cell: `D${r}`, text: `${num(bands[i].from)}–${num(bands[i].to)}`, position: 'r' }] }));
    addSeries([0,0,0], [3,2,1], { hiddenLine: true, labels: diagramRows.map((r, i) => ({ index: i, cell: `E${r}`, text: smile.rows[r - 1][4].value, position: 't' })) });
    smile.chart = { sheet: smile.name, title: `${forecast.year ?? '未填年度'}年 PE微笑曲線`, series };
  }
  return smile;
  }
  const validYears = newestFirst(model.forecasts.map((f, index) => ({ ...f, index })).filter(f => f.valid), 'year');
  const curves = settings.curveMode === 'all' && validYears.length ? validYears.map(f => createSmile(f.index, `微笑曲線_${f.year}年`)) : [createSmile(Math.max(0, Math.min(2, Number(settings.forecastIndex) || 0)))];
  return [short, chip, fundamental, ...curves];
}
