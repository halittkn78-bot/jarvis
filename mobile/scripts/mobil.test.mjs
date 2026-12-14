// Mobil kabuk testleri: node scripts/mobil.test.mjs  (npm run test:mobil)
// Capacitor'un kendisini kurmadan çalışır: adres doğrulama, izin yamaları, yapılandırma ve gömülü sayfaların tutarlılığı.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { ERISILEBILIRLIK_XML, erisilebilirlikKaynagi, stringsYamala, telefonKopruKaynagi } from './telefon.mjs';
import { GRADLE_IMZA_ISARETI, gradleImzaYamala, mainActivityKaynagi, mainActivityYamala, manifestYamala, plistYamala } from './lib.mjs';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { adresiDuzelt, hedef } = require('../www/adres.js');

test('adres: şema yoksa https eklenir, yol ve sorgu atılır', () => {
  assert.deepEqual(adresiDuzelt('jarvis.ornek.com'), { url: 'https://jarvis.ornek.com', anahtar: '' });
  assert.deepEqual(adresiDuzelt('  https://x.trycloudflare.com/yol/x  '), { url: 'https://x.trycloudflare.com', anahtar: '' });
  assert.equal(adresiDuzelt('https://x.com:8443/').url, 'https://x.com:8443');
});

test('adres: README\'deki tam bağlantıdan anahtar ayrılır', () => {
  assert.deepEqual(adresiDuzelt('https://abc.trycloudflare.com/?token=uzun-rastgele-bir-sey'), { url: 'https://abc.trycloudflare.com', anahtar: 'uzun-rastgele-bir-sey' });
});

test('adres: http, boş, bozuk ve kimlik bilgili adresler reddedilir', () => {
  assert.throws(() => adresiDuzelt('http://192.168.1.5:8787'), /HTTPS/);
  assert.throws(() => adresiDuzelt(''), /boş/);
  assert.throws(() => adresiDuzelt('   '), /boş/);
  assert.throws(() => adresiDuzelt('boşluklu bir adres'), /Geçerli/);
  assert.throws(() => adresiDuzelt('ftp://x.com'), /https/);
  assert.throws(() => adresiDuzelt('https://kul:parola@x.com'), /parola/);
});

test('hedef: anahtar varsa ?token= olarak eklenir ve özel karakterler kaçırılır', () => {
  assert.equal(hedef('https://x.com', ''), 'https://x.com/');
  const h = new URL(hedef('https://x.com', 'a b&c=d'));
  assert.equal(h.searchParams.get('token'), 'a b&c=d'); // arayüz URLSearchParams ile okur
});

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CFBundleDevelopmentRegion</key>
\t<string>en</string>
\t<key>UISupportedInterfaceOrientations</key>
\t<array>
\t\t<string>UIInterfaceOrientationPortrait</string>
\t</array>
</dict>
</plist>
`;

test('iOS: Info.plist\'e mikrofon ve kamera eklenir, ikinci çalıştırma değiştirmez', () => {
  const bir = plistYamala(PLIST);
  assert.deepEqual(bir.eklenen, ['NSMicrophoneUsageDescription', 'NSCameraUsageDescription']);
  assert.match(bir.xml, /<key>NSMicrophoneUsageDescription<\/key>\n\t<string>[^<]+<\/string>/);
  assert.ok(bir.xml.indexOf('NSCameraUsageDescription') < bir.xml.lastIndexOf('</dict>'));
  assert.ok(bir.xml.trimEnd().endsWith('</dict>\n</plist>'));
  const iki = plistYamala(bir.xml);
  assert.deepEqual(iki.eklenen, []);
  assert.equal(iki.xml, bir.xml);
});

test('iOS: var olan açıklamaya dokunulmaz', () => {
  const ozel = PLIST.replace('</dict>', '\t<key>NSMicrophoneUsageDescription</key>\n\t<string>kendi metnim</string>\n</dict>');
  const s = plistYamala(ozel);
  assert.deepEqual(s.eklenen, ['NSCameraUsageDescription']);
  assert.match(s.xml, /kendi metnim/);
  assert.equal((s.xml.match(/NSMicrophoneUsageDescription/g) || []).length, 1);
});

const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity android:name=".MainActivity" />
    </application>

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;

test('Android: izinler eklenir, INTERNET tekrarlanmaz, kamera/mikrofon zorunlu değil', () => {
  const bir = manifestYamala(MANIFEST);
  assert.ok(bir.eklenen.includes('android.permission.RECORD_AUDIO'));
  assert.ok(bir.eklenen.includes('android.permission.CAMERA'));
  assert.ok(bir.eklenen.includes('android.permission.MODIFY_AUDIO_SETTINGS'));
  assert.ok(!bir.eklenen.includes('android.permission.INTERNET'));
  assert.equal((bir.xml.match(/android\.permission\.INTERNET/g) || []).length, 1);
  assert.match(bir.xml, /<uses-feature android:name="android\.hardware\.camera" android:required="false" \/>/);
  assert.match(bir.xml, /<uses-feature android:name="android\.hardware\.microphone" android:required="false" \/>/);
  assert.ok(bir.xml.trimEnd().endsWith('</manifest>'));
  const iki = manifestYamala(bir.xml);
  assert.deepEqual(iki.eklenen, []);
  assert.equal(iki.xml, bir.xml);
});

test('bozuk proje dosyaları anlaşılır hata verir', () => {
  assert.throws(() => plistYamala('<plist></plist>'), /Info\.plist/);
  assert.throws(() => manifestYamala('<x/>'), /AndroidManifest/);
});

test('gömülü sayfalar: betikler söz dizimi hatasız ve adres.js bağlı', () => {
  for (const ad of ['index.html', 'hata.html']) {
    const html = fs.readFileSync(path.join(kok, 'www', ad), 'utf8');
    assert.match(html, /<script src="adres\.js"><\/script>/, `${ad} adres.js'i yüklemiyor`);
    const betikler = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    assert.ok(betikler.length >= 1, `${ad} içinde betik yok`);
    for (const b of betikler) assert.doesNotThrow(() => new vm.Script(b), `${ad} betiği derlenemedi`);
  }
});

test('gömülü sayfalar: kimlik alanları ve anahtarlar iki sayfada aynı', () => {
  const index = fs.readFileSync(path.join(kok, 'www', 'index.html'), 'utf8');
  const hata = fs.readFileSync(path.join(kok, 'www', 'hata.html'), 'utf8');
  for (const k of ["'jarvis.sunucu'", "'jarvis.anahtar'"]) {
    assert.ok(index.includes(k) && hata.includes(k), `${k} iki sayfada da kullanılmalı (hata sayfası kayıtlı adresi buradan okur)`);
  }
  assert.match(hata, /href="index\.html\?degistir=1"/);
  assert.match(index, /degistir\\b/);
});

test('capacitor.config.ts: webDir ve errorPath gerçek dosyalara işaret eder, http adres yok', async () => {
  const kaynak = fs.readFileSync(path.join(kok, 'capacitor.config.ts'), 'utf8');
  // typescript yoksa (Capacitor kurulmamış ortam) yalnızca metin denetimi yapılır
  let ts;
  for (const yol of [path.join(kok, 'node_modules', 'typescript'), 'typescript']) {
    try { ts = require(yol); break; } catch { /* sıradaki */ }
  }
  let cfg;
  if (ts) {
    const js = ts.transpileModule(kaynak, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const mod = { exports: {} };
    new vm.Script(js).runInNewContext({ module: mod, exports: mod.exports, require });
    cfg = mod.exports.default;
  } else {
    cfg = { webDir: /webDir: '([^']+)'/.exec(kaynak)?.[1], server: { errorPath: /errorPath: '([^']+)'/.exec(kaynak)?.[1] } };
  }
  assert.equal(cfg.appId, ts ? 'io.github.halittkn78bot.jarvis' : cfg.appId);
  assert.ok(fs.existsSync(path.join(kok, cfg.webDir, 'index.html')), 'webDir/index.html yok');
  assert.ok(fs.existsSync(path.join(kok, cfg.webDir, cfg.server.errorPath)), 'errorPath dosyası yok');
  assert.equal(cfg.server.url, undefined, 'server.url olmamalı: adres uygulamada girilir');
  if (ts) assert.ok(cfg.server.allowNavigation.includes('*'));
});

test('ikonlar ve imza dosyası yerinde, iş akışı bunlara bakıyor', () => {
  for (const f of ['icon-only.png', 'icon-foreground.png', 'icon-background.png', 'splash.png', 'splash-dark.png']) {
    assert.ok(fs.existsSync(path.join(kok, 'assets', f)), `assets/${f} yok`);
  }
  assert.ok(fs.existsSync(path.join(kok, 'imza', 'debug.keystore')));
  const akis = fs.readFileSync(path.join(kok, '..', '.github', 'workflows', 'android-apk.yml'), 'utf8');
  assert.ok(akis.includes('imza/debug.keystore'));
  assert.ok(akis.includes('assembleDebug'));
});

test('Android: metin okuma motoru sorgusu eklenir (Android 11+ için şart), tekrarlanmaz', () => {
  const bir = manifestYamala(MANIFEST);
  assert.ok(bir.eklenen.includes('TTS_SERVICE sorgusu'));
  assert.match(bir.xml, /<queries>\s*<intent>\s*<action android:name="android\.intent\.action\.TTS_SERVICE" \/>\s*<\/intent>/);
  assert.equal((manifestYamala(bir.xml).xml.match(/TTS_SERVICE/g) || []).length, 1);
});

const BOS_MAIN = `package io.github.halittkn78bot.jarvis;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {}
`;

test('Android: MainActivity metin okuma köprüsüyle değişir, paket korunur, ikinci çalıştırma değiştirmez', () => {
  const bir = mainActivityYamala(BOS_MAIN);
  assert.equal(bir.degisti, true);
  assert.match(bir.kaynak, /^package io\.github\.halittkn78bot\.jarvis;/);
  assert.match(bir.kaynak, /addJavascriptInterface\(tts, "JarvisTTS"\)/);
  assert.match(bir.kaynak, /public class MainActivity extends BridgeActivity/);
  const iki = mainActivityYamala(bir.kaynak);
  assert.equal(iki.degisti, false);
  assert.equal(iki.kaynak, bir.kaynak);
  assert.equal(mainActivityKaynagi('a.b').split('{').length, mainActivityKaynagi('a.b').split('}').length, 'süslü parantezler dengeli');
  assert.throws(() => mainActivityYamala('class X {}'), /MainActivity\.java/);
});

test('Android köprüsü ile web istemcisi aynı adları ve durumları kullanır', () => {
  const java = mainActivityKaynagi('a.b');
  const ts = fs.readFileSync(path.join(kok, '..', 'web', 'src', 'lib', 'speech.ts'), 'utf8');
  // sayfaya açılan nesne ve olay işlevi
  assert.ok(java.includes('"JarvisTTS"') && ts.includes('JarvisTTS'));
  assert.ok(java.includes('__jarvisTts') && ts.includes('__jarvisTts'));
  // Java'nın döndürdüğü durumlar web tarafında karşılanıyor
  for (const d of ['hazir', 'baslatiliyor', 'turkce-yok']) assert.ok(java.includes(`"${d}"`) && ts.includes(`'${d}'`), d);
  assert.ok(java.includes('"hata"'));
  // web tarafının çağırdığı yöntemler Java'da var
  for (const m of ['durum', 'konus', 'durdur']) {
    assert.match(java, new RegExp(`@JavascriptInterface\\s+public \\w+ ${m}\\(`), m);
    assert.ok(ts.includes(`${m}(`), m);
  }
  // Olaylar: Java 'basla' ve 'bitti' yollar, web 'basla'yı dinler
  assert.ok(java.includes('"basla"') && java.includes('"bitti"') && ts.includes("'basla'"));
});

const GRADLE = `apply plugin: 'com.android.application'

android {
    namespace = "io.github.halittkn78bot.jarvis"
    buildTypes {
        release { minifyEnabled false }
    }
}

dependencies { }
`;

test('Android: debug imzası repodaki sabit anahtara bağlanır, ikinci çalıştırma değiştirmez', () => {
  const bir = gradleImzaYamala(GRADLE);
  assert.equal(bir.degisti, true);
  assert.ok(bir.gradle.startsWith(GRADLE.trimEnd()), 'özgün içerik korunur');
  assert.match(bir.gradle, /signingConfigs\s*\{\s*debug\s*\{/);
  assert.match(bir.gradle, /storeFile file\('\.\.\/\.\.\/imza\/debug\.keystore'\)/);
  assert.match(bir.gradle, /keyAlias 'androiddebugkey'/);
  assert.equal(bir.gradle.split(GRADLE_IMZA_ISARETI).length - 1, 1);
  const iki = gradleImzaYamala(bir.gradle);
  assert.equal(iki.degisti, false);
  assert.equal(iki.gradle, bir.gradle);
  assert.throws(() => gradleImzaYamala('dependencies { }'), /build\.gradle/);
});

test('Android: keystore yolu gerçekten mobile/imza/debug.keystore dosyasına çıkar', () => {
  // build.gradle: mobile/android/app/build.gradle → ../../imza = mobile/imza
  const app = path.join(kok, 'android', 'app');
  assert.ok(fs.existsSync(path.resolve(app, '../../imza/debug.keystore')));
});

test('Android: sunucu sesi dokunmadan çalar, cihaz sesi en kaliteli Türkçe sesi seçer', () => {
  const java = mainActivityKaynagi('a.b');
  assert.match(java, /getSettings\(\)\.setMediaPlaybackRequiresUserGesture\(false\)/);
  assert.match(java, /import android\.speech\.tts\.Voice;/);
  assert.match(java, /getQuality\(\)/);
  assert.match(java, /motor\.setVoice\(secilen\)/);
  assert.match(java, /"notInstalled"/);
});

test('Telefon kontrolü: manifest izinleri, tek <queries> bloğu ve erişilebilirlik servisi eklenir, tekrarlanmaz', () => {
  const bir = manifestYamala(MANIFEST);
  for (const p of ['com.android.alarm.permission.SET_ALARM', 'android.permission.READ_CONTACTS', 'Erişilebilirlik servisi', 'LAUNCHER sorgusu'])
    assert.ok(bir.eklenen.includes(p), p);
  assert.equal((bir.xml.match(/<queries>/g) || []).length, 1, 'tek <queries> bloğu (TTS + LAUNCHER birlikte)');
  assert.match(bir.xml, /<queries>[\s\S]*TTS_SERVICE[\s\S]*category android:name="android\.intent\.category\.LAUNCHER"[\s\S]*<\/queries>/);
  assert.match(bir.xml, /<service[\s\S]*android:name="\.JarvisAccessibility"[\s\S]*android:exported="false"[\s\S]*android\.permission\.BIND_ACCESSIBILITY_SERVICE[\s\S]*@xml\/jarvis_erisilebilirlik[\s\S]*<\/service>\s*<\/application>/);
  const iki = manifestYamala(bir.xml);
  assert.deepEqual(iki.eklenen, []);
  assert.equal(iki.xml, bir.xml);
});

test('Telefon kontrolü: önceden yamalı (yalnız TTS sorgulu) manifest tek bloğa genişler', () => {
  const eski = MANIFEST.replace('</manifest>', '    <queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>\n</manifest>');
  const yeni = manifestYamala(eski);
  assert.equal((yeni.xml.match(/<queries>/g) || []).length, 1);
  assert.ok(yeni.eklenen.includes('LAUNCHER sorgusu') && !yeni.eklenen.includes('TTS_SERVICE sorgusu'));
});

test('Telefon kontrolü: erişilebilirlik ayar XML ve açıklama dizgisi', () => {
  assert.match(ERISILEBILIRLIK_XML, /android:canRetrieveWindowContent="true"/);
  assert.match(ERISILEBILIRLIK_XML, /android:canPerformGestures="true"/);
  assert.match(ERISILEBILIRLIK_XML, /android:description="@string\/jarvis_erisilebilirlik_aciklama"/);
  const bir = stringsYamala('<resources>\n    <string name="app_name">Jarvis</string>\n</resources>\n');
  assert.equal(bir.degisti, true);
  assert.match(bir.xml, /jarvis_erisilebilirlik_aciklama/);
  assert.equal(stringsYamala(bir.xml).degisti, false);
  assert.throws(() => stringsYamala('<x/>'), /strings\.xml/);
});

test('Telefon kontrolü: Java kaynakları paketle yazılır, yer tutucu kalmaz, parantezler dengeli', () => {
  for (const k of [erisilebilirlikKaynagi('io.test.app'), telefonKopruKaynagi('io.test.app')]) {
    assert.match(k, /^package io\.test\.app;/);
    assert.ok(!k.includes('__PAKET__'));
    assert.equal(k.split('{').length, k.split('}').length, 'süslü parantezler dengeli');
    assert.equal(k.split('(').length, k.split(')').length, 'parantezler dengeli');
    assert.ok(!k.includes('${'), 'JS şablonu sızmamış');
  }
});

test('Telefon kontrolü: sunucu eylem listesi, Java anahtarları ve web köprüsü birbiriyle uyumlu', () => {
  const java = telefonKopruKaynagi('a.b');
  const sunucu = fs.readFileSync(path.join(kok, '..', 'server', 'src', 'telefon.ts'), 'utf8');
  const liste = /TELEFON_EYLEMLERI = \[([\s\S]*?)\] as const/.exec(sunucu)[1].match(/'([a-z_]+)'/g).map(s => s.replace(/'/g, ''));
  assert.ok(liste.length >= 20);
  const javaEylemler = [...java.matchAll(/case "([a-z_]+)":/g)].map(m => m[1]);
  for (const e of liste) assert.ok(javaEylemler.includes(e), `Java'da eylem yok: ${e}`);
  // Java'da olup sunucuda olmayan (ayar_ac/muzik içindeki alt komutlar hariç) eylem kalmasın
  const altKomutlar = new Set(['wifi', 'bluetooth', 'ses', 'ekran', 'uygulamalar', 'erisilebilirlik', 'pil', 'konum', 'ucak', 'jarvis_bilgisi', 'oynat', 'duraklat', 'sonraki', 'onceki', 'durdur', 'oynat_duraklat']);
  for (const e of javaEylemler) assert.ok(liste.includes(e) || altKomutlar.has(e), `Sunucuda eylem yok: ${e}`);
  // Web köprüsü: aynı ad ve çağrı biçimi
  const api = fs.readFileSync(path.join(kok, '..', 'web', 'src', 'lib', 'api.ts'), 'utf8');
  assert.ok(java.includes('window.__jarvisTelefon') && api.includes('__jarvisTelefon'));
  assert.ok(api.includes('JarvisTelefon') && api.includes('kopru.calistir('));
  assert.match(java, /@JavascriptInterface\s+public void calistir\(/);
  assert.match(fs.readFileSync(path.join(kok, 'scripts', 'lib.mjs'), 'utf8'), /addJavascriptInterface\(new JarvisTelefon\(this, web\), "JarvisTelefon"\)/);
});

test('Telefon kontrolü: hassas dokunuşlar Evet/Hayır ister, şifre alanına yazılmaz', () => {
  const k = erisilebilirlikKaynagi('a.b');
  assert.match(k, /HASSAS\.matcher\(etiket\)\.find\(\)/);
  assert.match(k, /onayIste\(/);
  assert.match(k, /TYPE_ACCESSIBILITY_OVERLAY/);
  assert.match(k, /isPassword\(\)/);
  // nokta (x, y) ile dokunma da aynı denetimden geçer
  assert.match(k, /noktadaki\(kok, x, y, 0\)/);
  // HASSAS düzenli ifadesi gerçekten çalışıyor: aynı kalıbı JS'te yeniden kurup örnekle dene
  const m = /Pattern\.compile\(\s*"(.*?)"\);/s.exec(k)[1].replaceAll('\\\\', '\\').replace('(?iu)', '');
  const re = new RegExp(m.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'iu');
  for (const s of ['Gönder', 'Send', 'Öde', 'Satın al', 'Sil', 'Delete', 'Onayla', 'Ara', 'Çıkış yap', 'İzin ver', 'Yükle']) assert.ok(re.test(s), `hassas olmalı: ${s}`);
  for (const s of ['Sohbetler', 'Geri', 'Mesaj yaz', 'Kamera', 'Ayarlar']) assert.ok(!re.test(s), `hassas olmamalı: ${s}`);
});
