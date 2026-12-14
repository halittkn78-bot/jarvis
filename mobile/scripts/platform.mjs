// Tek komutla yerel projeyi hazırlar ve açar: npm run mobil:ios  /  npm run mobil:android
// İlk seferde projeyi oluşturur ve ikon/açılış görsellerini üretir; sonraki seferlerde yalnızca senkronlar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const platform = process.argv[2];

if (platform !== 'ios' && platform !== 'android') {
  console.error('Kullanım: npm run mobil:ios  ya da  npm run mobil:android');
  process.exit(1);
}
if (platform === 'ios' && process.platform !== 'darwin') {
  console.error('iOS projesi yalnızca macOS + Xcode ile derlenir. Android için: npm run mobil:android');
  process.exit(1);
}
if (!fs.existsSync(path.join(kok, 'node_modules', '@capacitor', 'cli'))) {
  console.error('Önce bağımlılıkları kur: npm run mobil:kur');
  process.exit(1);
}

const npx = (...args) => execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--no-install', ...args], { cwd: kok, stdio: 'inherit', shell: process.platform === 'win32' });
const node = (...args) => execFileSync(process.execPath, args, { cwd: kok, stdio: 'inherit' });

const ilkKurulum = !fs.existsSync(path.join(kok, platform));
if (ilkKurulum) {
  npx('cap', 'add', platform);
  // İkonlar yalnızca bir kez üretilir (sonraki çalıştırmada elle yaptığın değişikliği ezmesin). Görsel iş: hata kurulumu durdurmaz.
  try {
    npx('capacitor-assets', 'generate', `--${platform}`);
  } catch {
    console.warn('Uyarı: ikon/açılış görselleri üretilemedi. Sonra elle dene: npx capacitor-assets generate --' + platform);
  }
}
npx('cap', 'sync', platform);
node('scripts/yama.mjs');
npx('cap', 'open', platform);
