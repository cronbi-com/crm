/**
 * Kabul cümlesi: İşletme sahibi teklif koşullarını ve yardım kişilerini kendi sayfalarında bulur.
 * Ayar ekranında altyapının adı yazmaz. Denetim kaydı güne göre süzülür ve satır kaydını açar.
 * Asistanın kapsam düğmesinde ortağın kodu yerine adı yazar.
 */
import { expect, test } from '@playwright/test';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;
const TERIMLER = /Frappe|SMTP|POST|webhook|\bAPI\b|https?:|\/api\//;

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`ayar bölümleri kendi sayfalarında durur: ${genislik.ad}`, async ({ page }, bilgi) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/eposta', { rol: 'sahip', genislik });
    await expect(page.getByText('E-posta gönderimi hazır.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ayarları kaydedin' })).toBeVisible();
    expect(await page.locator('main').innerText()).not.toMatch(TERIMLER);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`eposta-${genislik.ad}.png`), fullPage: true });
    // Teknik bilgi klavyeyle de açılır.
    await page.getByRole('button', { name: 'Teknik bilgi' }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('list', { name: 'Bağlantı adresleri' }).locator('> li'),
    ).toHaveCount(5);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Eski adresle gelen kullanıcı taşınan ayarı buradan bulur.
    await page
      .getByRole('navigation', { name: 'Kendi sayfası olan ayarlar' })
      .getByRole('link', { name: 'Teklif koşulları' })
      .click();
    await expect(page.locator('h1')).toHaveText('Teklif koşulları');
    const kosul = page.getByRole('textbox', { name: 'Teklif koşulları' });
    await kosul.fill('Yeni koşul.');
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`kosul-${genislik.ad}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Değişiklikleri kaydedin' }).click();
    await expect(page.getByText('Değişiklikleri kaydettiniz.')).toBeVisible();
    await expect(kosul).toHaveValue('Yeni koşul.');
  });

  test(`yardım kişileri kendi sayfasında kaydedilir: ${genislik.ad}`, async ({ page }, bilgi) => {
    await ac(page, '/crm/ayarlar/yardim-kisileri', { rol: 'sahip', genislik });
    await expect(page.locator('h1')).toHaveText('Yardım ekranındaki kişiler');
    const ad = page.getByRole('textbox', { name: 'Yardım ekranında muhasebe kişisinin adı' });
    await ad.fill('Deniz Yurt');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`yardim-${genislik.ad}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Değişiklikleri kaydedin' }).click();
    await expect(page.getByText('Değişiklikleri kaydettiniz.')).toBeVisible();
    await expect(ad).toHaveValue('Deniz Yurt');
    await ac(page, '/crm/ayarlar/yardim-kisileri', { rol: 'ortak', genislik });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
  });

  test(`denetim kaydı güne göre süzülür ve kaydı açar: ${genislik.ad}`, async ({ page }, bilgi) => {
    test.setTimeout(90_000);
    const adres = '/crm/ayarlar/denetim-kaydi?ilk=2026-11-17&son=2026-11-17';
    await ac(page, adres, { rol: 'sahip', genislik });
    const satirlar = page.getByRole('list', { name: 'Denetim kaydı' }).locator('> li');
    await expect(satirlar.first()).toContainText('17 Kasım 2026 Salı');
    await expect(page.getByLabel('İlk gün')).toHaveValue('17 Kasım 2026 Salı');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`denetim-${genislik.ad}.png`), fullPage: true });

    // Takvimden seçilen gün adrese yazılır. Aralık ters kalmaz.
    await page.getByLabel('Son gün').click();
    const takvim = page.locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)');
    // Pazartesi ilk sütundur. Dar ekranda da bütünüyle görünür.
    const pazartesi = takvim.locator('td[title="2026-11-16"]');
    await expect(pazartesi).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: bilgi.outputPath(`takvim-${genislik.ad}.png`) });
    await pazartesi.click();
    await expect(page).toHaveURL(/ilk=2026-11-16&son=2026-11-16$/);
    await expect(satirlar.first()).toContainText('16 Kasım 2026 Pazartesi');
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(page).toHaveURL(/denetim-kaydi$/);

    const kayit = satirlar.first().getByRole('link', { name: '“Gül Aydın” kaydını açın' });
    await kayit.click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0005$/);
    await expect(page.locator('main').getByText('Gül Aydın').first()).toBeVisible();
  });
}

test('asistanın kapsam düğmesinde ortağın adı yazar', async ({ page }) => {
  await ac(page, '/asistan', { rol: 'ortak', genislik: ILK_GENISLIK });
  await page
    .locator('main')
    .getByRole('button', { name: /^Kapsam/ })
    .click();
  await expect(page.getByText(/^Ortak: Seda Özdemir$/).first()).toBeVisible();
  await expect(page.getByText(/istoc-cozum-05/)).toHaveCount(0);
});
