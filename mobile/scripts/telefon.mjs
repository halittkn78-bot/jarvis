// Jarvis'in telefon kontrolü için Android tarafı: `cap add android` sonrası yama.mjs bu kaynakları projeye yazar.
//  - JarvisAccessibility.java: Erişilebilirlik servisi (ekranı okur, dokunur, yazar, kaydırır; hassas dokunuşlarda Evet/Hayır sorar)
//  - JarvisTelefon.java: sayfaya `JarvisTelefon` adıyla açılan köprü (uygulama aç, ara, alarm, fener, ses, müzik, rehber …)
// Web tarafı: web/src/lib/api.ts (telefonOlayi), sunucu: server/src/telefon.ts.
// Not: Java kaynakları String.raw ile yazılır (ters bölüler olduğu gibi kalır); __PAKET__ yer tutucusu paket adıyla değişir.

export const ERISILEBILIRLIK_XML = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagReportViewIds|flagIncludeNotImportantViews|flagRetrieveInteractiveWindows"
    android:canRetrieveWindowContent="true"
    android:canPerformGestures="true"
    android:notificationTimeout="100"
    android:description="@string/jarvis_erisilebilirlik_aciklama" />
`;

export const ERISILEBILIRLIK_ACIKLAMA = 'Jarvis, siz isteyince ekranı okur, düğmelere dokunur ve yazı yazar. Mesaj gönderme, arama, ödeme ve silme gibi işlerden önce size Evet/Hayır sorar.';

/** res/values/strings.xml'e açıklama dizgisini ekler (idempotent). */
export function stringsYamala(xml) {
  if (xml.includes('jarvis_erisilebilirlik_aciklama')) return { xml, degisti: false };
  const i = xml.lastIndexOf('</resources>');
  if (i < 0) throw new Error('strings.xml beklenen biçimde değil (</resources> bulunamadı).');
  return { xml: `${xml.slice(0, i)}    <string name="jarvis_erisilebilirlik_aciklama">${ERISILEBILIRLIK_ACIKLAMA}</string>\n${xml.slice(i)}`, degisti: true };
}

export function erisilebilirlikKaynagi(paket) {
  return String.raw`package __PAKET__;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.ContextThemeWrapper;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Jarvis'in "gözü ve eli": ekranı okur, dokunur, yazar, kaydırır. Yalnızca kullanıcı Ayarlar > Erişilebilirlik'ten açarsa çalışır.
 * Çağrılar arka plan iş parçacığından yapılmalıdır (bekleyen jest ve onay pencereleri ana iş parçacığını kullanır).
 */
public class JarvisAccessibility extends AccessibilityService {
  public static volatile JarvisAccessibility ornek;

  /** Geri alınması zor işler: bu yazıları taşıyan düğmelere dokunmadan önce telefonda Evet/Hayır sorulur.
   *  Kelime sınırı \\b yerine harf/rakam bakışı kullanılır: Türkçe harflerle (Öde, Çıkış) her regex motorunda aynı çalışır. */
  private static final Pattern HASSAS = Pattern.compile(
      "(?iu)(g[\\u00f6o]nder|(?<![\\p{L}\\p{N}])send(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])[\\u00f6o]de(?![\\p{L}\\p{N}])|[\\u00f6o]deme|(?<![\\p{L}\\p{N}])pay(?![\\p{L}\\p{N}])|sat[\\u0131i\\u0130I]n|(?<![\\p{L}\\p{N}])buy(?![\\p{L}\\p{N}])|purchase|(?<![\\p{L}\\p{N}])s[i\\u0130]l(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])delete(?![\\p{L}\\p{N}])|kald[\\u0131i\\u0130I]r|(?<![\\p{L}\\p{N}])remove(?![\\p{L}\\p{N}])|onayla|(?<![\\p{L}\\p{N}])confirm(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])ara(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])call(?![\\p{L}\\p{N}])|aktar|transfer|[i\\u0130]zin ver|(?<![\\p{L}\\p{N}])allow(?![\\p{L}\\p{N}])|y[\\u00fcu]kle|install|[\\u00e7c][\\u0131i\\u0130I]k[\\u0131i\\u0130I][\\u015fs]|sign out|log out|fabr[i\\u0130]ka|(?<![\\p{L}\\p{N}])reset(?![\\p{L}\\p{N}])|g[\\u00f6o]nderi)");

  private final ArrayList<AccessibilityNodeInfo> son = new ArrayList<>();

  @Override
  protected void onServiceConnected() { ornek = this; }

  @Override
  public boolean onUnbind(Intent intent) {
    if (ornek == this) ornek = null;
    return super.onUnbind(intent);
  }

  @Override
  public void onDestroy() {
    if (ornek == this) ornek = null;
    super.onDestroy();
  }

  @Override
  public void onAccessibilityEvent(AccessibilityEvent event) { }

  @Override
  public void onInterrupt() { }

  // ------------------------------------------------------------ Okuma

  private void temizle() {
    for (AccessibilityNodeInfo n : son) {
      try { n.recycle(); } catch (Exception e) { /* yok say */ }
    }
    son.clear();
  }

  private static String kisa(CharSequence c, int n) {
    if (c == null) return "";
    String s = c.toString().replace('\n', ' ').replace('\r', ' ').trim();
    return s.length() > n ? s.substring(0, n) + "..." : s;
  }

  private static String etiketOf(AccessibilityNodeInfo n) {
    String t = kisa(n.getText(), 120);
    String d = kisa(n.getContentDescription(), 120);
    if (!t.isEmpty() && !d.isEmpty() && !t.equals(d)) return t + " / " + d;
    return t.isEmpty() ? d : t;
  }

  public synchronized String on_plan_paketi() {
    AccessibilityNodeInfo kok = getRootInActiveWindow();
    return kok == null || kok.getPackageName() == null ? "" : kok.getPackageName().toString();
  }

  public synchronized String ekranOku() {
    temizle();
    AccessibilityNodeInfo kok = getRootInActiveWindow();
    if (kok == null) return "Ekran okunamadı (telefon kilitli olabilir ya da uygulama okunmasına izin vermiyor).";
    StringBuilder sb = new StringBuilder();
    sb.append("Uygulama: ").append(kok.getPackageName()).append('\n');
    gez(kok, 0, sb);
    if (son.isEmpty()) sb.append("(okunabilir öğe yok)\n");
    if (sb.length() > 7000) sb.setLength(7000);
    return sb.toString();
  }

  private void gez(AccessibilityNodeInfo n, int derin, StringBuilder sb) {
    if (n == null || derin > 40 || sb.length() > 6800 || son.size() >= 160) return;
    if (!n.isVisibleToUser()) return;
    boolean girdi = n.isEditable();
    boolean tikla = n.isClickable() || n.isLongClickable() || n.isCheckable();
    boolean kay = n.isScrollable();
    String etiket = n.isPassword() ? "(gizli alan)" : etiketOf(n);
    if (!etiket.isEmpty() || girdi || tikla || kay) {
      int i = son.size();
      son.add(AccessibilityNodeInfo.obtain(n));
      sb.append('[').append(i).append("] ");
      if (girdi) sb.append("giriş");
      else if (n.isCheckable()) sb.append(n.isChecked() ? "açık anahtar" : "kapalı anahtar");
      else if (tikla) sb.append("düğme");
      else if (kay) sb.append("liste");
      else sb.append("yazı");
      if (!etiket.isEmpty()) sb.append(" \"").append(etiket).append('"');
      if (n.isFocused()) sb.append(" (odakta)");
      if (kay) sb.append(" (kaydırılabilir)");
      sb.append('\n');
    }
    for (int k = 0; k < n.getChildCount(); k++) {
      AccessibilityNodeInfo c = n.getChild(k);
      gez(c, derin + 1, sb);
      if (c != null) c.recycle();
    }
  }

  // ------------------------------------------------------------ Dokunma

  /** Düğmenin ve altındaki birkaç kademe öğenin yazıları (ikon düğmelerin adı çoğu zaman çocuğundadır). */
  private static String agacEtiketi(AccessibilityNodeInfo n, int derin) {
    if (n == null || derin > 2) return "";
    StringBuilder sb = new StringBuilder(etiketOf(n));
    for (int k = 0; k < n.getChildCount(); k++) {
      AccessibilityNodeInfo c = n.getChild(k);
      String e = agacEtiketi(c, derin + 1);
      if (!e.isEmpty()) sb.append(' ').append(e);
      if (c != null) c.recycle();
    }
    return sb.toString();
  }

  private AccessibilityNodeInfo tiklanabilirUst(AccessibilityNodeInfo n) {
    AccessibilityNodeInfo t = n;
    for (int i = 0; i < 8 && t != null && !t.isClickable(); i++) t = t.getParent();
    return t != null && t.isClickable() ? t : n;
  }

  private AccessibilityNodeInfo noktadaki(AccessibilityNodeInfo n, int x, int y, int derin) {
    if (n == null || derin > 40) return null;
    Rect r = new Rect();
    n.getBoundsInScreen(r);
    if (!r.contains(x, y) || !n.isVisibleToUser()) return null;
    for (int k = n.getChildCount() - 1; k >= 0; k--) {
      AccessibilityNodeInfo c = n.getChild(k);
      AccessibilityNodeInfo b = noktadaki(c, x, y, derin + 1);
      if (b != null) return b;
    }
    return n;
  }

  public String dokun(int indeks, String metin, int x, int y) {
    AccessibilityNodeInfo hedef = null;
    synchronized (this) {
      if (indeks >= 0) {
        if (indeks >= son.size()) return "Bu numara yok. Önce ekran_oku ile ekranı okuyun.";
        hedef = son.get(indeks);
        if (!hedef.refresh()) return "Ekran değişmiş. Yeniden ekran_oku yapın.";
      } else if (metin != null && !metin.isEmpty()) {
        AccessibilityNodeInfo kok = getRootInActiveWindow();
        if (kok == null) return "Ekran okunamadı.";
        List<AccessibilityNodeInfo> l = kok.findAccessibilityNodeInfosByText(metin);
        if (l != null) for (AccessibilityNodeInfo a : l) { if (a.isVisibleToUser()) { hedef = a; break; } }
        if (hedef == null) return "Ekranda \"" + metin + "\" bulunamadı.";
      } else if (x >= 0 && y >= 0) {
        AccessibilityNodeInfo kok = getRootInActiveWindow();
        hedef = noktadaki(kok, x, y, 0);
      } else {
        return "dokun için indeks, metin ya da x ve y gerekir.";
      }
    }
    // Hassas düğme mi? (nokta ile dokunma da aynı denetimden geçer)
    AccessibilityNodeInfo kap = hedef == null ? null : tiklanabilirUst(hedef);
    String etiket = kap == null ? "" : agacEtiketi(kap, 0);
    if (etiket.isEmpty() && hedef != null) etiket = agacEtiketi(hedef, 0);
    if (HASSAS.matcher(etiket).find()) {
      String uyg = on_plan_paketi();
      if (!onayIste("Jarvis şu düğmeye dokunmak istiyor:\n\n\"" + kisa(etiket, 80) + "\"\n\nUygulama: " + uyg + "\n\nİzin veriyor musunuz?")) {
        return "Kullanıcı izin vermedi; dokunulmadı.";
      }
    }
    boolean ok;
    if (hedef != null) {
      ok = kap != null && kap.isClickable() && kap.performAction(AccessibilityNodeInfo.ACTION_CLICK);
      if (!ok) {
        Rect r = new Rect();
        hedef.getBoundsInScreen(r);
        ok = hareketNokta(r.centerX(), r.centerY());
      }
    } else {
      ok = hareketNokta(x, y);
    }
    return ok ? "Dokunuldu." : "Dokunulamadı.";
  }

  private boolean hareketNokta(int x, int y) {
    Path p = new Path();
    p.moveTo(x, y);
    return hareket(p, 60);
  }

  private boolean hareket(Path p, long sureMs) {
    final CountDownLatch kilit = new CountDownLatch(1);
    final boolean[] ok = { false };
    GestureDescription g = new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p, 0, sureMs)).build();
    boolean gonderildi = dispatchGesture(g, new GestureResultCallback() {
      @Override public void onCompleted(GestureDescription d) { ok[0] = true; kilit.countDown(); }
      @Override public void onCancelled(GestureDescription d) { kilit.countDown(); }
    }, null);
    if (!gonderildi) return false;
    try { kilit.await(4, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    return ok[0];
  }

  // ------------------------------------------------------------ Yazma, kaydırma, genel eylemler

  private AccessibilityNodeInfo ilkDuzenlenebilir(AccessibilityNodeInfo n, int derin) {
    if (n == null || derin > 40) return null;
    if (n.isEditable() && n.isVisibleToUser()) return n;
    for (int k = 0; k < n.getChildCount(); k++) {
      AccessibilityNodeInfo b = ilkDuzenlenebilir(n.getChild(k), derin + 1);
      if (b != null) return b;
    }
    return null;
  }

  public String yaz(String metin, int indeks) {
    AccessibilityNodeInfo hedef = null;
    synchronized (this) {
      if (indeks >= 0) {
        if (indeks >= son.size()) return "Bu numara yok. Önce ekran_oku ile ekranı okuyun.";
        hedef = son.get(indeks);
        hedef.refresh();
      }
    }
    if (hedef == null) {
      AccessibilityNodeInfo kok = getRootInActiveWindow();
      if (kok != null) {
        hedef = kok.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (hedef == null || !hedef.isEditable()) hedef = ilkDuzenlenebilir(kok, 0);
      }
    }
    if (hedef == null) return "Yazılacak bir giriş alanı bulunamadı. Önce ekran_oku yapın.";
    if (hedef.isPassword()) return "Şifre alanlarına yazılmaz.";
    hedef.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
    Bundle b = new Bundle();
    b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, metin == null ? "" : metin);
    return hedef.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b) ? "Yazıldı." : "Yazılamadı (alan düzenlenebilir değil).";
  }

  /** yon: asagi/yukari = listeyi o yöne kaydırır (içerik aşağı/yukarı gelir); sol/sag = parmak o yöne gider. */
  public String kaydir(String yon) {
    DisplayMetrics m = getResources().getDisplayMetrics();
    float w = m.widthPixels, h = m.heightPixels;
    Path p = new Path();
    if ("asagi".equals(yon)) { p.moveTo(w / 2f, h * 0.75f); p.lineTo(w / 2f, h * 0.25f); }
    else if ("yukari".equals(yon)) { p.moveTo(w / 2f, h * 0.25f); p.lineTo(w / 2f, h * 0.75f); }
    else if ("sol".equals(yon)) { p.moveTo(w * 0.8f, h / 2f); p.lineTo(w * 0.2f, h / 2f); }
    else if ("sag".equals(yon)) { p.moveTo(w * 0.2f, h / 2f); p.lineTo(w * 0.8f, h / 2f); }
    else return "yon: asagi, yukari, sol ya da sag olmalı.";
    return hareket(p, 350) ? "Kaydırıldı." : "Kaydırılamadı.";
  }

  public String genel(String komut) {
    int eylem;
    if ("geri".equals(komut)) eylem = GLOBAL_ACTION_BACK;
    else if ("ana".equals(komut)) eylem = GLOBAL_ACTION_HOME;
    else if ("son_uygulamalar".equals(komut)) eylem = GLOBAL_ACTION_RECENTS;
    else if ("bildirimler".equals(komut)) eylem = GLOBAL_ACTION_NOTIFICATIONS;
    else if ("hizli_ayarlar".equals(komut)) eylem = GLOBAL_ACTION_QUICK_SETTINGS;
    else if ("kilit".equals(komut) && Build.VERSION.SDK_INT >= 28) eylem = GLOBAL_ACTION_LOCK_SCREEN;
    else if ("ekran_goruntusu".equals(komut) && Build.VERSION.SDK_INT >= 28) eylem = GLOBAL_ACTION_TAKE_SCREENSHOT;
    else return "komut: geri, ana, son_uygulamalar, bildirimler, hizli_ayarlar, kilit ya da ekran_goruntusu olmalı (kilit ve ekran görüntüsü Android 9+).";
    return performGlobalAction(eylem) ? "Tamam." : "Yapılamadı.";
  }

  // ------------------------------------------------------------ Onay penceresi (Evet / Hayır)

  /** Başka bir uygulamanın üstünde de görünen onay penceresi; 40 sn içinde "Evet" denmezse reddedilmiş sayılır. */
  private boolean onayIste(final String soru) {
    final CountDownLatch kilit = new CountDownLatch(1);
    final boolean[] sonuc = { false };
    final AlertDialog[] pencere = { null };
    final JarvisAccessibility servis = this;
    new Handler(Looper.getMainLooper()).post(new Runnable() {
      @Override public void run() {
        try {
          AlertDialog.Builder b = new AlertDialog.Builder(new ContextThemeWrapper(servis, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert));
          b.setTitle("Jarvis izin istiyor");
          b.setMessage(soru);
          b.setCancelable(false);
          b.setPositiveButton("Evet", (d, w) -> { sonuc[0] = true; kilit.countDown(); });
          b.setNegativeButton("Hayır", (d, w) -> kilit.countDown());
          AlertDialog a = b.create();
          a.getWindow().setType(WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY);
          pencere[0] = a;
          a.show();
        } catch (Exception e) {
          kilit.countDown();
        }
      }
    });
    try { kilit.await(40, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    new Handler(Looper.getMainLooper()).post(new Runnable() {
      @Override public void run() {
        try { if (pencere[0] != null && pencere[0].isShowing()) pencere[0].dismiss(); } catch (Exception e) { /* yok say */ }
      }
    });
    return sonuc[0];
  }
}
`.replaceAll('__PAKET__', paket);
}

export function telefonKopruKaynagi(paket) {
  return String.raw`package __PAKET__;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.view.KeyEvent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Sayfaya window.JarvisTelefon olarak açılır. Sunucudaki model telefon aracını çağırınca web istemcisi
 * calistir(id, eylem, argsJson) der; iş arka planda yapılır, sonuç window.__jarvisTelefon(id, ok, metin) ile döner.
 */
public class JarvisTelefon {
  private static class Hata extends Exception {
    Hata(String m) { super(m); }
  }

  private final Activity act;
  private final WebView web;
  private final ExecutorService is = Executors.newSingleThreadExecutor();

  JarvisTelefon(Activity act, WebView web) {
    this.act = act;
    this.web = web;
  }

  @JavascriptInterface
  public String durum() {
    return "{\"erisilebilirlik\":" + (JarvisAccessibility.ornek != null) + "}";
  }

  @JavascriptInterface
  public void calistir(final String id, final String eylem, final String argsJson) {
    is.execute(new Runnable() {
      @Override public void run() {
        boolean ok = true;
        String sonuc;
        try {
          sonuc = yurut(eylem, new JSONObject(argsJson == null || argsJson.isEmpty() ? "{}" : argsJson));
        } catch (Hata h) {
          ok = false;
          sonuc = h.getMessage();
        } catch (Exception e) {
          ok = false;
          sonuc = "Beklenmeyen hata: " + e;
        }
        geri(id, ok, sonuc);
      }
    });
  }

  private void geri(String id, boolean ok, String sonuc) {
    String s = sonuc == null ? "" : sonuc;
    if (s.length() > 7500) s = s.substring(0, 7500) + "...";
    final String js = "window.__jarvisTelefon&&window.__jarvisTelefon(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(s) + ")";
    web.post(new Runnable() {
      @Override public void run() { web.evaluateJavascript(js, null); }
    });
  }

  // ------------------------------------------------------------ Yardımcılar

  private JarvisAccessibility servis() throws Hata {
    JarvisAccessibility s = JarvisAccessibility.ornek;
    if (s == null) {
      throw new Hata("Erişilebilirlik izni kapalı. Telefonda Ayarlar > Erişilebilirlik > Yüklü uygulamalar > Jarvis'i açın. "
          + "Android 13 ve üstünde, açılamıyorsa önce Ayarlar > Uygulamalar > Jarvis > sağ üst ⋮ > Kısıtlı ayarlara izin ver deyin. "
          + "(ayar_ac ile erisilebilirlik ya da jarvis_bilgisi sayfasını açabilirsiniz.)");
    }
    return s;
  }

  private void baslat(Intent i) throws Hata {
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    try {
      act.startActivity(i);
    } catch (ActivityNotFoundException e) {
      throw new Hata("Bu işi açacak bir uygulama bulunamadı.");
    } catch (Exception e) {
      throw new Hata("Açılamadı: " + e.getMessage());
    }
  }

  private static String sade(String s) {
    String k = s == null ? "" : s.toLowerCase(Locale.forLanguageTag("tr")).trim();
    return k.replace('ı', 'i').replace('ş', 's').replace('ç', 'c').replace('ğ', 'g').replace('ö', 'o').replace('ü', 'u');
  }

  private static void bekle(long ms) {
    try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }

  private static String sayilar(String numara) throws Hata {
    String n = numara == null ? "" : numara.replaceAll("[^0-9+*#]", "");
    if (n.isEmpty()) throw new Hata("Geçerli bir telefon numarası verilmedi.");
    return n;
  }

  // ------------------------------------------------------------ Eylemler

  private String yurut(String eylem, JSONObject a) throws Exception {
    switch (eylem) {
      case "uygulamalar": return uygulamalar();
      case "uygulama_ac": return uygulamaAc(a.optString("ad", ""));
      case "url_ac": {
        String url = a.optString("url", "").trim();
        if (!(url.startsWith("https://") || url.startsWith("http://"))) throw new Hata("Yalnızca http ya da https adresi açılır.");
        baslat(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        return "Adres açıldı.";
      }
      case "harita": {
        String q = a.optString("sorgu", "").trim();
        if (q.isEmpty()) throw new Hata("sorgu gerekli.");
        Intent i = a.optBoolean("yol", false)
            ? new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=" + Uri.encode(q)))
            : new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(q)));
        try {
          baslat(i);
        } catch (Hata h) {
          baslat(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/search/?api=1&query=" + Uri.encode(q))));
        }
        return "Harita açıldı.";
      }
      case "ara": {
        baslat(new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", sayilar(a.optString("numara", "")), null)));
        return "Arama ekranı açıldı (numara yazılı). Aramak için çağrı düğmesine dokunmak gerekir; bunu efendiden onay alarak yapın.";
      }
      case "sms_hazirla": {
        Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(sayilar(a.optString("numara", "")))));
        i.putExtra("sms_body", a.optString("metin", ""));
        baslat(i);
        return "SMS taslağı hazır, gönderilmedi.";
      }
      case "whatsapp_hazirla": {
        String d = a.optString("numara", "").replaceAll("[^0-9]", "");
        if (d.startsWith("00")) d = d.substring(2);
        else if (d.startsWith("0") && d.length() == 11) d = "90" + d.substring(1);
        else if (d.length() == 10 && d.startsWith("5")) d = "90" + d;
        if (d.length() < 8) throw new Hata("Geçerli bir telefon numarası verilmedi.");
        try {
          baslat(new Intent(Intent.ACTION_VIEW, Uri.parse("whatsapp://send?phone=" + d + "&text=" + Uri.encode(a.optString("metin", "")))));
        } catch (Hata h) {
          throw new Hata("WhatsApp açılamadı (kurulu olmayabilir).");
        }
        return "WhatsApp sohbeti ve mesaj taslağı hazır, gönderilmedi. Göndermek için Gönder düğmesine dokunmak gerekir; efendiden onay alın.";
      }
      case "ayar_ac": return ayarAc(a.optString("hangisi", "genel"));
      case "alarm_kur": {
        int saat = a.optInt("saat", -1), dk = a.optInt("dakika", 0);
        if (saat < 0 || saat > 23 || dk < 0 || dk > 59) throw new Hata("saat 0-23, dakika 0-59 olmalı.");
        Intent i = new Intent(AlarmClock.ACTION_SET_ALARM);
        i.putExtra(AlarmClock.EXTRA_HOUR, saat);
        i.putExtra(AlarmClock.EXTRA_MINUTES, dk);
        i.putExtra(AlarmClock.EXTRA_MESSAGE, a.optString("mesaj", "Jarvis"));
        i.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        baslat(i);
        return String.format(Locale.US, "Alarm kuruldu: %02d:%02d.", saat, dk);
      }
      case "zamanlayici_kur": {
        int sn = a.optInt("saniye", 0);
        if (sn < 1 || sn > 86400) throw new Hata("saniye 1-86400 olmalı.");
        Intent i = new Intent(AlarmClock.ACTION_SET_TIMER);
        i.putExtra(AlarmClock.EXTRA_LENGTH, sn);
        i.putExtra(AlarmClock.EXTRA_MESSAGE, a.optString("mesaj", "Jarvis"));
        i.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        baslat(i);
        return "Zamanlayıcı kuruldu: " + sn + " saniye.";
      }
      case "fener": return fener(a.optBoolean("ac", true));
      case "ses": return ses(a.optString("tur", "medya"), a.has("seviye") ? a.optInt("seviye", -1) : -1);
      case "muzik": return muzik(a.optString("komut", "oynat_duraklat"));
      case "pano_oku": {
        ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData cd = cm == null ? null : cm.getPrimaryClip();
        if (cd == null || cd.getItemCount() == 0) return "Pano boş (ya da Android arka planda okumaya izin vermedi).";
        return String.valueOf(cd.getItemAt(0).coerceToText(act));
      }
      case "pano_yaz": {
        ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm == null) throw new Hata("Pano kullanılamıyor.");
        cm.setPrimaryClip(ClipData.newPlainText("Jarvis", a.optString("metin", "")));
        return "Panoya kopyalandı.";
      }
      case "rehber_ara": return rehberAra(a.optString("ad", ""));
      case "ekran_oku": return servis().ekranOku();
      case "dokun": return servis().dokun(a.optInt("indeks", -1), a.optString("metin", ""), a.optInt("x", -1), a.optInt("y", -1));
      case "yaz": return servis().yaz(a.optString("metin", ""), a.optInt("indeks", -1));
      case "kaydir": return servis().kaydir(a.optString("yon", ""));
      case "genel": return servis().genel(a.optString("komut", ""));
      case "bekle": {
        bekle(Math.max(0, Math.min(5000, a.optInt("ms", 1000))));
        return "Beklendi.";
      }
      case "on_plan": {
        JarvisAccessibility s = servis();
        return "Ön plandaki uygulama: " + s.on_plan_paketi();
      }
      default:
        throw new Hata("Bilinmeyen eylem: " + eylem);
    }
  }

  private List<ResolveInfo> baslatilabilir() {
    PackageManager pm = act.getPackageManager();
    Intent i = new Intent(Intent.ACTION_MAIN);
    i.addCategory(Intent.CATEGORY_LAUNCHER);
    return pm.queryIntentActivities(i, 0);
  }

  private String uygulamalar() {
    PackageManager pm = act.getPackageManager();
    ArrayList<String> ad = new ArrayList<>();
    for (ResolveInfo r : baslatilabilir()) ad.add(String.valueOf(r.loadLabel(pm)));
    java.util.Collections.sort(ad, String.CASE_INSENSITIVE_ORDER);
    if (ad.size() > 200) ad = new ArrayList<>(ad.subList(0, 200));
    if (ad.isEmpty()) return "Uygulama listesi alınamadı.";
    StringBuilder sb = new StringBuilder();
    for (String s : ad) { if (sb.length() > 0) sb.append(", "); sb.append(s); }
    return sb.toString();
  }

  private String uygulamaAc(String ad) throws Hata {
    if (ad.trim().isEmpty()) throw new Hata("ad gerekli.");
    PackageManager pm = act.getPackageManager();
    String aranan = sade(ad);
    ResolveInfo en = null;
    int puan = 0;
    for (ResolveInfo r : baslatilabilir()) {
      String e = sade(String.valueOf(r.loadLabel(pm)));
      int p = e.equals(aranan) ? 3 : e.startsWith(aranan) ? 2 : (e.contains(aranan) || aranan.contains(e)) && e.length() > 2 ? 1 : 0;
      if (p > puan) { puan = p; en = r; }
    }
    if (en == null) throw new Hata("\"" + ad + "\" adında uygulama bulunamadı. Kurulu uygulamalar için uygulamalar eylemini kullanın.");
    String paket = en.activityInfo.packageName;
    Intent i = pm.getLaunchIntentForPackage(paket);
    if (i == null) throw new Hata("Uygulama açılamıyor: " + paket);
    baslat(i);
    String adi = String.valueOf(en.loadLabel(pm));
    JarvisAccessibility s = JarvisAccessibility.ornek;
    if (s == null) return adi + " açılması istendi (erişilebilirlik kapalı, doğrulanamadı).";
    bekle(1400);
    String on = s.on_plan_paketi();
    return paket.equals(on)
        ? adi + " açıldı."
        : adi + " açılması istendi ama ön planda şu var: " + on + ". Android arka plandan uygulama açmayı engellemiş olabilir; genel{ana} ile ana ekrana gidip ekran_oku ile simgeyi bulun.";
  }

  private String ayarAc(String hangisi) throws Hata {
    String eylem;
    switch (hangisi) {
      case "wifi": eylem = Settings.ACTION_WIFI_SETTINGS; break;
      case "bluetooth": eylem = Settings.ACTION_BLUETOOTH_SETTINGS; break;
      case "ses": eylem = Settings.ACTION_SOUND_SETTINGS; break;
      case "ekran": eylem = Settings.ACTION_DISPLAY_SETTINGS; break;
      case "uygulamalar": eylem = Settings.ACTION_APPLICATION_SETTINGS; break;
      case "erisilebilirlik": eylem = Settings.ACTION_ACCESSIBILITY_SETTINGS; break;
      case "pil": eylem = Settings.ACTION_BATTERY_SAVER_SETTINGS; break;
      case "konum": eylem = Settings.ACTION_LOCATION_SOURCE_SETTINGS; break;
      case "ucak": eylem = Settings.ACTION_AIRPLANE_MODE_SETTINGS; break;
      case "jarvis_bilgisi": eylem = Settings.ACTION_APPLICATION_DETAILS_SETTINGS; break;
      default: eylem = Settings.ACTION_SETTINGS;
    }
    Intent i = new Intent(eylem);
    if ("jarvis_bilgisi".equals(hangisi)) i.setData(Uri.fromParts("package", act.getPackageName(), null));
    baslat(i);
    return "Ayar sayfası açıldı: " + hangisi;
  }

  private String fener(boolean ac) throws Hata {
    try {
      CameraManager cm = (CameraManager) act.getSystemService(Context.CAMERA_SERVICE);
      for (String id : cm.getCameraIdList()) {
        Boolean flas = cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
        if (flas != null && flas) {
          cm.setTorchMode(id, ac);
          return ac ? "Fener açıldı." : "Fener kapatıldı.";
        }
      }
    } catch (Exception e) {
      throw new Hata("Fener kullanılamadı: " + e.getMessage());
    }
    throw new Hata("Bu telefonda fener bulunamadı.");
  }

  private String ses(String tur, int seviye) throws Hata {
    AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
    int akis = "zil".equals(tur) ? AudioManager.STREAM_RING : "alarm".equals(tur) ? AudioManager.STREAM_ALARM : AudioManager.STREAM_MUSIC;
    int max = am.getStreamMaxVolume(akis);
    if (seviye < 0) return tur + " sesi şu an %" + Math.round(100f * am.getStreamVolume(akis) / max);
    int v = Math.round(max * Math.min(100, seviye) / 100f);
    try {
      am.setStreamVolume(akis, v, AudioManager.FLAG_SHOW_UI);
    } catch (SecurityException e) {
      throw new Hata("Bu ses ayarlanamadı (Rahatsız Etmeyin açık olabilir).");
    }
    return tur + " sesi %" + Math.round(100f * am.getStreamVolume(akis) / max) + " yapıldı.";
  }

  private String muzik(String komut) throws Hata {
    int kod;
    switch (komut) {
      case "oynat": kod = KeyEvent.KEYCODE_MEDIA_PLAY; break;
      case "duraklat": kod = KeyEvent.KEYCODE_MEDIA_PAUSE; break;
      case "sonraki": kod = KeyEvent.KEYCODE_MEDIA_NEXT; break;
      case "onceki": kod = KeyEvent.KEYCODE_MEDIA_PREVIOUS; break;
      case "durdur": kod = KeyEvent.KEYCODE_MEDIA_STOP; break;
      case "oynat_duraklat": kod = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; break;
      default: throw new Hata("komut: oynat, duraklat, oynat_duraklat, sonraki, onceki ya da durdur olmalı.");
    }
    AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
    am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, kod));
    am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, kod));
    return "Müzik komutu gönderildi: " + komut;
  }

  private String rehberAra(final String ad) throws Hata {
    if (ad.trim().isEmpty()) throw new Hata("ad gerekli.");
    if (act.checkSelfPermission(android.Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
      act.runOnUiThread(new Runnable() {
        @Override public void run() { act.requestPermissions(new String[] { android.Manifest.permission.READ_CONTACTS }, 4201); }
      });
      throw new Hata("Rehber izni istendi. Telefondaki pencerede İzin ver'e dokunun, sonra isteği tekrarlayın.");
    }
    StringBuilder sb = new StringBuilder();
    Cursor c = act.getContentResolver().query(
        ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
        new String[] { ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER },
        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ?",
        new String[] { "%" + ad.trim() + "%" },
        null);
    int n = 0;
    if (c != null) {
      try {
        while (c.moveToNext() && n < 8) {
          sb.append(c.getString(0)).append(": ").append(c.getString(1)).append('\n');
          n++;
        }
      } finally {
        c.close();
      }
    }
    return n == 0 ? "Rehberde \"" + ad + "\" bulunamadı." : sb.toString();
  }
}
`.replaceAll('__PAKET__', paket);
}
