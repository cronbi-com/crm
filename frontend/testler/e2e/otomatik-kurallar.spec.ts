/**
 * Kabul cümlesi: İşletme sahibi otomatik kuralları telefonda okur, açar, kapatır ve gün sayısını seçer.
 * Her kural tam bir cümledir. Sayfada tek ana düğme vardır. Kapsam dışı rol kuralları göremez.
 */
import { expect, test } from '@playwright/test';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const YOL = '/crm/ayarlar/otomatik-kurallar';
const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`kurallar okunur, değişir ve kaydedilir: ${genislik.ad}`, async ({ page }, bilgi) => {
    test.setTimeout(90_000);
    await ac(page, YOL, { rol: 'sahip', genislik });
    await expect(page.locator('h1')).toHaveText('Otomatik kurallar');
    await expect(page.getByText('Kurallar henüz hiç çalışmadı.')).toBeVisible();
    const kurallar = page.getByRole('list', { name: 'Otomatik kurallar' }).getByRole('group');
    await expect(kurallar).toHaveCount(7);
    const kaydet = page.getByRole('button', { name: 'Kuralları kaydedin' });
    await expect(kaydet).toBeDisabled();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);

    const gecikme = kurallar.filter({ hasText: 'gecikirse' });
    const anahtar = gecikme.getByRole('switch', { name: 'Bu kural çalışsın' });
    const secim = gecikme.getByRole('combobox', { name: 'Kaç gün beklensin?' });
    await expect(anahtar).toBeChecked();
    // Yazıya dokunmak da kuralı kapatır. Yazının dokunma alanı tam boydadır.
    const yazi = gecikme.getByText('Bu kural çalışsın');
    expect((await yazi.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await yazi.click();
    await expect(anahtar).not.toBeChecked();
    await expect(secim).toBeDisabled();
    await anahtar.focus();
    await page.keyboard.press('Space');
    await expect(anahtar).toBeChecked();
    await expect(kaydet).toBeDisabled();

    // Klavyeyle bir gün artar. Cümle hemen değişir.
    await secim.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('listbox', { name: 'Kaç gün beklensin?' })).toBeAttached();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(
      kurallar.filter({ hasText: 'Görev 4 gün gecikirse CRM yöneticiye haber verir.' }),
    ).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({
      path: bilgi.outputPath(`kurallar-${genislik.ad}.png`),
      fullPage: true,
    });

    await kaydet.click();
    await expect(page.getByText('Otomatik kuralları kaydettiniz.')).toBeVisible();
    await expect(kaydet).toBeDisabled();
  });
}

test('kuralları işletme sahibi ve operasyon açar, ortak göremez', async ({ page }) => {
  await ac(page, YOL, { rol: 'operasyon', genislik: MASAUSTU });
  // Kurallar “Ayarlar” sayfasından açılır. Menüde ayrı bağlantısı yoktur.
  await expect(page.locator('h1')).toHaveText('Otomatik kurallar');
  await expect(page.getByRole('switch')).toHaveCount(7);
  await ac(page, YOL, { rol: 'ortak', genislik: ILK_GENISLIK });
  await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
});
