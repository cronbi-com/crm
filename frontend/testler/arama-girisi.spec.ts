import { expect, test, type Page } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: Kullanıcı üst çubuktaki aramaya tek dokunuşla geçer, müşterinin adını yazar ve
 * kaydı açar. 320 pikselde üst satır taşmaz, dokunma alanı 44 pikselden küçük olmaz.
 */
async function ac(page: Page, genislik: number, yukseklik: number) {
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'ortak'));
  await page.setViewportSize({ width: genislik, height: yukseklik });
  await page.goto('/crm/adaylar');
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
}

for (const [genislik, yukseklik] of [
  [320, 640],
  [390, 844],
  [844, 390],
  [1024, 768],
  [1440, 900],
] as const) {
  test(`${String(genislik)} genişlikte üst çubuktan kayıt aranır`, async ({ page }) => {
    await ac(page, genislik, yukseklik);
    const giris = page.locator('header').getByRole('link', { name: 'Kayıt arayın' });
    await expect(giris).toBeInViewport();
    const kutu = await giris.boundingBox();
    expect(Math.min(kutu?.width ?? 0, kutu?.height ?? 0)).toBeGreaterThanOrEqual(44);
    await giris.click();
    const alan = page.getByRole('searchbox').first();
    await expect(alan).toBeFocused();
    await page.keyboard.type('akın');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: /Akın Mobilya/ }).first()).toBeVisible();
    expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
    await page.screenshot({ path: `test-results/arama-${String(genislik)}.png` });
  });
}

test('Ctrl+K asistanı açar ve müşteri adı kaydı bulur', async ({ page }) => {
  await ac(page, 1280, 800);
  await page.keyboard.press('Control+K');
  const cekmece = page.getByRole('dialog');
  await expect(cekmece).toBeVisible();
  await cekmece.getByRole('textbox').first().fill('akın');
  await cekmece
    .getByRole('link', { name: /Akın Mobilya/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/crm\/(firsatlar|kurumlar|kisiler|adaylar)\//);
});

for (const genislik of [320, 360, 375, 390]) {
  test(`${String(genislik)} genişlikte ekran adı kelime ortasından bölünmez`, async ({ page }) => {
    // Altı sayfa baştan açılır. WebKit'te bu 30 saniyeyi aşabilir.
    test.slow();
    await ac(page, genislik, 640);
    for (const yol of ['adaylar', 'firsatlar', 'kisiler', 'kurumlar', 'gorevler', 'mukerrerler']) {
      await page.goto(`/crm/${yol}`);
      const ad = page.locator('[data-kabuk-cubugu="ust"] > p').first();
      await expect(ad).toBeVisible({ timeout: BASLIK_BEKLEME });
      await expect(page.locator('h1')).toBeAttached({ timeout: BASLIK_BEKLEME });
      // Her kelime tek satırda durur. Bölünen kelimenin birden çok kutusu olur.
      const bolunenler = await ad.evaluate((p) => {
        const dugum = p.firstChild;
        const metin = dugum?.textContent ?? '';
        return [...metin.matchAll(/\S+/g)]
          .filter((kelime) => {
            const aralik = document.createRange();
            aralik.setStart(dugum as Node, kelime.index);
            aralik.setEnd(dugum as Node, kelime.index + kelime[0].length);
            return new Set([...aralik.getClientRects()].map((k) => Math.round(k.top))).size > 1;
          })
          .map((kelime) => kelime[0]);
      });
      expect(bolunenler, `${yol} ekranının adı`).toEqual([]);
    }
  });
}
