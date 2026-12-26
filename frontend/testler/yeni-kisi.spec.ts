import { expect, test } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: Kullanıcı kişi listesinden yeni kişi formuna tek dokunuşla geçer ve kişiyi ekler.
 * Tablodaki telefona dokununca arama açılır. Dar ekranda sayfa taşmaz.
 */
for (const [genislik, yukseklik] of [
  [320, 640],
  [390, 844],
  [1440, 900],
] as const) {
  test(`${String(genislik)} genişlikte kişi eklenir, telefon tıklanır`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'ortak'));
    await page.setViewportSize({ width: genislik, height: yukseklik });
    await page.goto('/crm/kisiler?gorunum=tablo');
    await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
    const telefon = page.locator('main a[href^="tel:"]').first();
    await expect(telefon).toBeVisible();
    expect((await telefon.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(await yatayTasma(page), 'listede yatay taşma olmamalı').toBeNull();
    await page.screenshot({ path: `test-results/kisiler-${String(genislik)}.png` });
    await page.getByRole('button', { name: 'Yeni kişi ekleyin' }).click();
    await expect(page).toHaveURL(/\/crm\/kisiler\/yeni$/);
    await page.getByLabel(/Ad ve soyad/).fill('Deneme Kişisi');
    expect(await yatayTasma(page), 'formda yatay taşma olmamalı').toBeNull();
    await page.screenshot({ path: `test-results/yeni-kisi-${String(genislik)}.png` });
    await page.getByRole('button', { name: 'Kişiyi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/kisiler\/KSI-/);
  });
}
