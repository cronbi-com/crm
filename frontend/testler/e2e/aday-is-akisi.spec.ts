import { expect, test, type Page } from '@playwright/test';
import { adimaGit, butunSayfayiDenetle, isAlani, kaynagiAc } from './akisYardimci';
import { ac, anaDugmeSayisi, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

/**
 * Kabul cümlesi: Arama yapan kişi adayı açar, arar, sonucu seçer ve sıradaki adaya geçer.
 * İş dört adımdır, ekranda yalnız bir adım durur. "Açmadı" yolu arama dahil üç dokunuştur.
 * Kişi bu yolda sayfayı aramaz ve kaydın yazıldığını okur.
 */
const EKRANLAR = [
  { ad: 'telefon 320', width: 320, height: 640 },
  { ad: 'masaüstü 1280', width: 1280, height: 900 },
] as const;

const GEC = 'Kaydedin ve sıradaki adaya geçin';
const notAlani = (page: Page) => page.getByRole('textbox', { name: 'Not', exact: true });
const durum = (page: Page, ad: string) =>
  isAlani(page).getByRole('button', { name: ad, exact: true });

/** `tel:` adresi dış programı açar. Test bağlantının engellenmediğini ölçer, sonra gidişi durdurur. */
const telefonuIzle = (page: Page) =>
  page.evaluate(() => {
    window.addEventListener('click', (olay) => {
      const bag = (olay.target as Element).closest('a[href^="tel:"]');
      if (!bag) return;
      document.documentElement.dataset.arama = olay.defaultPrevented ? 'engellendi' : 'serbest';
      olay.preventDefault();
    });
  });

for (const ekran of EKRANLAR) {
  test.describe(ekran.ad, () => {
    test('ilk ekran kimi ve neden arayacağını söyler', async ({ page }) => {
      await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: ekran });
      const kart = page.locator('[data-parca="kayit-basi"]');
      for (const parca of [
        kart.getByRole('heading', { name: 'Mehmet Öztürk', exact: true }),
        kart.getByRole('link', { name: '+90 555 000 01 02' }),
        kart.getByRole('button', { name: 'Numarayı kopyalayın' }),
        isAlani(page).getByText('Fiyat listesini gönderin.'),
        page.getByRole('link', { name: 'Adayı telefonla arayın' }),
      ]) {
        await expect(parca).toBeInViewport({ ratio: 1 });
      }
      await expect(page.getByText(/Geciken görevi bugün tamamlayın/)).toHaveCount(0);
      expect(await anaDugmeSayisi(page)).toBe(1);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    });

    test('arayın, açmadı, sıradakine geçin', async ({ page }) => {
      await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: ekran });
      const acmadi = durum(page, 'Açmadı');
      await expect(isAlani(page)).toBeVisible();
      await expect(acmadi).toHaveCount(0);
      await telefonuIzle(page);
      await page.getByRole('link', { name: 'Adayı telefonla arayın' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-arama', 'serbest');
      await expect(page.getByRole('heading', { name: 'Sonucu seçin' })).toBeFocused();
      await expect(page).toHaveURL(/akis=sonuc$/);
      await expect(acmadi).toBeInViewport({ ratio: 1 });

      await acmadi.click();
      const gec = page.getByRole('button', { name: GEC });
      await expect(gec).toBeVisible();
      // Kişi sayfayı kaydırmaz. Düğme telefonda alt çubukta, masaüstünde bölümün altında görünür.
      await expect(gec).toBeInViewport({ ratio: 1 });
      expect(await anaDugmeSayisi(page)).toBe(1);
      await expect(isAlani(page).getByText(/Sonraki takip günü 19 Kasım 2026/)).toBeVisible();
      await yerlesimiDenetle(page);
      await butunSayfayiDenetle(page);

      await gec.click();
      const ileti = page.locator('[data-parca="gecis-sonucu"]');
      await expect(ileti).toContainText(
        '“Ayşe Korkmaz” adayının durumunu “Arama: Açmadı” yaptınız.',
      );
      await expect(
        ileti.getByRole('link', { name: '“Ayşe Korkmaz” adayına dönün' }),
      ).toHaveAttribute('href', /ADY-0001$/);
      await expect(ileti).toBeFocused();
      await expect(page).not.toHaveURL(/ADY-0001|akis=/);
      await expect(page.locator('[data-parca="kayit-basi"]')).toBeVisible();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(ileti).toBeInViewport({ ratio: 1 });
      await yerlesimiDenetle(page);

      // İleti bir kez görünür. Kişi listede ileri ve geri gidince yeniden gelmez.
      await page.getByRole('link', { name: /^Sıradaki aday/ }).click();
      await expect(ileti).toHaveCount(0);
      await page.goBack();
      await expect(page.locator('[data-parca="kayit-basi"]')).toBeVisible();
      await expect(ileti).toHaveCount(0);
    });

    test('kayıt olmazsa kişi sayfada kalır ve nedenini görür', async ({ page }) => {
      await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: ekran });
      await adimaGit(page, 'not');
      await notAlani(page).fill('Hat meşguldü.');
      await adimaGit(page, 'sonuc');
      await durum(page, 'Açmadı').click();
      // Örnek sunucu sayfanın içindedir. Kopuk ağ, isteğin kendisinde taklit edilir.
      await page.evaluate(() => {
        const asil = window.fetch;
        window.fetch = (girdi, ayar) => {
          const adres = girdi instanceof Request ? girdi.url : String(girdi);
          return adres.includes('/gorusme-sonucu')
            ? Promise.reject(new TypeError('Ağ yok'))
            : asil(girdi, ayar);
        };
      });
      await page.getByRole('button', { name: GEC }).click();
      await expect(isAlani(page).getByRole('alert')).toBeInViewport({ ratio: 1 });
      await expect(page).toHaveURL(/ADY-0001/);
      await expect(page.getByRole('button', { name: GEC })).toBeEnabled();
      await adimaGit(page, 'not');
      await expect(notAlani(page)).toHaveValue('Hat meşguldü.');
    });

    test('kilitli adımların açıklaması klavyeyle açılır', async ({ page }) => {
      await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: ekran });
      await adimaGit(page, 'sonuc');
      const dugme = page.getByRole('button', { name: 'Kilitli aşamalar nasıl açılır?' });
      const cumle = page.locator('[data-parca="adim-acilma"]').first();
      await expect(cumle).toBeHidden();
      await dugme.focus();
      await page.keyboard.press('Enter');
      await expect(dugme).toHaveAttribute('aria-expanded', 'true');
      await expect(cumle).toBeVisible();
      await yerlesimiDenetle(page);
      await page.keyboard.press('Space');
      await expect(cumle).toBeHidden();
    });
  });
}

test('yatay telefonda ana düğme ilk ekrandadır, dikeye dönünce alt çubuğa geçer', async ({
  page,
}) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: { width: 844, height: 390 } });
  await expect(isAlani(page).getByRole('link', { name: 'Adayı telefonla arayın' })).toBeInViewport({
    ratio: 1,
  });
  await adimaGit(page, 'sonuc');
  await durum(page, 'Açmadı').click();
  await expect(isAlani(page).getByRole('button', { name: GEC })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(durum(page, 'Açmadı')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.locator('[data-parca="alt-eylem-cubugu"]').getByRole('button', { name: GEC }),
  ).toBeInViewport({ ratio: 1 });
  expect(await anaDugmeSayisi(page)).toBe(1);
});

test('geçiş iletisi listenin süzgecini korur', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001?sirala=ad', { rol: 'ortak' });
  await adimaGit(page, 'sonuc');
  await durum(page, 'Açmadı').click();
  await page.getByRole('button', { name: GEC }).click();
  await expect(page.locator('[data-parca="gecis-sonucu"]')).toBeVisible();
  await expect(page).toHaveURL(/ADY-\d+\?sirala=ad$/);
  await expect(page.getByRole('link', { name: 'Adaylara dönün' })).toHaveAttribute(
    'href',
    /\/crm\/adaylar\?sirala=ad$/,
  );
});

for (const height of [900, 720]) {
  test(`1280x${height} ekranda sonuçlar ve kaydetme kaydırmadan sığar`, async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: { width: 1280, height } });
    await adimaGit(page, 'sonuc');
    await page.locator('[data-grup="arama"]').click();
    await durum(page, 'Açmadı').click();
    for (const parca of [
      page.getByRole('heading', { name: 'Mehmet Öztürk', exact: true }),
      page.getByRole('heading', { name: 'Sonucu seçin' }),
      durum(page, 'Açmadı'),
      durum(page, 'Numara yanlış'),
      page.getByRole('button', { name: GEC }),
      page.getByRole('button', { name: 'Not ekleyin' }),
    ]) {
      await expect(parca).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // Yan bilgi işin yanındadır, altında değildir.
    const is = await isAlani(page).boundingBox();
    const yan = await page.getByRole('complementary', { name: /işinize yarayan/ }).boundingBox();
    expect(yan?.x).toBeGreaterThan((is?.x ?? 0) + (is?.width ?? 0));
  });
}

test('geri tuşu bir önceki adıma döner, odak o adımın başlığına gelir', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: { width: 390, height: 844 } });
  await adimaGit(page, 'sonuc');
  await durum(page, 'Görüşüldü').click();
  await page.getByRole('button', { name: 'Devam edin' }).click();
  await expect(page.getByRole('heading', { name: 'Not ve takip' })).toBeFocused();
  await notAlani(page).fill('Fiyat istedi.');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Sonucu seçin' })).toBeFocused();
  await expect(durum(page, 'Görüşüldü')).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Adayı arayın', level: 2 })).toBeFocused();
  await expect(page).toHaveURL(/ADY-0001$/);
  await adimaGit(page, 'not');
  await expect(notAlani(page)).toHaveValue('Fiyat istedi.');
});

test('320 piksel: dört adım tek satırdadır, her adım taşmaz ve erişilebilirdir', async ({
  page,
}) => {
  await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: { width: 320, height: 640 } });
  const ustler = await page
    .locator('[data-adim]')
    .evaluateAll((d) => new Set(d.map((x) => Math.round(x.getBoundingClientRect().top))).size);
  expect(ustler).toBe(1);
  for (const adim of ['sonuc', 'not', 'sonrasi'] as const) {
    await adimaGit(page, adim);
    await expect(isAlani(page).getByRole('heading', { level: 2 }).first()).toBeInViewport();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    // Taranan hiçbir düğmenin yarısı sabit çubuğun altında kalmaz. Bütün sayfa ekrana sığar.
    await page.setViewportSize({ width: 320, height: 3000 });
    await axeDenetle(page);
    await page.setViewportSize({ width: 320, height: 640 });
  }
});

test('320 piksel: kaynak satırının tamamı dokunulur, içi açılınca taşmaz', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: { width: 320, height: 640 } });
  const dugmeler = page.locator('[data-kaynak] h3 > button');
  for (const kutu of await dugmeler.evaluateAll((d) =>
    d.map((x) => [x.getBoundingClientRect().height, x.getBoundingClientRect().width]),
  )) {
    expect(kutu[0]).toBeGreaterThanOrEqual(44);
    expect(kutu[1]).toBeGreaterThan(280);
  }
  for (const kod of ['gecmis', 'gorevler', 'bilgiler', 'destek', 'islemler']) {
    await kaynagiAc(page, kod);
  }
  await yerlesimiDenetle(page);
  await butunSayfayiDenetle(page);
});

for (const ekran of EKRANLAR) {
  test(`${ekran.ad}: yarım not varken çıkış sorulur, arama düğmesi soru açmaz`, async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: ekran });
    const not = notAlani(page);
    await adimaGit(page, 'not');
    await not.fill('Yarım kalan not');
    await page.getByRole('link', { name: /^Sıradaki aday/ }).click();
    const pencere = page.getByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' });
    await expect(pencere.getByRole('button', { name: 'Kaydetmeden çıkın' })).toBeInViewport();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await pencere.getByRole('button', { name: 'Sayfada kalın' }).click();
    await expect(pencere).toBeHidden();
    await expect(page).toHaveURL(/ADY-0001/);
    await expect(not).toHaveValue('Yarım kalan not');

    const sorular: string[] = [];
    page.on('dialog', (soru) => {
      sorular.push(soru.type());
      void soru.accept();
    });
    await page.getByRole('link', { name: '+90 555 000 01 01' }).first().click();
    await page.waitForTimeout(1_200);
    expect(sorular).toEqual([]);
    await adimaGit(page, 'not');
    await expect(not).toHaveValue('Yarım kalan not');
    await page.reload();
    expect(sorular).toEqual(['beforeunload']);
  });
}

test('"Aramayın" uyarısı ve kaydetme düğmesi birlikte görünür', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: { width: 320, height: 640 } });
  await adimaGit(page, 'sonuc');
  await durum(page, 'Aramayın').click();
  await expect(page.locator('[data-parca="geri-alinmaz"]')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-katalog="ana-dugme"]')).toBeInViewport({ ratio: 1 });
  await yerlesimiDenetle(page);
  // Taranan hiçbir düğmenin yarısı sabit çubuğun altında kalmaz.
  await page
    .getByRole('button', { name: 'Kilitli aşamalar nasıl açılır?' })
    .evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
  await axeDenetle(page);
});

test('kartlardan açılan durum penceresinde tek ana düğme vardır', async ({ page }) => {
  await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: { width: 320, height: 640 } });
  await page.getByRole('button', { name: 'Durum seçin: Ayşe Korkmaz' }).click();
  const pencere = page.getByRole('dialog', { name: /Ayşe Korkmaz/ });
  await pencere.getByRole('button', { name: 'Açmadı', exact: true }).click();
  await expect(pencere.getByRole('button', { name: 'Sonucu kaydedin' })).toBeVisible();
  await expect(pencere.locator('[data-katalog="ana-dugme"]')).toHaveCount(1);
  await yerlesimiDenetle(page);
});
