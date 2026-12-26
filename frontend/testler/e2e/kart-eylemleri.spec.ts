/**
 * Kabul cümlesi: Temsilci telefonda karttan arar, aşamayı sürüklemeden değiştirir ve uzun sayfada
 * ana düğmeyi hep görür. Masaüstünde panonun sağında kaç sütun kaldığını okur.
 */
import { expect, test } from '@playwright/test';
import { ac, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

test.describe.configure({ timeout: 90_000 });
const TELEFON = { width: 320, height: 480 };
const UZUN_TELEFON = { width: 320, height: 640 };
const MASAUSTU = { width: 1440, height: 900 };
const CUBUK = '[data-parca="alt-eylem-cubugu"]';

for (const yol of ['/crm/adaylar', '/crm/firsatlar', '/crm/kisiler', '/crm/gorevler']) {
  test(`${yol}: telefonda kartta arama düğmesi vardır ve satırın ilk düğmesidir`, async ({
    page,
  }) => {
    await ac(page, yol, { rol: 'ortak', genislik: TELEFON });
    const ara = page.getByRole('link', { name: /^Arayın: / }).first();
    await expect(ara).toBeVisible({ timeout: 20_000 });
    await expect(ara).toHaveAttribute('href', /^tel:\+?\d+$/);
    // Arama her kartta aynı yerdedir: düğme satırının başında (docs/tasarim/SISTEM.md).
    const ilkMi = await ara.evaluate((oge) => {
      const satir = oge.closest('[data-katalog="eylem-satiri"]');
      return satir?.querySelector('a, button') === oge;
    });
    expect(ilkMi).toBe(true);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
}

test('telefonda fırsatın aşaması karttan değişir, kartın kendisi kaydı açar', async ({ page }) => {
  await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: TELEFON });
  const kart = page
    .locator('[data-asama="gorusme"] li[data-kod]')
    .filter({ has: page.getByRole('button', { name: /^Aşama seçin: / }) })
    .first();
  const kod = (await kart.getAttribute('data-kod')) ?? '';
  await kart.getByRole('button', { name: /^Aşama seçin: / }).click();
  const pencere = page.getByRole('dialog');
  await pencere.getByRole('button', { name: 'Teklif', exact: true }).click();
  await expect(pencere.getByText('Fırsatı “Teklif” aşamasına taşıdınız.')).toBeVisible();
  await axeDenetle(page);
  await pencere.getByRole('button', { name: 'Kartlara dönün' }).click();
  await expect(pencere).toBeHidden();
  const yeni = page.locator(`[data-asama="teklif"] li[data-kod="${kod}"]`);
  await expect(yeni.getByRole('button', { name: /^Aşama seçin: / })).toBeFocused();
  // Kartın üst yarısına dokunmak kaydı açar.
  await yeni.click({ position: { x: 40, y: 20 } });
  await expect(page).toHaveURL(new RegExp(`/crm/firsatlar/${kod}`));
});

for (const yol of ['/crm/adaylar/yeni', '/crm/firsatlar/yeni']) {
  test(`${yol}: gönder düğmesi ve geri bağlantısı kaydırmadan görünür`, async ({ page }) => {
    await ac(page, yol, { rol: 'ortak', genislik: UZUN_TELEFON });
    const cubuk = page.locator(CUBUK);
    const dugmeler = cubuk.locator('button[type="submit"]');
    const hepsiGorunur = async () => {
      for (const dugme of await dugmeler.all()) await expect(dugme).toBeInViewport({ ratio: 1 });
    };
    await expect(dugmeler).toHaveCount(1);
    await hepsiGorunur();
    await expect(cubuk.getByRole('link')).toBeInViewport({ ratio: 1 });
    // Form sayfasında alt sekmeler yerini çubuğa bırakır. Çubuk en altta durur.
    await expect(page.locator('nav[data-kabuk-cubugu="alt"]')).toBeHidden();
    const alt = await cubuk.boundingBox();
    expect(Math.abs((alt?.y ?? 0) + (alt?.height ?? 0) - UZUN_TELEFON.height)).toBeLessThanOrEqual(
      1,
    );
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Yeni adayın ikinci düğmesi formun sonundadır: "Kaydedin ve yeni aday ekleyin".
    if (yol.includes('adaylar'))
      await expect(
        page.getByRole('button', { name: 'Kaydedin ve yeni aday ekleyin' }),
      ).toBeVisible();
    await page.setViewportSize(TELEFON);
    await hepsiGorunur();
  });
}

test('aday sayfasının sonunda da ana düğme ve geri bağlantısı görünür', async ({ page }) => {
  await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: TELEFON });
  await page.locator('li[data-kod] h3 a, li[data-kod] a').first().click();
  const cubuk = page.locator(CUBUK);
  await expect(cubuk.getByRole('link', { name: 'Adaylara dönün' })).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(cubuk.getByRole('link', { name: 'Adaylara dönün' })).toBeInViewport({ ratio: 1 });
  await yerlesimiDenetle(page);
});

test('masaüstü panosu sağda kalan sütunları sayar ve klavyeyle kaydırır', async ({ page }) => {
  await ac(page, '/crm/firsatlar', { rol: 'sahip', genislik: MASAUSTU });
  const sag = page.getByRole('button', { name: /^Sağda \d+ sütun daha var$/ });
  await expect(sag).toBeVisible({ timeout: 20_000 });
  const ilk = Number(/\d+/.exec((await sag.textContent()) ?? '')?.[0]);
  await sag.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Solda \d+ sütun daha var$/ })).toBeVisible();
  await expect
    .poll(async () => {
      const metin = await page.getByRole('button', { name: /^Sağda / }).textContent();
      return Number(/\d+/.exec(metin ?? '')?.[0] ?? 0);
    })
    .toBeLessThan(ilk);
  await yerlesimiDenetle(page);
  await axeDenetle(page);
});

for (const width of [1024, 1280, 1440]) {
  test(`${width} pikselde pano sütunları yan yana durur ve sayfa taşmaz`, async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'sahip', genislik: { width, height: 800 } });
    const pano = page.locator('[data-yon="yan"]');
    await expect(pano.locator('[data-asama]').nth(2)).toBeAttached({ timeout: 20_000 });
    const ustler = await pano
      .locator('[data-asama]')
      .evaluateAll((sutunlar) => sutunlar.map((s) => Math.round(s.getBoundingClientRect().top)));
    expect(new Set(ustler).size, 'bütün sütunlar aynı yükseklikte başlar').toBe(1);
    await expect(page.getByRole('button', { name: /^Sağda \d+ sütun daha var$/ })).toBeVisible();
    await yerlesimiDenetle(page);
  });
}

for (const [width, enCok] of [
  [320, 228],
  [390, 204],
] as const) {
  test(`${width} pikselde aday kartı kısadır ve iki düğme de görünür`, async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'sahip', genislik: { width, height: 640 } });
    const kartlar = page.locator('li[data-kart="kisa"]');
    await expect(kartlar.first()).toBeVisible({ timeout: 20_000 });
    const boylar = await kartlar.evaluateAll((liste) =>
      liste.map((k) => k.getBoundingClientRect().height),
    );
    expect(Math.max(...boylar)).toBeLessThanOrEqual(enCok);
    const ilk = kartlar.first();
    await expect(ilk.getByRole('link', { name: /^Arayın: / })).toBeVisible();
    await expect(ilk.getByRole('button', { name: /^Durum seçin: / })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
}
