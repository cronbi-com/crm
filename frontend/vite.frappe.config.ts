import { mkdirSync, renameSync } from 'node:fs';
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

function frappeSayfasi(): Plugin {
  return {
    name: 'sp-frappe-sayfasi',
    writeBundle() {
      mkdirSync(sayfaKlasoru, { recursive: true });
      renameSync(`${cikti}/index.html`, `${sayfaKlasoru}/panel.html`);
    },
  };
}

export default defineConfig({
  base: '/assets/sales_partner_core/panel/',
  // `public/` yalnız örnek verinin servis çalışanını taşır. Bu derlemede kullanılmaz.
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
  },
  build: {
    outDir: cikti,
    emptyOutDir: true,
  },
});
