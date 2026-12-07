const known={'3037':['欣興','Unimicron'],'2330':['台積電','Taiwan Semiconductor Manufacturing TSMC'],'2454':['聯發科','MediaTek'],'2383':['台光電','Taiwan Union Technology'],'3017':['奇鋐','Asia Vital Components AVC'],'2368':['金像電','Gold Circuit Electronics'],'2308':['台達電','Delta Electronics'],'3711':['日月光投控','ASE Technology Holding']};
let catalog;
export async function publicCompany(id){
 // Imported stock files may contain a personal display name. Do not send or
 // publish that name: resolve issuer metadata independently from public data.
 if(!catalog)catalog=fetch('https://openapi.twse.com.tw/v1/opendata/t187ap03_L',{signal:AbortSignal.timeout(4500)}).then(async r=>{if(!r.ok)throw Error('company source unavailable');const rows=await r.json();return new Map(rows.map(r=>[String(r['公司代號']),{id:String(r['公司代號']),name:r['公司簡稱']||r['公司名稱'],englishName:r['英文簡稱']||r['英文名稱']||''}]));}).catch(()=>new Map());
 const result=(await catalog).get(id);return result||{id,name:known[id]?.[0]||id,englishName:known[id]?.[1]||''};
}
