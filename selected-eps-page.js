import {TARGET_KEY,parseSelectedEPS,saveImportedEPS,sourceLink,explicitTickerConflict} from './selected-eps-import.js?v=20261208-import1';
const $=id=>document.getElementById(id),status=(s,ok=false)=>{$('status').textContent=s;$('status').className=ok?'ok':'error';};
let incoming={};try{if(location.hash.startsWith('#selected='))incoming=JSON.parse(decodeURIComponent(location.hash.slice(10)));}catch{}
if(location.hash)history.replaceState(null,'',location.pathname+location.search);
let target={};try{target=JSON.parse(localStorage.getItem(TARGET_KEY)||'{}');}catch{}
const q=new URLSearchParams(location.search);
const initialStock=q.get('stock')||target.stockId||'';
$('stock').value=String(initialStock).slice(0,8);
$('date').max=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
if(incoming&&typeof incoming==='object'){
 $('excerpt').value=String(incoming.text||'').slice(0,6000);
 $('url').value=sourceLink(incoming.url)||'';
 $('title').value=String(incoming.title||'').slice(0,120);
}
const knownYears=(q.get('years')||((target.years||[]).join(','))).split(',').map(Number).filter(y=>Number.isInteger(y)&&y>=90&&y<=200);
function addRow(year='',value=''){
 if($('rows').children.length>=6){status('一次最多匯入六個年度。');return;}
 const row=document.createElement('div');row.className='row';
 const y=document.createElement('input');y.type='number';y.min='90';y.max='200';y.step='1';y.placeholder='民國年度';y.setAttribute('aria-label','民國年度');y.value=year;
 const e=document.createElement('input');e.type='number';e.step='any';e.placeholder='EPS 元／股';e.setAttribute('aria-label','年度 EPS 元／股');e.value=value;
 const del=document.createElement('button');del.type='button';del.textContent='刪除';del.onclick=()=>{row.remove();$('confirm').checked=false;};
 row.append(y,e,del);$('rows').append(row);
}
function invalidate(){ $('confirm').checked=false;$('return').hidden=true;}
function parse(){
 invalidate();$('rows').replaceChildren();
 const id=$('stock').value.trim();
 if(id&&explicitTickerConflict($('excerpt').value,id,$('url').value)){status('文字或網址包含其他股票代號，請核對後重新選取。');return;}
 const parsed=parseSelectedEPS($('excerpt').value,{publicationDate:$('date').value});
 const groups=new Map();for(const x of parsed){if(!groups.has(x.year))groups.set(x.year,[]);groups.get(x.year).push(x.eps);}
 for(const [year,values] of groups){addRow(year,values.length===1?values[0]:'');}
 if(!groups.size){for(const y of [...new Set(knownYears)].slice(0,3))addRow(y);if(!$('rows').children.length)addRow();status('未辨識到明確的年度 EPS，請核對原文後填入。');return;}
 const conflicts=[...groups].filter(([,v])=>v.length>1).map(([y,v])=>y+'年：'+v.join('、'));
 status(conflicts.length?'同年度有不同數值，請自行選填：\n'+conflicts.join('\n'):'已辨識 '+groups.size+' 個年度，請確認後匯入。',!conflicts.length);
}
$('parse').onclick=parse;
$('add').onclick=()=>{invalidate();addRow();};
for(const id of ['stock','date','url','title','excerpt','rows'])$(id).addEventListener('input',invalidate);
$('save').onclick=()=>{
 try{
  const rows=[...$('rows').children].map(row=>({year:row.children[0].value,eps:row.children[1].value})).filter(x=>x.year!==''||x.eps!=='');
  // Blank placeholders are not data. Explicit values and confirmation required.
  const entered=rows.filter(x=>x.eps!=='');
  if(rows.some(x=>x.eps!==''&&!x.year))throw Error('每個 EPS 都要有民國年度。');
  const saved=saveImportedEPS({stockId:$('stock').value,rows:entered,sourceUrl:$('url').value,sourceTitle:$('title').value,publicationDate:$('date').value,selectedText:$('excerpt').value,confirmed:$('confirm').checked});
  $('excerpt').value='';$('confirm').checked=false;$('return').hidden=false;
  status('已儲存 '+saved.map(x=>x.year+'年 '+x.eps+' 元').join('、')+'。回到原 PE Lab 分頁即可顯示。若有正式法人資料，仍優先顯示正式資料。',true);
 }catch(e){status(e.message||'匯入失敗，請檢查瀏覽器儲存設定。');}
};
if($('excerpt').value)parse();else {for(const y of [...new Set(knownYears)].slice(0,3))addRow(y);if(!$('rows').children.length)addRow();}
