/**
 * Kabul cümlesi: Sohbet, panele gömülü modülde de açılır.
 *
 * Panel sayfası `/ortaklik/sohbet` adresindedir. Modülün dosyaları başka klasördedir.
 * Sohbet dosyaları modülün klasöründen gelmeli ve sohbet sitesine giriş isteği gitmelidir.
 */
import { expect, test } from '@playwright/test';
import { evSahibiniBaslat, type EvSahibi } from '../ev-sahibi/sunucu';

const SOHBET_SITESI = 'https://chat.ornek.test';
let evSahibi: EvSahibi;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  evSahibi = await evSahibiniBaslat();
});
test.afterAll(async () => {
  await evSahibi?.kapat();
});

test('sohbet dosyaları modülün klasöründen gelir ve sohbet sitesine bağlanır', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const dosyalar: { adres: string; durum: number }[] = [];
  page.on('response', (y) => {
    if (y.url().includes('sohbet-modul'))
      dosyalar.push({ adres: new URL(y.url()).pathname, durum: y.status() });
  });
  await page.route(/sohbet(\/|%2F)kod/, (rota) =>
    rota.fulfill({ json: { kod: 'k'.repeat(43), adres: SOHBET_SITESI } }),
  );
  const giris = page.waitForRequest((i) => i.url().startsWith(SOHBET_SITESI));
  await page.route(`${SOHBET_SITESI}/**`, (rota) => rota.abort());

  await page.goto(`${evSahibi.adres}/ortaklik/sohbet`);
  const istek = await giris;

  // Kod adreste taşınmaz, yalnız isteğin gövdesindedir.
  expect(istek.url()).not.toContain('kkkk');
  expect(dosyalar.map((d) => d.adres)).toContainEqual(
    expect.stringMatching(/^\/modul\/sohbet-modul-[0-9a-f]{12}\/kayit\.js$/),
  );
  expect(dosyalar.every((d) => d.durum === 200)).toBe(true);
  // Sohbet sitesi yanıt vermezse sayfa hata göstermez, yalın bir cümle yazar.
  await expect(page.getByText('Sohbet şu anda kullanılamıyor.')).toBeVisible();
  const tasma = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(tasma).toBe(0);
});

test('site yöneticisi kendi hesabıyla girmesi gerektiğini okur', async ({ page }, bilgi) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route(/sohbet(\/|%2F)kod/, (rota) =>
    rota.fulfill({ status: 403, json: { kod: 'site-yoneticisi', mesaj: '' } }),
  );
  await page.goto(`${evSahibi.adres}/ortaklik/sohbet`);
  await expect(
    page.getByText('Bu hesapla sohbete girilmez. Kendi hesabınızla girin.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yeniden deneyin' })).toHaveCount(0);
  const tasma = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(tasma).toBe(0);
  await page.screenshot({ path: bilgi.outputPath('site-yoneticisi-320.png') });
});
