import { expect, test } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from './yardimci';

/**
 * Telefonda ilk görünüm işe ayrılmalı. Cevap bölümü ve örnek veri şeridi kısa kalmalı.
 * 320 × 640 ekranda ana düğme ilk görünümde, kaydırmadan görünür.
 */
test('320 × 640 ekranda bağlantılarım ana düğmesi ilk görünümdedir', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'ortak'));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/baglantilar');
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
  const dugme = page.locator('main .ant-btn-primary').first();
  await expect(dugme).toBeVisible();
  const kutu = await dugme.boundingBox();
  expect(kutu, 'ana düğme ölçülebilmeli').not.toBeNull();
  // Düğme alt sekmelerin de üstünde kalmalı. Sekmelerin altında kalan düğmeye basılamaz.
  const altSekmeler = await page
    .locator('nav')
    .filter({ hasText: 'Daha fazla' })
    .last()
    .boundingBox();
  expect((kutu?.y ?? 0) + (kutu?.height ?? 0)).toBeLessThanOrEqual(altSekmeler?.y ?? 0);
});

test('320 × 640 ekranda örnek veri şeridi kısa ve okunurdur', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
  const serit = page.getByRole('complementary', { name: 'Bilgi' });
  await expect(serit).toBeVisible();
  await expect(serit).toContainText('Bu ekranda örnek veri var. Sayılar gerçek değildir.');
  const kutu = await serit.boundingBox();
  // Dar ekranda şerit tek satırlık yer tutar: cümle iki satır, rol seçimi yanında kare düğmedir.
  expect(kutu?.height ?? 999, 'şerit yüksekliği').toBeLessThanOrEqual(64);
  const boyut = await serit.locator('p').evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
  expect(boyut).toBeGreaterThanOrEqual(14);
});

test('320 genişlikte asistan çekmecesi taşmadan açılır', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
  // Asistan girişi kabuğun yapışık üst satırındadır. Kaydırmadan görünür.
  const dugme = page.locator('header [data-yuva="niyet-yuzeyi"] button').first();
  await expect(dugme).toBeInViewport();
  await dugme.click();
  const cekmece = page.getByRole('dialog');
  await expect(cekmece).toBeVisible();
  const kutu = await cekmece.boundingBox();
  // Yarım piksel alt piksel yuvarlamasıdır.
  expect(kutu?.width ?? 999, 'çekmece genişliği').toBeLessThanOrEqual(320.5);
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
});

test('boş kalan yuva masaüstünde yer kaplamaz', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/asistan');
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
  const yuva = page.locator('[data-yuva="niyet-yuzeyi"]');
  for (const oge of await yuva.all()) {
    await expect(oge).toBeEmpty();
    // Boş kutu da düzende aralık bırakır. Bu yüzden kutu hiç çizilmemeli.
    expect(await oge.evaluate((o) => getComputedStyle(o).display)).toBe('none');
  }
});
