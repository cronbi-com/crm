/**
 * Kabul cümlesi: Satışçı 320 pikselde görevi yerinde bitirir, geri alır ve erteler.
 * Müşteriyi satırdan arar. Yeni görevi ve takip görevini sayfadan çıkmadan ekler.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { acilirdanSec, hareketBitsin } from '../hareketYardimci';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  yerlesimiDenetle,
} from './yonetimYardimci';

test.describe.configure({ timeout: 120_000 });
const BEKLEME = { timeout: 30_000 };
const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;
const GOREV = 'Fiyat listesini gönderin.';

/** Kullanıcı günü takvimden seçer. Test, açılan ayın son gününe dokunur. */
async function gunSec(page: Page, pencere: Locator) {
  const alan = pencere.getByRole('textbox', { name: /Görevin günü/ });
  await alan.click();
  const takvim = page.locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)');
  // Dar telefonda da ilk gün sütunu ve ay değiştirme düğmesi ekranın içindedir.
  await expect(takvim.locator('.ant-picker-cell').first()).toBeInViewport({ ratio: 1 });
  await expect(takvim.locator('.ant-picker-header-prev-btn')).toBeInViewport({ ratio: 1 });
  await acilirdanSec(takvim.locator('.ant-picker-cell-in-view').last());
  await expect(alan).not.toHaveValue('');
}

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`Bugün satırında görev işlemleri: ${genislik.ad}`, async ({ page }, bilgi) => {
    await ac(page, '/', { rol: 'ortak', genislik });
    const liste = page.getByRole('list', { name: 'Önce bunlar' });
    const kutu = liste.getByRole('checkbox', { name: `Görevi bitirin: ${GOREV}` });
    await expect(kutu).toBeVisible(BEKLEME);
    await expect(
      liste.getByRole('link', { name: 'Arayın: Mehmet Öztürk' }).first(),
    ).toHaveAttribute('href', /^tel:/);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    expect(await anaDugmeSayisi(page)).toBe(1);
    await page.screenshot({ path: bilgi.outputPath(`bugun-${genislik.ad}.png`), fullPage: true });

    const ilkYer = (await kutu.boundingBox())?.y;
    await kutu.press('Space');
    await expect(liste.getByRole('button', { name: `Geri alın: ${GOREV}` })).toBeEnabled();
    await expect(kutu).toBeChecked();
    await expect(kutu).toBeFocused();
    expect((await kutu.boundingBox())?.y).toBeCloseTo(ilkYer ?? 0, -1);
    await expect(liste.getByText('Görevi tamamladınız.')).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: bilgi.outputPath(`bitti-${genislik.ad}.png`), fullPage: true });

    await liste.getByRole('button', { name: 'Sıradaki takip görevini ekleyin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Sıradaki takip görevi' });
    await pencere.getByRole('textbox', { name: /^Görev(?!in)/ }).fill('Müşteriyi yeniden arayın.');
    await gunSec(page, pencere);
    await page.screenshot({ path: bilgi.outputPath(`takip-${genislik.ad}.png`) });
    await pencere.getByRole('button', { name: 'Görevi ekleyin' }).click();
    await expect(liste.getByText('Takip görevini eklediniz.')).toBeVisible();

    await liste.getByRole('button', { name: `Geri alın: ${GOREV}` }).click();
    await expect(kutu).not.toBeChecked();
    await expect(kutu).toBeFocused();
    await liste.getByRole('button', { name: `Yarına erteleyin: ${GOREV}` }).click();
    await expect(liste.getByText('Görevin yeni günü 19 Kasım 2026 Perşembe.')).toBeVisible();
  });

  test(`Görevlerim sayfasında görev ekleme ve düzenleme: ${genislik.ad}`, async ({
    page,
  }, bilgi) => {
    await ac(page, '/crm/gorevler', { rol: 'ortak', genislik });
    const gecikenler = page.getByRole('list', { name: 'Gecikenler' });
    await expect(gecikenler).toBeVisible(BEKLEME);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({
      path: bilgi.outputPath(`gorevler-${genislik.ad}.png`),
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Yeni görev ekleyin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Yeni görev' });
    await pencere.getByRole('combobox', { name: 'Görev hangi kayda bağlı?' }).fill('Mehmet');
    await acilirdanSec(page.getByText('Mehmet Öztürk (Aday)'));
    await pencere.getByRole('textbox', { name: /^Görev(?!in)/ }).fill('Numune gönderin.');
    await gunSec(page, pencere);
    await page.screenshot({ path: bilgi.outputPath(`yeni-${genislik.ad}.png`) });
    await pencere.getByRole('button', { name: 'Görevi ekleyin' }).click();
    await expect(page.getByText('“Mehmet Öztürk” kaydına görev eklediniz.')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Sonraki günler' }).getByText('Numune gönderin.'),
    ).toBeVisible();

    // Telefonda düzenleme ve silme tek düğmededir. Geniş ekranda ikisi de satırdadır.
    const islemler = gecikenler.getByRole('button', { name: `İşlemler: ${GOREV}` });
    if (await islemler.isVisible()) {
      await islemler.click();
      await page.getByRole('button', { name: 'Düzenleyin', exact: true }).click();
    } else {
      await gecikenler.getByRole('button', { name: `Düzenleyin: ${GOREV}` }).click();
    }
    const duzenle = page.getByRole('dialog', { name: 'Görevi düzenleyin' });
    await duzenle.getByRole('textbox', { name: /^Görev(?!in)/ }).fill('Yeni fiyatı gönderin.');
    // Çekmece kayarken basılan düğme elin altından gider ve tıklama kaybolur.
    await hareketBitsin(page);
    await duzenle.getByRole('button', { name: 'Görevi kaydedin' }).click();
    await expect(gecikenler.getByText('Yeni fiyatı gönderin.')).toBeVisible();
  });
}
