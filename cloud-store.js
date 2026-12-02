const conflict = () => new Error('這份雲端個股已由其他分頁或裝置更新。請先下載目前個股備份，再重新開啟雲端版本後修改。');
export function createCloudStore(client, owner, currentOwner) {
  const versions = new Map();
  const guard = () => { if (currentOwner() !== owner) throw new Error('登入帳號已變更，這次雲端操作已停止。'); };
  const check = result => { guard(); if (result.error) throw new Error(result.error.code === '23505' ? conflict().message : `雲端操作失敗：${result.error.message}`); return result.data; };
  const table = () => { guard(); return client.from('pe_stock_snapshots'); };
  async function get(key) {
    const data = check(await table().select('key,snapshot,revision').eq('owner_id',owner).eq('key',key).maybeSingle());
    versions.set(key,data?.revision ?? null);
    return data ? {key:data.key,snapshot:data.snapshot} : undefined;
  }
  return {
    scope: `cloud:${owner}`, get,
    async list() {
      const records=[];
      for (let offset=0;;offset+=200) {
        const page=check(await table().select('key,stock,end_year,fetched_at').eq('owner_id',owner).order('fetched_at',{ascending:false}).order('key').range(offset,offset+199));
        records.push(...page.map(r=>({key:r.key,stock:r.stock,endYear:r.end_year,fetchedAt:r.fetched_at})));
        if(page.length<200)break;
      }
      return records;
    },
    async save(snapshot) {
      guard();const key=`${snapshot.stock.id}:${snapshot.endYear}`;
      if(!versions.has(key))await get(key);
      guard();const revision=versions.get(key);
      const value={snapshot,stock:snapshot.stock,end_year:snapshot.endYear,fetched_at:snapshot.fetchedAt};
      const data=revision===null
        ? check(await table().insert({owner_id:owner,key,...value}).select('revision').single())
        : check(await table().update(value).eq('owner_id',owner).eq('key',key).eq('revision',revision).select('revision').maybeSingle());
      if(!data)throw conflict();versions.set(key,data.revision);
    },
    async remove(key) {
      if(!versions.has(key))await get(key);
      const revision=versions.get(key);if(revision===null)return;
      const data=check(await table().delete().eq('owner_id',owner).eq('key',key).eq('revision',revision).select('key').maybeSingle());
      if(!data)throw conflict();versions.set(key,null);
    }
  };
}
