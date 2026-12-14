import { randomBytes } from 'node:crypto';
import { Router } from 'express';

/**
 * Jarvis'in telefon kontrolü. Sunucudaki model `telefon` aracını çağırır; komut, telefondaki Jarvis uygulamasına SSE ile
 * gider (yalnızca `telefon` cihazlarına, yeniden gönderilmez), uygulama Android köprüsüyle (JarvisTelefon) işi yapar ve
 * sonucu /api/telefon/sonuc ile bildirir. Uygulama ön planda değilse SSE kopabilir: bu durumda komut zaman aşımına düşer.
 * Hassas işlemler (Gönder, Öde, Sil, Ara …) telefonda ayrıca "Evet/Hayır" onayı ister (mobile/scripts/telefon.mjs).
 */

export const TELEFON_EYLEMLERI = [
  // Uygulama ve içerik açma (özel izin istemez)
  'uygulamalar', 'uygulama_ac', 'url_ac', 'harita', 'ara', 'sms_hazirla', 'whatsapp_hazirla', 'ayar_ac',
  // Telefon donanımı ve ses
  'alarm_kur', 'zamanlayici_kur', 'fener', 'ses', 'muzik', 'pano_oku', 'pano_yaz', 'rehber_ara',
  // Ekranı görme ve kullanma (Erişilebilirlik izni gerekir)
  'ekran_oku', 'dokun', 'yaz', 'kaydir', 'genel', 'bekle', 'on_plan',
] as const;
export type TelefonEylem = (typeof TELEFON_EYLEMLERI)[number];

type Gonder = (e: object) => number;
let gonder: Gonder = () => 0;
/** `gonder`: olayı telefon cihazlarına yazar, kaç istemciye gittiğini döner */
export function initTelefon(fn: Gonder) { gonder = fn; }
/** Telefondaki Jarvis uygulamalarına doğrudan olay yollar (kamera karesi isteği gibi); kaç istemciye gittiğini döner */
export const telefonaGonder = (e: object): number => gonder(e);

interface Bekleyen { resolve: (s: string) => void; ack: boolean; ackZamani: ReturnType<typeof setTimeout>; sonZaman: ReturnType<typeof setTimeout> }
const bekleyenler = new Map<string, Bekleyen>();
const ACK_MS = 6_000;
const SONUC_MS = 45_000; // onay penceresi (40 sn) + işlem payı
const EN_FAZLA = 4;

const kisalt = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const hata = (mesaj: string) => JSON.stringify({ ok: false, hata: mesaj });

/** Komutu telefona yollar ve sonucu bekler. Her zaman JSON metni döner (model okur). */
export function telefonKomut(eylem: TelefonEylem, args: Record<string, unknown>): Promise<string> {
  if (bekleyenler.size >= EN_FAZLA) return Promise.resolve(hata('Telefon başka işlerle meşgul; biraz sonra tekrar deneyin.'));
  const id = randomBytes(6).toString('hex');
  return new Promise<string>(resolve => {
    const bitir = (s: string) => {
      const b = bekleyenler.get(id);
      if (!b) return;
      clearTimeout(b.ackZamani);
      clearTimeout(b.sonZaman);
      bekleyenler.delete(id);
      resolve(s);
    };
    const ackZamani = setTimeout(() => bitir(hata('Telefondaki Jarvis uygulaması yanıt vermedi. Uygulamanın telefonda açık olması gerekir.')), ACK_MS);
    const sonZaman = setTimeout(() => bitir(hata('Telefon işlemi zamanında bitirmedi.')), SONUC_MS);
    bekleyenler.set(id, { resolve: bitir, ack: false, ackZamani, sonZaman });
    const gidenSayi = gonder({ type: 'telefon', id, eylem, args });
    if (gidenSayi === 0) bitir(hata('Telefonda açık bir Jarvis uygulaması bağlı değil.'));
  });
}

/** Modelin çağırdığı araç: argümanları doğrular, kısaltır, telefona yollar. */
export function telefonArac(raw: Record<string, unknown>): Promise<string> {
  const eylem = String(raw?.eylem ?? '') as TelefonEylem;
  if (!TELEFON_EYLEMLERI.includes(eylem)) return Promise.resolve(hata(`Bilinmeyen eylem. Geçerli olanlar: ${TELEFON_EYLEMLERI.join(', ')}`));
  const args: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'eylem' || v == null) continue;
    if (typeof v === 'string') args[k] = kisalt(v, 1500);
    else if (typeof v === 'number' || typeof v === 'boolean') args[k] = v;
  }
  // Günlükte metin içerikleri saklanmaz (mesaj, pano): yalnızca hangi eylem ve anahtarlar
  console.log(`[telefon] ${eylem} (${Object.keys(args).join(', ') || '-'})`);
  // Aynı turda gelen araçlar paralel çalışır; telefon komutları ise sırayla (dokun ile yaz yarışmasın)
  const is = sira.then(() => telefonKomut(eylem, args));
  sira = is.then(() => {}, () => {});
  return is;
}
let sira: Promise<void> = Promise.resolve();

export function telefonRouter() {
  const r = Router();
  // İstemci komutu aldığını bildirir (uygulama canlı): "yanıt vermedi" süresi durur
  r.post('/api/telefon/ack', (req, res) => {
    const b = bekleyenler.get(String(req.body?.id ?? ''));
    if (b && !b.ack) { b.ack = true; clearTimeout(b.ackZamani); }
    res.json({ ok: !!b });
  });
  r.post('/api/telefon/sonuc', (req, res) => {
    const b = bekleyenler.get(String(req.body?.id ?? ''));
    if (!b) return res.json({ ok: false });
    const ok = req.body?.ok === true;
    const metin = kisalt(String(req.body?.sonuc ?? ''), 8000);
    b.resolve(JSON.stringify(ok ? { ok: true, sonuc: metin } : { ok: false, hata: metin }));
    res.json({ ok: true });
  });
  return r;
}
