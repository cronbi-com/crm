/**
 * Kabul cümlesi: Ortak teklifi telefonda kopyalar, müşteri açık sayfada iki adımda onaylar.
 * Kabul edilen teklif fırsatı kazanıldı yapmayı tek düğmeyle sorar.
 */
import { expect, test } from '@playwright/test';
import { ac, anaDugmeSayisi, axeDenetle, sonaIn, yerlesimiDenetle } from './yonetimYardimci';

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
    // Alt çubuk kaydırılan içeriğin bir bölümünü örter. Denetim sayfanın sonunda yapılır.
    await sonaIn(page);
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
      page.getByText('Fırsatı kazanıldı yaptınız. Fırsatın tutarı değişmedi. Tutar 96.000 ₺.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Fırsata dönün' }).click();
    await expect(page.getByText('Bu fırsatı kazandınız.')).toBeVisible();
  });
});

for (const [ad, viewport] of [
  ['320 piksel', { width: 320, height: 640 }],
  ['masaüstü', { width: 1280, height: 800 }],
] as const) {
  test.describe(`CRM ${ad}: kabulden sonra tutar sorusu`, () => {
    test.use({ viewport });

    test('odak soruda kalır, fırsat sayfası soruya götürür, sonuç odağı alır', async ({ page }) => {
      test.slow();
      await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak' });
      await page.getByRole('button', { name: 'Teklifi kabul edildi yapın' }).click();
      const pencere = page.getByRole('dialog');
      await pencere.getByRole('button', { name: 'Teklifi kabul edildi yapın' }).click();
      await expect(pencere).toHaveCount(0);
      const baslik = page.getByRole('heading', { name: 'Bu fırsatı kazandınız mı?' });
      await expect(baslik).toBeFocused();
      // Pencere odağı sonradan geri vermez.
      await page.waitForTimeout(700);
      await expect(baslik).toBeFocused();

      await page.getByRole('link', { name: 'Fırsata dönün' }).click();
      await expect(page.getByText(/TKL-0001 numaralı teklifi kabul etti/)).toBeVisible();
      expect(await anaDugmeSayisi(page)).toBe(1);
      await yerlesimiDenetle(page);
      // İlk adım kabulü söyler ve aşamaya götürür.
      await page.getByRole('button', { name: 'Aşama adımına geçin' }).click();
      await page.getByRole('button', { name: 'Kazanıldı yapın' }).click();
      await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0001#firsat-sorusu$/);
      await expect(baslik).toBeFocused();
      await expect(baslik).toBeInViewport();

      await page.goBack();
      await page.getByRole('button', { name: 'Fırsatın tutarını seçin' }).click();
      await expect(baslik).toBeFocused();
      await yerlesimiDenetle(page);
      await page.getByRole('button', { name: 'Fırsatı kazanıldı yapın' }).click();
      await expect(page.locator('[data-parca="firsat-sonucu"]')).toBeFocused();
      await expect(page.locator('[data-parca="firsat-sonucu"]')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('[data-parca="firsat-sonucu"]')).toHaveText(
        /Fırsatın tutarı değişmedi/,
      );
    });
  });
}

test.describe('CRM 320 piksel: seçenekli teklif', () => {
  test('ortak paket seçenekli teklif hazırlar, müşteri tek paket seçip onaylar', async ({
    page,
  }) => {
    test.slow();
    await ac(page, '/crm/firsatlar/FRS-0001/teklif', { rol: 'ortak' });
    const acikMenu = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    const sec = async (alan: ReturnType<typeof page.getByRole>, ad: string) => {
      await alan.click();
      await acikMenu.locator('.ant-select-item-option', { hasText: ad }).click();
      // Kapanan menü bitmeden ikinci menü açılırsa iki liste aynı anda görünür.
      await expect(acikMenu).toHaveCount(0);
    };
    await sec(page.getByRole('combobox', { name: /Fiyat nasıl gösterilsin/ }), 'Paket seçenekleri');
    await sec(page.getByRole('combobox', { name: /Ürün/ }).first(), 'Başlangıç paketi');
    await page
      .getByRole('textbox', { name: /Kapsam/ })
      .first()
      .fill('Aylık, 100 kullanıcı');
    await expect(page.getByRole('group', { name: '1. paket' })).toBeVisible();
    await page.getByRole('button', { name: 'Paket ekleyin' }).click();
    await sec(page.getByRole('combobox', { name: /Ürün/ }).nth(1), 'Mağaza paketi');
    const miktar = page.getByRole('spinbutton', { name: /Miktar/ }).nth(1);
    if ((await miktar.inputValue()) === '') await miktar.fill('1');
    const paketler = page.getByRole('list', { name: 'Paket seçenekleri' });
    await expect(paketler.getByText('48.000 TL + KDV')).toBeVisible();
    await expect(page.locator('[data-toplam="genel"]')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Teklifi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003$/);
    await expect(page.getByText('Teklifte 2 paket seçeneği var.')).toBeVisible();
    // 320 pikselde paketler alt alta durur.
    const kutular = await Promise.all(
      [0, 1].map((i) => page.locator('[data-paket]').nth(i).boundingBox()),
    );
    expect(kutular[1]?.y ?? 0).toBeGreaterThanOrEqual(
      (kutular[0]?.y ?? 0) + (kutular[0]?.height ?? 0),
    );
    await yerlesimiDenetle(page);
    await sonaIn(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Bağlantıyı kopyalayın' }).click();
    await page.getByRole('link', { name: 'Müşterinin göreceği sayfayı açın' }).click();
    const onayla = page.getByRole('button', { name: 'Devam edin' });
    await onayla.click();
    await expect(page.getByRole('alert')).toHaveText('Bir paket seçin.');
    // E-postadaki düğme bu adresi açar. Müşteri doğrudan paketleri görür.
    await page.evaluate(() => {
      history.pushState({}, '', `${location.pathname}/onay`);
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page).toHaveURL(/\/teklif\/[\w-]+\/onay$/);
    await expect(
      page.getByRole('radiogroup', { name: 'Hangi paketi istiyorsunuz?' }),
    ).toBeVisible();
    await onayla.click();
    await expect(page.getByRole('radio').first()).toBeFocused();
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    // Yazı iki katına çıkınca da sayfa yana kaymaz. Belirteçler piksel olduğu için yazı öğe öğe büyütülür.
    const sigmayan = await page.evaluate(() => {
      const ogeler = [
        ...document.querySelectorAll<HTMLElement>('section[aria-label="Teklifin onayı"] *'),
      ];
      const boylar = ogeler.map((e) => parseFloat(getComputedStyle(e).fontSize));
      ogeler.forEach((e, i) => {
        e.style.fontSize = `${String((boylar[i] ?? 16) * 2)}px`;
        e.style.lineHeight = '1.4';
      });
      const sayi = ogeler.filter((e) => e.getBoundingClientRect().right > window.innerWidth).length;
      const kayan = document.documentElement.scrollWidth - window.innerWidth;
      for (const e of ogeler) {
        e.style.fontSize = '';
        e.style.lineHeight = '';
      }
      return { sayi, kayan };
    });
    expect(sigmayan).toEqual({ sayi: 0, kayan: 0 });
    // Radyo grubu klavyeyle de çalışır.
    await page.getByRole('radio', { name: /Başlangıç paketi/ }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('radio', { name: /Mağaza paketi/ })).toBeChecked();
    await onayla.click();
    await expect(page.getByText(/“Mağaza paketi \(yıllık\)” paketini onaylıyor/)).toBeFocused();
    await page.getByRole('button', { name: 'Evet, bu paketi onaylıyorum' }).click();
    await expect(page.getByText(/^Seçilen paket: Mağaza paketi \(yıllık\)/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Teklif onaylandı' })).toBeFocused();
    await page.goBack();
    await page.goBack();
    const soru = page.getByRole('region', { name: 'Bu fırsatı kazandınız mı?' });
    await expect(soru).toContainText('48.000');
    await soru.getByText('Doğru tutarı ben yazacağım').click();
    await soru.getByRole('spinbutton', { name: 'Fırsatın yeni tutarı' }).fill('576.000');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await soru.getByRole('button', { name: 'Fırsatı kazanıldı yapın' }).click();
    await expect(
      page.getByText('Fırsatı kazanıldı yaptınız. Fırsatın tutarı 576.000 ₺ oldu.'),
    ).toBeVisible();
  });
});

test.describe('CRM: eski tekliften başlama', () => {
  test('satışçı eski teklifi seçer, form dolar ve seçim geri alınır', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002/teklif', { rol: 'ortak' });
    const secim = page.getByRole('combobox', { name: 'Eski bir tekliften başlayın' });
    await secim.click();
    await page.locator('.ant-select-item-option', { hasText: 'TKL-0001' }).click();
    await expect(page.getByText(/Form TKL-0001 numaralı teklifle doldu/)).toBeVisible();
    await expect(page.getByRole('spinbutton', { name: /Miktar/ })).toHaveValue('2');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Formu önceki hâline döndürün' }).click();
    await expect(page.getByRole('spinbutton', { name: /Miktar/ })).toHaveValue('1');
    // Basılan düğme kaybolur. Odak seçim kutusuna döner.
    await expect(secim).toBeFocused();
    await page.getByRole('button', { name: 'Geri aldığınız formu getirin' }).click();
    await expect(page.getByRole('spinbutton', { name: /Miktar/ })).toHaveValue('2');
  });

  test('kaydın adının altında boş yükseklik kalmaz', async ({ page }) => {
    for (const [adres, rol] of [
      ['/crm/teklifler/TKL-0001', 'ortak'],
      ['/crm/firsatlar/FRS-0001', 'ortak'],
    ] as const) {
      await ac(page, adres, { rol });
      const ad = page.locator('main section h2').first();
      await expect(ad).toBeVisible();
      const bosluk = await ad.evaluate((h) => {
        const metin = document.createRange();
        metin.selectNodeContents(h);
        return h.getBoundingClientRect().height - metin.getBoundingClientRect().height;
      });
      expect(bosluk).toBeLessThan(16);
    }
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
    // Alt sekmeler yerini gönderme çubuğuna bırakır. Çubuk en altta durur, sayfa kaymadan görünür.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(gonder).toBeInViewport({ ratio: 1 });
    await expect(page.locator('nav[data-kabuk-cubugu="alt"]')).toBeHidden();
    const cubuk = await page.locator('main [data-kabuk-cubugu="alt"]').last().boundingBox();
    expect(Math.round((cubuk?.y ?? 0) + (cubuk?.height ?? 0))).toBe(640);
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
