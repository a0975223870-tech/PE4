export function formatNumber(value, digits = 2, missing = '—') {
  if (!Number.isFinite(value)) return missing;
  const text = value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: digits });
  return /^-0(?:\.0+)?$/.test(text) ? '0' : text;
}

export function excelNumberText(ref, digits = 2) {
  const pattern = precision => '#,##0' + (precision ? '.' + '0'.repeat(precision) : '');
  let expression = `TEXT(${ref},"${pattern(digits)}")`;
  for (let precision = digits - 1; precision >= 0; precision--) expression = `IF(MOD(ROUND(${ref}*${10 ** precision},${digits - precision}),1)=0,TEXT(${ref},"${pattern(precision)}"),${expression})`;
  return expression;
}

export function newestFirst(values, key = 'date') {
  const time = item => {
    const value = item?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}){0,2}(?:[ T].*)?$/.test(value)) return -Infinity;
    const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : -Infinity;
  };
  return [...values].sort((a, b) => { const x = time(a), y = time(b); return x === y ? 0 : y > x ? 1 : -1; });
}

export function financialTextRuns(value, negative = false) {
  const marks = [];
  for (const match of value.matchAll(/(買超|賣超)(?:\s*([+-]?\d[\d,]*(?:\.\d+)?)(?:\s*(?:張|股|億元|元))?)?/g)) {
    if (match[1] === '賣超' && value[match.index - 1] === '買') continue;
    if (match[2] !== undefined && Number(match[2].replaceAll(',', '')) === 0) continue;
    marks.push({ start: match.index, end: match.index + match[0].length, kind: match[1] === '買超' ? 'buy' : 'sell' });
  }
  if (negative) for (const match of value.matchAll(/(^|[^0-9A-Za-z_])(-\d[\d,]*(?:\.\d+)?%?)/g)) {
    const start = match.index + match[1].length, end = start + match[2].length;
    if (!marks.some(mark => start < mark.end && end > mark.start)) marks.push({ start, end, kind: 'negative' });
  }
  marks.sort((a, b) => a.start - b.start);
  const runs = []; let last = 0;
  for (const mark of marks) { if (mark.start > last) runs.push({ text: value.slice(last, mark.start) }); runs.push({ text: value.slice(mark.start, mark.end), kind: mark.kind }); last = mark.end; }
  if (last < value.length || !runs.length) runs.push({ text: value.slice(last) });
  return runs;
}
