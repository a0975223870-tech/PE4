import {institutionForecast,loadInstitutionFeed} from './institutional-estimates.js?v=20261207-estimates';
import {formatNumber} from './format.js?v=20261207-estimates';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=formatNumber;
export function createInstitutionReferences({getSnapshot,getInputs}){
 let generation=0,context='',feed=null,pending=null,lastError='';
 function show(){
  const snapshot=getSnapshot(),inputs=getInputs();
  document.querySelectorAll('[data-institution-slot]').forEach(el=>{
   const i=Number(el.dataset.institutionSlot),year=inputs.forecasts[i]?.year,current=inputs.current;
   const model=snapshot&&feed?institutionForecast(feed,snapshot.stock.id,year):null;
   const signature=JSON.stringify([snapshot?.stock.id,year,current,model,lastError,!!pending]);if(el.dataset.signature===signature)return;el.dataset.signature=signature;
   const open=el.querySelector('details')?.open;
   if(!snapshot){el.innerHTML='<span class="institution-label">法人預估參考值</span><small>開啟個股後，依民國年度查詢公開來源。</small>';return;}
   const search=new URL('https://www.google.com/search');search.searchParams.set('q',`${snapshot.stock.id} ${snapshot.stock.name} ${Number(year)+1911} EPS 預估 券商 研究報告`);
   const pe=model?.average>0&&current>0?current/model.average:null;
   const status=pending&&!feed?'查詢公開參考資料中…':lastError?lastError:!year?'請先填寫民國年度':model?.count?`${year} 年 · ${model.count} 家具名機構平均`:`${year} 年尚無已核對的具名公開預估`;
   const stale=model?.count&&Date.parse(model.asOf)-Date.parse(model.oldestDate)>90*86400000;
   el.innerHTML=`<span class="institution-label">法人預估參考值</span><strong>${fmt(model?.average)}<small> 元／股</small></strong><small>${esc(status)}</small>${model?.count?`<small>以目前股價換算 PE：${fmt(pe)} 倍${pe===null?'（EPS須為正值）':''}</small>`:''}<details ${open?'open':''}><summary>查看機構與來源${model?.count?`（${model.count} 家）`:''}</summary>${model?.records.map(r=>`<div class="institution-source"><div><b>${esc(r.institution)}</b><strong>EPS ${fmt(r.eps)}</strong></div><small>預估資料日 ${esc(r.reportDate)}${r.reportDate!==r.verifiedAt?` · 核對 ${esc(r.verifiedAt)}`:''}</small><a href="${esc(r.sourceUrl)}" target="_blank" rel="noreferrer">${esc(r.publisher)} · ${esc(r.sourceKind)}</a></div>`).join('')||'<p>沒有明確的機構名稱、年度與 EPS，就不納入平均；目標價、實際EPS與未具名共識不代替年度預估。</p>'}${model?.count?`<p class="institution-equation">（${model.records.map(r=>fmt(r.eps)).join('＋')}）÷ ${model.count} ＝ ${fmt(model.average)} 元</p>`:''}${stale?'<p class="institution-stale">部分預估資料已超過90日，請核對是否有後續修正。</p>':''}<p>${esc(model?.coverageNote||'公開資料有覆蓋時才顯示；不足五家採實際家數。')}</p>${feed?.updatedAt?`<p>公開參考庫整理日：${esc(feed.updatedAt)}</p>`:''}${model?.rejected.length?`<p>另有 ${model.rejected.length} 筆未通過來源檢核，未列入平均。</p>`:''}<div class="institution-actions"><button type="button" class="text-button" data-refresh-institution ${pending?'disabled':''}>更新公開參考庫</button><a href="${esc(search.href)}" target="_blank" rel="noreferrer">查找 ${year||''} 年公開報告</a></div></details>`;
  });
 }
 async function load(force=false){
  if(pending&&!force)return pending;const ticket=generation;lastError='';
  pending=loadInstitutionFeed(force).then(value=>{if(ticket===generation)feed=value;}).catch(error=>{if(ticket===generation)lastError=error.message;}).finally(()=>{if(ticket===generation){pending=null;show();}});show();return pending;
 }
 document.addEventListener('click',event=>{if(event.target.closest('[data-refresh-institution]'))load(true);});
 function render(){const s=getSnapshot(),key=s?`${s.stock.id}:${s.endYear}`:'';if(context!==key){context=key;generation++;pending=null;lastError='';}show();if(s&&!feed&&!pending&&!lastError)load();}
 show();
 return {render,clear(){context='';generation++;pending=null;lastError='';show();}};
}
