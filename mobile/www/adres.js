/*
 * Jarvis mobil kabuğu: sunucu adresi yardımcıları.
 * Tarayıcıda (WebView) `JarvisAdres` olarak, Node testlerinde `require` ile yüklenir (scripts/mobil.test.mjs).
 */
(function (kok) {
  /**
   * Kullanıcının yazdığı adresi sunucu köküne indirger.
   * Şema yoksa https:// eklenir. README'deki tam bağlantı (…trycloudflare.com/?token=…) yapıştırılırsa anahtar ayrıca döner.
   * http:// reddedilir: mikrofon ve kamera yalnızca HTTPS'te çalışır.
   * @returns {{ url: string, anahtar: string }}
   */
  function adresiDuzelt(girdi) {
    var s = String(girdi == null ? '' : girdi).trim();
    if (!s) throw new Error('Adres boş. Örnek: https://jarvis.ornek.com');
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
    var u;
    try {
      u = new URL(s);
    } catch (e) {
      throw new Error('Geçerli bir adres değil.');
    }
    if (u.protocol === 'http:') throw new Error('Mikrofon ve kamera yalnızca HTTPS\'te çalışır. Tünel adresini (https://…) yaz.');
    if (u.protocol !== 'https:') throw new Error('Adres https:// ile başlamalı.');
    if (u.username || u.password) throw new Error('Adrese kullanıcı adı ya da parola yazma. Erişim anahtarı ayrı kutuya yazılır.');
    return { url: u.origin, anahtar: u.searchParams.get('token') || '' };
  }

  /** Jarvis arayüzünün açılacağı adres. Anahtar varsa ?token= olarak eklenir; arayüz onu bir kez okuyup saklar ve adresten siler. */
  function hedef(url, anahtar) {
    var h = new URL(url);
    if (anahtar) h.searchParams.set('token', anahtar);
    return h.toString();
  }

  var api = { adresiDuzelt: adresiDuzelt, hedef: hedef };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else kok.JarvisAdres = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
