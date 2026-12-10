import { DEFAULT_SCENARIO, generatePEs, multiValuation, normalizeInputs, number } from './analysis.js?v=20261207-engine1';
import { smileBands, smileValuation } from './research.js?v=20261207-engine1';
import { formatNumber, newestFirst } from './format.js?v=20261207-engine1';
const $ = id => document.getElementById(id);
const fmt = formatNumber;
const pct = n => Number.isFinite(n) ? `${n > 0 ? '+' : ''}${fmt(n * 100, 1)}%` : '—';
const yearLabel = f => f.year ? `${f.year} 年` : '未填年度';
export function smileChartMarkup(inputs, summary, {source='history',steps,year='all'} = {}) {
    const m=multiValuation(inputs),value=year;
    const smile=smileValuation(inputs,summary,{source,steps});
    if (!smile.validScenario) return `<p class="empty-table">${smile.errors.join(' ')}</p>`;
    const forecasts = value === 'all' ? newestFirst(m.forecasts.filter(f => f.valid), 'year') : [m.forecasts[Number(value) || 0]];
    if (!forecasts.length) return '<p class="empty-table">尚無有效年度與正值EPS。請先完成年度預估，便可顯示各年度微笑曲線。</p>';
    const diagrams = forecasts.map(f => {
    return `<section class="smile-year-result" data-smile-result-year="${f?.year || ''}"><h4>${yearLabel(f)}預估 · EPS ${fmt(f?.eps)} 元</h4><div class="smile-range-header">PE區間</div><div class="smile-diagram"><svg viewBox="0 0 640 350" preserveAspectRatio="none" role="img" aria-label="${yearLabel(f)}橘色U形估值示意"><path d="M150 15Q320 615 490 15" stroke="#fb702b" stroke-width="3" fill="none"/></svg>${smileBands(smile).map(b => `<div class="smile-band"><span class="smile-band-label">${b.label}</span><span class="smile-band-price"><strong>PE=${fmt(b.pe)}</strong><span class="smile-price-caption">${f?.valid ? `價格=${fmt(b.pe * f.eps)}元` : '價格待有效EPS'}</span></span><span class="smile-band-range">${fmt(b.from)}–${fmt(b.to)}</span></div>`).join('')}</div></section>`;
    }).join('');
    return `${diagrams}<p class="smile-chart-caption">${smile.source === 'history' ? (smile.capped?smile.referenceNote:'預期PE＝高低 PE 均值之平均價進位；原始間距＝五年高低PE均值差÷10，大於4時減半一次並增加檔數，完整涵蓋低／高PE均值，最後無條件進位。') : '採用原自訂PE情境。'}相同PE省略後共${smile.rows.length}檔。PE區間取代表值相鄰檔位；曲線為估值分層示意，非等比例價格或走勢。</p>`;
  }

export function createCalculator({ onChange, getHistoryPE }) {
  let inputs = normalizeInputs();
  function fields(prefix) {
    return inputs.forecasts.map((_, i) => `<div class="forecast-entry"><div class="forecast-fields"><label for="${prefix}-year-${i}">民國年度<input id="${prefix}-year-${i}" data-forecast-year="${i}" type="text" inputmode="numeric" autocomplete="off" maxlength="3"></label><label for="${prefix}-eps-${i}">${prefix==='valuation'?'自訂 EPS（元）':'自行預估 EPS（元）'}<input id="${prefix}-eps-${i}" data-forecast-eps="${i}" type="text" inputmode="decimal" autocomplete="off" placeholder="自行預估"></label></div>${prefix==='overview'?`<div class="forecast-pe" data-forecast-feedback="${i}"></div><div class="institution-reference" data-institution-slot="${i}" aria-live="polite"></div>`:''}</div>`).join('');
  }
  $('overview-forecasts').innerHTML = fields('overview');
  $('valuation-forecasts').innerHTML = fields('valuation');
  function setValue(field, value) { if (field !== document.activeElement) field.value = value ?? ''; }
  function render() {
    const m = multiValuation(inputs), historical = smileValuation(inputs, getHistoryPE?.());
    document.querySelectorAll('[data-current]').forEach(el => setValue(el, inputs.current));
    document.querySelectorAll('[data-forecast-year]').forEach(el => setValue(el, inputs.forecasts[el.dataset.forecastYear].year));
    document.querySelectorAll('[data-forecast-eps]').forEach(el => setValue(el, inputs.forecasts[el.dataset.forecastEps].eps));
    document.querySelectorAll('[data-scenario]').forEach(el => setValue(el, inputs.scenario[el.dataset.scenario]));
    document.querySelectorAll('.legacy-forecast-note').forEach(el => { el.hidden = !inputs.legacyForecast; });
    if ($('report-notes') !== document.activeElement) $('report-notes').value = inputs.notes;
    for (const el of document.querySelectorAll('[data-forecast-feedback]')) {
      const f = m.forecasts[el.dataset.forecastFeedback];
      el.dataset.valid = String(f.valid && m.currentValid);
      el.innerHTML = `<span>目前 PE</span><strong>${fmt(f.pe)}<small>${Number.isFinite(f.pe) ? ' 倍' : ''}</small></strong><span class="forecast-reason">${f.reason || (!m.currentValid ? '輸入正值股價後換算' : `${f.year} 年 EPS 假設`)}</span><span class="forecast-reason">估值參考 PE ${fmt(historical.center)} 倍 · 情境價 ${fmt(historical.rows[historical.centerIndex]?.results[Number(el.dataset.forecastFeedback)]?.price)} 元</span>`;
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
    for (const select of [$('smile-year'), $('smile-export-year')]) m.forecasts.forEach((f,i) => {
      const option = select.querySelector(`option[value="${i}"]`);
      option.textContent = `${yearLabel(f)} · EPS ${fmt(f.eps)}${f.reason ? '（未完成）' : ''}`;
    });
    renderSmile(m);
  }
  function renderSmile() {
    $('smile-chart').innerHTML = smileChartMarkup(inputs,getHistoryPE?.(),{source:$('export-pe-source').value,steps:number($('smile-steps').value),year:$('smile-year').value});
  }
  function changed(event) {
    const el = event.target;
    if (el.matches('[data-current]')) inputs.current = number(el.value);
    else if (el.matches('[data-forecast-year]')) { const n = number(el.value); inputs.forecasts[el.dataset.forecastYear].year = Number.isInteger(n) && n > 0 && n < 1000 ? n : null; inputs.legacyForecast = false; }
    else if (el.matches('[data-forecast-eps]')) { inputs.forecasts[el.dataset.forecastEps].eps = number(el.value); inputs.legacyForecast = false; }
    else if (el.matches('[data-scenario]')) { inputs.scenario.customized = true; inputs.scenario[el.dataset.scenario] = number(el.value); const levels = generatePEs(inputs.scenario); if (levels) inputs.scenario.levels = levels; }
    else if (el.matches('[data-pe-row]')) { inputs.scenario.customized = true; inputs.scenario.levels[Number(el.dataset.peRow)] = number(el.value); }
    else if (el.id === 'report-notes') inputs.notes = el.value.slice(0, 600);
    else return;
    render(); onChange?.(structuredClone(inputs));
  }
  document.addEventListener('input', changed);
  $('reset-scenarios').onclick = () => { const levels = generatePEs(inputs.scenario); if (levels) inputs.scenario.levels = levels; inputs.scenario.customized = true; render(); onChange?.(structuredClone(inputs)); };
  $('valuation-form').onsubmit = event => { event.preventDefault(); inputs.scenario.customized = true; render(); onChange?.(structuredClone(inputs), true); };
  for (const select of [$('smile-year'), $('smile-export-year')]) select.onchange = () => {
    for (const target of [$('smile-year'), $('smile-export-year')]) target.value = select.value;
    renderSmile();
  };
  render();
  return { getInputs: () => structuredClone(inputs), applyForecastEPS(index,value,year){
    if(!inputs.forecasts[index]||inputs.forecasts[index].year!==year||!Number.isFinite(value))return false;
    inputs.forecasts[index].eps=value;inputs.legacyForecast=false;render();onChange?.(structuredClone(inputs),true);return true;
  }, setInputs: value => {
    inputs = normalizeInputs(value);
    const scenario = inputs.scenario, oldDefaults = generatePEs({center:50,step:5,steps:3});
    // Preview the new custom default without migrating or writing saved snapshots.
    // Preserve deliberate custom settings, including future explicit saves of PE 50.
    if (!scenario.customized && scenario.center===50 && scenario.step===5 && scenario.steps===3 && scenario.levels.length===oldDefaults.length && scenario.levels.every((pe,i)=>pe===oldDefaults[i])) {
      scenario.center=DEFAULT_SCENARIO.center;
      scenario.levels=generatePEs(scenario);
    }
    render();
  }, render };
}
