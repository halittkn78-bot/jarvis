// Sohbet geçmişinin bu cihazdaki kalıcı arşivi. Ücretsiz sunucu diski sıfırlanabilir; geçmiş telefonda kalır.
// - Her mesaj (metin) cihazın depolamasına yazılır; "Konuşmayı temizle" arşive dokunmaz (yalnızca "Geçmişi sil").
// - Sunucu sıfırlanmışsa eksik son mesajlar, notlar ve profil sunucuya geri yollanır; Jarvis kaldığı yerden devam eder.
import { headers } from './api';
import type { Device, StoredMessage } from './types';

export interface ArsivKaydi { role: 'user' | 'assistant'; text: string; device: Device; at: string; detay?: string; fid?: string }

const ANAHTAR = 'jarvis.arsiv.v1';
const TEMIZ = 'jarvis.arsiv.temiz';
const YEDEK = 'jarvis.yedek.v1';
const EN_FAZLA = 2000;
const GERI_YUKLE = 40;

const ls = {
  al(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  ver(k: string, v: string): boolean { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  sil(k: string) { try { localStorage.removeItem(k); } catch { /* yok say */ } },
};

export const kayitAnahtari = (m: { role: string; at: string; text: string }) => `${m.role}|${m.at}|${m.text.slice(0, 80)}`;

const bozukJson = (m: { role: string; text: string }) => m.role === 'assistant' && /^\s*(```(?:json)?\s*)?[{\[]/.test(m.text);

export function arsivOku(): ArsivKaydi[] {
  try {
    const j = JSON.parse(ls.al(ANAHTAR) ?? '[]');
    // Yarım kalmış ham JSON cevapları ("```json { \"s…") bozuk kayıttır: gösterme
    return Array.isArray(j) ? j.filter(m => m && typeof m.text === 'string' && typeof m.at === 'string' && (m.role === 'user' || m.role === 'assistant') && !bozukJson(m)) : [];
  } catch { return []; }
}

const kaydaCevir = (m: StoredMessage): ArsivKaydi => {
  const k: ArsivKaydi = { role: m.role, text: m.text, device: m.device, at: m.at };
  const d = m.reply?.detay;
  if (d) k.detay = d.slice(0, 4000);
  if (m.fid) k.fid = m.fid;
  return k;
};

/** Mesajları arşive ekler (aynı mesaj ikinci kez eklenmez), güncel listeyi döner */
export function arsivEkle(yeni: StoredMessage[]): ArsivKaydi[] {
  const mevcut = arsivOku();
  const var_ = new Set(mevcut.map(kayitAnahtari));
  const eklenecek = yeni.filter(m => m.text && !bozukJson(m) && !var_.has(kayitAnahtari(m))).map(kaydaCevir);
  if (!eklenecek.length) return mevcut;
  let liste = [...mevcut, ...eklenecek].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-EN_FAZLA);
  // Depolama dolarsa en eski yarısı atılır (en yeniler kalır)
  for (let i = 0; i < 4 && !ls.ver(ANAHTAR, JSON.stringify(liste)); i++) liste = liste.slice(Math.ceil(liste.length / 2));
  return liste;
}

export function arsivSil() { ls.sil(ANAHTAR); ls.sil(TEMIZ); }
/** "Konuşmayı temizle" basıldı: bundan önceki mesajlar Jarvis'in hafızasına geri yüklenmez (arşivde kalır) */
export const temizlendiIsaretle = () => { ls.ver(TEMIZ, new Date().toISOString()); };

interface Yedek { memory?: { id: string; text: string; at: string }[]; profile?: string }
const yedekOku = (): Yedek => { try { return JSON.parse(ls.al(YEDEK) ?? '{}') ?? {}; } catch { return {}; } };

/**
 * Yüklemede çağrılır: arşivdeki son mesajlardan sunucuda olmayanları (ve sunucu sıfırlanmışsa notları/profili) geri yollar.
 * Sunucuda notlar/profil varsa yedek onlara göre tazelenir. Döner: geri yüklenen mesaj sayısı.
 */
export async function sunucuyuTazele(sunucuMesajlari: StoredMessage[]): Promise<number> {
  const sunucuda = new Set(sunucuMesajlari.map(kayitAnahtari));
  const temiz = ls.al(TEMIZ);
  const eksik = arsivOku()
    .filter(m => !temiz || m.at > temiz)
    .slice(-GERI_YUKLE)
    .filter(m => !sunucuda.has(kayitAnahtari(m)))
    .map(({ role, text, device, at }) => ({ role, text, device, at }));

  let sunucuNotlari: Yedek['memory'];
  let sunucuProfili: { text: string; updated_at: string | null } | undefined;
  try {
    const r = await fetch('/api/profile', { headers: headers() });
    if (r.ok) { const j = await r.json(); sunucuNotlari = j.memory; sunucuProfili = j.profile; }
  } catch { /* ağ yok: yalnızca mesajlar denenir */ }

  const yedek = yedekOku();
  const govde: { messages?: unknown[]; memory?: unknown[]; profile?: string } = {};
  if (eksik.length) govde.messages = eksik;
  // Sunucu sıfırlanmış görünüyorsa (mesaj da not da yok): yedekteki notlar; profil hiç kaydedilmemişse yedekteki profil
  const sifirlandi = sunucuMesajlari.length === 0 && Array.isArray(sunucuNotlari) && sunucuNotlari.length === 0;
  if (sifirlandi && yedek.memory?.length) govde.memory = yedek.memory;
  if (sunucuProfili && !sunucuProfili.updated_at && yedek.profile) govde.profile = yedek.profile;

  // Yedeği sunucudaki gerçek duruma göre tazele (kullanıcı not sildiyse yedek de değişir)
  if (Array.isArray(sunucuNotlari) && (sunucuNotlari.length || !sifirlandi)) yedek.memory = sunucuNotlari;
  if (sunucuProfili?.updated_at && sunucuProfili.text) yedek.profile = sunucuProfili.text;
  ls.ver(YEDEK, JSON.stringify(yedek));

  if (!govde.messages && !govde.memory && !govde.profile) return 0;
  try {
    await fetch('/api/gecmis/geri-yukle', { method: 'POST', headers: headers(), body: JSON.stringify(govde) });
  } catch { return 0; }
  return eksik.length;
}

const ayniGun = (a: Date, b: Date) => a.toDateString() === b.toDateString();
/** "Bugün" · "Dün" · "14 Aralık 2026" */
export function gunBasligi(iso: string, simdi = new Date()): string {
  const d = new Date(iso);
  if (ayniGun(d, simdi)) return 'Bugün';
  if (ayniGun(d, new Date(simdi.getTime() - 86_400_000))) return 'Dün';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}
export const saatMetni = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
