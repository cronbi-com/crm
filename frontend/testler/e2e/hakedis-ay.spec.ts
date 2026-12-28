import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Ortak bir ayı açınca ayın adını, kazancını, durumunu ve ödeme gününü cümleyle görür.
 * Normal satırlar müşteri ve döneme göre gruplanır. Düzeltme ve geri alma satırları
 * ayrı bir bölümde durur. Her satırın numarası görünür.
 * Her satırın "Hesabını görün" bağlantısı tek tutar ekranına gider. Bağlantı adları birbirinden ayrılır.
 * Bordrolu ortak maaş ve primini, ücretsiz kullanım ortağı ödüllerini görür.
 * Ücretsiz kullanım ekranında hiç para sözü yazmaz. Ekran axe ile taranır ve klavyeyle gezilir. Ekran 320 pikselden başlayarak her
 * genişlikte taşmadan, 14 pikselden küçük metin olmadan ve 44 piksel hedeflerle açılır.
 */

// Paylaşılan geliştirme sunucusu başka ajanların testleriyle yüklü olabilir.
test.describe.configure({ timeout: 60_000 });

const BASLIK = 'Aylık hakediş';
const SORU = 'Bu ayki hakedişim nereden geldi?';
/** Yönetim ekibi ortağa yazılmış soruyu görmez. Kendi sorusunu görür. */
const SORU_PERSONEL = 'Bu ayki hakediş nereden geldi?';
const PERSONEL = new Set(['sahip', 'muhasebe', 'operasyon']);
const NEDEN = /^Hesabını görün/;
const GERI = '/hakedis?yil=2026';
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
/** `@axe-core/playwright` kendi `playwright-core` kopyasının `Page` türünü ister. */
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

async function axeDenetle(page: Page) {
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  const agir = sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
  expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
}

async function rolSec(page: Page, rol: string, ortak?: string) {
  await page.addInitScript(
    ([r, o]) => {
      localStorage.setItem('sp-ornek-rol', r);
      if (o) localStorage.setItem('sp-ornek-ortak', o);
      else localStorage.removeItem('sp-ornek-ortak');
    },
    [rol, ortak ?? ''] as const,
  );
}

async function ortakDenetimleri(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

async function basligiDenetle(page: Page) {
  const baslik = page.locator('h1');
  // Paylaşılan geliştirme sunucusu ilk açılışta yavaş olabilir.
  await expect(baslik).toHaveCount(1, { timeout: 40_000 });
  await expect(baslik).toHaveText(BASLIK);
  const rol = await page.evaluate(() => localStorage.getItem('sp-ornek-rol'));
  const soru = PERSONEL.has(rol ?? '') ? SORU_PERSONEL : SORU;
  await expect(page.getByText(soru, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bütün aylara dönün' })).toHaveAttribute(
    'href',
    GERI,
  );
}

test.describe('hakedis-ay 320 piksel önce', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('ortak Kasım 2026 ayını gruplanmış satırlarla ve geri alma bölümüyle görür', async ({
    page,
  }) => {
    await rolSec(page, 'ortak');
    await page.goto('/hakedis/2026-11');
    await basligiDenetle(page);
    const main = page.locator('main');
    await expect(main.getByRole('heading', { name: 'Kasım 2026' })).toBeVisible();
    await expect(main.getByText(/Kasım 2026 ayında .* kazandınız\./)).toBeVisible();
    await expect(main.getByText('Ödemeniz 31 Aralık 2026 Perşembe günü yapılacak.')).toBeVisible();
    await expect(main.getByText('Bu ayda 15 satır var.')).toBeVisible();
    await expect(main.getByText('Bu ay 4. seviyeye ulaştınız.')).toBeVisible();
    await expect(main.getByText('Oranınız %30 oldu.')).toBeVisible();

    const normal = main.locator('[data-bolum="satirlar"]');
    await expect(normal.locator('li[data-satir]')).toHaveCount(14);
    await expect(normal.getByRole('heading', { name: /Doğan Gıda/ })).toBeVisible();
    await expect(normal.getByRole('heading', { name: /Aksoy Ambalaj/ })).toContainText('İlk 12 ay');

    const duzeltme = main.getByRole('region', { name: 'Düzeltmeler ve geri almalar' });
    await expect(duzeltme).toBeVisible();
    await expect(duzeltme.locator('li[data-satir]')).toHaveCount(1);
    await expect(duzeltme.getByText('Geri alma', { exact: true })).toBeVisible();
    await expect(duzeltme.getByText('Bu satır 14. satırı geri alır.')).toBeVisible();
    await expect(duzeltme.getByText('−1.103,43 ₺', { exact: true })).toBeVisible();
    await expect(duzeltme.getByText('15. satır', { exact: true })).toBeVisible();
    await expect(duzeltme.getByRole('link', { name: '14. satırı görün' })).toHaveAttribute(
      'href',
      '/hakedis/2026-11/satir/14',
    );
    await expect(normal.getByText('1. satır', { exact: true })).toBeVisible();
    const adlar = await normal.getByRole('link', { name: NEDEN }).allTextContents();
    expect(adlar).toHaveLength(14);
    expect(new Set(adlar).size, 'bağlantı adları birbirinden ayrılmalı').toBe(14);

    // Durum etiketi koyu bölümün dışında, açık zeminde durur.
    await expect(main.locator('[data-katalog="cevap-bolumu"] [data-ay-durumu]')).toHaveCount(0);
    await expect(main.locator('[data-bolum="ay-durumu"] [data-ay-durumu="acik"]')).toBeVisible();

    await ortakDenetimleri(page);
  });

  test('satırdaki bağlantı tek tutar ekranına gider', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.goto('/hakedis/2026-11');
    const baglanti = page
      .locator('[data-bolum="satirlar"]')
      .getByRole('link', { name: NEDEN })
      .first();
    await baglanti.click();
    await expect(page).toHaveURL(/\/hakedis\/2026-11\/satir\/1$/);
  });
});

for (const genislik of GENISLIKLER) {
  test.describe(`hakedis-ay ${genislik.ad}`, () => {
    test.use({ viewport: { width: genislik.width, height: genislik.height } });

    test('ortak geri alma bölümünü ve 14 normal satırı görür', async ({ page }) => {
      await rolSec(page, 'ortak');
      await page.goto('/hakedis/2026-11');
      await basligiDenetle(page);
      await expect(page.locator('[data-bolum="satirlar"] li[data-satir]')).toHaveCount(14);
      await expect(page.getByRole('region', { name: 'Düzeltmeler ve geri almalar' })).toBeVisible();
      if (genislik.width >= 1024) {
        // Masaüstünde satır tek sıradır. Satır başına kart yoktur.
        const satir = page.locator('[data-bolum="satirlar"] li[data-satir]').first();
        const kutu = await satir.boundingBox();
        // 1024 pikselde yan menü yer kaplar. Satır en çok iki kısa sıra olur. Geniş ekranda tek sıradır.
        const sinir = genislik.width >= 1440 ? 80 : 110;
        expect(kutu?.height ?? 0, 'masaüstünde satır kısa olmalı').toBeLessThan(sinir);
        expect(await satir.evaluate((o) => getComputedStyle(o).backgroundColor)).toBe(
          'rgba(0, 0, 0, 0)',
        );
      }
      await ortakDenetimleri(page);
    });

    // Ay durumu tek kaynaktan gelir: örnek API ay kapanışı. Ekim 2026 kapanışı açık başlar.
    test('ortak Ekim 2026 ayını açık görür', async ({ page }) => {
      await rolSec(page, 'ortak');
      await page.goto('/hakedis/2026-10');
      await basligiDenetle(page);
      const main = page.locator('main');
      await expect(main.getByRole('heading', { name: 'Ekim 2026' })).toBeVisible();
      await expect(main.locator('[data-ay-durumu="acik"]')).toContainText('Açık');
      await expect(
        main.getByText('Ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.'),
      ).toBeVisible();
      await expect(page.getByRole('region', { name: 'Düzeltmeler ve geri almalar' })).toHaveCount(
        0,
      );
      await ortakDenetimleri(page);
    });

    test('bordrolu ortak maaş, kota ve primini cümleyle görür', async ({ page }) => {
      await rolSec(page, 'ortak', 'istoc-kadrolu-01');
      await page.goto('/hakedis/2026-11');
      await basligiDenetle(page);
      const main = page.locator('main');
      await expect(main.getByText('Bu ay maaşınız 50.000 ₺.')).toBeVisible();
      await expect(main.getByText('Bu ay kotanızı doldurdunuz.')).toBeVisible();
      await expect(main.getByText('Priminiz maaşınızla birlikte ödenir.')).toBeVisible();
      await expect(main.getByText(/20\.973,64 ₺/).first()).toBeVisible();
      await expect(main.getByRole('link', { name: NEDEN })).toHaveCount(0);
      await ortakDenetimleri(page);
    });

    test('ücretsiz kullanım ortağı Mayıs 2026 ödüllerini ₺ olmadan görür', async ({ page }) => {
      await rolSec(page, 'ortak', 'istoc-musteri-03');
      await page.goto('/hakedis/2026-05');
      await basligiDenetle(page);
      const main = page.locator('main');
      await expect(
        main.getByText('Mayıs 2026 ayında 6 ay ücretsiz kullanım kazandınız.'),
      ).toBeVisible();
      await expect(main.locator('[data-bolum="oduller"] li')).toHaveCount(3);
      await expect(main.getByText('Arslan Oto Yedek', { exact: true })).toBeVisible();
      const metin = await main.innerText();
      expect(metin).not.toContain('₺');
      // Para sözleri tam kelime olarak aranır. "ödemeden" gibi kelimeler para sözü değildir.
      expect(metin).not.toMatch(/tutar/iu);
      expect(metin).not.toMatch(/(^|[^\p{L}])(ödeme|ödendi|ödemeniz)([^\p{L}]|$)/iu);
      await expect(main.locator('[data-ay-durumu="odendi"]')).toContainText('Hesaba geçti');
      await ortakDenetimleri(page);
    });

    test('sahip bütün ortakların satırlarını ortak adıyla görür', async ({ page }) => {
      await rolSec(page, 'sahip');
      await page.goto('/hakedis/2026-11');
      await basligiDenetle(page);
      const main = page.locator('main');
      await expect(
        main.getByText(/Kasım 2026 ayında ortaklara .* hakediş yazıldı\./),
      ).toBeVisible();
      const ilk = main.locator('[data-bolum="satirlar"] li[data-satir]').first();
      await expect(ilk.getByRole('link', { name: NEDEN })).toHaveAttribute(
        'href',
        /\/hakedis\/2026-11\/satir\/\d+\?ortak=istoc-/,
      );
      const ortak = main.locator('[data-ortak="istoc-cozum-05"]');
      await expect(ortak.getByRole('heading', { level: 3 })).toBeVisible();
      await expect(ortak.getByRole('link', { name: /^Bu ortağın ayını görün/ })).toHaveAttribute(
        'href',
        '/hakedis/2026-11?ortak=istoc-cozum-05',
      );
      await ortakDenetimleri(page);
    });

    test('sahip tek ortağın ayını görür', async ({ page }) => {
      await rolSec(page, 'sahip');
      await page.goto('/hakedis/2026-11?ortak=istoc-cozum-05');
      await basligiDenetle(page);
      const main = page.locator('main');
      await expect(main.locator('[data-bolum="satirlar"] li[data-satir]')).toHaveCount(14);
      const duzeltme = main.getByRole('region', { name: 'Düzeltmeler ve geri almalar' });
      await expect(duzeltme.getByRole('link', { name: NEDEN })).toHaveAttribute(
        'href',
        '/hakedis/2026-11/satir/15?ortak=istoc-cozum-05',
      );
      await ortakDenetimleri(page);
    });
  });
}

test('sahip satırdaki bağlantıyla ortağın tek tutar ekranına gider', async ({ page }) => {
  await rolSec(page, 'sahip');
  await page.goto('/hakedis/2026-11?ortak=istoc-cozum-05');
  await basligiDenetle(page);
  await page.locator('[data-bolum="satirlar"]').getByRole('link', { name: NEDEN }).first().click();
  await expect(page).toHaveURL(/\/hakedis\/2026-11\/satir\/1\?ortak=istoc-cozum-05$/);
});

test('bilinmeyen ortak kodu ortak bulunamadı durumunu gösterir', async ({ page }) => {
  await rolSec(page, 'sahip');
  await page.goto('/hakedis/2026-11?ortak=yok-boyle-ortak');
  await basligiDenetle(page);
  await expect(page.getByText('Bu ortağı bulamadık.')).toBeVisible();
  await expect(page.locator('main').getByText(/hakediş yazıldı/)).toHaveCount(0);
});

test('klavyede Tab satır bağlantılarına ulaşır', async ({ page, browserName }) => {
  // Safari bağlantılara yalnız Option+Tab ile gider. Bu, tarayıcının varsayılan ayarıdır.
  const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await rolSec(page, 'ortak');
  await page.goto('/hakedis/2026-11');
  await basligiDenetle(page);
  const hedef = page.locator('[data-bolum="satirlar"]').getByRole('link', { name: NEDEN }).first();
  let ulasti = false;
  for (let i = 0; i < 60 && !ulasti; i += 1) {
    await page.keyboard.press(tus);
    ulasti = await hedef.evaluate((o) => o === document.activeElement);
  }
  expect(ulasti, 'Tab ilk satır bağlantısına ulaşmalı').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/hakedis\/2026-11\/satir\/1$/);
});

const AXE_DURUMLARI = [
  { ad: 'ortak Kasım 2026', rol: 'ortak', ortak: undefined, yol: '/hakedis/2026-11' },
  { ad: 'kadrolu uzman', rol: 'ortak', ortak: 'istoc-kadrolu-01', yol: '/hakedis/2026-11' },
  { ad: 'mevcut müşteri', rol: 'ortak', ortak: 'istoc-musteri-03', yol: '/hakedis/2026-05' },
  { ad: 'sahip', rol: 'sahip', ortak: undefined, yol: '/hakedis/2026-11' },
  {
    ad: 'sahip tek ortak',
    rol: 'sahip',
    ortak: undefined,
    yol: '/hakedis/2026-11?ortak=istoc-cozum-05',
  },
] as const;

for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
  for (const durum of AXE_DURUMLARI) {
    test(`axe ${durum.ad} ${genislik.ad}`, async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await rolSec(page, durum.rol, durum.ortak);
      await page.goto(durum.yol);
      await basligiDenetle(page);
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible();
      await axeDenetle(page);
    });
  }
}
