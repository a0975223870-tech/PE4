const known={'3037':['欣興','Unimicron'],'2330':['台積電','Taiwan Semiconductor Manufacturing TSMC'],'2454':['聯發科','MediaTek'],'2383':['台光電','Taiwan Union Technology'],'3017':['奇鋐','Asia Vital Components AVC'],'2368':['金像電','Gold Circuit Electronics'],'2308':['台達電','Delta Electronics'],'3711':['日月光投控','ASE Technology Holding']};
const sources=[
 {market:'TWSE',url:'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'},
 {market:'TPEx',url:'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'}
];
const catalogs=new Map();
const TTL=24*60*60*1000, RETRY=60*1000;
async function load(source,fetcher){
 const now=Date.now(),entry=catalogs.get(source.market);
 if(entry?.pending)return entry.pending;
 if(entry&&now<entry.expires)return entry.rows;
 const pending=(async()=>{
  try{
   const response=await fetcher(source.url,{signal:AbortSignal.timeout(4500)});
   if(!response.ok)throw Error('company source unavailable');
   const records=await response.json();
   if(!Array.isArray(records)||!records.length)throw Error('company source format changed');
   const rows=new Map();
   for(const row of records){
    const id=String(row['公司代號']??row.SecuritiesCompanyCode??'').trim();
    const name=String(row['公司簡稱']||row['公司名稱']||row.CompanyAbbreviation||'').trim();
    const englishName=String(row['英文簡稱']||row['英文名稱']||row.EnglishAbbreviation||'').trim();
    if(/^\d{4,6}[A-Z]{0,2}$/.test(id)&&name)rows.set(id,{id,name,englishName,market:source.market});
   }
   if(!rows.size)throw Error('company source has no valid issuers');
   catalogs.set(source.market,{rows,expires:Date.now()+TTL});
   return rows;
  }catch{
   const rows=entry?.rows||new Map();
   catalogs.set(source.market,{rows,expires:Date.now()+RETRY});
   return rows;
  }
 })();
 catalogs.set(source.market,{rows:entry?.rows||new Map(),expires:0,pending});
 return pending;
}
export async function publicCompany(id,fetcher=fetch){
 // Never trust a user's personal display name for public search or shared storage.
 id=String(id);
 const [listed,otc]=await Promise.all(sources.map(s=>load(s,fetcher)));
 return listed.get(id)||otc.get(id)||{id,name:known[id]?.[0]||id,englishName:known[id]?.[1]||''};
}
