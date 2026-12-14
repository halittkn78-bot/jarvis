import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type ArsivKaydi, gunBasligi, kayitAnahtari, saatMetni } from '../lib/arsiv';
import { fotoAl } from '../lib/fotolar';
import { Markdown } from '../lib/markdown';
import type { CoreState, JarvisReply, StoredMessage } from '../lib/types';

const SAYFA = 80;

/** Gönderilen fotoğrafın balondaki küçük hâli; dokununca büyür */
function Foto({ fid, onAc, onYuklendi }: { fid: string; onAc(src: string): void; onYuklendi(): void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let ok = true; void fotoAl(fid).then(d => { if (ok && d) setSrc(d); }); return () => { ok = false; }; }, [fid]);
  if (!src) return null;
  return <img className="balon-foto" src={src} alt="Gönderilen fotoğraf" onClick={() => onAc(src)} onLoad={onYuklendi} />;
}

/**
 * Sohbet görünümü: konuşmalar balonlar halinde, bir mesajlaşma uygulaması gibi. Kaynak bu cihazdaki kalıcı arşivdir;
 * sunucu sıfırlansa da yukarı kaydırınca eski konuşmalar durur. Görsel sahneler (kart, grafik, fotoğraf) HUD'da oynar:
 * "ekranda göster" düğmesi HUD'a geçip cevabı oynatır (yalnızca sunucunun hâlâ bildiği son cevaplarda).
 */
export function Sohbet({ arsiv, sunucu, core, hata, onTekrar, onEkranda }: { arsiv: ArsivKaydi[]; sunucu: StoredMessage[]; core: CoreState; hata: string | null; onTekrar(): void; onEkranda(r: JarvisReply): void }) {
  const [adet, setAdet] = useState(SAYFA);
  // Detay: fotoğrafa verilen cevaplarda varsayılan açık (ayrıntılı tarif okunsun), diğerlerinde kapalı; dokununca tersine döner
  const [detayDegisti, setDetayDegisti] = useState<Record<string, boolean>>({});
  const [asagida, setAsagida] = useState(true);
  const [buyuk, setBuyuk] = useState<string | null>(null);
  const liste = useRef<HTMLDivElement>(null);
  const yapisik = useRef(true); // kullanıcı en alttaysa yeni mesajla birlikte kayar
  const onceki = useRef<number | null>(null); // eski mesajlar eklenince konum korunur

  const oynatilabilir = useMemo(() => {
    const m = new Map<string, JarvisReply>();
    for (const s of sunucu) if (s.reply) m.set(kayitAnahtari(s), s.reply);
    return m;
  }, [sunucu]);

  const gorunen = arsiv.slice(-adet);
  const sonKullanici = arsiv.length > 0 && arsiv[arsiv.length - 1].role === 'user';
  const yaziyor = core === 'thinking' || (sonKullanici && core === 'speaking');

  useLayoutEffect(() => {
    const el = liste.current;
    if (!el) return;
    if (onceki.current !== null) { el.scrollTop = el.scrollHeight - onceki.current; onceki.current = null; return; }
    if (yapisik.current) el.scrollTop = el.scrollHeight;
  }, [arsiv.length, adet, yaziyor, detayDegisti, hata]);

  const kaydirildi = () => {
    const el = liste.current;
    if (!el) return;
    const alta = el.scrollHeight - el.scrollTop - el.clientHeight;
    yapisik.current = alta < 90;
    setAsagida(alta < 160);
  };
  const fotoYuklendi = () => { const el = liste.current; if (el && yapisik.current) el.scrollTop = el.scrollHeight; };
  const enAlta = () => { const el = liste.current; if (el) { yapisik.current = true; el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); } };

  let sonGun = '';
  return (
    <section className="sohbet" aria-label="Sohbet">
      <div className="sohbet-liste" ref={liste} onScroll={kaydirildi}>
        {arsiv.length > gorunen.length && (
          <button className="sohbet-eski" onClick={() => { const el = liste.current; if (el) onceki.current = el.scrollHeight - el.scrollTop; setAdet(a => a + SAYFA); }}>
            Daha eski mesajlar ({arsiv.length - gorunen.length})
          </button>
        )}
        {arsiv.length === 0 && (
          <div className="sohbet-bos">
            <p>Merhaba efendim. Yazın ya da mikrofona dokunup konuşun.</p>
            <p className="muted small">Konuşmalarımız burada kalır; sunucu yenilense de silinmez.</p>
          </div>
        )}
        {gorunen.map((m, i) => {
          const gun = gunBasligi(m.at);
          const baslik = gun !== sonGun ? gun : null;
          sonGun = gun;
          const key = kayitAnahtari(m);
          const reply = m.role === 'assistant' ? oynatilabilir.get(key) : undefined;
          const gorselli = !!reply?.sahneler.some(s => s.gorsel.tip !== 'yok');
          const oncekiFoto = m.role === 'assistant' && i > 0 && (!!gorunen[i - 1].fid || gorunen[i - 1].text.startsWith('📷'));
          const detayAcik = !!m.detay && (detayDegisti[key] ?? oncekiFoto);
          return (
            <Fragment key={key}>
              {baslik && <div className="sohbet-gun"><span>{baslik}</span></div>}
              <div className={`balon ${m.role === 'user' ? 'ben' : 'jarvis'}`}>
                {m.fid && <Foto fid={m.fid} onAc={setBuyuk} onYuklendi={fotoYuklendi} />}
                <div className="balon-metin">{m.text}</div>
                <div className="balon-alt">
                  <span>{saatMetni(m.at)}</span>
                  {m.detay && <button onClick={() => setDetayDegisti(d => ({ ...d, [key]: !detayAcik }))}>{detayAcik ? 'detayı gizle' : 'detay'}</button>}
                  {reply && <button onClick={() => onEkranda(reply)}>{gorselli ? '▶ ekranda göster' : '▶ tekrar oynat'}</button>}
                </div>
                {detayAcik && <div className="balon-detay"><Markdown text={m.detay!} /></div>}
              </div>
            </Fragment>
          );
        })}
        {hata && !yaziyor && (
          <div className="balon jarvis hata" role="alert">
            <div className="balon-metin">⚠ {hata}</div>
            <div className="balon-alt"><button onClick={onTekrar}>↻ Tekrar dene</button></div>
          </div>
        )}
        {yaziyor && <div className="balon jarvis yaziyor" aria-label="Jarvis yazıyor"><i /><i /><i /></div>}
      </div>
      {buyuk && createPortal(
        <div className="foto-buyuk" role="dialog" aria-label="Fotoğraf" onClick={() => setBuyuk(null)}>
          <img src={buyuk} alt="Gönderilen fotoğraf" />
          <button aria-label="Kapat">✕</button>
        </div>,
        document.body,
      )}
      {!asagida && <button className="sohbet-asagi" onClick={enAlta} aria-label="En alta in">↓</button>}
    </section>
  );
}
