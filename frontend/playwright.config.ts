import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright yapılandırması.
 * Yalnız Chromium ve WebKit çalışır. Firefox kullanıcı kararıyla çalıştırılmaz.
 * Port `E2E_PORT` ortam değişkeninden gelir. Varsayılan 5601'dir.
 */
const port = Number(process.env.E2E_PORT ?? 5601);
const adres = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './testler',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: adres,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `npx vite --port ${port} --strictPort --host 127.0.0.1`,
    url: adres,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
