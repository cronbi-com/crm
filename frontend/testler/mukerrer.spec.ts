import { expect, test } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: Kullanıcı iki kaydı yan yana görür, kalacak bilgiyi seçer ve silinecek kaydı son kez okur.
 * Dar ekranda sayfa ve pencere taşmaz. Seçim klavyeyle de yapılır.
 */
for (const [genislik, yukseklik] of [
  [320, 640],
  [390, 844],
  [844, 390],
  [1440, 900],
] as const) {
  test(`${String(genislik)} genişlikte iki kişi karşılaştırılır ve birleşir`, async ({ page }) => {
    const resim = (parca: string) => `test-results/mukerrer-${parca}-${String(genislik)}.png`;
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'ag-lideri'));
    await page.setViewportSize({ width: genislik, height: yukseklik });
    await page.goto('/crm/mukerrerler');
    await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
    const dugme = page.getByRole('button', { name: 'KSI-0006 ile karşılaştırın: KSI-0011' });
    await expect(dugme).toBeVisible();
    await page.screenshot({ path: resim('liste'), fullPage: true });
    expect(await yatayTasma(page), 'listede yatay taşma olmamalı').toBeNull();
    await dugme.click();

    const pencere = page.getByRole('dialog', { name: 'İki kaydı karşılaştırın' });
    const kalacak = pencere.getByRole('radiogroup', { name: 'Hangi kayıt kalsın?' });
    await expect(kalacak.getByRole('radio')).toHaveCount(2);
    const secenek = await kalacak.locator('label').first().boundingBox();
    expect(secenek?.height ?? 0).toBeGreaterThanOrEqual(44);
    // Pencere açılırken hareket eder. Resim, düğme yerine oturunca alınır.
    await pencere.getByRole('button', { name: 'Devam edin' }).click({ trial: true });
    await page.screenshot({ path: resim('secim') });
    expect(await yatayTasma(page), 'pencerede yatay taşma olmamalı').toBeNull();

    // Ok tuşu öteki kaydı seçer.
    await kalacak.getByRole('radio').first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(kalacak.getByRole('radio', { name: /KSI-0011/ })).toBeChecked();
    await pencere.getByRole('button', { name: 'Devam edin' }).click();

    const onay = page.getByRole('dialog', { name: 'Son kez kontrol edin' });
    await expect(onay.locator('[data-parca="silinecek"]')).toContainText('KSI-0006');
    await expect(onay.getByRole('heading', { name: 'Kaybolacak bilgiler' })).toBeVisible();
    await expect(onay.getByRole('button', { name: 'Kayıtları birleştirin' })).toBeInViewport();
    await page.screenshot({ path: resim('onay') });
    expect(await yatayTasma(page), 'onayda yatay taşma olmamalı').toBeNull();
    await onay.getByRole('button', { name: 'Kayıtları birleştirin' }).click();
    await expect(page.getByText('Kayıtları birleştirdiniz.')).toBeVisible();
    await expect(dugme).toHaveCount(0);
  });
}
