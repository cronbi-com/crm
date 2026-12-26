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
    await expect(page.locator('dd[data-toplam="genel"]', { hasText: '172.800 ₺' })).toBeVisible();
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

test.describe('CRM: kısa e-posta ve gönderme çubuğu', () => {
  test('ortak telefonda kısa e-posta yazar, dosya ve CC ekler, sayfanın başından gönderir', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByText('Kısa e-posta', { exact: true }).click();
    const gonder = page.getByRole('button', { name: 'E-postayı gönderin' });
    const metin = page.getByRole('textbox', { name: 'E-postanın metni' });
    await expect(metin).toBeVisible();
    // Çubuk alt sekmelerin hemen üstünde durur. Sayfa kaymadan görünür.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(gonder).toBeInViewport({ ratio: 1 });
    const kutu = async (secici: string) => page.locator(secici).last().boundingBox();
    const cubuk = await kutu('main [data-kabuk-cubugu="alt"]');
    const sekmeler = await kutu('nav[data-kabuk-cubugu="alt"]');
    expect(Math.round((cubuk?.y ?? 0) + (cubuk?.height ?? 0))).toBe(Math.round(sekmeler?.y ?? 0));
    expect(await anaDugmeSayisi(page)).toBe(1);

    await page.getByRole('textbox', { name: 'Konu' }).fill('Yarınki arama');
    await metin.fill('Merhaba,\n\nYarın saat 10 gibi ararım.');
    await page.getByRole('button', { name: 'CC ya da BCC ekleyin' }).click();
    await expect(page.getByRole('textbox', { name: 'CC', exact: true })).toBeFocused();
    await page.getByRole('textbox', { name: 'BCC', exact: true }).fill('ekip@ornek.test');
    await page.getByLabel('Eklenecek dosya').setInputFiles({
      name: 'Liste.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('a'),
    });
    await expect(page.getByRole('checkbox', { name: /Liste\.txt/ })).toBeChecked();
    await expect(page.getByText('Yazdıklarınız kaydedildi.')).toBeVisible();
    await yerlesimiDenetle(page);
    // Sayfanın sonunda gönderme çubuğu kendi yerindedir. Taranan hiçbir düğmenin üstüne gelmez.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await axeDenetle(page);

    await page.getByText('Önizleme', { exact: true }).click();
    const cerceve = page.frameLocator('iframe[title="E-postanın önizlemesi"]');
    await expect(cerceve.getByText('Yarın saat 10 gibi ararım.')).toBeVisible();
    await expect(cerceve.getByText(/Bu e-postaları almak istemiyorsanız/)).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, 0));
    await gonder.click();
    // Kullanıcı sayfanın başındadır. Sonuç cümlesi ekrana gelir.
    await expect(page.getByText('E-posta gönderim sırasında bekliyor.')).toBeInViewport();
    await expect(gonder).toHaveCount(0);
  });

  test('klavyeyle gelinen öğe gönderme çubuğunun altında kalmaz', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByText('Kısa e-posta', { exact: true }).click();
    await page.getByRole('button', { name: 'CC ya da BCC ekleyin' }).click();
    const cc = page.getByRole('textbox', { name: 'CC', exact: true });
    await expect(cc).toBeFocused();
    const gezilen: string[] = [];
    // WebKit düğmelere Tab ile gitmeyebilir. Bu yüzden durak sayısı değil örtüşme denetlenir.
    for (let adim = 0; adim < 14; adim += 1) {
      await page.keyboard.press('Tab');
      const ortusen = await page.evaluate(() => {
        const oge = document.activeElement;
        const cubuk = document.querySelector('main [data-kabuk-cubugu="alt"]');
        if (!oge || !cubuk || oge === document.body || oge.closest('[data-kabuk-cubugu]')) {
          return null;
        }
        // Gizli girdinin görünen kutusu etiketidir. Ekrandan uzun öğe ölçülmez.
        const kutu = (oge.closest('label') ?? oge).getBoundingClientRect();
        if (kutu.height > 300) return null;
        const cizgi = cubuk.getBoundingClientRect();
        const ustunde = kutu.top < cizgi.bottom && kutu.bottom > cizgi.top + 1;
        return ustunde ? oge.outerHTML.slice(0, 120) : null;
      });
      if (ortusen) gezilen.push(ortusen);
    }
    expect(gezilen, 'odaklanan öğe çubuğun altında kalmamalı').toEqual([]);
  });

  test('çubuk masaüstünde de kısa telefon ekranında da altta durur', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await page.setViewportSize({ width: 1280, height: 800 });
    const gonder = page.getByRole('button', { name: 'E-postayı gönderin' });
    await expect(gonder).toBeInViewport({ ratio: 1 });
    await yerlesimiDenetle(page);
    // 320 × 480 ekranda alt sekmeler gizlenir. Üst çubuk ve gönderme çubuğu en çok yüzde 30 yer alır.
    await page.setViewportSize({ width: 320, height: 480 });
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect(gonder).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const ust = document.querySelector('header')?.getBoundingClientRect().bottom ?? 480;
          const dugme = Array.from(document.querySelectorAll('button')).find((o) =>
            o.textContent?.includes('E-postayı gönderin'),
          );
          const cubuk = dugme?.closest('[data-kabuk-cubugu]')?.getBoundingClientRect().top ?? 0;
          return ust + (480 - cubuk);
        }),
      )
      .toBeLessThanOrEqual(144);
  });
});
