import {weeklyData,kdSettings} from './weekly.js?v=20261209-weekly11';
import {formatNumber} from './format.js?v=20261207-engine1';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=v=>formatNumber(v,2);
const W=1000,L=80,R=22,PW=W-L-R,PT=44,PB=296,KT=368,KB=470;
function windowFor(data,view={},printing=false){
 const n=data.weeks.length,count=printing?n:Math.min(n,Number(view.count)||n);
 const start=printing?0:Math.max(0,Math.min(n-count,Number.isFinite(view.start)?view.start:n-count));
 const selected=Math.max(start,Math.min(start+count-1,Number.isInteger(view.selected)?view.selected:start+count-1));
 return {start,count,selected};
}
export function weeklySvg(data,view={},printing=false){
 if(!data.weeks.length)return '<p class="weekly-empty">這段期間沒有通過檢核的行情，未產生週 K。</p>';
 const mobile=view.mobile&&!printing,W=mobile?500:1000,L=mobile?70:80,R=mobile?16:22,PW=W-L-R;
 const frame=windowFor(data,view,printing),visible=data.weeks.slice(frame.start,frame.start+frame.count);
 const minimum=Math.min(...visible.map(w=>w.low)),maximum=Math.max(...visible.map(w=>w.high)),padding=Math.max((maximum-minimum)*.08,maximum*.015,.1);
 const lo=Math.max(0,minimum-padding),hi=maximum+padding;
 const x=i=>L+(i-frame.start+.5)*PW/frame.count,y=p=>PB-(p-lo)/(hi-lo)*(PB-PT),yk=v=>KB-v/100*(KB-KT);
 const grid=Array.from({length:5},(_,i)=>{const p=lo+(hi-lo)*i/4,py=y(p);return `<path d="M${L} ${py}H${W-R}" stroke="#e5ece7"/><text x="8" y="${py+5}" font-size="15" fill="#677d70">${fmt(p)}</text>`;}).join('');
 const bars=visible.map((w,i)=>{
  const px=x(frame.start+i),color=w.close>w.open?'#d63434':w.close<w.open?'#16854c':'#60756a',body=Math.max(1,Math.min(11,PW/frame.count*.66));
  return `<g><path d="M${px} ${y(w.high)}V${y(w.low)}" stroke="${color}" stroke-width="1.2"/><rect x="${px-body/2}" y="${Math.min(y(w.open),y(w.close))}" width="${body}" height="${Math.max(1,Math.abs(y(w.close)-y(w.open)))}" fill="${color}"/></g>`;
 }).join('');
 const occupied=[];
 const markers=data.years.flatMap(year=>['high','low'].map(kind=>{
  const index=year[`${kind}Index`],price=year[kind];
  if(!Number.isInteger(index)||index<frame.start||index>=frame.start+frame.count)return '';
  const px=x(index),py=y(price),text=`${year.roc}${kind==='high'?'高':'低'} ${fmt(price)}`,width=[...text].reduce((n,c)=>n+(c.charCodeAt(0)>255?(mobile?19:14):(mobile?10:7.4)),0)+8;
  const tx=Math.max(L,Math.min(W-R-width,px-width/2));let ty=py;
  for(const delta of kind==='high'?[-18,-38,-58,20,40,60]:[22,42,62,-18,-38,-58]){
   ty=Math.max(22,Math.min(PB+23,py+delta));
   if(!occupied.some(b=>tx<b.x+b.w&&tx+width>b.x&&ty-16<b.y+4&&ty+4>b.y-16))break;
  }
  occupied.push({x:tx,y:ty,w:width});const color=kind==='high'?'#b52626':'#08763c';
  return `<g><path d="M${px} ${py}L${tx+width/2} ${ty-5}" stroke="${color}" stroke-width=".7"/><circle cx="${px}" cy="${py}" r="3.5" fill="${color}"/><rect x="${tx}" y="${ty-16}" width="${width}" height="21" rx="3" fill="white" fill-opacity=".94"/><text x="${tx+4}" y="${ty}" fill="${color}" font-size="14">${esc(text)}</text></g>`;
 })).join('');
 const dates=[...new Set(mobile?[0,Math.floor((frame.count-1)/2),frame.count-1]:[0,Math.floor((frame.count-1)/3),Math.floor((frame.count-1)*2/3),frame.count-1])].map((i,j,a)=>`<text x="${x(frame.start+i)}" y="337" text-anchor="${j===0?'start':j===a.length-1?'end':'middle'}" fill="#65796c" font-size="${mobile?19:15}">${visible[i].firstDate}</text>`).join('');
 const kdGrid=[0,20,50,80,100].map(v=>`<path d="M${L} ${yk(v)}H${W-R}" stroke="${v===20||v===80?'#a4b6aa':'#e6ece8'}" ${v===20||v===80?'stroke-dasharray="5 4"':''}/><text x="35" y="${yk(v)+5}" font-size="14" fill="#65796c">${v}</text>`).join('');
 const path=key=>{let begun=false;return visible.map((w,i)=>{if(!Number.isFinite(w[key])){begun=false;return '';}const command=begun?'L':'M';begun=true;return `${command}${x(frame.start+i)} ${yk(w[key])}`;}).join(' ');};
 const crosshair=printing?'':`<path d="M${x(frame.selected)} ${PT}V${KB}" stroke="#526c5d" stroke-dasharray="4 4"/><circle cx="${x(frame.selected)}" cy="${y(data.weeks[frame.selected].close)}" r="4" fill="#244e40"/>`;
 const svg=`<svg class="weekly-svg" viewBox="0 0 ${W} 505" role="img" aria-label="五年延伸至最新交易日的週線K棒、年度高低點與KD指標"><rect width="${W}" height="505" fill="white"/>${grid}${bars}${markers}${dates}<text x="${L}" y="361" font-size="16" fill="#2563eb">K（${data.settings.kPeriod}）</text><text x="${L+100}" y="361" font-size="16" fill="#8b5cf6">D（${data.settings.dPeriod}）</text>${kdGrid}<path d="${path('k')}" fill="none" stroke="#2563eb" stroke-width="2"/><path d="${path('d')}" fill="none" stroke="#8b5cf6" stroke-width="2" stroke-dasharray="5 3"/>${crosshair}</svg>`;
 return mobile?svg.replaceAll('font-size="14"','font-size="19"').replaceAll('font-size="15"','font-size="19"').replaceAll('font-size="16"','font-size="21"'):svg;
}
function readout(data,view,printing=false){
 if(!data.weeks.length)return '';
 const frame=windowFor(data,view,printing),w=data.weeks[frame.selected];
 return `<strong>${w.firstDate}～${w.lastDate}</strong><span>開 ${fmt(w.open)}</span><span>收 ${fmt(w.close)}</span><span>高 ${fmt(w.high)}</span><span>低 ${fmt(w.low)}</span><span class="weekly-k">K ${fmt(w.k)}</span><span class="weekly-d">D ${fmt(w.d)}</span>`;
}
export function weeklyChartMarkup(snapshot,result,options={}){
 let data;try{data=weeklyData(snapshot,result,options.settings);}catch(error){return `<article class="report-page">${options.header||''}<h2>五年週線與 KD</h2><p>${esc(error.message)}</p>${options.foot||''}</article>`;}
 const view=options.view||{},s=data.settings,printing=options.printing===true;
 const table=[...data.years].reverse().map(y=>`<tr><th scope="row">${y.roc} 年${y.current?`<small>截至 ${esc(y.lastDate||'尚無行情')}</small>`:y.complete?'':'*'}</th>${['high','low'].map(kind=>`<td><button type="button" data-week-jump="${y[`${kind}Index`]??''}" ${y[kind]===null?'disabled':''}><strong>${fmt(y[kind])} 元</strong><small>${y[`${kind}Date`]||'未取得'}</small></button></td>`).join('')}</tr>`).join('');
 return `<article class="report-page weekly-report-page" data-weekly-report>${options.header||''}<h2>${esc(snapshot.stock.id+' '+snapshot.stock.name)}｜五年週線與 KD</h2><p class="report-subtitle">民國 ${snapshot.endYear-4-1911} 年起～${data.lastDate?esc(data.lastDate):'尚無有效行情'} · 日行情合成週 K · 未還原價格</p><div class="weekly-chart-controls"><label>顯示區間<select data-week-zoom><option value="0">完整區間至最新週 K</option><option value="104">近 104 週</option><option value="52">近 52 週</option><option value="26">近 26 週</option></select></label><label class="weekly-pan-label">移動區間<input type="range" data-week-pan min="0" max="0" value="0" aria-label="移動週線顯示區間"></label><form data-week-kd-form><label>回看週數<input name="lookback" type="number" min="1" max="104" value="${s.lookback}"></label><label>K 平滑<input name="kPeriod" type="number" min="1" max="104" value="${s.kPeriod}"></label><label>D 平滑<input name="dPeriod" type="number" min="1" max="104" value="${s.dPeriod}"></label><button type="submit" class="button">更新 KD</button></form></div><p class="weekly-chart-status" data-week-status role="status">${esc(options.refreshStatus||'')}</p><p class="weekly-chart-help">滑鼠移動、點擊或左右滑動圖面可查看每週開高低收；點擊下方年度高低點可定位。</p><div class="weekly-readout" data-week-readout aria-live="polite">${readout(data,view,printing)}</div><div class="weekly-plot" data-week-plot tabindex="0" aria-label="互動週線，左右方向鍵可選取前後一週">${weeklySvg(data,view,printing)}</div><table class="report-table weekly-year-table"><thead><tr><th>年度</th><th>最高價／日期</th><th>最低價／日期</th></tr></thead><tbody>${table}</tbody></table><p class="report-fine">週 K 自原五年統計起點延伸至最新可取得的日行情，週一至週日合併；開盤取首個交易日、收盤取最後交易日，最高／最低取實際日高低價。最新週可能尚未收完。${data.currentYear-1911} 年高低點僅統計截至最新有效行情的本年度日高低價，不納入五年歷史 PE 均值。跨年週仍依各自年度標示。* 歷史年度行情未涵蓋 12 個月。</p><p class="report-fine" data-week-method>KD：RSV＝（週收盤－最近 ${s.lookback} 週最低）÷（最近 ${s.lookback} 週最高－最低）×100；K＝前 K＋（RSV－前 K）÷${s.kPeriod}；D＝前 D＋（K－前 D）÷${s.dPeriod}。初始 K、D＝50；不足回看週數留白。與其他平台參數或平滑方式不同時，數值可能不同。</p>${options.foot||''}</article>`;
}
export function bindWeeklyChart(root,snapshot,result,state={},onChange=()=>{}){
 if(!root)return;
 let settings=kdSettings(state.settings),data=weeklyData(snapshot,result,settings),view={...(state.view||{})};
 if(!view.count&&matchMedia('(max-width:700px)').matches){view.count=Math.min(52,data.weeks.length);view.start=Math.max(0,data.weeks.length-view.count);}
 const plot=root.querySelector('[data-week-plot]'),zoom=root.querySelector('[data-week-zoom]'),pan=root.querySelector('[data-week-pan]');
 function paint(){
  const frame=windowFor(data,view);view={...view,...frame,mobile:matchMedia('(max-width:700px)').matches};
  plot.innerHTML=weeklySvg(data,view);root.querySelector('[data-week-readout]').innerHTML=readout(data,view);
  pan.max=Math.max(0,data.weeks.length-frame.count);pan.value=frame.start;pan.disabled=Number(pan.max)===0;
  zoom.value=frame.count===data.weeks.length?'0':String(frame.count);
  if(zoom.selectedIndex<0)zoom.value='0';
  onChange({settings:{...settings},view:{...view}});
 }
 function point(event){
  if(!data.weeks.length)return;const box=plot.getBoundingClientRect(),frame=windowFor(data,view);
  const mobile=matchMedia('(max-width:700px)').matches,width=mobile?500:1000,left=mobile?70:80,right=mobile?16:22;
  const local=(event.clientX-box.left)/box.width*width;
  view.selected=frame.start+Math.max(0,Math.min(frame.count-1,Math.floor((local-left)/(width-left-right)*frame.count)));paint();
 }
 plot.addEventListener('pointerdown',point);plot.addEventListener('pointermove',event=>{if(event.pointerType==='mouse'||event.buttons)point(event);});
 plot.addEventListener('keydown',event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();view.selected=Math.max(view.start,Math.min(view.start+view.count-1,view.selected+(event.key==='ArrowRight'?1:-1)));paint();}});
 zoom.addEventListener('change',()=>{view.count=Number(zoom.value)||data.weeks.length;view.start=Math.max(0,Math.min(data.weeks.length-view.count,view.selected-Math.floor(view.count/2)));paint();});
 pan.addEventListener('input',()=>{view.start=Number(pan.value);paint();});
 root.querySelectorAll('[data-week-jump]').forEach(button=>button.addEventListener('click',()=>{if(!button.dataset.weekJump)return;view.selected=Number(button.dataset.weekJump);if(view.selected<view.start||view.selected>=view.start+view.count)view.start=Math.max(0,Math.min(data.weeks.length-view.count,view.selected-Math.floor(view.count/2)));paint();plot.focus({preventScroll:true});}));
 root.querySelector('[data-week-kd-form]').addEventListener('submit',event=>{
  event.preventDefault();const form=new FormData(event.target),status=root.querySelector('[data-week-status]');
  try{settings=kdSettings(Object.fromEntries(form));data=weeklyData(snapshot,result,settings);status.textContent='KD 已更新';root.querySelector('[data-week-method]').textContent=`KD：回看 ${settings.lookback} 週，K 平滑 ${settings.kPeriod} 週，D 平滑 ${settings.dPeriod} 週。K＝前 K＋（RSV－前 K）÷K週期；D＝前 D＋（K－前 D）÷D週期；初始皆為50。`;paint();}catch(error){status.textContent=error.message;}
 });
 paint();
 const observer=new ResizeObserver(()=>{if(!root.isConnected){observer.disconnect();return;}if(view.mobile!==matchMedia('(max-width:700px)').matches)paint();});observer.observe(plot);
}
