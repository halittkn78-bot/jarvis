// Mobil kabuk yardımcıları: yerel (iOS/Android) proje dosyalarına izin yamaları.
// Saf işlevlerdir (dosyaya dokunmaz); dosya işini yama.mjs yapar. Test: mobil.test.mjs
// (Sunucu adresi doğrulaması www/adres.js'tedir: uygulamanın içinde çalışır.)

/** iOS Info.plist'e mikrofon ve kamera açıklamalarını ekler (sunucu HTTPS olduğundan ağ istisnası gerekmez). Zaten olan anahtarlara dokunmaz. */
const PLIST_METINLERI = [
  ['NSMicrophoneUsageDescription', 'Jarvis seni duymak için mikrofonu kullanır.'],
  ['NSCameraUsageDescription', 'Jarvis el hareketlerini, kitaplığı ve kamera görüntüsünü görmek için kamerayı kullanır.'],
];

/** @returns {{ xml: string, eklenen: string[] }} */
export function plistYamala(xml) {
  const var_ = k => xml.includes(`<key>${k}</key>`);
  const eklenen = [];
  let blok = '';
  for (const [k, v] of PLIST_METINLERI) {
    if (var_(k)) continue;
    blok += `\t<key>${k}</key>\n\t<string>${v}</string>\n`;
    eklenen.push(k);
  }
  if (!blok) return { xml, eklenen };
  // En dıştaki sözlük dosyanın sonundaki son </dict>'tir
  const i = xml.lastIndexOf('</dict>');
  if (i < 0) throw new Error('Info.plist beklenen biçimde değil (</dict> bulunamadı).');
  return { xml: xml.slice(0, i) + blok + xml.slice(i), eklenen };
}

const ANDROID_IZINLERI = [
  'android.permission.INTERNET',
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.MODIFY_AUDIO_SETTINGS',
];
// Kamera/mikrofon "zorunlu değil": yoksa uygulama yine kurulur
const ANDROID_OZELLIKLERI = ['android.hardware.camera', 'android.hardware.microphone'];

/** AndroidManifest.xml'e ağ, mikrofon ve kamera izinlerini ekler. Zaten olanlara dokunmaz. @returns {{ xml: string, eklenen: string[] }} */
export function manifestYamala(xml) {
  const var_ = ad => xml.includes(`android:name="${ad}"`);
  const eklenen = [];
  let blok = '';
  for (const p of ANDROID_IZINLERI) {
    if (var_(p)) continue;
    blok += `    <uses-permission android:name="${p}" />\n`;
    eklenen.push(p);
  }
  for (const f of ANDROID_OZELLIKLERI) {
    if (var_(f)) continue;
    blok += `    <uses-feature android:name="${f}" android:required="false" />\n`;
    eklenen.push(f);
  }
  if (!blok) return { xml, eklenen };
  const i = xml.lastIndexOf('</manifest>');
  if (i < 0) throw new Error('AndroidManifest.xml beklenen biçimde değil (</manifest> bulunamadı).');
  return { xml: xml.slice(0, i) + blok + xml.slice(i), eklenen };
}
