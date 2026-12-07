import {cloudConfig} from './cloud-config.js?v=20261207-engine1';
export async function fetchEPSReference(snapshot,{mode='cached',years,headers={}}={}){
 if(!cloudConfig.url||!cloudConfig.publishableKey)throw Error('法人搜尋後端尚未設定；保留公開參考庫資料。');
 const response=await fetch(cloudConfig.url+'/functions/v1/eps-search',{method:'POST',headers:{'Content-Type':'application/json',apikey:cloudConfig.publishableKey,...headers},body:JSON.stringify({stock:{id:snapshot.stock.id},years:years||snapshot.inputs.forecasts.map(f=>f.year).filter(Boolean),mode}),signal:AbortSignal.timeout(mode==='cached'?15000:110000)});
 const json=await response.json();if(!response.ok)throw Error(json.error||`法人搜尋連線失敗（${response.status}）`);
 if(!Array.isArray(json.reports))json.reports=[];return json;
}
