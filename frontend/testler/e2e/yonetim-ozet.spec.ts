/*
 * Kabul cümlesi:
 * Eski "Özet" adresi (/yonetim) artık Dashboard sayfasına yönlenir.
 * Yönlenme geçmişte yeni kayıt açmaz. Geri düğmesi önceki ekrana döner.
 * Menüde ayrı bir "Özet" bağlantısı yoktur.
 */
import { expect, test } from '@playwright/test';
import { BASLIK_BEKLEME } from '../yardimci';
import {
  ILK_GENISLIK,
  ORTAK_ROLLERI,
  YONETIM_ROLLERI,
  rolSec,
  yenidenCizilmeyiBekle,
} from './yonetimYardimci';

test.describe('eski özet adresi', () => {
  for (const rol of [...YONETIM_ROLLERI, ...ORTAK_ROLLERI]) {
    test(`${rol} rolü /yonetim adresinden Dashboard sayfasına gelir`, async ({ page }) => {
      await page.setViewportSize({ width: ILK_GENISLIK.width, height: ILK_GENISLIK.height });
      await rolSec(page, rol);
      await page.goto('/hakedis');
      await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
      await page.goto('/yonetim');
      await yenidenCizilmeyiBekle(page);
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Genel özet' })).toBeVisible({
        timeout: BASLIK_BEKLEME,
      });
      await page.goBack();
      await expect(page).toHaveURL(/\/hakedis$/);
    });
  }

  test('masaüstü menüsünde "Özet" bağlantısı yoktur', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await rolSec(page, 'sahip');
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
    await expect(page.getByRole('link', { name: 'Özet', exact: true })).toHaveCount(0);
  });
});
