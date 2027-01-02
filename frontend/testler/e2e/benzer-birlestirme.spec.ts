import { expect, test, type Page } from '@playwright/test';
import { kaynagiAc } from './akisYardimci';
import { metinKontrastlari } from './temaYardimci';
import { ac, axeDenetle, IPHONE4, yerlesimiDenetle } from './yonetimYardimci';

/**
 * Kabul cümlesi: Kullanıcı benzer kayıt uyarısından tek tıkla birleştirir. Bilgiler çakışırsa iki
 * değeri yan yana görür ve seçer. Hata olunca yazdıkları kaybolmaz. Çift tıklama tek istek gönderir.
 */
const MASAUSTU = { ad: '1440x900', width: 1440, height: 900 } as const;
const RESIM = process.env.E2E_RESIM ?? 'test-results/benzer-birlestirme';

declare global {
  interface Window {
    birlestirmeSayisi: number;
    birlestirmeKopuk: boolean;
    /** Doğruysa iş yapılır ama yanıt kaybolur. */
    yanitKayip: boolean;
  }
}

/** Birleştirme isteklerini sayar. `birlestirmeKopuk` doğruysa benzer kayıt istekleri ağ hatası verir. */
async function istekleriSay(page: Page) {
  await page.addInitScript(() => {
    window.birlestirmeSayisi = 0;
    window.birlestirmeKopuk = false;
    window.yanitKayip = false;
    const asil = window.fetch.bind(window);
    window.fetch = (girdi, secenekler) => {
      const adres = girdi instanceof Request ? girdi.url : String(girdi);
      if (!adres.includes('/crm/benzer/')) return asil(girdi, secenekler);
      if (adres.endsWith('/birlestir')) window.birlestirmeSayisi += 1;
      if (window.yanitKayip && adres.endsWith('/birlestir')) {
        return asil(girdi, secenekler).then(() => {
          throw new TypeError('Ağ hatası');
        });
      }
      return window.birlestirmeKopuk
        ? Promise.reject(new TypeError('Ağ hatası'))
        : asil(girdi, secenekler);
    };
  });
}
const istekSayisi = (page: Page) => page.evaluate(() => window.birlestirmeSayisi);

const BIRLESEN = 'İstanbul, Bağcılar, HESKOOP';

/** Karşılaştırma yanıtında iki bölge birbirini tamamlar. Bölgeleri birleştiren kuralı birim testleri dener. */
async function bolgeleriBirlestir(page: Page) {
  await page.addInitScript((birlesen) => {
    const asil = window.fetch.bind(window);
    window.fetch = async (girdi, secenekler) => {
      const yanit = await asil(girdi, secenekler);
      const adres = girdi instanceof Request ? girdi.url : String(girdi);
      if (!/karsilastir/.test(adres) || !yanit.ok) return yanit;
      const govde = (await yanit.json()) as { alanlar: { kod: string }[]; cakisanlar?: string[] };
      const alan = {
        kod: 'sehir',
        ad: 'Bölge',
        degerler: ['İstanbul, Bağcılar', 'İstanbul, HESKOOP'],
        yalniz_kalan: false,
        zorunlu_kod: null,
        onerilen_kod: null,
        birlesen,
        aciklama: null,
      };
      const alanlar = [...govde.alanlar.filter((a) => a.kod !== 'sehir'), alan];
      const cakisanlar = govde.cakisanlar?.filter((kod) => kod !== 'sehir');
      return Response.json({ ...govde, alanlar, ...(cakisanlar ? { cakisanlar } : {}) });
    };
  }, BIRLESEN);
}

/** Hareketler bitince resim alır. */
async function resimAl(page: Page, ad: string) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
  await page.screenshot({ path: `${RESIM}/${ad}.png` });
}

async function yeniAdayYaz(page: Page, ad: string, sehir = 'Bursa') {
  await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill(ad);
  await page.getByRole('textbox', { name: /E-posta/ }).fill('aday02@ornek.test');
  await page.getByRole('combobox', { name: 'Şehir' }).fill(sehir);
  await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
  await page.locator('.ant-select-dropdown:visible').getByTitle('Tavsiye').click();
  await page.getByRole('button', { name: 'Adayı kaydedin', exact: true }).click();
  // Uyarı uzun formun altındadır. Sayfa kendiliğinden uyarıya kayar.
  await expect(page.getByText('Önce bu kayıtlara bakın.')).toBeInViewport();
}

for (const ekran of [IPHONE4, MASAUSTU]) {
  for (const tema of ['light', 'dark'] as const) {
    const ek = `${ekran.ad}-${tema === 'light' ? 'acik' : 'koyu'}`;
    test.describe(`benzer kayıtla birleştirme, ${ek}`, () => {
      test.use({ colorScheme: tema });
      test.beforeEach(({ page }) => istekleriSay(page));

      test('çakışma yoksa tek tıklama yeter, çift tıklama tek istek gönderir', async ({ page }) => {
        await ac(page, '/crm/adaylar/yeni', { rol: 'ortak', genislik: ekran });
        // Kayıt bu şehri zaten taşır. Bu yüzden soru çıkmaz, ilçesi ve iş merkezi de silinmez.
        await yeniAdayYaz(page, 'Mehmet Öztürk', 'İstanbul');
        const secenek = page.locator('[data-parca="birlestirme"]');
        const dugme = secenek.getByRole('button', { name: /Bu kayıtla birleştirin/ });
        await expect(secenek).toContainText('kaydı kalır. Yeni kayıt açılmaz.');
        await expect(secenek).toContainText('Bu işlem geri alınmaz.');
        await secenek.scrollIntoViewIfNeeded();
        await resimAl(page, `uyari-${ek}`);
        await yerlesimiDenetle(page);
        // Üst çubuğun yarısını örttüğü alanı axe küçük hedef sayar. Bu yüzden sayfa başa alınır.
        await page.evaluate(() => window.scrollTo(0, 0));
        await axeDenetle(page);
        const soluk = (await metinKontrastlari(page, '[data-parca="birlestirme"]')).filter(
          (y) => y.oran < 4.5,
        );
        expect(soluk).toEqual([]);
        await dugme.dblclick();
        const sonuc = page.locator('[data-parca="birlestirme-sonucu"]');
        await expect(sonuc).toContainText('Yeni kayıt açılmadı.');
        await expect(sonuc).toBeInViewport();
        await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
        const bilgiler = await kaynagiAc(page, 'bilgiler');
        for (const yer of ['İstanbul', 'Bağcılar', 'İSTOÇ']) {
          await expect(bilgiler.getByText(yer).first()).toBeVisible();
        }
        expect(await istekSayisi(page)).toBe(1);
        await resimAl(page, `sonuc-${ek}`);
        await yerlesimiDenetle(page);
      });

      test('farklı bölge tek soruda sorulur, üç bilgi birlikte kalır', async ({ page }) => {
        await ac(page, '/crm/adaylar/yeni', { rol: 'ortak', genislik: ekran });
        await yeniAdayYaz(page, 'Mehmet Öztürk');
        await expect(page.locator('[data-parca="birlestirme"]')).toContainText('farklı: Bölge.');
        await page.getByRole('button', { name: /Bu kayıtla birleştirin/ }).click();
        const pencere = page.getByRole('dialog', { name: 'Kalacak bilgileri seçin' });
        const bolge = pencere.getByRole('radiogroup', { name: /^Bölge/ });
        await expect(bolge).toContainText('İstanbul, Bağcılar, İSTOÇ');
        await bolge.getByRole('radio', { name: /Bursa/ }).check();
        await bolge.scrollIntoViewIfNeeded();
        await resimAl(page, `bolge-${ek}`);
        await yerlesimiDenetle(page);
        await axeDenetle(page);
        await pencere.getByRole('button', { name: /birleştirin/i }).click();
        await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
        const bilgiler = await kaynagiAc(page, 'bilgiler');
        await expect(bilgiler.getByText('Bursa').first()).toBeVisible();
        // Eski şehrin ilçesi ve iş merkezi yeni şehrin yanında kalmaz.
        await expect(page.getByText('Bağcılar')).toHaveCount(0);
      });

      test('çelişmeyen bölgede soru çıkmaz, uyarı eklenen bilgiyi yazar', async ({ page }) => {
        await bolgeleriBirlestir(page);
        await ac(page, '/crm/adaylar/yeni', { rol: 'ortak', genislik: ekran });
        await yeniAdayYaz(page, 'Mehmet Öztürk', 'İstanbul');
        const secenek = page.locator('[data-parca="birlestirme"]');
        await expect(secenek).toContainText('ekler: Bölge (HESKOOP).');
        await expect(secenek).not.toContainText('iki yerde farklı');
        await secenek.scrollIntoViewIfNeeded();
        await resimAl(page, `birlesen-uyari-${ek}`);
        await yerlesimiDenetle(page);
      });

      test('mükerrer kayıtlarda çelişmeyen bölge sorulmaz, kaybolacak diye yazmaz', async ({
        page,
      }) => {
        await bolgeleriBirlestir(page);
        await ac(page, '/crm/mukerrerler', { rol: 'ag-lideri', genislik: ekran });
        await page.getByRole('button', { name: 'KRM-0005 ile karşılaştırın: KRM-0009' }).click();
        const pencere = page.getByRole('dialog');
        const birlesenler = pencere.locator('[data-parca="birlesenler"]');
        await expect(birlesenler).toContainText(BIRLESEN);
        await expect(pencere.getByRole('radiogroup', { name: /^Bölge/ })).toHaveCount(0);
        await birlesenler.scrollIntoViewIfNeeded();
        await resimAl(page, `birlesen-secim-${ek}`);
        await yerlesimiDenetle(page);
        await axeDenetle(page);
        await pencere.getByRole('button', { name: 'Devam edin' }).click();
        const kaybolacak = pencere
          .getByRole('heading', { name: 'Kaybolacak bilgiler' })
          .locator('xpath=..');
        await expect(kaybolacak).toBeVisible();
        await expect(kaybolacak).not.toContainText('Bölge');
        await kaybolacak.scrollIntoViewIfNeeded();
        await resimAl(page, `birlesen-onay-${ek}`);
        await yerlesimiDenetle(page);
        await axeDenetle(page);
      });

      test('çakışan bilgiler klavyeyle seçilir, hata sonrası form kalır', async ({ page }) => {
        await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: ekran });
        await page.getByRole('button', { name: 'Adayı düzenleyin' }).click();
        const cekmece = page.getByRole('dialog', { name: 'Adayı düzenleyin' });
        const eposta = cekmece.getByRole('textbox', { name: 'E-posta' });
        await eposta.fill('aday02@ornek.test');
        await cekmece.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
        const dugme = cekmece.getByRole('button', { name: /Bu kayıtla birleştirin/ });
        await expect(dugme).toBeEnabled();
        await dugme.scrollIntoViewIfNeeded();
        await resimAl(page, `duzenleme-uyari-${ek}`);
        await yerlesimiDenetle(page);

        await dugme.focus();
        await page.keyboard.press('Enter');
        const pencere = page.getByRole('dialog', { name: 'Kalacak bilgileri seçin' });
        const ad = pencere.getByRole('radiogroup', { name: /^Ad/ });
        await expect(ad).toBeVisible();
        const onayla = pencere.getByRole('button', { name: 'Kayıtları birleştirin' });
        await onayla.click({ trial: true });
        await expect(onayla).toBeInViewport();
        await resimAl(page, `pencere-${ek}`);
        await yerlesimiDenetle(page);
        await axeDenetle(page);
        // Ok tuşu öteki değeri seçer.
        await ad.getByRole('radio').first().focus();
        await page.keyboard.press('ArrowDown');
        await expect(ad.getByRole('radio').last()).toBeChecked();
        await page.evaluate(() => {
          window.birlestirmeKopuk = true;
        });
        await onayla.focus();
        await page.keyboard.press('Enter');
        await expect(pencere.getByRole('alert')).toBeInViewport();
        await expect(ad.getByRole('radio').last()).toBeChecked();
        await resimAl(page, `hata-${ek}`);

        // Escape pencereyi kapatır. Odak düğmeye döner, formda yazılanlar durur.
        await page.keyboard.press('Escape');
        await expect(pencere).toBeHidden();
        await expect(dugme).toBeFocused();
        await expect(eposta).toHaveValue('aday02@ornek.test');
        expect(await istekSayisi(page)).toBe(1);
      });

      test('düzenlenen aday hatadan sonra öteki kayıtla birleşir', async ({ page }) => {
        await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: ekran });
        await page.getByRole('button', { name: 'Adayı düzenleyin' }).click();
        const cekmece = page.getByRole('dialog', { name: 'Adayı düzenleyin' });
        await cekmece.getByRole('textbox', { name: 'E-posta' }).fill('aday02@ornek.test');
        await cekmece.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
        const dugme = cekmece.getByRole('button', { name: /Bu kayıtla birleştirin/ });
        await dugme.click();
        const pencere = page.getByRole('dialog', { name: 'Kalacak bilgileri seçin' });
        const onayla = pencere.getByRole('button', { name: 'Kayıtları birleştirin' });
        await page.evaluate(() => {
          window.birlestirmeKopuk = true;
        });
        await onayla.click();
        await expect(pencere.getByRole('alert')).toBeInViewport();
        await page.keyboard.press('Escape');
        await expect(dugme).toBeFocused();

        await page.evaluate(() => {
          window.birlestirmeKopuk = false;
        });
        await page.keyboard.press('Enter');
        // Düzenlenen aday kalırsa sayfa değişmez, çekmece kapanır.
        await pencere.getByRole('radio', { name: /ADY-0002/ }).check();
        await onayla.click();
        const sonuc = page.locator('[data-parca="birlestirme-sonucu"]');
        await expect(sonuc).toContainText('İki adayı birleştirdiniz.');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
        await expect(sonuc).toBeInViewport();
        await expect(page.getByText('Bu kayıt bulunamadı.')).toHaveCount(0);
        expect(await istekSayisi(page)).toBe(2);
        await resimAl(page, `duzenleme-sonuc-${ek}`);
      });
    });
  }
}

test('düzenlenen aday kalırsa sonuç aynı sayfada görünür', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: IPHONE4 });
  await page.getByRole('button', { name: 'Adayı düzenleyin' }).click();
  const cekmece = page.getByRole('dialog', { name: 'Adayı düzenleyin' });
  await cekmece.getByRole('textbox', { name: 'E-posta' }).fill('aday01@ornek.test');
  await cekmece.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
  await cekmece.getByRole('button', { name: /Bu kayıtla birleştirin/ }).click();
  const pencere = page.getByRole('dialog', { name: 'Kalacak bilgileri seçin' });
  await pencere.getByRole('radio', { name: /ADY-0002/ }).check();
  await pencere.getByRole('button', { name: 'Kayıtları birleştirin' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
  await expect(page.locator('[data-parca="birlestirme-sonucu"]')).toBeInViewport();
});

/**
 * Açık çekmecedeki ve penceredeki her yazıyı iki kat büyütür. Yazı ölçüleri pikseldir, kök yazı boyutu onları değiştirmez.
 * Sonradan açılan pencere için yeniden çağrılır. Büyüyen öğe ikinci kez büyümez.
 */
const yaziyiIkiKatYap = (page: Page) =>
  page.evaluate(() => {
    const ogeler = [
      ...document.querySelectorAll<HTMLElement>('[role="dialog"] *:not([data-iki-kat])'),
    ].filter((oge) => !oge.closest('svg'));
    const olculer = ogeler.map((oge) => {
      const { fontSize, lineHeight } = getComputedStyle(oge);
      return { boyut: parseFloat(fontSize), satir: parseFloat(lineHeight) };
    });
    ogeler.forEach((oge, sira) => {
      const { boyut, satir } = olculer[sira];
      oge.dataset.ikiKat = '';
      oge.style.setProperty('font-size', `${String(boyut * 2)}px`, 'important');
      if (satir) oge.style.setProperty('line-height', String(satir / boyut), 'important');
    });
  });

/** İki satıra bölünen kayıt kodları. Örneğin satır sonunda kalan “ADY-”. */
const bolunenKodlar = (page: Page) =>
  page.evaluate(() => {
    const bolunen: string[] = [];
    for (const kok of document.querySelectorAll('[data-parca="birlestirme"], [role="dialog"]')) {
      const gezgin = document.createTreeWalker(kok, NodeFilter.SHOW_TEXT);
      while (gezgin.nextNode()) {
        const dugum = gezgin.currentNode;
        for (const eslesme of (dugum.textContent ?? '').matchAll(/[A-Z]{3}-\d+/g)) {
          const aralik = document.createRange();
          aralik.setStart(dugum, eslesme.index);
          aralik.setEnd(dugum, eslesme.index + eslesme[0].length);
          const satirlar = new Set([...aralik.getClientRects()].map((k) => Math.round(k.top)));
          if (satirlar.size > 1) bolunen.push(eslesme[0]);
        }
      }
    }
    return bolunen;
  });

/** Çekmecede ve pencerede yana taşan ya da ekranın dışında kalan öğeler. */
const yanaTasanlar = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="dialog"] *')]
      .filter((oge) => {
        const kutu = oge.getBoundingClientRect();
        return kutu.width > 1 && !oge.closest('svg') && kutu.right > window.innerWidth + 1;
      })
      .map((oge) => `${oge.tagName}.${oge.className} ${(oge.textContent ?? '').slice(0, 40)}`),
  );

/** Adayı düzenler ve e-postasını öteki adayınkiyle değiştirir. Uyarı çıkana kadar bekler. */
async function duzenleyipKaydet(
  page: Page,
  kod: string,
  eposta: string,
  once: () => Promise<void> = () => Promise.resolve(),
) {
  await ac(page, `/crm/adaylar/${kod}`, { rol: 'ortak', genislik: IPHONE4 });
  await once();
  await page.getByRole('button', { name: 'Adayı düzenleyin' }).click();
  const cekmece = page.getByRole('dialog', { name: 'Adayı düzenleyin' });
  await cekmece.getByRole('textbox', { name: 'E-posta' }).fill(eposta);
  await cekmece.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
  const dugme = cekmece.getByRole('button', { name: /Bu kayıtla birleştirin/ });
  await expect(dugme).toBeEnabled({ timeout: 15_000 });
  return { cekmece, dugme };
}
const secimPenceresi = (page: Page) =>
  page.getByRole('dialog', { name: 'Kalacak bilgileri seçin' });

/** Öğe bütünüyle kapsayanın içindeyse ve üstü örtülü değilse doğrudur. */
const kaydirmadanOkunur = (page: Page, metin: string | RegExp) =>
  expect(secimPenceresi(page).getByText(metin).first()).toBeInViewport({ ratio: 1 });

for (const tema of ['light', 'dark'] as const) {
  const ek = tema === 'light' ? 'acik' : 'koyu';
  test.describe(`benzer kayıt, 320x480, ${ek}`, () => {
    test.use({ colorScheme: tema });
    test.beforeEach(({ page }) => istekleriSay(page));

    test('kalan ve silinen kayıt kaydırmadan okunur, Tab ile odak görünür', async ({
      page,
      browserName,
    }) => {
      const { dugme } = await duzenleyipKaydet(page, 'ADY-0001', 'aday02@ornek.test');
      await dugme.click();
      await secimPenceresi(page)
        .getByRole('button', { name: 'Kayıtları birleştirin' })
        .click({ trial: true });
      await kaydirmadanOkunur(page, 'Bu işlem geri alınmaz.');
      await kaydirmadanOkunur(page, 'Bu kayıt kalır.');
      await kaydirmadanOkunur(page, 'Sistem bu kaydı siler.');
      expect(await bolunenKodlar(page), 'kayıt kodu satır sonunda bölünmemeli').toEqual([]);
      await page.keyboard.press('Escape');
      await expect(secimPenceresi(page)).toBeHidden();
      // Tab klavye modunu açar. Bağlantıdan sonraki durak birleştirme düğmesidir.
      await page.getByRole('link', { name: 'Mehmet Öztürk kaydını açın' }).focus();
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(dugme).toBeFocused();
      await expect(dugme).toBeInViewport({ ratio: 1 });
      // Gösterge düğmenin altındaki düz çizgidir. Düğmeyi çevrelemez.
      const odak = await dugme.evaluate((oge) => {
        const { outlineStyle, boxShadow } = getComputedStyle(oge);
        return { halka: outlineStyle, golge: boxShadow };
      });
      expect(odak.halka).toBe('none');
      expect(odak.golge).toMatch(/ 0px [2-9]px 0px 0px$/);
      await resimAl(page, `odak-320x480-${ek}`);
    });

    test('Aramayın durumu değişecekse uyarıda ve pencerede yazar', async ({ page }) => {
      // Yeni aday aranmak istemez. Eski aday düzenlenir, kalan aday odur.
      const { dugme } = await duzenleyipKaydet(page, 'ADY-0001', 'aday02@ornek.test', () =>
        page.evaluate(async () => {
          const yanit = await fetch('/api/v1/crm/adaylar/ADY-0002/durum', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ grup: 'arama', durum: 'aramayin', cevaplar: {}, surum: '1' }),
          });
          if (!yanit.ok) throw new Error(`Durum değişmedi: ${String(yanit.status)}`);
        }),
      );
      const cumle = /Kalan kayıtta Durum “[^”]*Aramayın” olur\. Bu müşteri aranmak istemiyor\./;
      const uyarida = page.locator('[data-parca="birlestirme"]').getByText(cumle);
      await uyarida.scrollIntoViewIfNeeded();
      await expect(uyarida).toBeInViewport({ ratio: 1 });
      await resimAl(page, `aramayin-320x480-${ek}`);
      await dugme.click();
      const pencerede = secimPenceresi(page).getByText(cumle);
      await pencerede.scrollIntoViewIfNeeded();
      await expect(pencerede).toBeInViewport({ ratio: 1 });
      await resimAl(page, `aramayin-pencere-320x480-${ek}`);
      await yerlesimiDenetle(page);
    });

    test('yazı iki kat büyüyünce uyarı ve pencere kullanılır', async ({ page }) => {
      const { dugme } = await duzenleyipKaydet(page, 'ADY-0001', 'aday02@ornek.test');
      await yaziyiIkiKatYap(page);
      await dugme.scrollIntoViewIfNeeded();
      await expect(dugme).toBeInViewport({ ratio: 1 });
      expect(await yanaTasanlar(page)).toEqual([]);
      expect(await bolunenKodlar(page)).toEqual([]);
      await resimAl(page, `metin200-uyari-320x480-${ek}`);
      await dugme.click();
      const pencere = secimPenceresi(page);
      const onayla = pencere.getByRole('button', { name: 'Kayıtları birleştirin' });
      await onayla.click({ trial: true });
      await yaziyiIkiKatYap(page);
      await expect(onayla).toBeInViewport({ ratio: 1 });
      expect(await yanaTasanlar(page)).toEqual([]);
      expect(await bolunenKodlar(page)).toEqual([]);
      await resimAl(page, `metin200-pencere-320x480-${ek}`);
      const son = pencere.getByRole('radio', { name: /ADY-0002/ });
      await son.check();
      await expect(son).toBeInViewport();
      await onayla.click();
      await expect(page.locator('[data-parca="birlestirme-sonucu"]')).toContainText(
        'İki adayı birleştirdiniz.',
      );
    });

    test('yeni kişi formundan birleştirilir', async ({ page }) => {
      await ac(page, '/crm/kisiler/yeni', { rol: 'ortak', genislik: IPHONE4 });
      await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Selin Akın');
      await page.getByRole('textbox', { name: /E-posta/ }).fill('kisi01@ornek.test');
      await page.getByRole('button', { name: 'Kişiyi kaydedin' }).click();
      const dugme = page.getByRole('button', { name: /Bu kayıtla birleştirin/ });
      await dugme.scrollIntoViewIfNeeded();
      await yerlesimiDenetle(page);
      await resimAl(page, `kisi-uyari-320x480-${ek}`);
      await dugme.click();
      await expect(page).toHaveURL(/\/crm\/kisiler\/KSI-0001$/);
      await expect(page.getByText('Yeni kayıt açılmadı.')).toBeInViewport();
    });

    test('yeni kurum formundan birleştirilir', async ({ page }) => {
      await ac(page, '/crm/kurumlar/yeni', { rol: 'ortak', genislik: IPHONE4 });
      await page.getByRole('textbox', { name: /Kurumun adı/ }).fill('Akın Mobilya');
      await page.getByRole('textbox', { name: /Sektör/ }).fill('Mobilya');
      await page.getByRole('combobox', { name: 'Şehir' }).fill('Bursa');
      await page.getByRole('button', { name: 'Kurumu kaydedin' }).click();
      const dugme = page.getByRole('button', { name: /Bu kayıtla birleştirin/ });
      await dugme.scrollIntoViewIfNeeded();
      await yerlesimiDenetle(page);
      await resimAl(page, `kurum-uyari-320x480-${ek}`);
      await dugme.click();
      await expect(page).toHaveURL(/\/crm\/kurumlar\/KRM-0001$/);
      await expect(page.getByText('Yeni kayıt açılmadı.')).toBeInViewport();
    });
  });
}

test('çevrimdışıyken hata görünür, pencere kapanır, form dolu kalır', async ({ page, context }) => {
  await istekleriSay(page);
  const { cekmece, dugme } = await duzenleyipKaydet(page, 'ADY-0001', 'aday02@ornek.test');
  await dugme.click();
  const pencere = secimPenceresi(page);
  await expect(pencere.getByRole('radiogroup').first()).toBeVisible();
  // Örnek sunucu tarayıcının içindedir ve çevrimdışıyken de yanıt verir. İstek bu yüzden ayrıca kesilir.
  await context.setOffline(true);
  await page.evaluate(() => {
    window.birlestirmeKopuk = true;
  });
  await pencere.getByRole('button', { name: 'Kayıtları birleştirin' }).click();
  await expect(pencere.getByRole('alert')).toBeInViewport();
  await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
  await expect(pencere).toBeHidden();
  await expect(cekmece.getByRole('textbox', { name: 'E-posta' })).toHaveValue('aday02@ornek.test');
  await expect(cekmece.getByRole('button', { name: 'Yine de kaydedin' })).toBeEnabled();
  await context.setOffline(false);
});

test('yanıt kaybolursa sonucun bilinmediği yazar, kalan kayıt yeni sekmede açılır', async ({
  page,
}) => {
  await istekleriSay(page);
  const { cekmece, dugme } = await duzenleyipKaydet(page, 'ADY-0002', 'aday01@ornek.test');
  await dugme.click();
  const pencere = secimPenceresi(page);
  await pencere.getByRole('radio', { name: /ADY-0002/ }).check();
  await page.evaluate(() => {
    window.yanitKayip = true;
  });
  await pencere.getByRole('button', { name: 'Kayıtları birleştirin' }).click();
  await expect(pencere.getByRole('alert')).toContainText('Kayıtlar birleşmiş olabilir.');
  await expect(pencere.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await resimAl(page, 'belirsiz-pencere-320x480-acik');
  await yerlesimiDenetle(page);
  await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
  await expect(pencere).toBeHidden();
  const baglanti = cekmece.getByRole('link', { name: /ADY-0002 kaydını yeni sekmede açın/ });
  await baglanti.scrollIntoViewIfNeeded();
  await resimAl(page, 'belirsiz-uyari-320x480-acik');
  const yeniSekme = page.waitForEvent('popup');
  await baglanti.click();
  await expect(await yeniSekme).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
  // Birleşme olmadıysa yazılanlar bu sekmede durur.
  await expect(cekmece.getByRole('textbox', { name: 'E-posta' })).toHaveValue('aday01@ornek.test');
});

test('aday bu arada değiştiyse birleştirme kapanır, yazılanlar durur', async ({ page }) => {
  await istekleriSay(page);
  const { cekmece, dugme } = await duzenleyipKaydet(page, 'ADY-0001', 'aday02@ornek.test');
  await page.evaluate(async () => {
    const yanit = await fetch('/api/v1/crm/adaylar/ADY-0001/durum', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grup: 'arama', durum: 'acmadi', cevaplar: {}, surum: '1' }),
    });
    if (!yanit.ok) throw new Error(`Aday değişmedi: ${String(yanit.status)}`);
  });
  await dugme.click();
  await secimPenceresi(page).getByRole('button', { name: 'Kayıtları birleştirin' }).click();
  const cumle = page.getByText('Siz yazarken bu aday değişti.');
  await expect(cumle.last()).toBeInViewport({ ratio: 1 });
  await page.getByRole('dialog').last().getByRole('button', { name: 'Vazgeçin' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(dugme).toHaveCount(0);
  await expect(cumle).toBeInViewport({ ratio: 1 });
  await expect(cumle).toBeFocused();
  await resimAl(page, 'aday-degisti-320x480-acik');
  await yerlesimiDenetle(page);
  await expect(cekmece.getByRole('textbox', { name: 'E-posta' })).toHaveValue('aday02@ornek.test');
});

test('sonuç iletisi sayfa yenilenince yinelenmez', async ({ page }) => {
  await ac(page, '/crm/kisiler/yeni', { rol: 'ortak', genislik: IPHONE4 });
  await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Selin Akın');
  await page.getByRole('textbox', { name: /E-posta/ }).fill('kisi01@ornek.test');
  await page.getByRole('button', { name: 'Kişiyi kaydedin' }).click();
  await page.getByRole('button', { name: /Bu kayıtla birleştirin/ }).click();
  await expect(page.locator('[data-parca="birlestirme-sonucu"]')).toBeFocused();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Selin Akın' }).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-parca="birlestirme-sonucu"]')).toHaveCount(0);
});
