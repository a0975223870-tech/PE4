import { generatePEs, multiValuation, normalizeInputs, number } from './analysis.js?v=20261127-research';
import { smileValuation } from './research.js?v=20261127-research';
const $ = id => document.getElementById(id);
const fmt = (n, d = 2) => Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const pct = n => Number.isFinite(n) ? `${n > 0 ? '+' : ''}${fmt(n * 100, 1)}%` : '—';
const yearLabel = f => f.year ? `${f.year} 年` : '未填年度';
export function createCalculator({ onChange, getHistoryPE }) {
  let inputs = normalizeInputs();
  function fields(prefix) {
    return inputs.forecasts.map((_, i) => `<div class="forecast-entry"><div class="forecast-fields"><label for="${prefix}-year-${i}">民國年度<input id="${prefix}-year-${i}" data-forecast-year="${i}" type="text" inputmode="numeric" autocomplete="off" maxlength="3"></label><label for="${prefix}-eps-${i}">預估 EPS（元）<input id="${prefix}-eps-${i}" data-forecast-eps="${i}" type="text" inputmode="decimal" autocomplete="off" placeholder="自行預估"></label></div><div class="forecast-pe" data-forecast-feedback="${i}"></div></div>`).join('');
  }
  $('overview-forecasts').innerHTML = fields('overview');
  $('valuation-forecasts').innerHTML = fields('valuation');
  function setValue(field, value) { if (field !== document.activeElement) field.value = value ?? ''; }
  function render() {
    const m = multiValuation(inputs);
    document.querySelectorAll('[data-current]').forEach(el => setValue(el, inputs.current));
    document.querySelectorAll('[data-forecast-year]').forEach(el => setValue(el, inputs.forecasts[el.dataset.forecastYear].year));
    document.querySelectorAll('[data-forecast-eps]').forEach(el => setValue(el, inputs.forecasts[el.dataset.forecastEps].eps));
    document.querySelectorAll('[data-scenario]').forEach(el => setValue(el, inputs.scenario[el.dataset.scenario]));
    document.querySelectorAll('.legacy-forecast-note').forEach(el => { el.hidden = !inputs.legacyForecast; });
    if ($('report-notes') !== document.activeElement) $('report-notes').value = inputs.notes;
    for (const el of document.querySelectorAll('[data-forecast-feedback]')) {
      const f = m.forecasts[el.dataset.forecastFeedback];
      el.dataset.valid = String(f.valid && m.currentValid);
      el.innerHTML = `<span>目前 PE</span><strong>${fmt(f.pe)}<small>${Number.isFinite(f.pe) ? ' 倍' : ''}</small></strong><span class="forecast-reason">${f.reason || (!m.currentValid ? '輸入正值股價後換算' : `${f.year} 年 EPS 假設`)}</span>`;
    }
    $('scenario-status').textContent = m.errors.length ? m.errors.join(' ') : `預期 ${fmt(inputs.scenario.center, 1)} 倍 · ${inputs.scenario.levels.map(p => fmt(p, Number.isInteger(p) ? 0 : 1)).join(' / ')} 倍`;
    $('scenario-status').classList.toggle('invalid', !m.validScenario);
    const issues = m.forecasts.filter(f => (f.eps !== null || !f.year) && f.reason).map(f => `${yearLabel(f)}：${f.reason}`);
    if (inputs.current !== null && !m.currentValid) issues.unshift('目前股價必須大於 0，才可計算目前 PE 與報酬。');
    $('valuation-error').textContent = issues.join('；');
    const h = getHistoryPE?.();
    $('current-pe-label').textContent = `${m.forecasts.filter(f => f.pe !== null).map(f => `${f.year} 年目前 PE ${fmt(f.pe, 1)} 倍`).join(' · ') || '目前 PE 依每年的預估 EPS 分別換算。'}${h?.peYears ? `｜歷史低／高均值 ${fmt(h.avgL, 1)}／${fmt(h.avgH, 1)} 倍` : ''}`;
    $('valuation-head').innerHTML = `<tr><th rowspan="2" scope="col">情境 PE（倍）</th>${m.forecasts.map(f => `<th colspan="2" scope="colgroup">${yearLabel(f)}<small>EPS ${fmt(f.eps)}</small></th>`).join('')}</tr><tr>${m.forecasts.map(() => '<th scope="col">情境價格（元）</th><th scope="col">情境報酬</th>').join('')}</tr>`;
    const body = $('valuation-body');
    if (body.children.length !== m.rows.length) body.innerHTML = m.rows.map((r, i) => `<tr data-scenario-row="${i}"><td><input data-pe-row="${i}" type="text" inputmode="decimal" autocomplete="off" aria-label="第 ${i + 1} 列情境 PE"><span class="scenario-zone"></span></td>${m.forecasts.map((_, j) => `<td data-scenario-price="${j}"></td><td data-scenario-change="${j}"></td>`).join('')}</tr>`).join('');
    m.rows.forEach((r, i) => {
      const tr = body.children[i], field = tr.querySelector('input');
      tr.className = r.pe === inputs.scenario.center ? 'expected-row' : r.representative ? 'representative-row' : '';
      setValue(field, r.pe); field.readOnly = r.pe === inputs.scenario.center;
      field.title = field.readOnly ? '預期倍數請在上方「預期 PE」調整' : '可自行修改本列 PE';
      tr.querySelector('.scenario-zone').textContent = r.pe === null ? '請填正值 PE' : r.zone;
      r.results.forEach((v, j) => { tr.querySelector(`[data-scenario-price="${j}"]`).textContent = fmt(v.price); const change = tr.querySelector(`[data-scenario-change="${j}"]`); change.textContent = pct(v.change); change.className = v.change > 0 ? 'positive' : v.change < 0 ? 'negative' : ''; });
    });
    const reps = m.representatives.map(pe => m.rows.find(r => r.pe === pe));
    $('scenario-cards').innerHTML = reps.map(r => `<article class="scenario-card"><p>${r.zone}代表值 · ${fmt(r.pe, Number.isInteger(r.pe) ? 0 : 1)} 倍</p>${r.results.map((v, i) => `<div class="scenario-year"><span>${yearLabel(m.forecasts[i])}</span><strong>${fmt(v.price)}</strong><small class="${v.change > 0 ? 'positive' : v.change < 0 ? 'negative' : ''}">${pct(v.change)}</small></div>`).join('')}</article>`).join('');
    for (let i = 0; i < 3; i++) $('smile-year').options[i].textContent = yearLabel(m.forecasts[i]);
    renderSmile(m);
  }
  function renderSmile(m = multiValuation(inputs)) {
    const index = Number($('smile-year').value), f = m.forecasts[index];
    const smile = smileValuation(inputs, getHistoryPE?.(), { source: $('export-pe-source').value, steps: number($('smile-steps').value) });
    if (!smile.validScenario) { $('smile-chart').innerHTML = `<p class="empty-table">${smile.errors.join(' ')}</p>`; return; }
    const values = [smile.low, smile.center, smile.high], labels = ['低 PE', '預期 PE', '高 PE'];
    const spread = smile.high - smile.low;
    const points = smile.rows.flatMap(r => {
      const ratio = spread > 0 ? (r.pe - smile.low) / spread : 0;
      const offset = Math.sqrt(Math.max(0, ratio)) * 260, y = 190 - 150 * ratio;
      return `<circle cx="${320 - offset}" cy="${y}" r="4" fill="#2c7657"/><circle cx="${320 + offset}" cy="${y}" r="4" fill="#2c7657"/>`;
    }).join('');
    $('smile-chart').innerHTML = `<svg viewBox="0 0 640 220" role="img" aria-label="PE微笑曲線估值示意，低PE ${fmt(smile.low)}、預期PE ${fmt(smile.center)}、高PE ${fmt(smile.high)}倍"><path d="${spread > 0 ? 'M60 40Q320 340 580 40' : 'M60 190H580'}" stroke="#85aa80" stroke-width="3" fill="none"/>${points}</svg><div class="smile-representatives">${values.map((pe, i) => `<div>${labels[i]}<strong>${fmt(pe)} 倍</strong><span>${f?.valid ? `${f.year}年 ${fmt(pe * f.eps)} 元` : '輸入有效EPS後顯示價格'}</span></div>`).join('')}</div><p class="smile-chart-caption">${smile.source === 'history' ? '預期PE＝（五年高PE均值＋五年低PE均值）÷2；低／高PE取五年最低／最高。' : '採用原自訂PE情境。'}共${smile.rows.length}檔。曲線為估值示意，非時間或股價走勢。</p>`;
  }
  function changed(event) {
    const el = event.target;
    if (el.matches('[data-current]')) inputs.current = number(el.value);
    else if (el.matches('[data-forecast-year]')) { const n = number(el.value); inputs.forecasts[el.dataset.forecastYear].year = Number.isInteger(n) && n > 0 && n < 1000 ? n : null; inputs.legacyForecast = false; }
    else if (el.matches('[data-forecast-eps]')) { inputs.forecasts[el.dataset.forecastEps].eps = number(el.value); inputs.legacyForecast = false; }
    else if (el.matches('[data-scenario]')) { inputs.scenario[el.dataset.scenario] = number(el.value); const levels = generatePEs(inputs.scenario); if (levels) inputs.scenario.levels = levels; }
    else if (el.matches('[data-pe-row]')) inputs.scenario.levels[Number(el.dataset.peRow)] = number(el.value);
    else if (el.id === 'report-notes') inputs.notes = el.value.slice(0, 600);
    else return;
    render(); onChange?.(structuredClone(inputs));
  }
  document.addEventListener('input', changed);
  $('reset-scenarios').onclick = () => { const levels = generatePEs(inputs.scenario); if (levels) inputs.scenario.levels = levels; render(); onChange?.(structuredClone(inputs)); };
  $('valuation-form').onsubmit = event => { event.preventDefault(); render(); onChange?.(structuredClone(inputs), true); };
  $('smile-year').onchange = () => renderSmile();
  render();
  return { getInputs: () => structuredClone(inputs), setInputs: value => { inputs = normalizeInputs(value); render(); }, render };
}
