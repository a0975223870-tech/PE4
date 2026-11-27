import { analyzeResearch, loadResearch, smileValuation } from './research.js?v=20261127-research';
const $ = id => document.getElementById(id);
const fmt = n => Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
export function researchSettings() {
  const steps = Number($('smile-steps').value);
  if ($('export-pe-source').value !== 'custom' && (!Number.isInteger(steps) || steps < 1 || steps > 10)) throw new Error('微笑曲線上下檔數請填入1–10的整數。');
  return { source: $('export-pe-source').value, steps };
}
export function createResearchControls({ getSnapshot, getResult, request, repaint }) {
  const cache = new Map();
  let visibleKey;
  const key = s => `${s.stock.id}:${s.endYear}:${s.fetchedAt}`;
  const current = s => getSnapshot() && key(s) === key(getSnapshot());
  function render() {
    const snapshot = getSnapshot(), result = getResult();
    $('smile-steps').disabled = $('export-pe-source').value === 'custom';
    if (!snapshot || !result) return;
    if (visibleKey !== key(snapshot)) {
      visibleKey = key(snapshot);
      $('export-research-status').textContent = cache.has(visibleKey) ? '此份研究已有本次補充資料；可按「更新分析資料」重新取得。' : '此份研究尚未補充分析資料；匯出時會自動取得，原有快照保持原樣。';
    }
    try {
      const model = smileValuation(snapshot.inputs, result.summary, researchSettings());
      $('export-pe-summary').textContent = model.validScenario ? `低PE ${fmt(model.low)} → 預期PE ${fmt(model.center)} → 高PE ${fmt(model.high)} 倍，共${model.rows.length}檔。` : model.errors.join(' ');
    } catch (e) { $('export-pe-summary').textContent = e.message; }
  }
  async function prepare(snapshot, result, force = false) {
    const settings = researchSettings(), id = key(snapshot);
    const cached = cache.get(id);
    if (force || !cached || Date.now() - cached.started > 15 * 60 * 1000) cache.set(id, { started: Date.now(), promise: loadResearch(snapshot, request) });
    if (current(snapshot)) $('export-research-status').textContent = '正在取得短線行情、法人、融資融券、營收與財報…';
    const bundle = await cache.get(id).promise, research = analyzeResearch(snapshot, result, bundle);
    if (current(snapshot)) {
      const missing = research.checks.filter(c => c.state !== '已取得');
      $('export-research-status').textContent = `補充資料擷取 ${new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(bundle.fetchedAt))}；${missing.length ? `${missing.length}項未完整取得，Excel會列明原因。` : '六項資料已取得；資料日期與排除原因會列入Excel。'}`;
    }
    return { settings, research };
  }
  for (const id of ['smile-steps', 'export-pe-source']) $(id).addEventListener('input', () => { render(); repaint(); });
  $('refresh-export-research').onclick = async () => {
    const snapshot = getSnapshot(); if (!snapshot) return;
    const button = $('refresh-export-research'); button.disabled = true;
    try { await prepare(structuredClone(snapshot), getResult(), true); }
    catch (e) { $('export-research-status').textContent = e.message; }
    finally { button.disabled = false; }
  };
  return { prepare, render };
}
