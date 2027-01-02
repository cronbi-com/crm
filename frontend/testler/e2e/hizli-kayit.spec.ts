/**
 * Kabul cümlesi: Kartı olmayan müşteride sahadaki kişi yalnız numarayı ve adı yazar. Not ve randevuyu dokunarak seçer.
 * Yarım kalan, internetsiz kalan ve saati dolan kayıt kaybolmaz ve ikinci kez açılmaz.
 */
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { adimaGit, kaynagiAc } from './akisYardimci';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  IPHONE4,
  yenidenCizilmeyiBekle,
  yerlesimiDenetle,
} from './yonetimYardimci';
import {
  cek,
  dugme,
  KART,
  kartCevabi,
  kartFotografi,
  saklananFotograflar,
  secenek,
  soru,
} from './kartYardimci';

/** Notun listedeki satırı. Son not üst kartta da yazar. Tek kayıt, listedeki satırla sayılır. */
const kayitliNot = (page: Page, metin: string) =>
  page.getByRole('list', { name: 'Notlar' }).getByText(metin);

const YOL = '/crm/hizli-kayit';
/** Numara alanı klavye açıkken bu boyda bir ekranda kalır: 480 − 230 piksellik sayı klavyesi. */
const KLAVYE_ACIK = { width: 320, height: 250 } as const;

const onay = (page: Page, ad: string) => page.getByRole('checkbox', { name: ad });
const numara = (page: Page) => page.getByRole('textbox', { name: /Telefon numarası/ });

async function musteriyiKaydet(page: Page, hane = '5550102030') {
  await numara(page).pressSequentially(hane);
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
}

/** Düğme ve alan 44, yazı 16 pikselden küçük olmamalı. Bu ekran sahada tek elle kullanılır. */
async function sahaOlculeri(page: Page) {
  const kucukler = await page.locator('[data-sayfa="hizli-kayit"]').evaluate((kok) =>
    [...kok.querySelectorAll<HTMLElement>('button, a, input')]
      .filter((o) => o.offsetParent !== null && o.getClientRects().length > 0)
      .flatMap((o) => {
        // Onay kutusunda ve yuvarlak işarette dokunma alanı satırın bütünüdür.
        const satir = o.closest<HTMLElement>(
          'label:has(input:is([type="checkbox"], [type="radio"]))',
        );
        const hedef = o.matches('input')
          ? (satir ??
            o.closest<HTMLElement>(
              '.ant-select, .ant-input-affix-wrapper, .ant-input-number, [class*="alan"]',
            ) ??
            o)
          : o;
        const boy = hedef.getBoundingClientRect().height;
        const yazi = parseFloat(getComputedStyle(satir ?? o).fontSize);
        const ad = o.getAttribute('aria-label') ?? (o.textContent || o.id);
        return boy < 43.5 || yazi < 16 ? [`${ad} ${boy.toFixed(0)}px yazı ${yazi}`] : [];
      }),
  );
  expect(kucukler).toEqual([]);
}

async function goruntude(page: Page, ad: string) {
  await expect(dugme(page, ad)).toBeInViewport({ ratio: 1 });
}

test('320 × 480: yeni müşteri, iki hazır not ve randevu', async ({ page }) => {
  // Her adımda axe çalışır.
  test.slow();
  await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: IPHONE4 });
  await page.getByRole('link', { name: 'Yeni müşteri kaydedin' }).click();
  await soru(page, 'Kartvizit var mı?');
  await expect(page.getByText('4 adımın 1.si')).toBeVisible();
  await expect(page.getByText('Örnek veri', { exact: true })).toBeVisible();
  const denetle = async () => {
    await yerlesimiDenetle(page);
    await sahaOlculeri(page);
    await axeDenetle(page);
    expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
  };
  await denetle();
  await numara(page).pressSequentially('5550102030');
  await expect(numara(page)).toHaveValue('555 010 20 30');
  await dugme(page, 'Devam edin').click();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toBeFocused();
  await dugme(page, 'Diğer bilgileri yazın').click();
  await denetle();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await onay(page, 'Fiyat sordu.').click();
  await onay(page, 'Broşür verdim.').click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await denetle();
  await dugme(page, 'Randevu verin').click();
  await soru(page, 'Ne yapacaksınız?');
  await denetle();
  await secenek(page, 'Ziyaret').click();
  await soru(page, 'Hangi gün?');
  await denetle();
  await secenek(page, /^Yarın/).click();
  await soru(page, 'Saat kaçta?');
  await expect(dugme(page, '10.30')).toBeVisible();
  await denetle();
  await dugme(page, '10.30').click();
  await expect(page.getByText(/günü saat 10\.30'da ziyaret\.$/)).toBeVisible();
  await denetle();
  await dugme(page, 'Randevuyu kaydedin').click();
  await soru(page, 'Kayıt tamam');
  await expect(page.getByText('2 not yazdınız.')).toBeVisible();
  await denetle();
  await dugme(page, 'Kaydı açın').click();
  await expect(page.getByRole('heading', { name: 'Deniz Örnek' }).first()).toBeVisible();
  await expect(page.getByText('Broşür verdim.').first()).toBeVisible();
  // Aday sayfasının son adımında da aynı iki iş durur.
  await adimaGit(page, 'sonrasi');
  await expect(page.getByRole('button', { name: 'Hazır not ekleyin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Randevu verin' })).toBeVisible();
});

test('klavye açıkken etkin alan ve ana düğme görünür kalır', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).focus();
  await page.setViewportSize(KLAVYE_ACIK);
  await numara(page).pressSequentially('5550102030');
  await expect(numara(page)).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Devam edin');
  await page.setViewportSize(IPHONE4);
  await dugme(page, 'Devam edin').click();
  await dugme(page, 'Diğer bilgileri yazın').click();
  await page.getByRole('combobox', { name: 'Şehir' }).focus();
  await page.setViewportSize(KLAVYE_ACIK);
  await expect(page.getByRole('combobox', { name: 'Şehir' })).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Devam edin');
  await page.setViewportSize(IPHONE4);
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await dugme(page, 'Başka not yazın').click();
  const not = page.getByRole('textbox', { name: 'Notunuz' });
  await expect(not).toBeFocused();
  await page.setViewportSize(KLAVYE_ACIK);
  await not.pressSequentially('Yeni fiyat istedi');
  await not.press('Enter');
  // Klavye kapanmaz: odak alanda kalır ve sıradaki not yazılır.
  await expect(not).toBeFocused();
  await expect(not).toHaveValue('');
  await dugme(page, 'Ekleyin').click();
  await expect(not).toBeFocused();
  await expect(not).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Randevu verin');
});

test('var olan numara kaydı bulur, not ve randevu o kayda yazılır', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak' });
  const tel = await page.locator('a[href^="tel:"]').first().getAttribute('href');
  // Kısa ekranda aday sayfasının altında arama düğmesi durur. Yeni kayıt listeden açılır.
  await page.goto('/crm/adaylar');
  await page.getByRole('link', { name: 'Yeni müşteri kaydedin' }).click();
  await numara(page).pressSequentially((tel ?? '').replace(/\D/g, '').slice(-10));
  await expect(page.getByText(/^Bu numara .+ adına kayıtlı\.$/)).toBeVisible();
  await yerlesimiDenetle(page);
  await dugme(page, 'Bu kayda devam edin').click();
  await soru(page, 'Ne konuştunuz?');
  await expect(page.getByText('3 adımın 2.si')).toBeVisible();
  await onay(page, 'Fiyat sordu.').click();
  await dugme(page, 'Randevu verin').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await dugme(page, 'Kaydı açın').click();
  await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0001$/);
  await expect(page.getByText('Fiyat sordu.').first()).toBeVisible();
});

test('internet yokken uyarı not alanını ve alttaki düğmeleri örtmez', async ({
  page,
  context,
  browserName,
}) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await musteriyiKaydet(page);
  const satir = page.locator(
    '[data-kabuk-cubugu="alt"] > [role="status"]:has(> [data-gecis="acilir"])',
  );
  const gecis = satir.locator('[data-gecis="acilir"]');
  const sure = () => gecis.evaluate((oge) => parseFloat(getComputedStyle(oge).transitionDuration));
  await expect(satir).toHaveCSS('position', 'absolute');
  await context.setOffline(true);
  await onay(page, 'Fiyat sordu.').click();
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeVisible();
  await expect(gecis).toHaveAttribute('data-acik', 'true');
  const acilis = await sure();
  expect(acilis).toBeGreaterThan(0);
  await goruntude(page, 'Bağlantı uyarısını kapatın');
  await goruntude(page, 'Randevu yok, bitirin');
  await goruntude(page, 'Randevu verin');
  await page.screenshot({ path: test.info().outputPath('320-uyari.png'), animations: 'disabled' });
  await dugme(page, 'Başka not yazın').click();
  const alan = page.getByRole('textbox', { name: 'Notunuz' });
  await expect(alan).toBeFocused();
  await page.setViewportSize(KLAVYE_ACIK);
  await alan.pressSequentially('Teslim günü');
  await expect(alan).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Ekleyin');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(dugme(page, 'Ekleyin')).toBeFocused();
  await goruntude(page, 'Ekleyin');
  await goruntude(page, 'Randevu yok, bitirin');
  await goruntude(page, 'Randevu verin');
  await page.screenshot({ path: test.info().outputPath('320-tab.png'), animations: 'disabled' });
  await page.setViewportSize(IPHONE4);
  await dugme(page, 'Bağlantı uyarısını kapatın').click();
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeHidden();
  await expect(gecis).toBeEmpty();
  await expect(satir).toHaveCSS('position', 'absolute');
  const kapanis = await sure();
  expect(kapanis).toBeGreaterThan(0);
  await test.info().attach('gecis.json', {
    body: JSON.stringify({ acilis, kapanis }),
    contentType: 'application/json',
  });
  await expect(page.getByRole('heading', { name: 'Ne konuştunuz?' })).toBeFocused();
  await expect(alan).toHaveValue('Teslim günü');
  await expect(onay(page, 'Fiyat sordu.')).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('320-kapali.png'), animations: 'disabled' });
});

/** Hazır not satırlarının ve alttaki düğmelerin ekrandaki yeri. */
const yerler = (page: Page) =>
  page
    .locator('[data-sayfa="hizli-kayit"]')
    .evaluate((kok) =>
      [
        ...kok.querySelectorAll<HTMLElement>(
          '[data-kaydirma] label, [data-kabuk-cubugu="alt"] > button',
        ),
      ].map((oge) => `${oge.textContent}: ${Math.round(oge.getBoundingClientRect().top)}`),
    );

for (const genislik of [
  IPHONE4,
  { width: 320, height: 640 },
  { width: 640, height: 320 },
  { width: 768, height: 1024 },
  { width: 1024, height: 500 },
  { width: 1440, height: 900 },
]) {
  for (const sonda of [false, true]) {
    const ad = `${genislik.width} × ${genislik.height}${sonda ? ', liste sonunda' : ''}`;
    test(`${ad}: bağlantı uyarısı gelince ve gidince satırlar ve düğmeler yerinde kalır`, async ({
      page,
      context,
    }) => {
      await ac(page, YOL, { rol: 'ortak', genislik });
      await musteriyiKaydet(page);
      const satirlar = page.locator('[data-kaydirma] label');
      const kaydir = () =>
        page.locator('[data-kaydirma]').evaluate((oge) => {
          oge.scrollTop = oge.scrollHeight;
          window.scrollTo(0, document.documentElement.scrollHeight);
        });
      const satir = sonda ? satirlar.last() : satirlar.first();
      if (sonda) await kaydir();
      await satir.scrollIntoViewIfNeeded();
      const once = await yerler(page);
      expect(once.length).toBeGreaterThan(4);
      const uyari = page.locator('[data-parca="baglanti-durumu"]');

      await context.setOffline(true);
      await satir.click();
      await expect(uyari).toBeInViewport({ ratio: 1 });
      await hareketBitsin(page);
      expect(await yerler(page)).toEqual(once);
      await page.screenshot({ path: test.info().outputPath('uyari.png') });
      // Uyarı içeriğin ve düğmelerin arasındadır. Hiçbirinin üstüne binmez.
      const kutu = (secici: string) =>
        page
          .locator(secici)
          .first()
          .evaluate((oge) => {
            const { top, bottom } = oge.getBoundingClientRect();
            return { top, bottom };
          });
      const kutular = {
        govde: await kutu('[data-kaydirma]'),
        uyari: await kutu('[data-parca="baglanti-durumu"]'),
        dugme: await kutu('[data-kabuk-cubugu="alt"] > button'),
      };
      expect(kutular.uyari.bottom).toBeLessThanOrEqual(kutular.dugme.top);
      if (genislik.width < 1024) {
        expect(kutular.uyari.top).toBeGreaterThanOrEqual(kutular.govde.bottom);
      }

      // Kişi uyarı açıkken listenin sonuna iner. Uyarı gidince liste yine kaymaz.
      if (sonda) await kaydir();
      const acikken = await yerler(page);
      await context.setOffline(false);
      await expect(uyari).toHaveCount(0);
      await hareketBitsin(page);
      expect(await yerler(page)).toEqual(acikken);

      await context.setOffline(true);
      // Gönderilmiş notun işareti kalkar ve yeniden konur. Gerçek dokunuş görünen satıra gider.
      await satir.click();
      await satir.click();
      await expect(uyari).toBeVisible();
      // Uyarı ilk dokunuşta gelirse Playwright ikinci dokunuşta listeyi kaydırabilir.
      const kapanmadan = await yerler(page);
      await dugme(page, 'Bağlantı uyarısını kapatın').click();
      await expect(uyari).toHaveCount(0);
      expect(await yerler(page)).toEqual(kapanmadan);
    });
  }
}

test('klavyeyle işaretlenen not bağlantı uyarısının arkasında kalmaz', async ({
  page,
  context,
  browserName,
}) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await musteriyiKaydet(page);
  const kutular = page.getByRole('checkbox');
  await context.setOffline(true);
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(kutular.first()).toBeFocused();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(kutular.nth(2)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeVisible();
  await expect(page.locator('[data-kaydirma] label').nth(2)).toBeInViewport({ ratio: 1 });
});

test('büyütülen yazıda bağlantı uyarısı işlem düğmelerini kapatmaz', async ({ page, context }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await musteriyiKaydet(page);
  await context.setOffline(true);
  await onay(page, 'Fiyat sordu.').click();
  const uyari = page.getByText('İnternet yok. Notunuz bekliyor.');
  await expect(uyari).toBeVisible();
  await page.addStyleTag({ content: '[data-sayfa="hizli-kayit"] { --sp-yazi-govde: 32px; }' });
  await expect(uyari).toHaveCSS('font-size', '32px');
  await goruntude(page, 'Randevu yok, bitirin');
  await goruntude(page, 'Randevu verin');
  await dugme(page, 'Randevu yok, bitirin').click({ trial: true });
  await dugme(page, 'Randevu verin').click({ trial: true });
  await dugme(page, 'Bağlantı uyarısını kapatın').scrollIntoViewIfNeeded();
  await goruntude(page, 'Bağlantı uyarısını kapatın');
  await page.screenshot({ path: test.info().outputPath('320-buyuk.png'), animations: 'disabled' });
  await dugme(page, 'Bağlantı uyarısını kapatın').click();
  await expect(uyari).toBeHidden();
});

test.describe('Bağlantı uyarısı', () => {
  test.use({ hasTouch: true, reducedMotion: 'reduce' });

  const dik = { width: 768, height: 1024 };
  const yatay = { width: 1024, height: 768 };
  test('çevrimdışı kayıtta 1024 pikselden 320 piksele geçilebilir', async ({ page, context }) => {
    await ac(page, YOL, { rol: 'ortak', genislik: yatay });
    await musteriyiKaydet(page);
    await context.setOffline(true);
    await onay(page, 'Fiyat sordu.').tap();
    await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeVisible();
    await page.setViewportSize(IPHONE4);
    await page.screenshot({ path: test.info().outputPath('320.png'), scale: 'css' });
    await yerlesimiDenetle(page);
    await goruntude(page, 'Randevu verin');
    await dugme(page, 'Bağlantı uyarısını kapatın').tap();
    await expect(onay(page, 'Fiyat sordu.')).toBeChecked();
  });

  for (const [ilk, diger] of [
    [dik, yatay],
    [yatay, dik],
  ] as const) {
    test(`${ilk.width} pikselden çevrimdışı dönüşte not ve odak korunur`, async ({
      page,
      context,
    }) => {
      const kabuklar = new Set<string>();
      page.on('request', (istek) => {
        const yol = new URL(istek.url()).pathname;
        if (/\/(Telefon|Masaustu)Kabugu(?:\.tsx|-[\w-]+\.js)$/.test(yol)) kabuklar.add(yol);
      });
      await ac(page, YOL, { rol: 'ortak', genislik: ilk });
      await musteriyiKaydet(page);
      await context.setOffline(true);
      const hazir = onay(page, 'Fiyat sordu.');
      await hazir.tap();
      const uyari = page.getByText('İnternet yok. Notunuz bekliyor.');
      await expect(uyari).toBeVisible();
      await dugme(page, 'Başka not yazın').tap();
      const not = page.getByRole('textbox', { name: 'Notunuz' });
      await not.fill('Teslim günü');
      await expect(not).toBeFocused();

      for (const boyut of [diger, ilk, diger]) {
        await page.setViewportSize(boyut);
        await yerlesimiDenetle(page);
        await expect(not).toBeFocused();
        await expect(not).toHaveValue('Teslim günü');
        await expect(not).toBeInViewport({ ratio: 1 });
        // Ekranda kalan alanın üstünü sabit işlem çubuğu da örtemez.
        await expect
          .poll(() =>
            not.evaluate((alan) => {
              const kutu = alan.getBoundingClientRect();
              return document.elementFromPoint(kutu.x + kutu.width / 2, kutu.bottom - 1) === alan;
            }),
          )
          .toBe(true);
        await expect(hazir).toBeChecked();
        await expect(uyari).toBeVisible();
        await goruntude(page, 'Randevu yok, bitirin');
        await goruntude(page, 'Randevu verin');
        await page.screenshot({ path: test.info().outputPath(`${boyut.width}.png`), scale: 'css' });
      }
      expect(kabuklar.size).toBe(1);
      await dugme(page, 'Bağlantı uyarısını kapatın').tap();
      await expect(uyari).toBeHidden();
      await not.focus();
      const gonderildi = page.waitForResponse(
        (yanit) => yanit.url().endsWith('/crm/notlar') && yanit.request().method() === 'POST',
      );
      await context.setOffline(false);
      expect((await gonderildi).ok()).toBe(true);
      await expect(not).toBeFocused();
      await expect(not).toHaveValue('Teslim günü');
      await expect(hazir).toBeChecked();
      await dugme(page, 'Randevu yok, bitirin').tap();
      await soru(page, 'Kayıt tamam');
      expect(kabuklar.size).toBe(1);
      await dugme(page, 'Kaydı açın').tap();
      await kaynagiAc(page, 'notlar');
      await expect(kayitliNot(page, 'Fiyat sordu.')).toHaveCount(1);
      await expect(kayitliNot(page, 'Teslim günü')).toHaveCount(1);
    });
  }

  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad}: uyarı dokunarak kapanır ve bekleyen not korunur`, async ({
      page,
      context,
    }) => {
      await ac(page, YOL, { rol: 'ortak', genislik });
      await musteriyiKaydet(page);
      await context.setOffline(true);
      await onay(page, 'Fiyat sordu.').tap();
      await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeVisible();
      await yerlesimiDenetle(page);
      await dugme(page, 'Randevu yok, bitirin').tap({ trial: true });
      await dugme(page, 'Randevu verin').tap({ trial: true });
      await page.screenshot({ path: test.info().outputPath(`${genislik.ad}.png`), scale: 'css' });
      const kapat = dugme(page, 'Bağlantı uyarısını kapatın');
      await kapat.tap();
      await expect(kapat).toBeHidden();
      await expect(onay(page, 'Fiyat sordu.')).toBeChecked();
    });
  }
});

test('bağlantı gelince odak uyarıdan özet başlığına döner', async ({
  page,
  context,
  browserName,
}) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await musteriyiKaydet(page);
  await context.setOffline(true);
  await onay(page, 'Fiyat sordu.').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await soru(page, 'Kayıt sırada');
  const kapat = dugme(page, 'Bağlantı uyarısını kapatın');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(kapat).toBeFocused();
  await context.setOffline(false);
  await soru(page, 'Kayıt tamam');
  await expect(kapat).toBeHidden();
  const odak = await page.evaluate(() => ({
    oge: document.activeElement?.tagName,
    adim: document.activeElement?.hasAttribute('data-adim-basligi'),
  }));
  await test.info().attach('odak.json', {
    body: JSON.stringify(odak),
    contentType: 'application/json',
  });
  await page.screenshot({ path: test.info().outputPath('ozet-otomatik.png') });
  expect(odak).toEqual({ oge: 'H2', adim: true });
  await expect(page.getByRole('heading', { name: 'Kayıt tamam' })).toBeFocused();
});

for (const hata of [false, true]) {
  const durum = hata ? 'izin okunamazsa' : 'yazma izni yoksa';
  test(`hızlı kayıtta ${durum} dar ekranda erişim bilgisi görünür`, async ({ page }) => {
    if (hata) {
      await page.addInitScript(() => {
        const asil = window.fetch.bind(window);
        window.fetch = (girdi, secenekler) => {
          const adres = girdi instanceof Request ? girdi.url : String(girdi);
          if (adres.endsWith('/crm/izinler')) {
            return Promise.resolve(new Response(null, { status: 403 }));
          }
          return asil(girdi, secenekler);
        };
      });
    }
    await ac(page, YOL, { rol: 'muhasebe', genislik: { width: 1024, height: 768 } });
    const bilgi = page.getByText(hata ? 'Bu bilgi şu an açılmadı.' : 'Bu bilgiyi göremezsiniz.');
    await expect(bilgi).toBeVisible();
    await page.setViewportSize(IPHONE4);
    await expect(bilgi).toBeInViewport({ ratio: 1 });
    await yerlesimiDenetle(page);
    await expect(numara(page)).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('izin-320.png') });
  });
}

for (const tus of ['Enter', 'Space']) {
  test(`kayıt sıradayken ${tus} ile uyarı kapanır ve tek kayıt gider`, async ({
    page,
    context,
    browserName,
  }) => {
    await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
    await numara(page).pressSequentially('5550102030');
    await dugme(page, 'Devam edin').click();
    await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
    let kayitSayisi = 0;
    page.on('request', (istek) => {
      if (istek.method() === 'POST' && new URL(istek.url()).pathname.endsWith('/crm/adaylar')) {
        kayitSayisi += 1;
      }
    });
    await context.setOffline(true);
    await dugme(page, 'Müşteriyi kaydedin').click();
    await soru(page, 'Ne konuştunuz?');
    await onay(page, 'Fiyat sordu.').click();
    await dugme(page, 'Randevu yok, bitirin').click();
    const baslik = page.getByRole('heading', { name: 'Kayıt sırada' });
    const uyari = page.getByText('İnternet yok. Kaydınız bekliyor.');
    const kapat = dugme(page, 'Bağlantı uyarısını kapatın');
    await expect(baslik).toBeFocused();
    await expect(uyari).toBeVisible();
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(kapat).toBeFocused();
    await expect(kapat).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: test.info().outputPath('ozet-odak.png'),
      animations: 'disabled',
    });
    await page.keyboard.press(tus);
    await expect(uyari).toBeHidden();
    await expect(baslik).toBeFocused();
    await expect(baslik).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('1 not yazdınız.')).toBeVisible();
    await goruntude(page, 'Sıradaki müşteri');
    await yerlesimiDenetle(page);
    await page.screenshot({ path: test.info().outputPath('ozet-kapali.png') });
    expect(kayitSayisi).toBe(0);
    await context.setOffline(false);
    await soru(page, 'Kayıt tamam');
    await dugme(page, 'Kaydı açın').click();
    await kaynagiAc(page, 'notlar');
    await expect(kayitliNot(page, 'Fiyat sordu.')).toHaveCount(1);
    expect(kayitSayisi).toBe(1);
  });
}

test('internet kesilince yazılan bekler, bağlantı gelince bir kez gider', async ({
  page,
  context,
}) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await context.setOffline(true);
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await onay(page, 'Fiyat sordu.').click();
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeVisible();
  await yerlesimiDenetle(page);
  await axeDenetle(page);
  await context.setOffline(false);
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeHidden({ timeout: 15_000 });
  await dugme(page, 'Randevu verin').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await soru(page, 'Kayıt tamam');
  await dugme(page, 'Kaydı açın').click();
  await kaynagiAc(page, 'notlar');
  await expect(kayitliNot(page, 'Fiyat sordu.')).toHaveCount(1);
});

test('saat o sırada dolarsa en yakın boş saatler görünür', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await musteriyiKaydet(page);
  await dugme(page, 'Randevu verin').click();
  await secenek(page, 'Ziyaret').click();
  await secenek(page, /^Yarın/).click();
  await dugme(page, '10.30').click();
  await soru(page, 'Randevu doğru mu?');
  // Aynı temsilcinin öteki adayına aynı saat verilir. Saat bu yüzden gerçekten dolar.
  const durum = await page.evaluate(async () => {
    const taslak = Object.entries(window.localStorage).find(([ad]) => ad.startsWith('sp:saha:'));
    const { tarih } = (
      JSON.parse(taslak?.[1] ?? '{}') as { taslak: { randevu: { tarih: string } } }
    ).taslak.randevu;
    const yanit = await fetch('/api/v1/crm/adaylar/ADY-0001/randevu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'sinama-anahtari-1' },
      body: JSON.stringify({ tur: 'ziyaret', tarih, saat: '10:30' }),
    });
    return yanit.status;
  });
  expect(durum).toBe(201);
  await dugme(page, 'Randevuyu kaydedin').click();
  await expect(page.getByText('Saat 10.30 az önce doldu. Başka bir saat seçin.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'En yakın boş saatler' })).toBeVisible();
  await expect(dugme(page, '10.30')).toHaveCount(0);
  await yerlesimiDenetle(page);
  await axeDenetle(page);
});

test('sayfa yenilenince yazılan durur', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz');
  await page.reload();
  await yenidenCizilmeyiBekle(page);
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Deniz');
  await expect(page.getByText('Yarım kalan kaydınız açıldı.')).toBeVisible();
  await yerlesimiDenetle(page);
  await dugme(page, 'Geri dönün').click();
  await expect(numara(page)).toHaveValue('555 010 20 30');
});

test('büyük fotoğraf küçülür, konumu silinir ve kayda eklenir', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await soru(page, 'Kartvizit var mı?');
  const png = await page.evaluate(() => {
    const tuval = document.createElement('canvas');
    tuval.width = 3000;
    tuval.height = 2000;
    tuval.getContext('2d')?.fillRect(0, 0, 3000, 1000);
    return tuval.toDataURL('image/png').split(',')[1] ?? '';
  });
  const girdi = page.locator('input[type="file"][capture="environment"]').first();
  await expect(girdi).toHaveAttribute('accept', 'image/*');
  await cek(page, 'Kartın ön yüzünü çekin', Buffer.from(png, 'base64'));
  await soru(page, 'Kartın arkası dolu mu?');
  const resim = page.getByRole('button', { name: '1. kartın ön yüzünü büyütün' }).locator('img');
  await expect(resim).toBeVisible();
  expect(await resim.evaluate((o: HTMLImageElement) => o.naturalWidth)).toBe(1400);
  await yerlesimiDenetle(page);
  await dugme(page, 'Bilgileri kontrol edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await page.getByRole('textbox', { name: 'Telefon' }).pressSequentially('5550102030');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await soru(page, 'Kayıt tamam');
  await dugme(page, 'Kaydı açın').click();
  await kaynagiAc(page, 'kisiler');
  await dugme(page, 'Kartviziti açın: Deniz Örnek').click();
  await expect(page.getByRole('img', { name: 'Deniz Örnek kartının ön yüzü' })).toBeVisible();
});

test('320 × 480: kart okunur, alanlar dolar ve kişi görüp kaydeder', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await kartCevabi(page, KART);
  await expect(page.getByText(/yapay zekâ hizmetine gider/)).toBeVisible();
  const foto = await kartFotografi(page);
  expect(foto.toString('latin1')).toContain('GizliKonum');
  await cek(page, 'Kartın ön yüzünü çekin', foto);
  await soru(page, 'Kartın arkası dolu mu?');
  // Fotoğraf yeniden çizilir. Konum bilgisi cihazdan çıkmaz.
  const [giden = ''] = await saklananFotograflar(page);
  expect(giden.length).toBeGreaterThan(1000);
  expect(giden).not.toContain('GizliKonum');
  await dugme(page, 'Bilgileri kontrol edin').click();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı');
  await expect(page.getByRole('textbox', { name: 'Telefon' })).toHaveValue('555 999 88 77');
  await expect(page.getByRole('textbox', { name: 'Görevi' })).toHaveValue('Satın Alma Müdürü');
  await expect(page.getByRole('textbox', { name: 'E-posta' })).toHaveValue('ege@ornek.test');
  await expect(page.getByText('Karttan okundu.')).toHaveCount(5);
  await yerlesimiDenetle(page);
  await sahaOlculeri(page);
  await axeDenetle(page);
  expect(await anaDugmeSayisi(page)).toBe(1);
  await goruntude(page, 'Müşteriyi kaydedin');

  await dugme(page, 'Bunları nota ekleyin').click();
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await expect(page.getByRole('textbox', { name: 'Notunuz' })).toHaveValue(
    'İstoç 5. Ada No 12, İstanbul, kart.ornek.test',
  );
});

test('örnek veride kart okunmuş gibi görünmez, elle giriş sürer', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await cek(page, 'Kartın ön yüzünü çekin', await kartFotografi(page));
  await expect(page.getByText('Örnek veride kart okunmaz. Bilgileri elle yazın.')).toBeVisible();
  await dugme(page, 'Bilgileri kontrol edin').click();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('');
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await page.getByRole('textbox', { name: 'Telefon' }).pressSequentially('5550102030');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
});

test('masaüstünde akış yalnız klavyeyle biter', async ({ page, browserName }) => {
  // Safari düğmelere Tab ile gitmez. Alt (Option) ile Tab bütün öğeleri gezer.
  const ileri = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const git = async (ad: string | RegExp, oge = dugme(page, ad).first()) => {
    await oge.waitFor();
    for (let i = 0; i < 40; i += 1) {
      if (await oge.evaluate((o) => o === document.activeElement)) return;
      await page.keyboard.press(ileri);
    }
    throw new Error(`"${String(ad)}" düğmesine klavyeyle ulaşılamadı.`);
  };
  /** Gruba Tab, grubun içindeki satıra aşağı ok gider. */
  const secenegeGit = async (ad: string | RegExp) => {
    await git('ilk seçenek', page.getByRole('radio').first());
    for (let i = 0; i < 10; i += 1) {
      if (await secenek(page, ad).evaluate((o) => o === document.activeElement)) return;
      await page.keyboard.press('ArrowDown');
    }
    throw new Error(`"${String(ad)}" seçeneğine okla ulaşılamadı.`);
  };
  await ac(page, YOL, { rol: 'ortak', genislik: { width: 1440, height: 900 } });
  await git('Telefon numarası', numara(page));
  await page.keyboard.type('5550102030');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toBeFocused();
  await page.keyboard.type('Deniz Örnek');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await soru(page, 'Ne konuştunuz?');
  await git('Fiyat sordu.', onay(page, 'Fiyat sordu.'));
  await page.keyboard.press('Space');
  await expect(onay(page, 'Fiyat sordu.')).toBeChecked();
  await git('Randevu verin');
  await page.keyboard.press('Enter');
  await secenegeGit('Ziyaret');
  await page.keyboard.press('Enter');
  await soru(page, 'Hangi gün?');
  await secenegeGit(/^Yarın/);
  await page.keyboard.press('Enter');
  await git('10.30');
  await page.keyboard.press('Enter');
  await soru(page, 'Randevu doğru mu?');
  await yerlesimiDenetle(page);
  await axeDenetle(page);
  await git('Randevuyu kaydedin');
  await page.keyboard.press('Enter');
  await soru(page, 'Kayıt tamam');
});

for (const genislik of GENISLIKLER) {
  test(`${genislik.ad}: adımlar taşmaz ve ana düğme görünür`, async ({ page }) => {
    await ac(page, YOL, { rol: 'ortak', genislik });
    await expect(numara(page)).toBeVisible();
    await yerlesimiDenetle(page);
    await goruntude(page, 'Kartın ön yüzünü çekin');
    await musteriyiKaydet(page);
    await onay(page, 'Fiyat sordu.').click();
    await yerlesimiDenetle(page);
    await dugme(page, 'Randevu verin').click();
    await secenek(page, 'Ziyaret').click();
    await yerlesimiDenetle(page);
    await dugme(page, 'Başka gün seçin').click();
    await yerlesimiDenetle(page);
    await secenek(page, /^Yarın/).click();
    await expect(dugme(page, '10.30')).toBeVisible();
    await yerlesimiDenetle(page);
    await dugme(page, '10.30').click();
    await goruntude(page, 'Randevuyu kaydedin');
  });
}
