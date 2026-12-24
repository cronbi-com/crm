import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * En küçük ev sahibi sayfa. Modülün derlemesini panelin yaptığı gibi içine alır.
 *
 * Sayfa panelin tema davranışını taklit eder:
 * - Karanlık temada `html` öğesine `dark` sınıfı konur. Seçim `th-theme` anahtarında saklanır.
 * - Karanlık temada gövde `rgb(18, 17, 16)`, yan menü `rgb(25, 24, 22)` olur.
 * - Panelin bugünkü kuralı modülü açık renk düzeninde tutar. Bu kural da buradadır.
 *   Modül bu kurala rağmen kendi renk düzenini doğru yazmalıdır.
 */
const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const EV_SAHIBI_KARANLIK_GOVDE = 'rgb(18, 17, 16)';
export const EV_SAHIBI_KARANLIK_MENU = 'rgb(25, 24, 22)';

const SAYFA = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Ev sahibi sayfa</title>
    <script>
      if (localStorage.getItem('th-theme') === 'dark') document.documentElement.classList.add('dark');
    </script>
    <style>
      html { color-scheme: light; }
      html.dark { color-scheme: dark; }
      html.dark :is([data-crm-modul-kok], .sp-crm-modulu-katman) { color-scheme: light; }
      body { margin: 0; background: #f6f6f9; color: #111111; font-family: system-ui, sans-serif; }
      html.dark body { background: ${EV_SAHIBI_KARANLIK_GOVDE}; color: #eeeeee; }
      #yan { padding: 8px 16px; background: #ffffff; }
      html.dark #yan { background: ${EV_SAHIBI_KARANLIK_MENU}; }
      #tema { min-height: 44px; }
    </style>
  </head>
  <body>
    <aside id="yan"><button id="tema" type="button">Temayı değiştirin</button></aside>
    <div id="kok" data-crm-modul-kok></div>
    <script type="module">
      import { crmModulunuBagla } from '/modul/crm-modulu.js';
      document.getElementById('tema').addEventListener('click', () => {
        const karanlik = document.documentElement.classList.toggle('dark');
        localStorage.setItem('th-theme', karanlik ? 'dark' : 'light');
      });
      window.modul = crmModulunuBagla(document.getElementById('kok'), {
        tabanYol: '/crm',
        ortaklikYolu: '/ortaklik',
        ornekVeri: true,
      });
    </script>
  </body>
</html>
`;

const TURLER: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
};

export interface EvSahibi {
  adres: string;
  /** Derlemenin stil dosyasının içeriği. Kapsam denetimi bunu okur. */
  stil: string;
  kapat(): Promise<void>;
}

/**
 * Modülün önizleme derlemesini geçici bir klasöre alır ve ev sahibi sayfayı sunar.
 * Her test işçisi kendi klasörünü kullanır. Böylece iki derleme birbirini ezmez.
 */
export async function evSahibiniBaslat(): Promise<EvSahibi> {
  const klasor = mkdtempSync(path.join(tmpdir(), 'sp-crm-modulu-'));
  execFileSync(
    'npx',
    [
      'vite',
      'build',
      '--config',
      'vite.modul.config.ts',
      '--outDir',
      klasor,
      '--logLevel',
      'error',
    ],
    { cwd: KOK, env: { ...process.env, SP_MODUL_ORNEK_VERI: '1' }, stdio: 'pipe' },
  );
  const stilDosyasi = readdirSync(klasor).find((ad) => ad.endsWith('.css'));
  if (!stilDosyasi) throw new Error('Modül derlemesinde stil dosyası yok.');
  const stil = readFileSync(path.join(klasor, stilDosyasi), 'utf8');

  const sunucu: Server = createServer((istek, yanit) => {
    const yol = decodeURIComponent((istek.url ?? '/').split('?')[0] ?? '/');
    if (yol.startsWith('/modul/')) {
      const dosya = path.join(klasor, path.normalize(yol.slice('/modul/'.length)));
      if (!dosya.startsWith(klasor)) {
        yanit.writeHead(403).end();
        return;
      }
      try {
        const icerik = readFileSync(dosya);
        yanit
          .writeHead(200, {
            'content-type': TURLER[path.extname(dosya)] ?? 'application/octet-stream',
          })
          .end(icerik);
      } catch {
        yanit.writeHead(404).end();
      }
      return;
    }
    // Ev sahibinin yönlendiricisi gibi: her adres aynı sayfayı verir.
    yanit.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(SAYFA);
  });
  await new Promise<void>((hazir) => sunucu.listen(0, '127.0.0.1', hazir));
  const { port } = sunucu.address() as AddressInfo;
  return {
    adres: `http://127.0.0.1:${port}`,
    stil,
    async kapat() {
      await new Promise<void>((bitti) => sunucu.close(() => bitti()));
      rmSync(klasor, { recursive: true, force: true });
    },
  };
}
