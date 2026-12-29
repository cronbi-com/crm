/**
 * Kabul cümlesi: Silme bildirimi panelin üst çubuğunun altında durur. Çubuğun yüksekliği nerede olursa
 * olsun ölçülür, sabit yazılmaz.
 *
 * Sınananlar:
 * - Modül iki farklı yükseklikte yapışık çubuğu olan sayfanın içindedir. Bildirim çubuğa değmez.
 * - Çubuk büyüyünce bildirim yeni yerine iner.
 */
import { expect, test, type Page } from '@playwright/test';
import { evSahibiniBaslat, type EvSahibi } from '../ev-sahibi/sunucu';

let evSahibi: EvSahibi;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  evSahibi = await evSahibiniBaslat();
});

test.afterAll(async () => {
  await evSahibi?.kapat();
});

/** Ev sahibinin çubuğunu ekranın üstüne yapıştırır. İstoç ve Thoptan panellerinde de böyledir. */
const cubukKur = (page: Page, yukseklik: number) =>
  page.evaluate((boy) => {
    const cubuk = document.getElementById('yan');
    if (!cubuk) throw new Error('Ev sahibinin çubuğu yok');
    cubuk.style.cssText = `position:sticky;top:0;z-index:5;box-sizing:border-box;block-size:${boy}px`;
    dispatchEvent(new Event('resize'));
  }, yukseklik);

const aralik = (page: Page) =>
  page.evaluate(() => {
    const alt = document.getElementById('yan')?.getBoundingClientRect().bottom ?? 0;
    const ust = document
      .querySelector('[data-parca="silinen-bildirimi"]')
      ?.getBoundingClientRect().top;
    return Math.round((ust ?? 0) - alt);
  });

for (const genislik of [320, 1440]) {
  test(`${genislik} piksel: bildirim panelin çubuğunun altında durur`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: genislik, height: 640 });
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'operasyon'));
    await page.goto(`${evSahibi.adres}/crm/adaylar/ADY-0002`);
    await cubukKur(page, 96);
    await page.getByRole('button', { name: 'Adayı silin', exact: true }).click({ timeout: 30_000 });
    const pencere = page.getByRole('dialog', { name: 'Adayı silin' });
    await pencere.getByRole('button', { name: 'Silin', exact: true }).click();
    await expect(page.locator('[data-parca="silinen-bildirimi"]')).toBeVisible();
    await expect(pencere).toBeHidden();
    // Liste yüklenene kadar sayfa kısadır. Bu yüzden kaydırma, sayfa uzayana kadar yinelenir.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            window.scrollTo(0, 500);
            return window.scrollY;
          }),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(200);
    for (const yukseklik of [96, 152]) {
      await cubukKur(page, yukseklik);
      await expect.poll(() => aralik(page)).toBeGreaterThanOrEqual(0);
      await expect.poll(() => aralik(page)).toBeLessThanOrEqual(12);
    }
  });
}
