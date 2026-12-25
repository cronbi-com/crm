/**
 * Kabul cümlesi: Ortak yeni adayın telefonunu yazarken ülkeyi bayraklı listeden seçer.
 *
 * Sınananlar:
 * - Alan Türkiye ve +90 ile başlar. Bayrak yazı tipi yüklenir.
 * - Liste 320 piksele sığar, adla ve kodla aranır.
 * - Eksik numara formda hata verir.
 */
import { expect, test } from '@playwright/test';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const masaustu = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;

for (const genislik of [ILK_GENISLIK, masaustu]) {
  test(`${genislik.width} pikselde ülke seçilir ve numara yazılır`, async ({ page }, bilgi) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'ortak', genislik });
    const numara = page.getByRole('textbox', { name: 'Telefon' });
    const ulke = page.getByRole('combobox', { name: 'Ülke kodu' });
    await numara.scrollIntoViewIfNeeded();
    await expect(page.getByText('+90', { exact: true })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.fonts.check("16px 'SP Bayrak'", '🇹🇷')))
      .toBe(true);
    await numara.fill('0555 123 45 67');
    await numara.blur();
    await expect(numara).toHaveValue('555 123 45 67');
    // Ülke ve numara tek çerçevededir. Kutu komşu alanla aynı yüksekliktedir.
    const boy = (sinif: string) =>
      page
        .locator(sinif)
        .first()
        .evaluate((o) => o.getBoundingClientRect().height);
    expect(await boy('.ant-input-affix-wrapper:has(input[type="tel"])')).toBe(
      await boy('input[type="email"]'),
    );
    await yerlesimiDenetle(page);
    await page.screenshot({ path: bilgi.outputPath('kapali.png') });

    await ulke.click();
    const secenekler = page.locator('.ant-select-item-option:visible');
    await expect(secenekler.first()).toContainText('Türkiye');
    const acilir = page.locator('.ant-select-dropdown:visible');
    // Açılış hareketi bitince ölçülür.
    await acilir.evaluate((o) => Promise.all(o.getAnimations().map((a) => a.finished)));
    await expect(acilir).toHaveCSS('opacity', '1');
    const liste = await acilir.boundingBox();
    expect(liste).not.toBeNull();
    expect(liste?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((liste?.x ?? 0) + (liste?.width ?? 9999)).toBeLessThanOrEqual(genislik.width);
    await page.screenshot({ path: bilgi.outputPath('acik.png') });
    await axeDenetle(page);

    await ulke.fill('alman');
    await expect(secenekler).toHaveCount(1);
    await secenekler.first().click();
    await expect(page.getByText('+49', { exact: true }).first()).toBeVisible();
    await expect(numara).toHaveValue('555 123 45 67');

    await numara.fill('+90 555');
    await numara.blur();
    await expect(page.getByText('+90', { exact: true })).toBeVisible();
    await expect(page.getByText(/Numarayı 10 hane olarak yazın/)).toBeVisible();
    await page.screenshot({ path: bilgi.outputPath('hata.png'), animations: 'disabled' });
  });
}
