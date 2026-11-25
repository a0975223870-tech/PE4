import { API, METHODS, multiValuation, reportText } from './analysis.js';
const encoder = new TextEncoder();
const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const col = index => { let n = index + 1, out = ''; while (n) { n--; out = String.fromCharCode(65 + n % 26) + out; n = Math.floor(n / 26); } return out; };
const formula = (f, value, style = 2) => ({ formula: f, value, style });
function cell(value, ref, defaultStyle = 0) {
  const obj = value && typeof value === 'object' ? value : { value };
  const v = obj.value, style = obj.style ?? defaultStyle;
  if (obj.formula && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><f>${xml(obj.formula)}</f><v>${v}</v></c>`;
  if (v === null || v === undefined) return `<c r="${ref}" s="${style}"/>`;
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${style || 2}"><v>${v}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}
function worksheet(sheet) {
  const end = `${col(Math.max(...sheet.rows.map(r => r.length)) - 1)}${sheet.rows.length}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${end}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freeze ?? 4}" topLeftCell="A${(sheet.freeze ?? 4) + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="22"/><cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet.rows.map((row, i) => `<row r="${i + 1}"${i === 0 ? ' ht="32" customHeight="1"' : ''}>${row.map((v, j) => cell(v, `${col(j)}${i + 1}`, i === 0 ? 1 : i === (sheet.headerRow ?? 4) - 1 ? 3 : 0)).join('')}</row>`).join('')}</sheetData>${sheet.filter ? `<autoFilter ref="A${sheet.headerRow ?? 4}:${end}"/>` : ''}<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`;
}
const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red](#,##0.00);0.00"/><numFmt numFmtId="165" formatCode="0.00%;[Red](0.00%);0.00%"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="18"/><color rgb="FF162A2A"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF126B58"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
const crcTable = Array.from({ length: 256 }, (_, i) => { let n = i; for (let j = 0; j < 8; j++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(bytes) { let crc = 0xFFFFFFFF; for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; }
// Standards-based ZIP (stored entries) keeps export fully local and works offline.
export function zip(files) {
  const parts = [], centers = []; let offset = 0, centralSize = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
    const header = new Uint8Array(30 + n.length), h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true); header.set(n, 30);
    const center = new Uint8Array(46 + n.length), c = new DataView(center.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, offset, true); center.set(n, 46);
    parts.push(header, data); centers.push(center); offset += header.length + data.length; centralSize += center.length;
  }
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, centers.length, true); e.setUint16(10, centers.length, true); e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length); let at = 0;
  for (const part of [...parts, ...centers, end]) { out.set(part, at); at += part.length; } return out;
}
export function workbookSheets(snapshot, result) {
  const title = `${snapshot.stock.id} ${snapshot.stock.name}`;
  const stamp = `民國 ${snapshot.endYear - 4 - 1911}–${snapshot.endYear - 1911} 年｜擷取 ${snapshot.fetchedAt}`;
  const s = result.summary;
  const stats = [[`${title}｜五年統計`], [stamp], ['EPS 為原始單季合計；缺值留白。PE 僅採全年且通過公司行動檢核的正 EPS 年度。'], ['民國年', '西元年', 'EPS 合計（元）', '最高價（元）', '最低價（元）', 'PE 高（倍）', 'PE 低（倍）', '有效行情筆數', '排除筆數', '檢核註記']];
  result.rows.forEach((r, i) => stats.push([r.roc, r.year, r.eps, r.hi, r.lo, r.eligible ? formula(`D${i + 5}/C${i + 5}`, r.peH) : null, r.eligible ? formula(`E${i + 5}/C${i + 5}`, r.peL) : null, r.days, r.excluded, r.notes.join('；') || '可供 PE 參考']));
  stats.push(['有效年度均值', null, s.avgEps, s.avgHi, s.avgLo, formula('AVERAGE(F5:F9)', s.avgH), formula('AVERAGE(G5:G9)', s.avgL), null, null, `EPS ${s.epsYears} 年；全年行情 ${s.priceYears} 年；PE ${s.peYears} 年`]);
  stats.push(['最大／最小', null, s.maxEps, s.maxP, s.minP, s.maxPE, s.minPE]);
  stats.push([], ['計算方法', METHODS], ['注意', '12 個月行情僅為涵蓋範圍檢核，不保證每日完整。跨年未還原價格可能受公司行動影響。'], ['來源', API]);
  const v = multiValuation(snapshot.inputs);
  const expected = v.rows.find(r => r.pe === v.inputs.scenario.center);
  stats.push([], ['多年 EPS 預估（使用者假設）'], ['目前股價（元）', v.current], ['預估民國年', '預估 EPS（元）', '目前 PE（倍）', '預期 PE（倍）', '預期情境價（元）', '價差報酬', '檢核註記']);
  v.forecasts.forEach((f, i) => { const row = 20 + i, target = expected?.results[i]; stats.push([f.year, f.eps, f.pe !== null ? formula(`$B$18/B${row}`, f.pe) : null, formula("'評價試算'!$B$5", v.inputs.scenario.center), Number.isFinite(target?.price) ? formula(`B${row}*D${row}`, target.price) : null, Number.isFinite(target?.change) ? formula(`(E${row}-$B$18)/$B$18`, target.change, 4) : null, f.reason || '使用者預估']); });
  const estimates = [[`${title}｜多年評價試算`], ['年度 EPS 與 PE 都是使用者假設。情境價差不含股利、手續費與稅。'], [], ['目前股價（元）', formula("'五年統計'!$B$18", v.current)], ['預期 PE（倍）', v.inputs.scenario.center], ['每階間距（倍）', v.inputs.scenario.step], ['上下各幾檔', v.inputs.scenario.steps], ['實際 PE 設定', v.inputs.scenario.levels.join(' / ')], [], ['情境 PE（倍）', ...v.forecasts.flatMap(f => [`${f.year || '未填年度'} 年情境價（元）`, `${f.year || '未填年度'} 年價差報酬`])]];
  v.rows.forEach((r, i) => { const row = 11 + i; estimates.push([r.pe, ...r.results.flatMap((target, j) => { const priceCol = col(1 + j * 2); return [Number.isFinite(target.price) ? formula(`A${row}*'五年統計'!$B$${20 + j}`, target.price) : null, Number.isFinite(target.change) ? formula(`(${priceCol}${row}-$B$4)/$B$4`, target.change, 4) : null]; })]); });
  estimates.push([], ['情境設定檢核', v.errors.join('；') || '有效'], ['說明', '預期 PE 決定中心代表值；逐列情境 PE 以表中數值為準。']);
  const priceRows = [[`${title}｜原始行情`], [stamp], [`來源：${API}?dataset=TaiwanStockPrice&data_id=${snapshot.stock.id}&start_date=${snapshot.endYear - 4}-01-01`], ['日期', '股票代號', '開盤價', '最高價', '最低價', '收盤價', '成交股數', '檢核註記']];
  for (const p of snapshot.raw.prices) priceRows.push([p.date, p.stock_id, p.open, p.max, p.min, p.close, p.Trading_Volume, result.audit.filter(a => a.source === '股價' && a.date === p.date).map(a => a.reason).filter((x, i, a) => a.indexOf(x) === i).join('；')]);
  const eps = [[`${title}｜原始 EPS`], [stamp], [`來源：${API}?dataset=TaiwanStockFinancialStatements&data_id=${snapshot.stock.id}&start_date=${snapshot.endYear - 4}-01-01`], ['期末日期', '股票代號', '科目', '原始數值', '原始名稱']];
  snapshot.raw.financials.filter(x => x.type === 'EPS').forEach(e => eps.push([e.date, e.stock_id, e.type, e.value, e.origin_name]));
  const audit = [[`${title}｜資料檢核與摘要`], [stamp], ['原始值可在原始行情與個股 JSON 檔案核對。'], ['資料來源', '日期', '股票代號', '排除原因']];
  result.audit.forEach(a => audit.push([a.source, a.date, a.stock_id, a.reason]));
  audit.push([], ['研究摘要'], ...reportText(snapshot, result).split('\n').map(line => [line]), [], ['公司行動驗證', ...Object.entries(snapshot.checks).map(([k, v]) => `${k}: ${v ? '已讀取' : '未完成'}`)]);
  return [{ name: '五年統計', rows: stats, widths: [24, 20, 22, 20, 22, 20, 30, 18, 14, 80] }, { name: '評價試算', rows: estimates, widths: [24, 25, 22, 25, 22, 25, 22], freeze: 10, headerRow: 10 }, { name: '原始行情', rows: priceRows, widths: [18, 16, 18, 18, 18, 18, 22, 48], filter: true }, { name: '原始EPS', rows: eps, widths: [18, 16, 16, 22, 32], filter: true }, { name: '資料檢核', rows: audit, widths: [100, 22, 18, 80] }];
}
export function exportWorkbook(snapshot, result) {
  const sheets = workbookSheets(snapshot, result);
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = worksheet(s); }); return zip(files);
}
