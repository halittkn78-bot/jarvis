// `cap add` / `cap sync` sonrası yerel projelere Jarvis'in ihtiyaç duyduğu izinleri ekler (idempotent: tekrar çalıştırmak zararsız).
// iOS: Info.plist (mikrofon, kamera) · Android: AndroidManifest.xml (internet, mikrofon, kamera)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { manifestYamala, plistYamala } from './lib.mjs';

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
if (!bulunan) {
  console.error('Yerel proje yok. Önce: npm run mobil:ios  ya da  npm run mobil:android');
  process.exit(1);
}
