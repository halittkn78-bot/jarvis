// Sohbet geçmişinin telefondaki yedeğinden sunucuya geri yüklenmesi.
// Ücretsiz Render planında sunucu diski her güncellemede ve uykudan sonra sıfırlanır; istemci kendi arşivinden eksik
// mesajları geri yollar, böylece Jarvis son konuşmaları hatırlamaya devam eder. Saf fonksiyonlar: test edilebilir.
import type { Device, StoredMessage } from './types.js';

const DEVICES: Device[] = ['masaustu', 'tablet', 'telefon'];
const MAX_GELEN = 60;
const MAX_METIN = 4000;

const anahtar = (m: { role: string; at: string; text: string }) => `${m.role}|${m.at}|${m.text.slice(0, 80)}`;

/** İstemciden gelen listeyi doğrular; geçersizleri atar. `reply` (sahneler, görseller) geri yüklenmez: yalnızca metin. */
export function temizMesajlar(girdi: unknown, simdi = Date.now()): StoredMessage[] {
  if (!Array.isArray(girdi)) return [];
  const out: StoredMessage[] = [];
  for (const g of girdi.slice(-MAX_GELEN)) {
    if (!g || typeof g !== 'object') continue;
    const r = g as Record<string, unknown>;
    if (r.role !== 'user' && r.role !== 'assistant') continue;
    const text = typeof r.text === 'string' ? r.text.trim().slice(0, MAX_METIN) : '';
    if (!text) continue;
    const t = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
    if (!Number.isFinite(t) || t > simdi + 86_400_000 || t < Date.UTC(2020, 0, 1)) continue;
    const device = DEVICES.includes(r.device as Device) ? (r.device as Device) : 'telefon';
    out.push({ role: r.role, text, device, at: new Date(t).toISOString() });
  }
  return out;
}

/** Sunucudaki mesajlara eksik olanları zaman sırasıyla ekler; aynı mesaj ikinci kez eklenmez. */
export function birlestir(mevcut: StoredMessage[], gelen: StoredMessage[], sinir = 100): { liste: StoredMessage[]; eklenen: number } {
  const var_ = new Set(mevcut.map(anahtar));
  const yeni = gelen.filter(m => !var_.has(anahtar(m)));
  if (!yeni.length) return { liste: mevcut, eklenen: 0 };
  const liste = [...mevcut, ...yeni].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-sinir);
  return { liste, eklenen: yeni.length };
}
