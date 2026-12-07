import { analyzeResearch, loadResearch, smileValuation } from './research.js?v=20261207-estimates';
import { number, taipeiYear } from './analysis.js?v=20261207-estimates';
import { researchSummary } from './research-summary.js?v=20261207-estimates';
import { financialTextRuns } from './format.js?v=20261207-estimates';
const $ = id => document.getElementById(id);
const fmt = n => Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
export function researchSettings() {
  const steps = Number($('smile-steps').value);
  // The historical range always uses five levels above and below its raw midpoint.
  const tolerance = number($('smile-tolerance').value);
  if ($('smile-tolerance').value.trim() && !(tolerance > 0)) throw new Error('容忍價請輸入正值，或留白不設定。');
  const themeSource = $('theme-source').value.trim();
  if (themeSource) { try { if (!['https:', 'http:'].includes(new URL(themeSource).protocol)) throw new Error(); } catch { throw new Error('題材來源請填入完整的http或https網址。'); } }
  const year = $('smile-export-year').value;
  const annualEPS = number($('annual-eps-target').value), annualEPSYear = taipeiYear() - 1911;
  if ($('annual-eps-target').value.trim() && !(annualEPS > 0)) throw new Error('全年預估 EPS 請輸入正值，或留白沿用該年度預估。');
  return { source: $('export-pe-source').value, steps, tolerance, annualEPS, annualEPSYear, curveMode: year === 'all' ? 'all' : 'selected', forecastIndex: year === 'all' ? null : Number(year), themeNotes: $('theme-notes').value.slice(0,2000), themeSource, themeDate: $('theme-date').value };
}
export function createResearchControls({ getSnapshot, getResult, request, repaint }) {
  const cache = new Map();
  const prepared = new Map();
  const sessionNotes = new Map(), noteFields = ['smile-tolerance', 'annual-eps-target', 'theme-notes', 'theme-source', 'theme-date'];
  $('annual-eps-label').textContent = `${taipeiYear()-1911} 年全年預估 EPS（選填）`;
  let visibleKey, generation=0;
  const key = s => `${s.stock.id}:${s.endYear}:${s.fetchedAt}`;
  const current = s => getSnapshot() && key(s) === key(getSnapshot());
  function render() {
    const snapshot = getSnapshot(), result = getResult();
    $('smile-steps').disabled = $('export-pe-source').value === 'custom';
    if (!snapshot || !result) return;
    if (visibleKey !== key(snapshot)) {
      if (visibleKey) sessionNotes.set(visibleKey, Object.fromEntries(noteFields.map(id => [id, $(id).value])));
      visibleKey = key(snapshot);
      noteFields.forEach(id => { $(id).value = sessionNotes.get(visibleKey)?.[id] || ''; });
      $('research-preview').hidden = true;
      repaint();
      $('export-research-status').textContent = cache.has(visibleKey) ? '此份研究已有本次補充資料；可按「更新分析資料」重新取得。' : '此份研究尚未補充分析資料；匯出時會自動取得，原有快照保持原樣。';
    }
    try {
      const model = smileValuation(snapshot.inputs, result.summary, researchSettings());
      $('smile-steps').value = model.steps;
      $('history-step-label').textContent = `${model.source === 'history' ? '歷史情境' : '自訂情境'}：上下各${model.steps}檔`;
      $('export-pe-summary').textContent = model.validScenario ? `低PE ${fmt(model.low)} → 預期PE ${fmt(model.center)} → 高PE ${fmt(model.high)} 倍，共${model.rows.length}檔。${model.source === "history" ? `${model.capped?model.referenceNote+' ':''}原始中心 ${fmt(model.middle)} 倍、間距 ${fmt(model.step)} 倍${model.stepAdjusted ? `（原始 ${fmt(model.rawStep)} 倍，已減半一次）` : ''}；各檔完成後無條件進位。` : ""}` : model.errors.join(' ');
    } catch (e) { $('export-pe-summary').textContent = e.message; }
    if (prepared.has(visibleKey)) { try { showPreview(snapshot, result, prepared.get(visibleKey), researchSettings()); } catch { /* The input validation message remains visible. */ } }
  }
  function showPreview(snapshot,result,research,settings) {
    const summary = researchSummary(snapshot, result, research, settings), body = $('research-preview-body');
    body.replaceChildren();
    for (const [label, lines] of [['基本面', summary.fundamental], ['籌碼面', summary.chips], ['技術面', summary.technical], ['題材面', summary.theme]]) {
      const section = document.createElement('section'), heading = document.createElement('h4'); heading.textContent = label; section.append(heading);
      for (const line of lines) {
        const p = document.createElement('p');
        for (const run of financialTextRuns(typeof line === 'string' ? line : line.text)) {
          const span = document.createElement('span'); span.textContent = run.text;
          if (run.kind === 'buy' || run.kind === 'sell') span.className = `chip-${run.kind}`;
          p.append(span);
        }
        section.append(p);
        if (typeof line !== 'string' && line.source) { const source = document.createElement('p'); source.className = 'research-preview-source'; source.textContent = line.source; section.append(source); }
      }
      body.append(section);
    }
    $('research-preview').hidden = false;
  }
  async function prepare(snapshot, result, force = false) {
    const settings = researchSettings(), id = key(snapshot), preparedGeneration=generation;
    const cached = cache.get(id);
    if (force || !cached || Date.now() - cached.started > 15 * 60 * 1000) cache.set(id, { started: Date.now(), promise: loadResearch(snapshot, request) });
    if (current(snapshot)) $('export-research-status').textContent = '正在取得短線行情、法人、融資融券、營收、財報與題材新聞…';
    const bundle = await cache.get(id).promise, research = analyzeResearch(snapshot, result, bundle);
    if(preparedGeneration!==generation)throw new Error('儲存位置已變更，這次分析已停止。');
    prepared.set(id,research);
    if (current(snapshot)) {
      const missing = research.checks.filter(c => c.state !== '已取得');
      $('export-research-status').textContent = `補充資料擷取 ${new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(bundle.fetchedAt))}；${missing.length ? `${missing.length}項未完整取得，Excel會列明原因。` : `${research.checks.length}項資料已取得；資料日期與排除原因會列入Excel。`}`;
      showPreview(snapshot, result, research, settings);
    }
    return { settings, research };
  }
  for (const id of ['smile-steps', 'export-pe-source', 'smile-tolerance', 'annual-eps-target']) $(id).addEventListener('input', () => { render(); repaint(); });
  $('refresh-export-research').onclick = async () => {
    const snapshot = getSnapshot(); if (!snapshot) return;
    const button = $('refresh-export-research'); button.disabled = true;
    try { await prepare(structuredClone(snapshot), getResult(), true); }
    catch (e) { $('export-research-status').textContent = e.message; }
    finally { button.disabled = false; }
  };
  return { clearSession(){generation++;cache.clear();prepared.clear();sessionNotes.clear();visibleKey=null;noteFields.forEach(id=>$(id).value='');$('research-preview').hidden=true;$('research-preview-body').replaceChildren();}, prepare, render, getAnnualEPS: () => ({annualEPS: number($('annual-eps-target').value), annualEPSYear: taipeiYear()-1911}) };
}
