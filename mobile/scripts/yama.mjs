// `cap add` / `cap sync` sonrası yerel projelere Jarvis'in ihtiyaç duyduğu izinleri ekler (idempotent: tekrar çalıştırmak zararsız).
// iOS: Info.plist (mikrofon, kamera) · Android: AndroidManifest.xml (internet, mikrofon, kamera, metin okuma sorgusu)
// MainActivity.java (telefonun metin okuma motoru sayfaya `JarvisTTS` olarak açılır) ve build.gradle (sabit debug imzası).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gradleImzaYamala, mainActivityYamala, manifestYamala, plistYamala } from './lib.mjs';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hedefler = [
  { ad: 'iOS', dosya: path.join(kok, 'ios', 'App', 'App', 'Info.plist'), yamala: plistYamala },
  { ad: 'Android', dosya: path.join(kok, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), yamala: manifestYamala },
];

let bulunan = 0;
for (const h of hedefler) {
  if (!fs.existsSync(h.dosya)) continue;
  bulunan++;
  const { xml, eklenen } = h.yamala(fs.readFileSync(h.dosya, 'utf8'));
  if (eklenen.length) {
    fs.writeFileSync(h.dosya, xml);
    console.log(`${h.ad}: ${eklenen.length} izin/ayar eklendi (${eklenen.join(', ')})`);
  } else {
    console.log(`${h.ad}: izinler zaten tamam`);
  }
}
// Android: MainActivity.java (paket klasörü appId'ye göre değişir; cap add'in oluşturduğunu bul)
const javaKok = path.join(kok, 'android', 'app', 'src', 'main', 'java');
const bul = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? bul(path.join(d, e.name)) : e.name === 'MainActivity.java' ? [path.join(d, e.name)] : []) : [];
for (const dosya of bul(javaKok)) {
  const { kaynak, degisti } = mainActivityYamala(fs.readFileSync(dosya, 'utf8'));
  if (degisti) {
    fs.writeFileSync(dosya, kaynak);
    console.log(`Android: ${path.relative(kok, dosya)} metin okuma köprüsüyle yazıldı`);
  } else {
    console.log('Android: MainActivity zaten yamalı');
  }
}
// Android: build.gradle (debug imzası repodaki sabit anahtardan; yoksa her derleme rastgele imzayla çıkar ve güncelleme reddedilir)
const gradleDosyasi = path.join(kok, 'android', 'app', 'build.gradle');
if (fs.existsSync(gradleDosyasi)) {
  const { gradle, degisti } = gradleImzaYamala(fs.readFileSync(gradleDosyasi, 'utf8'));
  if (degisti) fs.writeFileSync(gradleDosyasi, gradle);
  console.log(degisti ? 'Android: build.gradle sabit imzaya bağlandı' : 'Android: build.gradle zaten sabit imzalı');
}
if (!bulunan) {
  console.error('Yerel proje yok. Önce: npm run mobil:ios  ya da  npm run mobil:android');
  process.exit(1);
}
