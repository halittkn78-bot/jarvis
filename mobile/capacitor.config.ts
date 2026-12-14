import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Jarvis mobil kabuğu. Uygulama açılınca yerel adres ekranını (www/index.html) gösterir; kullanıcının yazdığı
 * Jarvis sunucusuna oradan gider. Arayüz uygulamaya gömülmez, sunucudan yüklenir: telefon her zaman sunucuyla
 * aynı sürümü gösterir, arayüz ile sunucu arasında sürüm farkı oluşmaz.
 */
const ARKAPLAN = '#04070c';

const config: CapacitorConfig = {
  appId: 'io.github.halittkn78bot.jarvis',
  appName: 'Jarvis',
  webDir: 'www',
  backgroundColor: ARKAPLAN,
  server: {
    // Sunucu adresi çalışma anında belli olur (tünel adresi her başlatmada değişir). Açık olmayan adresleri Capacitor
    // uygulamanın içinde açmaz, telefonun tarayıcısına yollar. "*" tek başına her sunucuyu kapsamazsa diye
    // noktalı kalıplar da var (ilk denemede doğrulanacak, bkz. README "Bilinen sınırlar").
    allowNavigation: ['*', '*.*', '*.*.*', '*.*.*.*', '*.*.*.*.*'],
    // Sunucuya ulaşılamazsa boş ekran yerine yerel sayfa: neden ve "yeniden dene"
    errorPath: 'hata.html',
  },
  ios: { contentInset: 'never', backgroundColor: ARKAPLAN },
  android: { backgroundColor: ARKAPLAN },
};

export default config;
