/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  /*
   * Yayın adresinin kök yolu. GitHub Pages için `SP_TABAN=/sales-partner-web/` verilir.
   * Yerelde boştur, uygulama `/` altında çalışır.
   */
  base: process.env.SP_TABAN ?? '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: Number(process.env.PORT ?? 5600),
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/kurulum.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    css: false,
    restoreMocks: true,
    // Tembel sayfa beklemesi 15 saniyedir. Test süresi bu beklemeden uzun olmalı.
    testTimeout: 30_000,
  },
});
