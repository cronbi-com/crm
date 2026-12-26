import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { girisKaynagi, statikParcalar } from './src/modul/derleme/girisKaynagi.ts';
import { sohbetDosyalari } from './src/modul/derleme/sohbetDosyalari.ts';
import { stilKapsamiEklentisi } from './src/modul/derleme/stilKapsami.ts';

/**
 * Satış takibi (CRM) modülünün derlemesi.
 *
 * Çıktı başka bir uygulamanın (ev sahibi) içine konan durağan dosyalardır:
 * - `crm-modulu.js`: adı değişmeyen giriş. Ev sahibi bunu içe aktarır.
 * - `crm-modulu-<özet>.js`: modülün gövdesi. React ve antd bunun içindedir.
 * - `<ad>-<özet>.js`: sayfaların tembel parçaları.
 * - `crm-modulu-<özet>.css`: bütün stiller. Giriş dosyası bu adresi modüle verir.
 * - `sohbet-modul-<özet>/`: sohbetin durağan dosyaları. Sohbet ekranı bunları çalışma anında yükler.
 * - `anlik-servis.js`: anlık bildirimin servis çalışanı. Adı değişmez, tarayıcı yeni sürümü kendisi denetler.
 * - `surum.json`: sürüm bilgisi. Ev sahibi önbelleği bununla aşar.
 *
 * İki derleme vardır:
 * - `npm run build:modul` → `dist-modul/`. Yayın içindir, örnek veri kodu çıktıda yoktur.
 * - `npm run build:modul:onizleme` → `dist-modul-onizleme/`. Örnek veri `crmMock-<özet>.js` parçasındadır.
 */
const ornekVeri = process.env.SP_MODUL_ORNEK_VERI === '1';
const GIRIS_ADI = 'crm-modulu';
const sohbet = sohbetDosyalari(fileURLToPath(new URL('./public/sohbet-modul', import.meta.url)));

/** Adı değişmeyen giriş dosyasını ve sürüm bilgisini yazar. */
function modulGirisi(): Plugin {
  return {
    name: 'sp-crm-modulu-giris',
    // Stil dosyası çıktıya Vite'ın kendi eklentisiyle girer. Bu eklenti ondan sonra çalışır.
    enforce: 'post',
    generateBundle(_secenek, paket) {
      const dosyalar = Object.values(paket);
      const govde = dosyalar.find((d) => d.type === 'chunk' && d.isEntry);
      const stil = dosyalar.find(
        (d) =>
          d.type === 'asset' &&
          d.fileName.startsWith(`${GIRIS_ADI}-`) &&
          d.fileName.endsWith('.css'),
      );
      if (!govde || !stil) {
        this.error('Modülün gövde ya da stil dosyası çıktıda yok.');
      }
      /*
       * Giriş dosyasının adı değişmez. Gövdenin ve stilin adında içerik özeti vardır.
       * Tembel parçalar gövdeyi kendi özetli adıyla içe aktarır. Böylece gövde bir kez yüklenir.
       */
      const giris = girisKaynagi(
        govde.fileName,
        stil.fileName,
        statikParcalar(paket, govde.fileName),
      );
      this.emitFile({ type: 'asset', fileName: `${GIRIS_ADI}.js`, source: giris });
      this.emitFile({
        type: 'asset',
        fileName: 'anlik-servis.js',
        source: readFileSync(new URL('./public/anlik-servis.js', import.meta.url)),
      });
      for (const dosya of sohbet.dosyalar) this.emitFile({ type: 'asset', ...dosya });
      // Sürüm giriş dosyasının özetidir. Gövde ya da stil değişince sürüm de değişir.
      const surum = createHash('sha256').update(giris).digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'surum.json',
        source: `${JSON.stringify(
          {
            ad: GIRIS_ADI,
            giris: `${GIRIS_ADI}.js`,
            govde: govde.fileName,
            stil: stil.fileName,
            surum,
            ornekVeri,
          },
          null,
          2,
        )}\n`,
      });
    },
  };
}

export default defineConfig({
  // Göreli taban: dosyalar hangi klasörden sunulursa oradan yüklenir.
  base: './',
  // `public/` klasörü kopyalanmaz. Sohbet dosyalarını yukarıdaki eklenti ekler. Servis çalışanı (mockServiceWorker.js) modülde kullanılmaz.
  publicDir: false,
  plugins: [react(), modulGirisi()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    /*
     * Örnek veri anahtarı derleme anında yazılır. Yayın derlemesinde koşul yanlış olur.
     * Paketleyici örnek veri dalını ve içe aktardığı dosyaları çıktıdan atar.
     */
    'import.meta.env.VITE_ORNEK_VERI': JSON.stringify(ornekVeri ? 'acik' : 'kapali'),
    'import.meta.env.VITE_SOHBET_KLASORU': JSON.stringify(sohbet.klasorAdi),
  },
  css: {
    postcss: {
      plugins: [stilKapsamiEklentisi()],
    },
  },
  build: {
    outDir: ornekVeri ? 'dist-modul-onizleme' : 'dist-modul',
    emptyOutDir: true,
    // Bütün stiller tek dosyada toplanır. Giriş dosyası bu dosyanın adresini modüle verir.
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { [GIRIS_ADI]: fileURLToPath(new URL('./src/modul/index.ts', import.meta.url)) },
      preserveEntrySignatures: 'strict',
      output: {
        format: 'es',
        entryFileNames: '[name]-[hash].js',
        chunkFileNames: '[name]-[hash].js',
        assetFileNames: (dosya) =>
          dosya.names.some((ad) => ad.endsWith('.css'))
            ? `${GIRIS_ADI}-[hash][extname]`
            : '[name]-[hash][extname]',
      },
    },
  },
});
