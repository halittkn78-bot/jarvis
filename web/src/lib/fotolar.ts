// Gönderilen fotoğrafların bu cihazdaki kopyası (IndexedDB). Sohbet balonlarında gösterilir; sunucuya bağlı değildir,
// sunucu sıfırlansa da kalır. En yeni 80 fotoğraf tutulur.
const AD = 'jarvis-fotolar';
const MAGAZA = 'fotolar';
const EN_FAZLA = 80;

let db: Promise<IDBDatabase> | null = null;
function ac(): Promise<IDBDatabase> {
  db ??= new Promise((res, rej) => {
    const r = indexedDB.open(AD, 1);
    r.onupgradeneeded = () => { const m = r.result.createObjectStore(MAGAZA, { keyPath: 'id' }); m.createIndex('at', 'at'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return db;
}
const bitti = (t: IDBTransaction) => new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });

export const yeniFotoId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`).replace(/[^\w-]/g, '').slice(0, 36);

export async function fotoKaydet(id: string, veri: string): Promise<void> {
  try {
    const d = await ac();
    const t = d.transaction(MAGAZA, 'readwrite');
    t.objectStore(MAGAZA).put({ id, veri, at: Date.now() });
    await bitti(t);
    // En eskileri buda
    const t2 = d.transaction(MAGAZA, 'readwrite');
    const kayitlar: IDBValidKey[] = [];
    await new Promise<void>(res => {
      const c = t2.objectStore(MAGAZA).index('at').openKeyCursor();
      c.onsuccess = () => { const k = c.result; if (k) { kayitlar.push(k.primaryKey); k.continue(); } else res(); };
      c.onerror = () => res();
    });
    kayitlar.slice(0, Math.max(0, kayitlar.length - EN_FAZLA)).forEach(k => t2.objectStore(MAGAZA).delete(k));
    await bitti(t2);
  } catch { /* depolama kapalı ya da dolu: fotoğraf yalnızca o an gösterilir */ }
}

export async function fotoAl(id: string): Promise<string | undefined> {
  try {
    const d = await ac();
    return await new Promise<string | undefined>(res => {
      const r = d.transaction(MAGAZA).objectStore(MAGAZA).get(id);
      r.onsuccess = () => res(r.result?.veri);
      r.onerror = () => res(undefined);
    });
  } catch { return undefined; }
}

export async function fotolariSil(): Promise<void> {
  try {
    const d = await ac();
    const t = d.transaction(MAGAZA, 'readwrite');
    t.objectStore(MAGAZA).clear();
    await bitti(t);
  } catch { /* yok say */ }
}
