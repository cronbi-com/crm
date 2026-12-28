/**
 * Kabul cümlesi: Ekran e-postanın gerçek sonucunu yazar. Kabul ve ret kararı onay ister.
 * Teklif aşamasında teklif üst karttadır. Yeni teklifte müşteri ve toplam kaydetmeden önce görünür.
 */
import { expect, test, type Page } from '@playwright/test';
import { ac, anaDugmeSayisi, axeDenetle, sonaIn, yerlesimiDenetle } from './yonetimYardimci';

test.describe('CRM 320 piksel: gönderimin sonucu', () => {
  test('ulaşmayan e-postanın nedeni ve sonraki adımı yazar, yeniden gönderilir', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await ac(page, '/crm/adaylar/yeni', { rol: 'ortak' });
    await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Deneme Müşterisi');
    await page.getByRole('combobox', { name: /^Kurum/ }).fill('Deneme Ltd');
    await page.getByRole('textbox', { name: /E-posta/ }).fill('ulasmayan@ornek.test');
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await page.locator('.ant-select-item-option:visible').first().click();
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-\d+$/);
    await page.getByRole('button', { name: 'E-posta hazırlayın' }).click();
    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    await expect(page.getByText('Gönderim sırasında', { exact: true })).toBeVisible();
    await expect(page.getByText('E-posta müşteriye ulaşmadı.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/E-postayı gönderdik/)).toHaveCount(0);
    const yeniden = page.getByRole('button', { name: 'Yeniden gönderin' });
    await expect(yeniden).toBeInViewport();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await sonaIn(page);
    await axeDenetle(page, 'iframe');
    await yeniden.click();
    await expect(page.getByText('Gönderim sırasında', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Adaya dönün' }).click();
    const gecmis = page.getByRole('region', { name: 'Geçmiş' });
    await expect(gecmis.getByText(/E-posta göndermek istediniz/)).toBeVisible({ timeout: 15_000 });
    await expect(gecmis.getByRole('button', { name: 'Yeniden gönderin' })).toHaveCount(1);
  });

  test('özet gönder düğmesinin yanında açılır ve kapanınca odak düğmeye döner', async ({
    page,
  }) => {
    await ac(page, '/crm/teklifler/TKL-0001/eposta', { rol: 'ortak' });
    await page.setViewportSize({ width: 320, height: 640 });
    const ozet = page.getByRole('button', { name: 'Özeti görün' });
    const gonder = page.getByRole('button', { name: 'E-postayı gönderin' });
    await expect(ozet).toBeInViewport({ ratio: 1 });
    await expect(gonder).toBeInViewport({ ratio: 1 });
    await ozet.click();
    const pencere = page.getByRole('dialog', { name: 'Göndermeden önce bakın' });
    for (const parca of [
      'kisi01@ornek.test',
      'Segika',
      'Fiyat teklifiniz',
      'Teklif-TKL-0001.pdf',
    ]) {
      await expect(pencere).toContainText(parca);
    }
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await page.keyboard.press('Escape');
    await expect(pencere).toHaveCount(0);
    await expect(ozet).toBeFocused();
  });

  test('imza değişikliğinin kapsamı yazar ve yalnız bu e-postaya çekilir', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await expect(
      page.getByText('İmzanızı değiştirirseniz yeni imza sonraki e-postalarda da görünür.'),
    ).toBeVisible();
    await page
      .getByRole('checkbox', { name: 'İmza değişikliğini yalnız bu e-postada kullanın' })
      .check();
    await expect(
      page.getByText('İmzada yaptığınız değişiklik yalnız bu e-postada görünür.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
  });
});

test.describe('CRM 320 piksel: teklif kararı ve teklif aşaması', () => {
  test('karar onaylanır, yönetim gerekçeyle düzeltir', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'sahip' });
    await page.getByRole('button', { name: 'Teklifi reddedildi yapın' }).click();
    const onay = page.getByRole('dialog', { name: 'Müşteri bu teklifi reddetti mi?' });
    await expect(onay).toContainText('Teklifin KDV dahil toplamı 115.200 ₺.');
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await onay.getByRole('button', { name: 'Teklifi reddedildi yapın' }).click();
    await expect(onay).toHaveCount(0);
    await page.getByRole('button', { name: 'Kararı düzeltin' }).click();
    const duzeltme = page.getByRole('dialog', { name: 'Kararı düzeltin' });
    await duzeltme.getByRole('radio', { name: 'Kabul edildi' }).check();
    await duzeltme.getByRole('textbox').fill('Müşteri telefonda kabul etti.');
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await duzeltme.getByRole('button', { name: 'Kararı düzeltin' }).click();
    await expect(duzeltme).toHaveCount(0);
    await expect(page.getByText('Gerekçe: Müşteri telefonda kabul etti.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Bu fırsatı kazandınız mı?' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await sonaIn(page);
    await axeDenetle(page);
  });

  test('teklif aşamasında teklif ve yeni teklif düğmesi üst karttadır', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'ortak' });
    const kart = page.locator('[data-bolum="firsatin-teklifi"]');
    await expect(kart.getByRole('link', { name: 'TKL-0001 numaralı teklif' })).toBeVisible();
    await expect(kart.getByText('Teklifin genel toplamı 115.200 ₺.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await page.getByRole('button', { name: 'Teklif hazırlayın' }).click();
    await expect(page).toHaveURL(/\/crm\/firsatlar\/FRS-0001\/teklif$/);
  });

  test('yeni teklifte müşteri, fırsat ve toplam kaydetmeden önce görünür', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0001/teklif', { rol: 'ortak' });
    await expect(page.locator('header').getByText(/Müşteri .+\. Fırsat .+\./)).toBeVisible();
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await page.locator('.ant-select-item-option').first().click();
    for (const [width, height] of [
      [320, 640],
      [320, 480],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      const toplam = page.locator('[data-parca="teklif-toplami"]');
      await expect(toplam).toHaveText(/KDV dahil .*₺/);
      await expect(toplam).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: 'Teklifi kaydedin' })).toBeInViewport();
      await yerlesimiDenetle(page);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const y = async (secici: ReturnType<Page['locator']>) => (await secici.boundingBox())?.y ?? 0;
    const dugme = page.getByRole('button', { name: 'Teklifi kaydedin' });
    expect(await y(page.locator('[data-parca="teklif-toplami"]'))).toBeLessThan(await y(dugme));
    // Yan menü kendi içinde kayar. Alt kenarda yarısı örtülen bağlantıyı axe küçük hedef sayar.
    await page
      .getByRole('link', { name: 'Kurumlar', exact: true })
      .evaluate((baglanti) => baglanti.scrollIntoView({ block: 'center' }));
    await axeDenetle(page);
  });
});

test.describe('CRM 320 piksel: randevu bağlantısı e-postada', () => {
  test('bağlantı tek düğmeyle eklenir, aynı düğmeyle çıkar', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    const ekle = page.getByRole('button', { name: 'Randevu bağlantısını ekleyin' });
    await ekle.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Randevu bağlantısı bu e-postada var.')).toBeVisible();
    // Düğme aynı yerde kalır. Klavye kullanan kişi yerini kaybetmez.
    const cikar = page.getByRole('button', { name: 'Randevu bağlantısını çıkarın' });
    await expect(cikar).toBeFocused();
    const eposta = page.frameLocator('iframe').first();
    await expect(eposta.getByText('Görüşme için size uygun saati seçin')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await axeDenetle(page, 'iframe');
    await cikar.click();
    await expect(ekle).toBeVisible();
    await expect(eposta.getByText('Görüşme için size uygun saati seçin')).toHaveCount(0);
  });
});
