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
  // Telefon kontrolü: alarm/zamanlayıcı kurma ve rehberde isim arama
  'com.android.alarm.permission.SET_ALARM',
  'android.permission.READ_CONTACTS',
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
  // Android 11+: uygulama, diğer uygulamaları ve servisleri ancak bu sorgularla görebilir.
  //  - TTS_SERVICE: telefondaki metin okuma motorları (TextToSpeech için şart)
  //  - LAUNCHER: kurulu uygulamaların listesi (telefon kontrolünde "X uygulamasını aç")
  const sorgular = [];
  if (!xml.includes('android.intent.action.TTS_SERVICE')) {
    sorgular.push('        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n');
    eklenen.push('TTS_SERVICE sorgusu');
  }
  if (!xml.includes(LAUNCHER_ISARETI)) {
    sorgular.push(`        <!-- ${LAUNCHER_ISARETI} -->\n        <intent>\n            <action android:name="android.intent.action.MAIN" />\n            <category android:name="android.intent.category.LAUNCHER" />\n        </intent>\n`);
    eklenen.push('LAUNCHER sorgusu');
  }
  let sonuc = xml;
  if (sorgular.length) {
    const q = sonuc.lastIndexOf('</queries>');
    if (q >= 0) sonuc = sonuc.slice(0, q) + sorgular.join('') + '    ' + sonuc.slice(q); // var olan <queries> bloğuna eklenir
    else blok += `    <queries>\n${sorgular.join('')}    </queries>\n`;
  }
  // Erişilebilirlik servisi (ekranı okuma/dokunma): <application> içine
  if (!sonuc.includes('JarvisAccessibility')) {
    const a = sonuc.lastIndexOf('</application>');
    if (a < 0) throw new Error('AndroidManifest.xml beklenen biçimde değil (</application> bulunamadı).');
    sonuc = sonuc.slice(0, a) + ERISILEBILIRLIK_SERVISI + sonuc.slice(a);
    eklenen.push('Erişilebilirlik servisi');
  }
  if (!blok && sonuc === xml) return { xml, eklenen };
  const i = sonuc.lastIndexOf('</manifest>');
  if (i < 0) throw new Error('AndroidManifest.xml beklenen biçimde değil (</manifest> bulunamadı).');
  return { xml: sonuc.slice(0, i) + blok + sonuc.slice(i), eklenen };
}

const LAUNCHER_ISARETI = 'jarvis-launcher-sorgusu';
const ERISILEBILIRLIK_SERVISI = `        <service
            android:name=".JarvisAccessibility"
            android:exported="false"
            android:label="Jarvis"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/jarvis_erisilebilirlik" />
        </service>
    `;

/**
 * MainActivity.java: telefonun metin okuma motorunu (TextToSpeech) sayfaya `JarvisTTS` adıyla açar.
 * Android WebView'ün Web Speech (speechSynthesis) desteği bozuk olduğundan, Gemini/Groq gibi sağlayıcılarda
 * (sunucu sesi yok) Jarvis'in sesli cevapları ancak buradan çıkar. Web tarafı: web/src/lib/speech.ts (speakNative).
 * Olaylar sayfaya window.__jarvisTts(id, 'basla' | 'bitti' | 'hata') ile bildirilir.
 */
export function mainActivityKaynagi(paket) {
  return `package ${paket};

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
  private JarvisTts tts;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    WebView web = getBridge().getWebView();
    // Sunucudan gelen doğal ses (Gemini TTS) <audio> ile çalınır; cevap ekrana dokunulmadan da konuşabilsin
    web.getSettings().setMediaPlaybackRequiresUserGesture(false);
    tts = new JarvisTts(this, web);
    web.addJavascriptInterface(tts, "JarvisTTS");
    // Telefon kontrolü: sunucudaki model komut verir, bu köprü uygulamayı açar/arar/okur/dokunur (bkz. JarvisTelefon.java)
    web.addJavascriptInterface(new JarvisTelefon(this, web), "JarvisTelefon");
  }

  @Override
  public void onPause() {
    super.onPause();
    // Telefon kontrol edilirken başka uygulamaya geçilir; sayfa komut almaya ve sonuç bildirmeye devam etsin
    if (JarvisAccessibility.ornek != null) {
      try { getBridge().getWebView().resumeTimers(); } catch (Exception e) { /* yok say */ }
    }
  }

  @Override
  public void onDestroy() {
    if (tts != null) tts.kapat();
    super.onDestroy();
  }

  /** Sayfadan çağrılır (window.JarvisTTS). Durumlar: baslatiliyor, hazir, turkce-yok, hata. */
  public static class JarvisTts {
    private final WebView web;
    private final ArrayList<Runnable> bekleyen = new ArrayList<>();
    private TextToSpeech motor;
    private volatile String durum = "baslatiliyor";

    JarvisTts(Context ctx, WebView web) {
      this.web = web;
      motor = new TextToSpeech(ctx.getApplicationContext(), status -> {
        String yeni;
        if (status != TextToSpeech.SUCCESS) {
          yeni = "hata";
        } else {
          int r = motor.setLanguage(Locale.forLanguageTag("tr-TR"));
          yeni = (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) ? "turkce-yok" : "hazir";
          if ("hazir".equals(yeni)) enIyiSesiSec();
          motor.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { haber(id, "basla"); }
            @Override public void onDone(String id) { haber(id, "bitti"); }
            @Override public void onStop(String id, boolean kesildi) { haber(id, "bitti"); }
            @Override public void onError(String id) { haber(id, "hata"); }
          });
        }
        ArrayList<Runnable> isler;
        synchronized (bekleyen) {
          durum = yeni;
          isler = new ArrayList<>(bekleyen);
          bekleyen.clear();
        }
        for (Runnable is : isler) is.run();
      });
    }

    /** Telefonda kurulu Türkçe seslerin en kaliteli olanı (varsayılan çoğu zaman en kötüsüdür); yoksa varsayılan kalır. */
    private void enIyiSesiSec() {
      try {
        Voice secilen = null;
        for (Voice v : motor.getVoices()) {
          Locale l = v.getLocale();
          if (l == null || !"tr".equals(l.getLanguage())) continue;
          if (v.getFeatures() != null && v.getFeatures().contains("notInstalled")) continue;
          boolean daha = secilen == null
              || v.getQuality() > secilen.getQuality()
              || (v.getQuality() == secilen.getQuality() && secilen.isNetworkConnectionRequired() && !v.isNetworkConnectionRequired());
          if (daha) secilen = v;
        }
        if (secilen != null) motor.setVoice(secilen);
      } catch (Exception e) {
        // varsayılan ses kalır
      }
    }

    @JavascriptInterface
    public String durum() { return durum; }

    @JavascriptInterface
    public boolean konusuyor() { return motor != null && motor.isSpeaking(); }

    @JavascriptInterface
    public void konus(final String id, final String metin, final float hiz, final float perde) {
      final String kimlik = id == null ? "" : id.replaceAll("[^A-Za-z0-9_-]", "");
      Runnable is = () -> {
        if (!"hazir".equals(durum)) { haber(kimlik, "hata"); return; }
        motor.setSpeechRate(hiz > 0 ? hiz : 1f);
        motor.setPitch(perde > 0 ? perde : 1f);
        String kesik = metin == null ? "" : metin;
        int sinir = TextToSpeech.getMaxSpeechInputLength();
        if (kesik.length() > sinir) kesik = kesik.substring(0, sinir);
        if (motor.speak(kesik, TextToSpeech.QUEUE_ADD, null, kimlik) == TextToSpeech.ERROR) haber(kimlik, "hata");
      };
      synchronized (bekleyen) {
        if ("baslatiliyor".equals(durum)) { bekleyen.add(is); return; }
      }
      is.run();
    }

    @JavascriptInterface
    public void durdur() { if (motor != null) motor.stop(); }

    void haber(String id, String olay) {
      final String js = "window.__jarvisTts&&window.__jarvisTts('" + id + "','" + olay + "')";
      web.post(() -> web.evaluateJavascript(js, null));
    }

    void kapat() {
      if (motor != null) { motor.stop(); motor.shutdown(); }
    }
  }
}
`;
}

/** Var olan MainActivity.java'yı (cap add'in ürettiği boş sınıf) Jarvis'inkiyle değiştirir; paket adı korunur. Idempotent. */
export function mainActivityYamala(kaynak) {
  if (kaynak.includes('JarvisTTS')) return { kaynak, degisti: false };
  const m = /^\s*package\s+([\w.]+)\s*;/m.exec(kaynak);
  if (!m) throw new Error('MainActivity.java beklenen biçimde değil (package satırı bulunamadı).');
  return { kaynak: mainActivityKaynagi(m[1]), degisti: true };
}

/**
 * android/app/build.gradle: debug imzasını repodaki sabit anahtara (mobile/imza/debug.keystore) bağlar.
 * Neden: ~/.android/debug.keystore'a kopyalamak yetmedi; Gradle kendi rastgele anahtarını üretti, her derleme farklı
 * imzayla çıktı ve Android "paket çakışıyor" diye güncellemeyi reddetti. Burada yol doğrudan yazılır. Idempotent.
 */
export const GRADLE_IMZA_ISARETI = '// Jarvis sabit imza';
export function gradleImzaYamala(gradle) {
  if (gradle.includes(GRADLE_IMZA_ISARETI)) return { gradle, degisti: false };
  if (!/\bandroid\s*\{/.test(gradle)) throw new Error('build.gradle beklenen biçimde değil (android { } bloğu bulunamadı).');
  const blok = `
${GRADLE_IMZA_ISARETI}: her derleme aynı anahtarla imzalanır, APK silmeden güncellenir
android {
    signingConfigs {
        debug {
            storeFile file('../../imza/debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
}
`;
  return { gradle: gradle.replace(/\s*$/, '\n') + blok, degisti: true };
}
