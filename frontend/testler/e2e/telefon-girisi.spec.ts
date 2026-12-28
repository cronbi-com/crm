/**
 * Kabul cümlesi: Ortak yeni adayın telefonunu yazarken ülkeyi bayraklı listeden seçer.
 *
 * Sınananlar:
 * - Alan Türkiye ve +90 ile başlar. Bayrak yazı tipi yüklenir.
 * - Pencere 320 piksele sığar. Ülke adla, kısaltmayla, para birimiyle ve şehirle bulunur.
 * - Eksik numara formda hata verir.
 */
import { expect, test } from '@playwright/test';
import { katmaniBekle } from './hareketOlcer';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const masaustu = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;

for (const genislik of [ILK_GENISLIK, masaustu]) {
  test(`${genislik.width} pikselde ülke seçilir ve numara yazılır`, async ({ page }, bilgi) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'ortak', genislik });
    const numara = page.getByRole('textbox', { name: 'Telefon' });
    const ulke = page.getByRole('button', { name: /^Ülkeyi değiştirin/ });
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
    const pencere = page.getByRole('dialog', { name: 'Ülkeyi seçin' });
    const secenekler = pencere.getByRole('option');
    const arama = pencere.getByRole('combobox', { name: 'Ülke arayın' });
    await expect(secenekler.first()).toContainText('Türkiye');
    // Pencere yerine oturunca ölçülür. antd hareketi bir iki kare sonra başlatır:
    // yalnız o anda süren harekete bakan bekleyiş erken döner ve pencere ekranın altında ölçülür.
    await katmaniBekle(page, '.ant-drawer-content-wrapper, .ant-modal');
    const kutu = await pencere.boundingBox();
    expect(kutu?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((kutu?.x ?? 0) + (kutu?.width ?? 9999)).toBeLessThanOrEqual(genislik.width);
    expect((kutu?.y ?? 0) + (kutu?.height ?? 9999)).toBeLessThanOrEqual(genislik.height);
    expect((await secenekler.first().boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: bilgi.outputPath('acik.png') });
    await axeDenetle(page);

    for (const [soz, ad, kod] of [
      ['try', 'Türkiye', '+90'],
      ['gibigegege', 'Türkiye', '+90'],
      ['usd', 'Amerika Birleşik Devletleri', '+1'],
      ['münih', 'Almanya', '+49'],
    ] as const) {
      await arama.fill(soz);
      await expect(secenekler.first()).toContainText(ad);
      await expect(secenekler.first()).toContainText(kod);
      await page.screenshot({ path: bilgi.outputPath(`ara-${soz}.png`) });
    }
    await secenekler.first().click();
    await expect(pencere).toBeHidden();
    await expect(ulke).toBeFocused();
    await expect(page.getByText('+49', { exact: true }).first()).toBeVisible();
    await expect(numara).toHaveValue('555 123 45 67');

    await numara.fill('+90 555');
    await numara.blur();
    await expect(page.getByText('+90', { exact: true })).toBeVisible();
    await expect(page.getByText(/Numarayı 10 hane olarak yazın/)).toBeVisible();
    await page.screenshot({ path: bilgi.outputPath('hata.png'), animations: 'disabled' });
  });
}
