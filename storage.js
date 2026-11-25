let connection;
export function openDB() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const r = indexedDB.open('pe-lab', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('stocks', { keyPath: 'key' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { connection = null; reject(new Error('此瀏覽器無法開啟個股資料庫，請下載個股檔案備份。')); };
  }); return connection;
}
export const keyFor = s => `${s.stock.id}:${s.endYear}`;
async function transaction(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('stocks', mode), request = fn(tx.objectStore('stocks'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(new Error('儲存失敗，可能是瀏覽器空間不足，請下載個股檔案備份。'));
  });
}
export const save = snapshot => transaction('readwrite', store => store.put({ key: keyFor(snapshot), snapshot }));
export const remove = key => transaction('readwrite', store => store.delete(key));
export const get = key => transaction('readonly', store => store.get(key));
export async function list() { return (await transaction('readonly', store => store.getAll())).map(x => ({ key: x.key, stock: x.snapshot.stock, endYear: x.snapshot.endYear, fetchedAt: x.snapshot.fetchedAt })).sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt)); }
