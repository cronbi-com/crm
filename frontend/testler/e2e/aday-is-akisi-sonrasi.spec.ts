import { expect, test, type Page } from '@playwright/test';
import { acilirdanSec } from '../hareketYardimci';
import { adimaGit, isAlani, kaynagiAc } from './akisYardimci';
import { ac } from './yonetimYardimci';

/**
 * Kabul cümlesi: Kişi sonucu seçer, kaydetmeden son adımda görev, kişi ya da randevu ekler.
 * Kendi eklediği iş seçtiği sonucu eskitmez. Sonucu kaydedince "kayıt değişti" hatası görmez.
 */
const aday = (page: Page) =>
  ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: { width: 1280, height: 900 } });
const sonucuSec = async (page: Page, ad: string) => {
  await adimaGit(page, 'sonuc');
  await isAlani(page).getByRole('button', { name: ad, exact: true }).click();
};
/** Sonuç isteğinin cevap kodları. */
function cevaplar(page: Page): number[] {
  const kodlar: number[] = [];
  page.on('response', (cevap) => {
    if (cevap.url().includes('/gorusme-sonucu')) kodlar.push(cevap.status());
  });
  return kodlar;
}

test('kaydedilmemiş sonuç varken görev ve kişi eklenir, sonuç yine kaydedilir', async ({
  page,
}) => {
  await aday(page);
  const kodlar = cevaplar(page);
  await sonucuSec(page, 'Açmadı');
  await adimaGit(page, 'sonrasi');

  const islemler = await kaynagiAc(page, 'islemler');
  await islemler.getByRole('button', { name: 'Görev ekleyin', exact: true }).click();
  const gorev = page.getByRole('dialog', { name: 'Yeni görev' });
  await gorev
    .getByRole('textbox', { name: /^Görev\b/ })
    .first()
    .fill('Kataloğu gönderin.');
  await gorev.getByRole('textbox', { name: /Görevin günü/ }).click();
  await acilirdanSec(
    page
      .locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-cell-in-view')
      .last(),
  );
  await gorev.getByRole('button', { name: 'Görevi ekleyin' }).click();
  await expect(gorev).toHaveCount(0);

  // "Kişi ekleyin" tek basışta formu açar.
  await isAlani(page).locator('[data-is="kisi"]').click();
  const kisi = page.getByRole('dialog');
  await expect(kisi).toBeVisible();
  await kisi.getByRole('textbox', { name: /^Ad/ }).first().fill('Deniz Örnek');
  await kisi.getByRole('button', { name: 'Kişiyi kaydedin' }).click();
  await expect(kisi).toHaveCount(0);
  await expect(
    page.locator('[data-kaynak="kisiler"]').getByText('Deniz Örnek').last(),
  ).toBeVisible();

  await isAlani(page).getByRole('button', { name: 'Sonucu kaydedin', exact: true }).click();
  await expect(page.locator('[data-adim="sonuc"]')).toHaveAccessibleName(/Açmadı, kaydedildi/);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(kodlar.every((kod) => kod < 400)).toBe(true);
});

test('randevudan önce sonuç kaydedilir, randevudan sonra yeni sonuç da kaydedilir', async ({
  page,
}) => {
  await aday(page);
  await sonucuSec(page, 'Görüşüldü');
  await adimaGit(page, 'sonrasi');
  await isAlani(page).locator('[data-is="randevu"]').click();
  await page.getByRole('button', { name: 'Kaydedin ve randevu verin' }).click();
  const pencere = page.getByRole('dialog', { name: 'Randevu verin' });
  await pencere.getByText('Kurulum', { exact: true }).click();
  await pencere.getByText(/^Yarın/).click();
  await pencere.getByRole('button', { name: '10.00', exact: true }).click();
  await pencere.getByRole('button', { name: 'Randevuyu kaydedin' }).click();
  await expect(pencere).toHaveCount(0);
  await expect(page.locator('[data-adim="sonuc"]')).toHaveAccessibleName(/Görüşüldü, kaydedildi/);

  await adimaGit(page, 'sonuc');
  await isAlani(page).locator('[data-grup="arama"]').click();
  await isAlani(page)
    .getByRole('button', { name: /^Açmadı/ })
    .click();
  await isAlani(page).getByRole('button', { name: 'Not ekleyin' }).click();
  await page.getByRole('button', { name: 'Kaydedin ve devam edin' }).click();
  await expect(page.locator('[data-adim="sonuc"]')).toHaveAccessibleName(/Açmadı, kaydedildi/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('son adımda kaydedince odak başlıktadır ve sonuç duyurulur', async ({ page }) => {
  await aday(page);
  await sonucuSec(page, 'Açmadı');
  await adimaGit(page, 'sonrasi');
  await isAlani(page).getByRole('button', { name: 'Sonucu kaydedin', exact: true }).click();
  await expect(
    isAlani(page).getByRole('status').filter({ hasText: 'durumunu “Arama: Açmadı” yaptınız' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sonraki işi seçin' })).toBeFocused();
});

test('kayıt sürerken adım değiştiren kişi yerinde kalır', async ({ page }) => {
  await aday(page);
  await sonucuSec(page, 'Açmadı');
  // Örnek sunucu sayfanın içindedir. Yavaş ağ, isteğin kendisinde taklit edilir.
  await page.evaluate(() => {
    const asil = window.fetch;
    window.fetch = async (girdi, ayar) => {
      const adres = girdi instanceof Request ? girdi.url : String(girdi);
      if (adres.includes('/gorusme-sonucu')) await new Promise((bitti) => setTimeout(bitti, 1500));
      return asil(girdi, ayar);
    };
  });
  await page.getByRole('button', { name: 'Kaydedin ve sıradaki adaya geçin' }).click();
  await adimaGit(page, 'arama');
  await expect(page.locator('[data-adim="sonuc"]')).toHaveAccessibleName(/Açmadı, kaydedildi/);
  await expect(page.getByRole('heading', { name: 'Ayşe Korkmaz', level: 2 }).first()).toBeVisible();
  await expect(page).toHaveURL(/ADY-0001$/);
});

for (const [is, yol] of [
  [/^Fırsata dönüştürün/, 'Kaydetmeden dönüştürün'],
  [/^Fırsata dönüştürün/, 'Kaydedin ve dönüştürün'],
  [/^Randevu verin/, 'Kaydedin ve randevu verin'],
] as const) {
  test(`“${yol}” ile açılan pencere kapanınca odak adımda kalır`, async ({ page }) => {
    await page.goto('/crm/adaylar/ADY-0001?akis=sonuc');
    await page.getByRole('button', { name: 'Görüşüldü' }).click();
    await page.locator('[data-adim="sonrasi"]').click();
    await page.getByRole('button', { name: is }).click();
    await page.getByRole('button', { name: yol }).click();
    const pencere = page.getByRole('dialog');
    await expect(
      pencere.filter({ hasText: /Adayı fırsata dönüştürün|Ne yapacaksınız/ }),
    ).toBeVisible();
    await expect(pencere).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(pencere).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.closest('[data-parca="adim"]') !== null),
      )
      .toBe(true);
  });
}
