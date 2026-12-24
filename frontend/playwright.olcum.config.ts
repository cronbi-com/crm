import { defineConfig, devices } from '@playwright/test';

/**
 * Hareket ölçümü yapılandırması. Ölçüm bir kabul testi değildir, yalnız sayı ve kare toplar.
 * Bu yüzden `npm run test:e2e` ölçümü çalıştırmaz.
 * Komut: `E2E_PORT=5650 HAREKET_OLCUM_CIKTI=<klasör> npx playwright test -c playwright.olcum.config.ts`
 * Sunucu önceden açık olmalıdır. Yalnız Chromium ve WebKit çalışır.
 */
const port = Number(process.env.E2E_PORT ?? 5601);

export default defineConfig({
  testDir: './testler/olcum',
  testMatch: '**/*.olcum.ts',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
