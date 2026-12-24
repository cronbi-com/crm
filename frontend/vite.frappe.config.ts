import { cpSync, mkdirSync, renameSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Uygulamanın Frappe içinde açılan derlemesi: `https://<site>/panel`.
 *
 * - Dosyalar `sales_partner_core/public/panel` klasörüne yazılır. Frappe bunları `/assets` altında sunar.
 * - `index.html`, `sales_partner_core/www/panel.html` olur. Frappe sayfayı `/panel` adresinde sunar.
 * - Örnek veri kapalıdır. İstekler doğrudan Frappe yöntemine gider, nginx kuralı gerekmez.
 */
const cikti = fileURLToPath(new URL('../sales_partner_core/public/panel', import.meta.url));
const sayfaKlasoru = fileURLToPath(new URL('../sales_partner_core/www', import.meta.url));

const sohbetModulu = fileURLToPath(new URL('./public/sohbet-modul', import.meta.url));

function frappeSayfasi(): Plugin {
  return {
    name: 'sp-frappe-sayfasi',
    writeBundle() {
      mkdirSync(sayfaKlasoru, { recursive: true });
      renameSync(`${cikti}/index.html`, `${sayfaKlasoru}/panel.html`);
      // Sohbet modülü durağan dosyadır ve çalışma anında yüklenir. Derlemeye ayrıca kopyalanır.
      cpSync(sohbetModulu, `${cikti}/sohbet-modul`, { recursive: true });
    },
  };
}

export default defineConfig({
  base: '/assets/sales_partner_core/panel/',
  // `public/` örnek verinin servis çalışanını da taşır. Bu derlemeye yalnız sohbet modülü kopyalanır.
  publicDir: false,
  plugins: [react(), frappeSayfasi()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    'import.meta.env.VITE_ORNEK_VERI': JSON.stringify('kapali'),
    'import.meta.env.VITE_API_BICIMI': JSON.stringify('frappe'),
    'import.meta.env.VITE_ADRES_KOKU': JSON.stringify('/panel'),
    // Yerel deneme değerleri (`.env.local`) kurulu siteye geçmez. Sohbetin adresini sunucu verir.
    'import.meta.env.VITE_SOHBET_ADRESI': JSON.stringify(''),
    'import.meta.env.VITE_SOHBET_KOD_UCU': JSON.stringify(''),
  },
  build: {
    outDir: cikti,
    emptyOutDir: true,
  },
});
