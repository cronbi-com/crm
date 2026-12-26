/**
 * Kabul cümlesi: Ortak teklifi telefonda kopyalar, müşteri açık sayfada iki adımda onaylar.
 * Kabul edilen teklif fırsatı kazanıldı yapmayı tek düğmeyle sorar.
 */
import { expect, test } from '@playwright/test';
import { ac, anaDugmeSayisi, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

test.describe('CRM 320 piksel: teklifi değiştirme ve onay', () => {
  test('teklif kopyalanır ve yeni taslak kaynağını gösterir', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Kopyalayın ve değiştirin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0001\/kopyala$/);
    await expect(page.locator('h1')).toHaveText('Teklifi kopyala');
    const miktar = page.getByRole('spinbutton', { name: 'Miktar' });
    await expect(miktar).toHaveValue('2');
    await miktar.fill('3');
    await expect(page.locator('dd', { hasText: '172.800 ₺' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Yeni teklifi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003$/);
    await expect(page.getByRole('link', { name: 'Kaynak teklifi açın: TKL-0001' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Teklifi düzenleyin' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('müşteri iki adımda onaylar, ortak fırsatı tek düğmeyle kazanır', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Bağlantıyı kopyalayın' }).click();
    await page.getByRole('link', { name: 'Müşterinin göreceği sayfayı açın' }).click();
    await expect(page).toHaveURL(/\/teklif\/[A-Za-z0-9_-]+$/);
    await expect(page.getByText('Teklifin KDV dahil toplamı 115.200 ₺.')).toBeVisible();
    await page.getByRole('button', { name: 'Teklifi onaylayın' }).click();
    await expect(page.getByText('Bu teklifi onaylıyor musunuz?')).toBeFocused();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await page.getByRole('button', { name: 'Evet, teklifi onaylıyorum' }).click();
    await expect(
      page.getByText('Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Teklifi onaylayın' })).toHaveCount(0);

    await page.goBack();
    const soru = page.getByRole('region', { name: 'Bu fırsatı kazandınız mı?' });
    await expect(soru).toBeVisible();
    await expect(
      page.getByText('Müşteri sayfayı ilk kez 18 Kasım 2026 Çarşamba günü açtı.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await soru.getByRole('button', { name: 'Fırsatı kazanıldı yapın' }).click();
    await expect(
      page.getByText('Fırsatı kazanıldı yaptınız. Fırsatın tutarı 96.000 ₺ oldu.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Fırsata dönün' }).click();
    await expect(page.getByText('Bu fırsatı kazandınız.')).toBeVisible();
  });
});
