import { birlestir, temizMesajlar } from './gecmis.js';
let ok = 0, fail = 0; const t = (ad: string, c: boolean) => { c ? ok++ : fail++; console.log(c ? 'OK  ' : 'FAIL', ad); };
const at = (m: number) => new Date(Date.UTC(2026, 11, 14, 12, m)).toISOString();
const now = Date.UTC(2026, 11, 14, 13, 0);
const g = temizMesajlar([
  { role: 'user', text: ' merhaba ', device: 'telefon', at: at(1) },
  { role: 'assistant', text: 'Buyurun efendim.', device: 'telefon', at: at(2), reply: { sahneler: [] } },
  { role: 'system', text: 'x', at: at(3) },
  { role: 'user', text: '', at: at(4) },
  { role: 'user', text: 'saat', at: 'bozuk' },
  { role: 'user', text: 'gelecek', at: new Date(now + 3 * 86_400_000).toISOString() },
  { role: 'user', text: 'cihaz yok', device: 'buzdolabı', at: at(5) },
  null, 5, 'x',
], now);
t('geçersizler atılır, 3 kalır', g.length === 3);
t('metin kırpılır, reply geri yüklenmez', g[0].text === 'merhaba' && !('reply' in g[1]));
t('bilinmeyen cihaz telefon olur', g[2].device === 'telefon');
t('dizi değilse boş', temizMesajlar('x').length === 0 && temizMesajlar(undefined).length === 0);
t('çok uzun metin kısalır', temizMesajlar([{ role: 'user', text: 'a'.repeat(9000), at: at(1) }], now)[0].text.length === 4000);

let r = birlestir([], g);
t('boş sunucuya hepsi eklenir', r.eklenen === 3 && r.liste.length === 3);
r = birlestir(r.liste, g);
t('ikinci kez eklenmez (idempotent)', r.eklenen === 0);
const sunucu = [{ role: 'user' as const, text: 'son mesaj', device: 'telefon' as const, at: at(30) }];
r = birlestir(sunucu, g);
t('eksikler zaman sırasına girer, sunucudaki sonda kalır', r.liste.length === 4 && r.liste[3].text === 'son mesaj' && r.liste[0].text === 'merhaba');
const cok = Array.from({ length: 130 }, (_, i) => ({ role: 'user' as const, text: `m${i}`, device: 'telefon' as const, at: at(0) .replace(':00:', ':00:') && new Date(Date.UTC(2026, 11, 14, 8, 0, i)).toISOString() }));
r = birlestir([], cok);
t('100 ile sınırlı, en yeniler kalır', r.liste.length === 100 && r.liste[99].text === 'm129' && r.liste[0].text === 'm30');
console.log(`\n${ok} OK, ${fail} FAIL`); process.exit(fail ? 1 : 0);
