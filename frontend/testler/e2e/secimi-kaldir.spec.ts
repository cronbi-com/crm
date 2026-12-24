import { expect, test } from '@playwright/test';
import { ac } from './yonetimYardimci';

/**
 * Kabul cümlesi: Sahip masaüstünde bir kaydı açar ve "Seçimi kaldırın" düğmesine basar.
 * Düğme kaybolunca klavyenin yeri kaybolmaz. Odak kaydın adına gider.
 * Kayıt listede görünmüyorsa odak arama kutusuna gider.
 */
test.describe.configure({ timeout: 90_000 });

const MASAUSTU = { width: 1440, height: 700 };
const EKRANLAR = [
  { yol: '/yonetim/ortaklar', ad: 'ortaklar', bulunmayan: 'ara=bulunmayanbirkayit' },
  { yol: '/musteriler', ad: 'müşteriler', bulunmayan: 'ara=bulunmayanbirkayit' },
] as const;

for (const { yol, ad, bulunmayan } of EKRANLAR) {
  test.describe(`${ad}: seçimi kaldırma`, () => {
    test('odak listede aynı kaydın adına döner', async ({ page }) => {
      await ac(page, yol, { rol: 'sahip', genislik: MASAUSTU });
      const kayit = page.locator(`main a[href^="${yol}/"]`).first();
      await expect(kayit).toBeVisible({ timeout: 30_000 });
      const kayitAdresi = (await kayit.getAttribute('href'))?.split('?')[0] ?? '';
      await kayit.click();
      const dugme = page.getByRole('button', { name: 'Seçimi kaldırın' });
      await expect(dugme).toBeVisible();

      await dugme.click();
      await expect(dugme).toHaveCount(0);
      await expect(page.locator(`main a[href^="${kayitAdresi}"]`).first()).toBeFocused();
    });

    test('kayıt listede yoksa odak arama kutusuna gider', async ({ page }) => {
      await ac(page, yol, { rol: 'sahip', genislik: MASAUSTU });
      const kayit = page.locator(`main a[href^="${yol}/"]`).first();
      await expect(kayit).toBeVisible({ timeout: 30_000 });
      const kayitAdresi = (await kayit.getAttribute('href'))?.split('?')[0] ?? '';
      await page.goto(`${kayitAdresi}?${bulunmayan}`);
      const dugme = page.getByRole('button', { name: 'Seçimi kaldırın' });
      await expect(dugme).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('main a[aria-current]')).toHaveCount(0);
      await dugme.click();
      await expect(dugme).toHaveCount(0);
      await expect(page.locator('main').getByRole('searchbox').first()).toBeFocused();
    });
  });
}
