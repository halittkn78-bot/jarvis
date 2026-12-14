import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { type ArsivKaydi, gunBasligi, kayitAnahtari, saatMetni } from '../lib/arsiv';
import { fold } from '../lib/fold';
import type { Device, JarvisReply, StoredMessage } from '../lib/types';

const ETIKET: Record<Device, string> = { masaustu: 'Masaüstü', tablet: 'Tablet', telefon: 'Telefon' };
const SAYFA = 150;

/**
 * Geçmiş sekmesi: bu cihazda saklanan bütün konuşmalar (sunucu sıfırlansa da kalır), güne göre gruplu, aranabilir.
 * "▶ burada oynat" yalnızca sunucunun hâlâ bildiği son cevaplarda çıkar (sahneler yalnızca orada saklı).
 */
export function Gecmis({ arsiv, sunucu, onOynat, onSil }: { arsiv: ArsivKaydi[]; sunucu: StoredMessage[]; onOynat(r: JarvisReply): void; onSil(): void }) {
  const [ara, setAra] = useState('');
  const [adet, setAdet] = useState(SAYFA);
  const [silOnay, setSilOnay] = useState(false);
  const [acik, setAcik] = useState<string | null>(null);
  const alt = useRef<HTMLDivElement>(null);

  const oynatilabilir = useMemo(() => {
    const m = new Map<string, JarvisReply>();
    for (const s of sunucu) if (s.reply) m.set(kayitAnahtari(s), s.reply);
    return m;
  }, [sunucu]);

  const q = fold(ara);
  const bulunan = useMemo(() => (q ? arsiv.filter(m => fold(m.text).includes(q) || (m.detay ? fold(m.detay).includes(q) : false)) : arsiv), [arsiv, q]);
  const gorunen = bulunan.slice(-adet);

  // Açılışta (ve yeni mesaj gelince) en alta, yani en yeni konuşmaya kaydır
  useEffect(() => { if (!q) alt.current?.scrollIntoView({ block: 'end' }); }, [arsiv.length, q]);

  useEffect(() => { if (!silOnay) return; const t = setTimeout(() => setSilOnay(false), 5000); return () => clearTimeout(t); }, [silOnay]);

  let sonGun = '';
  return (
    <div className="gecmis">
      <input className="gecmis-ara" value={ara} onChange={e => { setAra(e.target.value); setAdet(SAYFA); }} placeholder="Geçmişte ara…" aria-label="Geçmişte ara" />
      <p className="muted small">
        {arsiv.length} mesaj · Bu telefonda saklanır; sunucu sıfırlansa da kalır. Jarvis son konuşmaları buradan hatırlar.
      </p>
      {bulunan.length > gorunen.length && <button className="lib-btn" onClick={() => setAdet(a => a + SAYFA)}>Daha eski mesajlar ({bulunan.length - gorunen.length})</button>}
      {arsiv.length === 0 && <p className="muted">Henüz konuşma yok.</p>}
      {arsiv.length > 0 && bulunan.length === 0 && <p className="muted">Eşleşen mesaj yok.</p>}
      <ul className="history">
        {gorunen.map(m => {
          const gun = gunBasligi(m.at);
          const baslik = gun !== sonGun ? gun : null;
          sonGun = gun;
          const key = kayitAnahtari(m);
          const reply = oynatilabilir.get(key);
          return (
            <Fragment key={key}>
            {baslik && <li className="gun-li"><span className="gun">{baslik}</span></li>}
            <li className={`${m.role} gecmis-oge`}>
              <span className="who">{m.role === 'user' ? `sen · ${ETIKET[m.device] ?? ''}` : 'jarvis'} · {saatMetni(m.at)}</span>
              <span className="txt">{m.text}</span>
              {m.detay && (
                <button className="replay" onClick={() => setAcik(acik === key ? null : key)}>{acik === key ? 'detayı gizle' : 'detayı göster'}</button>
              )}
              {m.detay && acik === key && <span className="txt detay-metin">{m.detay}</span>}
              {reply && <button className="replay" onClick={() => onOynat(reply)}>▶ burada oynat</button>}
            </li>
            </Fragment>
          );
        })}
      </ul>
      <div ref={alt} />
      {arsiv.length > 0 && (
        <button className="danger" onClick={() => { if (silOnay) { setSilOnay(false); onSil(); } else setSilOnay(true); }}>
          {silOnay ? 'Emin misin? Tekrar dokun: tüm geçmiş silinecek' : 'Geçmişi sil'}
        </button>
      )}
    </div>
  );
}
