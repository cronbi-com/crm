/**
 * Kabul cümlesi: Klavyeyle gezen kullanıcı odağın nerede olduğunu her zaman görür.
 *
 * Ekran ölçümünün WebKit bulguları:
 * - Ekrandan uzun bir bölge odak alınca çizgi bölgenin altında, ekranın dışında kalıyordu.
 * - Seçili sekmenin altındaki odak çizgisi açık temada 2,03:1, karanlık temada 1,22:1 kontrast veriyordu.
 *
 * Sınananlar (Chromium ve WebKit, iki tema):
 * - Seçili sekmenin odak çizgisi sekmenin dolgusunda en az 3:1 kontrast verir.
 * - Ekrandan uzun sekme paneli odak alınca çizgi panelin üst kenarındadır ve ekranın içindedir.
 * - Çizgi öğeyi çevrelemez: tek kenarda düz bir çizgidir.
 */
import { expect, test, type Page } from '@playwright/test';
import { durulmayiBekle } from './hareketOlcer';
import { kontrast, serittekiRenkPayi } from './temaYardimci';
import { ac, GENISLIKLER, IPHONE4, type Genislik } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

interface OdakOlcumu {
  /** Odak çizgisinin rengi. */
  cizgi: string;
  /** Çizgi öğenin üstünde mi (uzun bölge) yoksa altında mı? */
  ustte: boolean;
  /** Çizginin kalınlığı, piksel. */
  kalinlik: number;
  sol: number;
  genislik: number;
  /** Yatay kayma ve bulanıklık sıfır mı? Sıfırsa çizgi düzdür ve öğeyi çevrelemez. */
  duz: boolean;
  ust: number;
  alt: number;
  ekran: number;
}

/** Odaktaki öğenin çizgisini ölçer. `box-shadow` değeri "renk x y bulanıklık yayılma" biçimindedir. */
async function odagiOlc(page: Page): Promise<OdakOlcumu | null> {
  return page.evaluate(() => {
    const oge = document.activeElement;
    if (!oge || oge === document.body) return null;
    const golge = getComputedStyle(oge).boxShadow;
    const eslesme =
      /^(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px(\s+inset)?$/.exec(
        golge,
      );
    if (!eslesme) return null;
    const kutu = oge.getBoundingClientRect();
    return {
      cizgi: eslesme[1],
      ustte: Number(eslesme[3]) < 0,
      kalinlik: Math.abs(Number(eslesme[3])),
      sol: kutu.left,
      genislik: kutu.width,
      // Yatay kayma, bulanıklık ve yayılma sıfırdır. İç gölge de değildir: içerik onu örter.
      duz:
        Number(eslesme[2]) === 0 &&
        Number(eslesme[4]) === 0 &&
        Number(eslesme[5]) === 0 &&
        !eslesme[6],
      ust: kutu.top,
      alt: kutu.bottom,
      ekran: window.innerHeight,
    };
  });
}

/** Odak istenen öğeye gelene kadar Tab tuşuna basar. En çok 60 kez basar. */
async function odagaGit(page: Page, secici: string, herOge = false): Promise<boolean> {
  for (let i = 0; i < 80; i += 1) {
    // WebKit bağlantıları Tab ile atlar. Alt+Tab bütün öğelerde durur.
    await page.keyboard.press(herOge ? 'Alt+Tab' : 'Tab');
    const geldi = await page.evaluate((s) => document.activeElement?.matches(s) ?? false, secici);
    if (geldi) return true;
  }
  return false;
}

test('odak çizgisi ekranın alt kenarının altında kalmaz', async ({ page, browserName }) => {
  // Ekran ölçümünün bulgusu: tarayıcı odaklanan öğeyi ekranın alt kenarına yaslıyordu.
  // Çizgi öğenin altındadır. Öğe alt kenara yaslanınca çizgi ekranın dışında kalıyordu.
  await ac(page, '/musteriler', { rol: 'ortak', genislik: MASAUSTU });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await durulmayiBekle(page);
  const disarida: unknown[] = [];
  let cizgili = 0;
  for (let i = 0; i < 40; i += 1) {
    // WebKit bağlantıları Tab ile atlar. Alt+Tab bütün öğelerde durur.
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    const olcum = await odagiOlc(page);
    if (!olcum || olcum.ustte) continue;
    cizgili += 1;
    if (olcum.alt + olcum.kalinlik > olcum.ekran) disarida.push({ durak: i, ...olcum });
  }
  expect(cizgili, 'çizgili durak ölçülmeli').toBeGreaterThan(20);
  expect(disarida, 'her odak çizgisi ekranın içindedir').toEqual([]);
});

for (const [ad, genislik, yol] of [
  ['320 × 480', IPHONE4, '/crm/adaylar'],
  ['masaüstü', MASAUSTU, '/musteriler'],
] as const) {
  test(`${ad}: klavyeyle odaklanan öğe kabuğun çubuklarının altında kalmaz`, async ({
    page,
    browserName,
  }) => {
    // Öğe aşağıdan gelirse alt sekmelerin arkasında, yukarıdan gelirse üst çubuğun altında kalıyordu.
    // Tarayıcı çubukları bilmez. Kabuk çubuklarını `data-kabuk-cubugu` ile bildirir.
    test.setTimeout(90_000);
    await ac(page, yol, { rol: 'ortak', genislik });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const ortulenler: unknown[] = [];
    let olculen = 0;
    const olc = async (yon: string, durak: number) => {
      const sonuc = await page.evaluate(() => {
        const oge = document.activeElement;
        if (!oge || oge === document.body) return null;
        // Çubuğun kendi öğeleri ve açılır katmanlar bu ölçümün dışındadır.
        if (oge.closest('[data-kabuk-cubugu], .ant-drawer, .ant-modal, .ant-select-dropdown')) {
          return null;
        }
        // "Ana içeriğe geçin" bağlantısı çubukların üstüne çizilir. Kendi testi aşağıdadır.
        if (oge.matches('a[href="#ana-icerik"]')) return null;
        const kutu = oge.getBoundingClientRect();
        if (kutu.width === 0 || kutu.height === 0) return null;
        const golge = getComputedStyle(oge).boxShadow;
        const cizgi = /\s(-?[\d.]+)px\s+0px\s+0px(?!.*inset)/.exec(golge);
        const pay = cizgi ? Number(cizgi[1]) : 0;
        const ust = Math.min(kutu.top, kutu.top + pay);
        const alt = Math.max(kutu.bottom, kutu.bottom + pay);
        for (const cubuk of Array.from(document.querySelectorAll('[data-kabuk-cubugu]'))) {
          const konum = getComputedStyle(cubuk).position;
          if (konum !== 'sticky' && konum !== 'fixed') continue;
          const c = cubuk.getBoundingClientRect();
          const yatay = kutu.left < c.right - 1 && kutu.right > c.left + 1;
          const dikey = ust < c.bottom - 0.5 && alt > c.top + 0.5;
          if (yatay && dikey) {
            return {
              ortulu: true,
              cubuk: cubuk.getAttribute('data-kabuk-cubugu'),
              oge: `${oge.tagName} ${(oge.textContent ?? '').trim().slice(0, 30)}`,
              ust: Math.round(ust),
              alt: Math.round(alt),
              cubukKutusu: [Math.round(c.top), Math.round(c.bottom)],
            };
          }
        }
        return { ortulu: false };
      });
      if (!sonuc) return;
      olculen += 1;
      if (sonuc.ortulu) ortulenler.push({ yon, durak, ...sonuc });
    };
    for (let i = 0; i < 45; i += 1) {
      await page.keyboard.press(tus);
      await olc('ileri', i);
    }
    for (let i = 0; i < 45; i += 1) {
      await page.keyboard.press(`Shift+${tus}`);
      await olc('geri', i);
    }
    expect(olculen, 'içerikte durak ölçülmeli').toBeGreaterThan(20);
    expect(ortulenler, 'hiçbir odaklı öğe çubuğun altında kalmaz').toEqual([]);
  });
}

for (const [ad, genislik] of [
  ['320 × 480', IPHONE4],
  ['masaüstü', MASAUSTU],
] as const) {
  test(`${ad}: "Ana içeriğe geçin" bağlantısı ve odak çizgisi çubukların üstünde görünür`, async ({
    page,
    browserName,
  }) => {
    // Bağlantı sayfanın en üstünde açılır ve üst çubukla çakışabilir. Çubuk onu örtmemelidir.
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik });
    await durulmayiBekle(page);
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    const baglanti = page.getByRole('link', { name: 'Ana içeriğe geçin' });
    await expect(baglanti).toBeFocused();
    await expect(baglanti).toBeInViewport({ ratio: 1 });
    const ortulen = await baglanti.evaluate((oge) => {
      const k = oge.getBoundingClientRect();
      return [
        [k.left + 1, k.top + 1],
        [k.right - 1, k.top + 1],
        [k.left + 1, k.bottom - 1],
        [k.right - 1, k.bottom - 1],
        [k.left + k.width / 2, k.top + k.height / 2],
      ].filter(([x, y]) => document.elementFromPoint(x, y) !== oge).length;
    });
    expect(ortulen, 'bağlantının hiçbir köşesi örtülmez').toBe(0);
    const olcum = (await odagiOlc(page)) as OdakOlcumu;
    expect(olcum, 'bağlantının odak çizgisi vardır').not.toBeNull();
    const pay = await serittekiRenkPayi(
      page,
      { x: olcum.sol, y: olcum.alt, width: olcum.genislik, height: olcum.kalinlik },
      olcum.cizgi,
    );
    expect(pay, 'çizgi çubuğun üstüne boyanır').toBeGreaterThan(0.9);
  });
}

/** Sekmesi ve ekrandan uzun paneli olan sayfa. Arama listeyi tek satıra indirir, odak sekmeye çabuk gelir. */
const SEKMELI_SAYFA = '/yonetim/ortaklar/istoc-cozum-01?ara=istoc-cozum-01';

for (const tema of ['aydinlik', 'karanlik'] as const) {
  test.describe(`Odak çizgisi, ${tema} tema`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: tema === 'karanlik' ? 'dark' : 'light' });
      await ac(page, SEKMELI_SAYFA, { rol: 'sahip', genislik: MASAUSTU });
      await expect(page.getByRole('tab', { selected: true })).toBeVisible({ timeout: 15_000 });
      await durulmayiBekle(page);
    });

    test('seçili sekmenin odak çizgisi sekmenin dolgusunda en az 3:1 kontrast verir', async ({
      page,
    }) => {
      // Sekme listesinde odak seçili sekmeye gelir. Öteki sekmelere ok tuşuyla geçilir.
      expect(await odagaGit(page, '[role="tab"][aria-selected="true"]'), 'odak sekmeye gelir').toBe(
        true,
      );
      await expect(page.locator('html')).toHaveAttribute('data-klavye', 'acik');
      const olcum = await odagiOlc(page);
      expect(olcum, 'seçili sekmede odak çizgisi vardır').not.toBeNull();
      // Seçili sekmenin dolgusunu başparmak boyar.
      const dolgu = await page
        .locator('.ant-tabs-ink-bar')
        .first()
        .evaluate((oge) => getComputedStyle(oge).backgroundColor);
      const oran = kontrast(olcum?.cizgi ?? '', dolgu);
      expect(oran, `çizgi ${olcum?.cizgi}, dolgu ${dolgu}`).toBeGreaterThanOrEqual(3);
      expect(olcum?.duz, 'çizgi düzdür, öğeyi çevrelemez').toBe(true);
      expect(olcum?.kalinlik).toBeGreaterThanOrEqual(2);
    });

    for (const [ad, yol, secici] of [
      ['sekme paneli', SEKMELI_SAYFA, '[role="tabpanel"][tabindex="0"]'],
      ['tablo bölgesi', '/hakedis', '[role="region"][tabindex]'],
    ] as const) {
      test(`ekrandan uzun ${ad} odak alınca çizgi ekranın içinde görünür`, async ({
        page,
        browserName,
      }) => {
        if (yol !== SEKMELI_SAYFA) {
          await ac(page, yol, { rol: 'ortak', genislik: MASAUSTU });
          await durulmayiBekle(page);
        }
        const bolge = page.locator(secici).first();
        await expect(bolge).toBeVisible({ timeout: 15_000 });
        const boy = await bolge.evaluate((oge) => oge.getBoundingClientRect().height);
        expect(boy, 'bölge ekrandan uzundur').toBeGreaterThan(MASAUSTU.height);
        expect(await odagaGit(page, secici, browserName === 'webkit'), 'odak bölgeye gelir').toBe(
          true,
        );
        const olcum = await odagiOlc(page);
        expect(olcum, 'panelde odak çizgisi vardır').not.toBeNull();
        if (!olcum) return;
        // Çizgi panelin üstündedir. Alt kenar ekranın dışında kalsa da çizgi görünür.
        expect(olcum.ustte, 'çizgi bölgenin üstündedir').toBe(true);
        expect(olcum.duz).toBe(true);
        expect(olcum.ust - olcum.kalinlik, 'çizgi ekranın içindedir').toBeGreaterThanOrEqual(0);
        expect(olcum.ust).toBeLessThanOrEqual(olcum.ekran);
        // Çizgi gerçekten boyanır: şeridin piksellerinin çoğu odak rengindedir.
        // Yapışan üst çubuk ya da bölgenin içeriği çizgiyi örterse bu pay düşer.
        const pay = await serittekiRenkPayi(
          page,
          {
            x: Math.max(0, olcum.sol),
            // Bölgenin üst kenarı yarım piksele düşebilir. Şerit bir piksel yukarı ve aşağı taşar.
            y: Math.floor(olcum.ust - olcum.kalinlik) - 1,
            width: Math.min(olcum.genislik, MASAUSTU.width - Math.max(0, olcum.sol)),
            height: olcum.kalinlik + 2,
          },
          olcum.cizgi,
        );
        // En az iki tam satır bütün genişlikte boyanır.
        const boyananSatir = pay * (olcum.kalinlik + 2);
        expect(boyananSatir, 'çizginin boyanan satır sayısı').toBeGreaterThanOrEqual(
          (olcum.kalinlik - 1) * 0.95,
        );
        const zemin = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect(
          kontrast(olcum.cizgi, zemin),
          `çizgi ${olcum.cizgi}, zemin ${zemin}`,
        ).toBeGreaterThanOrEqual(3);
      });
    }
  });
}

for (const [ad, genislik] of [
  ['320 × 480', IPHONE4],
  ['masaüstü', MASAUSTU],
] as const) {
  for (const tema of ['light', 'dark'] as const) {
    test(`${ad}, ${tema}: "Gerekirse bakın" satırlarının hepsinde odak çizgisi görünür`, async ({
      page,
      browserName,
    }) => {
      // Liste taşanı kesince son satırın çizgisi hiç görünmüyordu. Satırın ince ayırıcısı da çizgiyi örtüyordu.
      await page.emulateMedia({ colorScheme: tema });
      await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik });
      const dugmeler = page.locator('[data-kaynak] h3 > button');
      await expect(dugmeler.first()).toBeVisible({ timeout: 15_000 });
      await durulmayiBekle(page);
      const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
      const adet = await dugmeler.count();
      expect(adet).toBeGreaterThan(2);
      await dugmeler.first().focus();
      await page.keyboard.press(`Shift+${tus}`);
      for (let i = 0; i < adet; i += 1) {
        await page.keyboard.press(tus);
        await expect(dugmeler.nth(i)).toBeFocused();
        await dugmeler.nth(i).evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
        await durulmayiBekle(page);
        const olcum = await odagiOlc(page);
        if (!olcum) throw new Error(`${String(i)}. satırda odak çizgisi yok`);
        const pay = await serittekiRenkPayi(
          page,
          { x: olcum.sol, y: olcum.alt, width: olcum.genislik, height: olcum.kalinlik },
          olcum.cizgi,
        );
        expect(pay, `${String(i)}. satırın çizgisi`).toBeGreaterThan(0.75);
      }
    });
  }
}
