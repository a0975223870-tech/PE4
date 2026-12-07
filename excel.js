import { API, METHODS, multiValuation, reportText } from './analysis.js?v=20261207-estimates';
import { analyzeResearch, smileValuation } from './research.js?v=20261207-estimates';
import { researchSheets } from './excel-research.js?v=20261207-estimates';
import { chartFiles, chartTypes } from './excel-chart.js?v=20261207-estimates';
import { excelNumberText, financialTextRuns, newestFirst } from './format.js?v=20261207-estimates';
import { institutionalSheet } from './excel-institutional.js?v=20261207-estimates';
const encoder = new TextEncoder();
const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const col = index => { let n = index + 1, out = ''; while (n) { n--; out = String.fromCharCode(65 + n % 26) + out; n = Math.floor(n / 26); } return out; };
const formula = (f, value, style = 2, keepBlank = false) => ({ formula: f, value, style, keepBlank });
function narrativeText(value) {
  const runs = financialTextRuns(value, true);
  if (!runs.some(run => run.kind)) return null;
  return runs.map(run => `<r><rPr><rFont val="標楷體"/><sz val="14"/><color rgb="${run.kind === 'sell' ? 'FF008000' : run.kind ? 'FFFF0000' : 'FF000000'}"/></rPr><t xml:space="preserve">${xml(run.text)}</t></r>`).join('');
}
function cell(value, ref, defaultStyle = 0) {
  const obj = value && typeof value === 'object' ? value : { value };
  const v = obj.value, style = obj.style ?? defaultStyle;
  if (obj.formula && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><f>${xml(obj.formula)}</f><v>${v}</v></c>`;
  if (obj.formula && typeof v === 'string') return `<c r="${ref}" s="${style}" t="str"><f>${xml(obj.formula)}</f><v>${xml(v)}</v></c>`;
  if (obj.formula && obj.keepBlank) return `<c r="${ref}" s="${style}" t="str"><f>${xml(obj.formula)}</f><v></v></c>`;
  if (v === null || v === undefined) return `<c r="${ref}" s="${style}"/>`;
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${style || 2}"><v>${v}</v></c>`;
  if (style === 22 && typeof v === 'string') { const rich = narrativeText(v); if (rich) return `<c r="${ref}" s="${style}" t="inlineStr"><is>${rich}</is></c>`; }
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}
function integerRules(sheet) {
  const groups = new Map();
  sheet.rows.forEach((row, i) => row.forEach((value, j) => {
    const obj = value && typeof value === 'object' ? value : { value };
    let style = obj.style ?? (sheet.plain ? 0 : i === 0 ? 1 : i === (sheet.headerRow ?? 4) - 1 ? 3 : 0);
    if (!style && Number.isFinite(obj.value)) style = 2;
    const group = [2,8,10,15,17].includes(style) ? '0:2:1' : [9,26,27,28].includes(style) ? '0:1:1' : style === 24 ? '1:3:1' : [4,18].includes(style) ? '2:2:100' : null;
    if (!group) return;
    if (!groups.has(group)) groups.set(group, new Map());
    const columns = groups.get(group); if (!columns.has(j)) columns.set(j, []); columns.get(j).push(i + 1);
  }));
  let priority = 0;
  return [...groups].map(([key, columns]) => {
    const [dxf, digits, multiplier] = key.split(':'), refs = [];
    for (const [column, rows] of [...columns].sort((a,b) => a[0]-b[0])) {
      let first = rows[0], last = first;
      const flush = () => refs.push(`${col(column)}${first}${last === first ? '' : ':' + col(column) + last}`);
      for (let i = 1; i < rows.length; i++) { if (rows[i] !== last + 1) { flush(); first = rows[i]; } last = rows[i]; }
      flush();
    }
    return refs.map(ref => { const anchor = ref.split(':')[0]; return `<conditionalFormatting sqref="${ref}"><cfRule type="expression" dxfId="${dxf}" priority="${++priority}"><formula>AND(ISNUMBER(${anchor}),MOD(ROUND(${anchor}*${multiplier},${digits}),1)=0)</formula></cfRule></conditionalFormatting>`; }).join('');
  }).join('');
}
function worksheet(sheet) {
  const end = `${col(Math.max(...sheet.rows.map(r => r.length)) - 1)}${sheet.rows.length}`;
  const freeze = sheet.freeze ?? 4;
  const pane = freeze ? `<pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/>` : '';
  const height = i => sheet.rowHeights?.[i + 1] ?? (i === 0 ? 32 : null);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheet.printArea ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}<dimension ref="A1:${end}"/><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="${sheet.defaultRowHeight ?? 22}"/><cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet.rows.map((row, i) => `<row r="${i + 1}"${height(i) !== null ? ` ht="${height(i)}" customHeight="1"` : ''}>${row.map((v, j) => cell(v, `${col(j)}${i + 1}`, sheet.plain ? 0 : i === 0 ? 1 : i === (sheet.headerRow ?? 4) - 1 ? 3 : 0)).join('')}</row>`).join('')}</sheetData>${sheet.filter ? `<autoFilter ref="A${sheet.headerRow ?? 4}:${end}"/>` : ''}${sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>` : ''}${integerRules(sheet)}<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>${sheet.printArea ? '<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>' : ''}${sheet.chart ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
}
// Keep the original five styles stable for the source and audit worksheets.
const gridStyle = (numFmtId = 0, fontId = 3, fillId = 0, borderId = 1, align = 'center', wrap = false) => `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`;
const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="8"><numFmt numFmtId="171" formatCode="#,##0.#;[Red]-#,##0.#;0"/><numFmt numFmtId="164" formatCode="#,##0.##;[Red]-#,##0.##;0"/><numFmt numFmtId="165" formatCode="0.##%;[Red]-0.##%;0%"/><numFmt numFmtId="166" formatCode="0.#;[Red]-0.#;0"/><numFmt numFmtId="167" formatCode="0%;[Red]-0%;0%"/><numFmt numFmtId="168" formatCode="#,##0;[Red]-#,##0;0"/><numFmt numFmtId="169" formatCode="[Red]#,##0.###;[Color10]-#,##0.###;0"/><numFmt numFmtId="170" formatCode="[Red]#,##0;[Color10]-#,##0;0"/></numFmts>
<fonts count="9"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="18"/><color rgb="FF162A2A"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font><font><sz val="12"/><name val="新細明體"/></font><font><b/><sz val="24"/><name val="標楷體"/></font><font><b/><sz val="12"/><color rgb="FFFF0000"/><name val="新細明體"/></font><font><sz val="10"/><color rgb="FF666666"/><name val="新細明體"/></font><font><sz val="14"/><name val="標楷體"/></font><font><b/><sz val="14"/><name val="標楷體"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF126B58"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFCC66"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="29"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
${gridStyle(0, 4, 0, 0)}${gridStyle(0, 3, 3)}${gridStyle()}${gridStyle(164, 3, 0, 1, 'right')}${gridStyle(166)}${gridStyle(164, 5)}${gridStyle(0, 6, 0, 0, 'left', true)}${gridStyle(0, 3, 4)}${gridStyle()}${gridStyle(167)}${gridStyle(164)}${gridStyle(0, 3, 4)}${gridStyle(164)}${gridStyle(165)}${gridStyle(0, 3, 0, 1, 'center', true)}${gridStyle(0, 3, 0, 1, 'left', true)}${gridStyle(0, 3, 3, 1, 'center', true)}${gridStyle(0, 7, 0, 0, 'center', true)}${gridStyle(0, 8, 0, 0, 'center', true)}${gridStyle(170, 3, 0, 1, 'right')}
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="171" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${gridStyle(171,3,0,1,'right')}${gridStyle(171)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="3"><dxf><numFmt numFmtId="168" formatCode="#,##0;[Red]-#,##0;0"/></dxf><dxf><numFmt numFmtId="170" formatCode="[Red]#,##0;[Color10]-#,##0;0"/></dxf><dxf><numFmt numFmtId="167" formatCode="0%;[Red]-0%;0%"/></dxf></dxfs></styleSheet>`;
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
const styled = (value, style = 7) => ({ value, style });
const linked = (ref, value, style = 15) => formula(`IF(ISNUMBER(${ref}),${ref},"")`, value, style, true);
const priceFormula = (pe, eps) => `IF(AND(ISNUMBER(${pe}),${pe}>0,ISNUMBER(${eps}),${eps}>0),${pe}*${eps},"")`;
const returnFormula = (price, current) => `IF(AND(ISNUMBER(${price}),ISNUMBER(${current}),${current}>0),(${price}-${current})/${current},"")`;
const yearValid = (f, forecasts) => f.year !== null && forecasts.filter(x => x.year === f.year).length === 1;
const historyBounds = (prefix = '') => {
  const high = `${prefix}$G$6`, low = `${prefix}$G$7`, middle = `${prefix}$G$8`, step = `${prefix}$D$9`;
  return {low:`IF(${middle}>45,20,${low})`,high:`IF(${middle}>45,70,${high})`,middle:`IF(${middle}>45,45,${middle})`,steps:`IF(${middle}>45,5,IF((${high}-${low})/10>4,10,5))`};
};

function statisticsSheet(title, stamp, result, v) {
  const rows = [], merges = ['A1:C1'], rowHeights = { 1: 33, 2: 24 };
  const put = (row, column, value) => { rows[row - 1] ??= []; rows[row - 1][column - 1] = value; };
  const rectangle = (top, left, height, width) => {
    for (let r = top; r < top + height; r++) for (let c = left; c < left + width; c++) put(r, c, styled(null));
  };
  const merge = (row, left, right, text, style = 7) => {
    merges.push(`${col(left - 1)}${row}:${col(right - 1)}${row}`);
    put(row, left, text && typeof text === 'object' ? {...text,style} : styled(text, style));
  };
  put(1, 1, styled(title, 5));
  put(1, 9, styled('目前股價（元）'));
  put(1, 10, linked('$A$12', v.current, 28));
  rectangle(2, 1, 6, 10);
  ['年度', ...result.rows.map(r => r.roc), '均值(5年)', 'Max/Min'].forEach((value, i) => put(2, i + 1, styled(value, 6)));
  const metrics = [
    ['稅後EPS', 'eps', 'avgEps', 'maxEps', 'AVERAGE', 'MAX', r => r.completeEPS, r => r.completeEPS],
    ['最高價', 'hi', 'avgHi', 'maxP', 'AVERAGE', 'MAX', r => r.completePrice, () => true],
    ['最低價', 'lo', 'avgLo', 'minP', 'AVERAGE', 'MIN', r => r.completePrice, () => true],
    ['PE_高', 'peH', 'avgH', 'maxPE', 'AVERAGE', 'MAX', r => r.eligible, r => r.eligible],
    ['PE_低', 'peL', 'avgL', 'minPE', 'AVERAGE', 'MIN', r => r.eligible, r => r.eligible],
  ];
  metrics.forEach(([label, key, meanKey, extremeKey, meanFn, extremeFn, meanFilter, extremeFilter], index) => {
    const row = index + 3, pe = index >= 3;
    put(row, 1, styled(label));
    result.rows.forEach((r, i) => {
      const column = col(i + 1), priceRow = index === 3 ? 4 : 5;
      put(row, i + 2, pe && r.eligible ? formula(`IF(AND(ISNUMBER(${column}3),${column}3>0,ISNUMBER(${column}${priceRow}),${column}${priceRow}>0),${column}${priceRow}/${column}3,"")`, r[key], 9, true) : styled(r[key], pe ? 9 : index === 1 || index === 2 ? 27 : 8));
    });
    for (const [column, fn, summaryKey, filter] of [[7, meanFn, meanKey, meanFilter], [8, extremeFn, extremeKey, extremeFilter]]) {
      const refs = result.rows.flatMap((r, i) => filter(r) && Number.isFinite(r[key]) ? [`${col(i + 1)}${row}`] : []);
      const style = pe && column === 7 ? 10 : index === 1 || index === 2 ? 27 : 8;
      put(row, column, refs.length ? formula(`IF(COUNT(${refs.join(',')})>0,${fn}(${refs.join(',')}),"")`, result.summary[summaryKey], style, true) : styled(null, style));
    }
  });
  merge(8, 1, 6, '高低 PE 均值之平均價＝（五年高PE均值＋五年低PE均值）÷2（倍）', 11);
  put(8, 7, formula('IF(COUNT(G6,G7)=2,AVERAGE(G6,G7),"")', v.middle, 10, true));
  merge(8, 8, 9, '估值參考PE（進位）', 11);
  put(8, 10, formula('IF(ISNUMBER(G8),ROUNDUP(MIN(G8,45),0),"")', Number.isFinite(v.reference) ? Math.ceil(v.reference) : null, 15, true));
  merge(9, 1, 3, '每檔間距（原始間距＞4時減半）', 11);
  const rawStep = '(G6-G7)/10';
  const rawStepValue = (result.summary.avgH-result.summary.avgL)/10;
  const adjustedStepValue = v.middle>45 ? 5 : rawStepValue > 4 ? rawStepValue/2 : rawStepValue;
  put(9, 4, formula(`IF(COUNT(G6,G7)=2,IF(G8>45,5,IF(${rawStep}>4,${rawStep}/2,${rawStep})),"")`, Number.isFinite(v.middle) ? adjustedStepValue : null, 15, true));
  merge(9,5,10,formula(`IF(ISNUMBER(G8),IF(G8>45,"因均價超過45倍，以45倍作估值參考；間距5、上下各五檔。原始均值 "&${excelNumberText('$G$8')}&" 倍保留","依原始均值計算估值情境"),"")`,v.capped?v.referenceNote:'依原始均值計算估值情境',11,true),11);
  rowHeights[9]=v.capped?44:28;
  const epsRefs = ['$I$3', '$I$5', '$I$7'];
  v.forecasts.forEach((f, i) => {
    const row = 2 + i * 2;
    put(row, 9, styled(`${f.year ?? '未填年度'}年預估EPS`, 6));
    put(row + 1, 9, styled(f.eps, 15));
    put(row, 10, styled(`${f.year ?? '未填年度'}年預估EPS對應目前股價PE`, 21));
    put(row + 1, 10, yearValid(f, v.forecasts) ? formula(`IF(AND(ISNUMBER($A$12),$A$12>0,ISNUMBER(I${row + 1}),I${row + 1}>0),$A$12/I${row + 1},"")`, f.pe, 15, true) : styled(null, 15));
  });
  const thirdTitle = Math.max(24, 13 + v.rows.length + 3);
  const dataRows = [13, 13, thirdTitle + 3];
  const centerIndex = v.centerIndex;
  v.forecasts.forEach((f, j) => {
    const left = j === 1 ? 6 : 1, titleRow = j < 2 ? 10 : thirdTitle, dataRow = dataRows[j];
    rectangle(titleRow, left, v.rows.length + 3, 4);
    merge(titleRow, left, left + 3, `操作策略：以${f.year ?? '未填年度'}年預估EPS計算`);
    rowHeights[titleRow] = 24;
    ['目前股價', 'PE', '價格', '報酬'].forEach((label, i) => put(titleRow + 1, left + i, styled(label, 6)));
    put(dataRow - 1, left, j === 0 ? styled(v.current, 28) : linked('$A$12', v.current, 28));
    v.rows.forEach((r, i) => {
      const row = dataRow + i, peRef = `${col(left)}${row}`, priceRef = `${col(left + 1)}${row}`, currentRef = `$${col(left - 1)}$${dataRow - 1}`;
      const target = r.results[j], usable = yearValid(f, v.forecasts) && v.validScenario;
      const isRepresentative = v.validScenario && r.representative;
      const label = r.pe === v.center ? '預期PE' : i === 0 ? '低PE' : i === v.rows.length - 1 ? '高PE' : r.zone;
      if (isRepresentative) put(row, left, styled(label, 12));
      const peStyle = v.source === 'history' ? 15 : 13;
      const previous = `$B$${row - 1}`;
      const bounds = historyBounds(), nextPE = i === v.rawRows.length-1 ? bounds.high : `${bounds.middle}+$D$9*(${i}-${bounds.steps})`;
      const historyPE = i === 0 ? `ROUNDUP(${bounds.low},0)` : `IF(AND(ISNUMBER(${previous}),${previous}<ROUNDUP(${bounds.high},0)),IF($D$9<1,${previous}+1,ROUNDUP(${nextPE},0)),"")`;
      put(row, left + 1, j > 0 ? linked(`$B$${13 + i}`, r.pe, peStyle) : v.source === 'history' ? formula(`IF(COUNT($G$7,$G$8,$G$6,$D$9)=4,${historyPE},"")`, r.pe, peStyle, true) : styled(r.pe, peStyle));
      put(row, left + 2, usable ? formula(priceFormula(peRef, epsRefs[j]), target.price, 28, true) : styled(null, 28));
      put(row, left + 3, usable ? formula(returnFormula(priceRef, currentRef), target.change, 14, true) : styled(null, 14));
    });
  });
  merge(thirdTitle, 6, 9, '未來年度估算總覽');
  ['年度', '預估EPS', '目前PE', '預期情境價'].forEach((label, i) => put(thirdTitle + 1, 6 + i, styled(label, 6)));
  v.forecasts.forEach((f, i) => {
    const row = thirdTitle + 2 + i, eps = epsRefs[i], usable = yearValid(f, v.forecasts);
    put(row, 6, styled(f.year));
    put(row, 7, linked(eps, f.eps));
    put(row, 8, usable ? formula(`IF(AND(ISNUMBER($A$12),$A$12>0,ISNUMBER(${eps}),${eps}>0),$A$12/${eps},"")`, f.pe, 15, true) : styled(null, 15));
    const priceRef = `${i === 1 ? 'H' : 'C'}${dataRows[i] + centerIndex}`;
    put(row, 9, usable && v.validScenario && centerIndex >= 0 ? v.source === 'history' ? formula(priceFormula('$J$8',eps),v.rows[centerIndex].results[i].price,28,true) : linked(priceRef, v.rows[centerIndex].results[i].price, 28) : styled(null, 28));
  });
  const footer = Math.max(thirdTitle + 5, dataRows[2] + v.rows.length) + 2;
  const notes = [
    stamp,
    `均值僅採有效年度：EPS ${result.summary.epsYears} 年；全年行情 ${result.summary.priceYears} 年；PE ${result.summary.peYears} 年。缺值留白，未補 0。`,
    '股價／EPS 單位：元；PE：倍。I3／I5／I7 可調整預估 EPS，A12 為共同股價；左上情境表 PE 為各年度共用設定。',
    v.source === 'history' ? '原始高低PE均值及其平均保留。平均超過45倍時，改以45倍作估值參考、間距5倍、上下各五檔（20–70倍）；否則採原區間與間距規則。各檔完成後進位，相同PE省略。' : '本表採原自訂 PE，依倍數由低到高排列。原始試算假設保留於「評價試算」。',
    '低PE在目前股價下一列，預期PE居中，高PE在最下方。黃色為代表值；未來數字為使用者假設，報酬只計價差。',
    METHODS,
    '12 個月行情僅為涵蓋範圍檢核，不保證每日完整。跨年未還原價格可能受公司行動影響。逐年註記與摘要請見「資料檢核」。',
    ...v.forecasts.filter(f => f.reason).map(f => `${f.year ?? '未填年度'} 年：${f.reason}`),
    ...v.errors,
    `來源：${API}`,
  ];
  notes.forEach((note, i) => { merge(footer + i, 1, 9, note, 11); rowHeights[footer + i] = note.length > 95 ? 48 : note.length > 50 ? 32 : 22; });
  // Fill sparse rows/cells so blank areas retain their intended coordinates.
  const denseRows = Array.from({ length: rows.length }, (_, i) => Array.from({ length: Math.max(rows[i]?.length ?? 0, 1) }, (_, j) => rows[i]?.[j] ?? null));
  return { name: '五年統計', rows: denseRows, widths: [13, 10, 11, 11, 10.5, 13, 11, 11, 20, 36], plain: true, freeze: 0, defaultRowHeight: 22, rowHeights, merges, printArea: `A1:J${rows.length}` };
}

export function workbookSheets(snapshot, result, context = {}) {
  const title = `${snapshot.stock.id} ${snapshot.stock.name}`;
  const stamp = `民國 ${snapshot.endYear - 4 - 1911}–${snapshot.endYear - 1911} 年｜擷取 ${snapshot.fetchedAt}`;
  const v = multiValuation(snapshot.inputs), model = smileValuation(snapshot.inputs, result.summary, context.settings);
  const stats = statisticsSheet(title, stamp, result, model);
  const research = context.research || analyzeResearch(snapshot, result, context.bundle);
  const estimates = [[`${title}｜原自訂多年評價試算`], ['保留原自訂 PE 假設；五年統計頁使用所選的匯出情境。價差不含股利、手續費與稅。'], [], ['目前股價（元）', linked("'五年統計'!$A$12", v.current, 26)], ['預期 PE（倍）', v.inputs.scenario.center], ['每階間距（倍）', v.inputs.scenario.step], ['上下各幾檔', v.inputs.scenario.steps], ['實際 PE 設定', v.inputs.scenario.levels.join(' / ')], [], ['情境 PE（倍）', ...v.forecasts.flatMap(f => [`${f.year || '未填年度'} 年情境價（元）`, `${f.year || '未填年度'} 年價差報酬`])]];
  v.rows.forEach((r, i) => {
    const row = 11 + i;
    estimates.push([r.pe, ...r.results.flatMap((target, j) => {
      const priceCol = col(1 + j * 2), usable = v.validScenario && yearValid(v.forecasts[j], v.forecasts);
      return [usable ? formula(priceFormula(`A${row}`, `'五年統計'!$I$${3 + j * 2}`), target.price, 26, true) : null, usable ? formula(returnFormula(`${priceCol}${row}`, '$B$4'), target.change, 25, true) : null];
    })]);
  });
  estimates.push([], ['情境設定檢核', v.errors.join('；') || '有效'], ['說明', '預期 PE 決定中心代表值；逐列情境 PE 以表中數值為準。']);
  const priceRows = [[`${title}｜原始行情`], [stamp], [`來源：${API}?dataset=TaiwanStockPrice&data_id=${snapshot.stock.id}&start_date=${snapshot.endYear - 4}-01-01`], ['日期', '股票代號', '開盤價', '最高價', '最低價', '收盤價', '成交股數', '檢核註記']];
  for (const p of newestFirst(snapshot.raw.prices)) priceRows.push([p.date, p.stock_id, ...[p.open,p.max,p.min,p.close].map(n=>styled(n,26)), p.Trading_Volume, result.audit.filter(a => a.source === '股價' && a.date === p.date).map(a => a.reason).filter((x, i, a) => a.indexOf(x) === i).join('；')]);
  const eps = [[`${title}｜原始 EPS`], [stamp], [`來源：${API}?dataset=TaiwanStockFinancialStatements&data_id=${snapshot.stock.id}&start_date=${snapshot.endYear - 4}-01-01`], ['期末日期', '股票代號', '科目', '原始數值', '原始名稱']];
  newestFirst(snapshot.raw.financials.filter(x => x.type === 'EPS')).forEach(e => eps.push([e.date, e.stock_id, e.type, e.value, e.origin_name]));
  const audit = [[`${title}｜資料檢核與摘要`], [stamp], ['原始值可在原始行情與個股 JSON 檔案核對。'], ['資料來源', '日期', '股票代號', '排除原因']];
  newestFirst(result.audit).forEach(a => audit.push([a.source, a.date, a.stock_id, a.reason]));
  audit.push([], ['研究摘要'], ...reportText(snapshot, result, {priceDigits:1}).split('\n').map(line => [line]), [], ['公司行動驗證', ...Object.entries(snapshot.checks).map(([k, v]) => `${k}: ${v ? '已讀取' : '未完成'}`)]);
  audit.push([], ['補充研究資料檢核', `擷取 ${research.fetchedAt}`], ['資料集', '取得狀態', '筆數', '最新資料日', '註記']);
  research.checks.forEach(c => audit.push([`${c.dataset} / ${c.key === 'benchmark' ? '0050' : snapshot.stock.id}`, c.state, c.count, c.latestDate, c.note]));
  newestFirst(research.audit).forEach(a => audit.push([a.source, a.date, a.raw?.stock_id || snapshot.stock.id, a.reason, JSON.stringify(a.raw || {})]));
  audit.push(['短線價格基準', '未還原價格；除權息與股數變動可能影響均線與價差，非含息總報酬。'], ['分析方式', '基本面依資料與固定規則自動摘要，非生成式 AI；不預測未來 EPS。']);
  return [stats, { name: '評價試算', rows: estimates, widths: [24, 25, 22, 25, 22, 25, 22], freeze: 10, headerRow: 10 }, { name: '原始行情', rows: priceRows, widths: [18, 16, 18, 18, 18, 18, 22, 48], filter: true }, { name: '原始EPS', rows: eps, widths: [18, 16, 16, 22, 32], filter: true }, { name: '資料檢核', rows: audit, widths: [100, 22, 18, 80, 80] }, ...researchSheets(snapshot, result, model, research, { formula, styled, linked, priceFormula, yearValid, historyBounds: historyBounds("'五年統計'!") }, context.settings || {}),institutionalSheet(snapshot,context.institutional,{formula,styled,linked})];
}
export function exportWorkbook(snapshot, result, context = {}) {
  const sheets = workbookSheets(snapshot, result, context);
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${s.chart ? chartTypes(i + 1) : ''}`).join('')}</Types>`,
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${sheets.flatMap((s, i) => s.printArea ? [`<definedName name="_xlnm.Print_Area" localSheetId="${i}">&apos;${xml(s.name)}&apos;!${s.printArea.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`] : []).join('')}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = worksheet(s); if (s.chart) Object.assign(files, chartFiles(i + 1, s.chart, xml)); }); return zip(files);
}
