import { expect, test } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: Kullanıcı telefonda ve bilgisayarda birden çok aday seçer, onları devreder ve sonucu okur.
 * Listenin hâlini adıyla saklar. Dar ekranda sayfa taşmaz.
 */

/*
 * Testin on beşten çok adımı ve dört görüntüsü var. Yavaş WebKit makinesinde bütünü 30 saniyeyi aşıyor.
 * Yalnız testin toplam süresi uzundur. Her denetimin kendi süresi değişmez.
 */
test.describe.configure({ timeout: 90_000 });

for (const [genislik, yukseklik] of [
  [320, 640],
  [390, 844],
  [1440, 900],
] as const) {
  test(`${String(genislik)} genişlikte adaylar seçilir ve devredilir`, async ({ page }) => {
    const ad = (parca: string) => `test-results/toplu-${parca}-${String(genislik)}.png`;
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'sahip'));
    await page.setViewportSize({ width: genislik, height: yukseklik });
    await page.goto('/crm/adaylar');
    await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
    if (genislik < 1024) {
      await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
      await page.getByRole('button', { name: 'Kayıt seçin' }).click();
      await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    }
    const kutular = page.getByRole('checkbox', { name: /^Seçin: / });
    await kutular.nth(0).check();
    await kutular.nth(1).check();
    const etiket = await kutular.nth(0).locator('xpath=ancestor::label').boundingBox();
    expect(etiket?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(etiket?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(page.getByText('2 aday seçtiniz.')).toBeVisible();
    expect(await yatayTasma(page), 'seçimde yatay taşma olmamalı').toBeNull();
    await page.screenshot({ path: ad('secim') });
    // Uzun listede çubuk üst satırın altında kalır.
    await kutular.nth(4).scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 600);
    await expect(page.getByRole('button', { name: 'Devredin' })).toBeInViewport();
    await page.screenshot({ path: ad('kayan') });
    await page.getByRole('button', { name: 'Devredin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Adayları devredin' });
    await pencere.getByRole('combobox', { name: 'Yeni temsilci' }).click();
    await page.locator('.ant-select-item-option').nth(1).click();
    expect(await yatayTasma(page), 'pencerede yatay taşma olmamalı').toBeNull();
    await page.screenshot({ path: ad('pencere') });
    await pencere.getByRole('button', { name: '2 adayı devredin' }).click();
    const sonuc = page.getByRole('region', { name: 'Toplu işlemin sonucu' });
    await expect(sonuc).toContainText('Yeni temsilci:');
    // Liste aşağıda kaymıştı. Sonuç kendiliğinden ekrana gelir ve odağı alır.
    await expect(sonuc).toBeFocused();
    await expect(sonuc.getByText('Yeni temsilci:')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: ad('sonuc') });
    expect(await yatayTasma(page), 'sonuçta yatay taşma olmamalı').toBeNull();
  });

  test(`${String(genislik)} genişlikte görünüm adıyla saklanır`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'sahip'));
    await page.setViewportSize({ width: genislik, height: yukseklik });
    await page.goto('/crm/adaylar?adim=arama');
    await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
    await page.getByRole('button', { name: 'Görünümü kaydedin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Görünümü kaydedin' });
    await pencere.getByLabel('Görünümün adı').fill('Aranacak bayiler');
    await page.screenshot({ path: `test-results/gorunum-pencere-${String(genislik)}.png` });
    await pencere.getByRole('button', { name: 'Kaydedin' }).click();
    const serit = page.getByRole('group', { name: 'Kayıtlı görünümler' });
    const dugme = serit.getByRole('button', { name: 'Aranacak bayiler' });
    await expect(dugme).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/kayitli=/);
    expect((await dugme.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(pencere).toBeHidden();
    await page.screenshot({ path: `test-results/gorunum-serit-${String(genislik)}.png` });
    expect(await yatayTasma(page), 'şeritte yatay taşma olmamalı').toBeNull();
    await serit.getByRole('button', { name: 'Tümü' }).click();
    await expect(page).not.toHaveURL(/adim=/);
  });
}
