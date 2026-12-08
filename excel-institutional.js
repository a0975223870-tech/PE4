// Public reference data is kept separate from the user's saved EPS assumptions.
import { normalizeInputs } from './analysis.js?v=20261207-engine1';
export function institutionalSheet(snapshot,models,h){
 const {formula,styled,linked}=h;
 const inputs=normalizeInputs(snapshot.inputs);
 const s={name:'法人EPS參考',rows:[],widths:[16,24,18,20,19,24,55,72],merges:[],rowHeights:{1:34,2:44,3:40},plain:true,freeze:5,defaultRowHeight:26};
 const row=values=>{s.rows.push(values);return s.rows.length;};
 row([styled(`${snapshot.stock.id} ${snapshot.stock.name}｜法人年度 EPS 參考`,5)]);s.merges.push('A1:H1');
 row([styled('採近一年（365天）內公開報導，同機構、同預估年度取最近一筆，上限五家；採實際家數簡單平均。與自行預估 EPS 分開，不覆蓋使用者假設。',11)]);s.merges.push('A2:H2');
 row([styled('具名機構統計僅採已核對預估；無正式預估時，選用參考另列公開搜尋值（待核實），不計入法人平均。資料日期未載明時不自行推定。',11)]);s.merges.push('A3:H3');
 row([styled('目前輸入股價（元）',20),linked("'五年統計'!$A$12",inputs.current,28)]);
 row(['民國年度','自行預估EPS（元）','法人平均EPS（元）','納入機構數','參考EPS對應PE','狀態','最舊預估資料日','參考庫整理日'].map(x=>styled(x,21)));
 const forecasts=inputs.forecasts,sourceRanges=new Map();
 // Reserve summary coordinates before adding the per-year source details.
 forecasts.forEach((f,i)=>row([styled(f.year,19),linked(`'五年統計'!$I$${3+i*2}`,f.eps,15)]));
 row([]);
 for(const [i,f]of forecasts.entries()){
  const model=models?.find(m=>m.stockId===String(snapshot.stock.id)&&Number(m.year)===Number(f.year)),records=model?.records||[],summaryRow=6+i;
  const titleRow=row([styled(`${f.year??'未填年度'} 年具名機構明細`,23)]);s.merges.push(`A${titleRow}:H${titleRow}`);
  row(['民國年度','機構','年度EPS（元／股）','公開預估資料日','核對日期','報導來源','來源類型','來源網址'].map(x=>styled(x,21)));
  const start=s.rows.length+1;
  for(const r of records){const n=row([styled(f.year,19),styled(r.institution,20),styled(r.eps,15),styled(r.reportDate,20),styled(r.verifiedAt,20),styled(r.publisher,20),styled(r.sourceKind,20),styled(r.sourceUrl,20)]);s.rowHeights[n]=62;}
  const end=s.rows.length;
  sourceRanges.set(Number(f.year),{start,end,count:records.length});
  if(!records.length){const n=row([styled(model?.error||'此年度近一年尚無具名公開預估；不以目標價、實際EPS或未具名共識補估。',11)]);s.merges.push(`A${n}:H${n}`);s.rowHeights[n]=40;}
  const summary=s.rows[summaryRow-1],range=`C${start}:C${end}`;
  summary.push(records.length?formula(`IF(COUNT(${range})>0,AVERAGE(${range}),"")`,model.average,15,true):styled(null,15));
  summary.push(records.length?formula(`COUNT(${range})`,records.length,19):styled(0,19));
  summary.push(formula(`IF(AND(ISNUMBER(C${summaryRow}),C${summaryRow}>0,ISNUMBER($B$4),$B$4>0),$B$4/C${summaryRow},"")`,model?.average>0&&inputs.current>0?inputs.current/model.average:null,15,true));
  summary.push(styled(records.length?`公開參考（${records.length}家）`:'無具名公開資料',20),styled(model?.oldestDate||'',20),styled(model?.updatedAt||'',20));
  const n=row([styled(model?.coverageNote||'僅納入具名且可核對的公開年度EPS；不足五家採實際家數。',11)]);s.merges.push(`A${n}:H${n}`);s.rowHeights[n]=40;
  row([]);
 }
 const selections=(models||[]).filter(m=>m.selected);
 if(selections.length){
  let n=row([styled('已驗證的供應商共識（不同來源與日期分別列示）',23)]);s.merges.push(`A${n}:H${n}`);s.rowHeights[n]=36;
  row(['民國年度','供應商','中位數EPS','平均EPS','最高EPS','最低EPS','資料發布時間','原始文章網址'].map(x=>styled(x,21)));
  const consensusRows=new Map();
  for(const m of selections.filter(m=>m.selected.type==='consensus')){
   const y=m.stats,r=m.selected,n=row([styled(m.year,19),styled(r.provider,20),...['median','mean','max','min'].map(k=>styled(y?.[k]??null,15)),styled(r.publishedAt,20),styled(r.sourceUrl,20)]);s.rowHeights[n]=62;consensusRows.set(m.year,n);
  }
  n=row([styled('目前選用EPS參考（含待核實公開搜尋值；不覆蓋自行EPS）',23)]);s.merges.push(`A${n}:H${n}`);s.rowHeights[n]=36;
  row(['民國年度','參考來源','選用統計','參考EPS','參考EPS對應PE','自行預估EPS','自行EPS對應PE','最後成功更新'].map(x=>styled(x,21)));
  const labels={median:'中位數',mean:'平均值',max:'最高值',min:'最低值',reported:'媒體引述值（非共識）',public_lead:'公開搜尋值（待核實）'},columns={median:'C',mean:'D',max:'E',min:'F'};
  for(const m of selections){
   const index=forecasts.findIndex(f=>Number(f.year)===Number(m.year)),eps=`'五年統計'!$I$${3+index*2}`,targetRow=s.rows.length+1,sourceRow=consensusRows.get(m.year),named=sourceRanges.get(m.year);let selected=styled(m.reference,15);
   if(sourceRow)selected=linked(`${columns[m.selectedMetric]||'C'}${sourceRow}`,m.reference,15);
   else if(named?.count&&m.selected.provider==='具名券商集合'){const fn={median:'MEDIAN',mean:'AVERAGE',max:'MAX',min:'MIN'}[m.selectedMetric]||'MEDIAN';selected=formula(`${fn}(C${named.start}:C${named.end})`,m.reference,15,true);}
   row([styled(m.year,19),styled(['reported','public_lead'].includes(m.selected.type)?m.selected.provider+' · '+m.selected.sourceUrl:m.selected.provider,20),styled(labels[m.selectedMetric]||'中位數',20),selected,formula(`IF(AND(ISNUMBER(D${targetRow}),D${targetRow}>0,ISNUMBER($B$4),$B$4>0),$B$4/D${targetRow},"")`,m.reference>0&&inputs.current>0?inputs.current/m.reference:null,15,true),linked(eps,forecasts[index]?.eps,15),formula(`IF(AND(ISNUMBER(F${targetRow}),F${targetRow}>0,ISNUMBER($B$4),$B$4>0),$B$4/F${targetRow},"")`,forecasts[index]?.eps>0&&inputs.current>0?inputs.current/forecasts[index].eps:null,15,true),styled(m.selected.type==='public_lead'?(m.selected.publishedAt||'來源日期待核對'):m.lastSuccessAt||'公開參考庫',20)]);
  }
 }
 return s;
}
