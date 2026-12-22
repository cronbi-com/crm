import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi: Ortak "Bugün" ekranında bu ay ne kadar kazandığını ve ne zaman ödeneceğini görür.
 * Ekran yukarıdan aşağıya dört bölüm gösterir: koyu cevap, seviye, yapılacaklar, son hareketler.
 * Kadrolu uzman maaşını ve kotasını görür. Mevcut müşteri hiçbir tutar görmez.
 * Yönetim ekibi ortaklara ödenecek tutarı ve bekleyen kararları görür.
 * Önce 320 piksel, sonra bütün genişlikler sınanır.
 */

/** Ortak geliştirme sunucusu ilk derlemede yavaş açılabilir. Bu yüzden süre geniş tutulur. */
test.describe.configure({ timeout: 120_000 });

type Rol = { ad: string; rol: string; ortak?: string };

const ROLLER = {
  ortak: { ad: 'nakit ortak', rol: 'ortak' },
  agLideri: { ad: 'ağ lideri', rol: 'ag-lideri' },
  kadrolu01: { ad: 'kadrolu uzman kota tamam', rol: 'ortak', ortak: 'istoc-kadrolu-01' },
  kadrolu03: { ad: 'kadrolu uzman kota eksik', rol: 'ortak', ortak: 'istoc-kadrolu-03' },
  musteri: { ad: 'mevcut müşteri', rol: 'ortak', ortak: 'istoc-musteri-03' },
  sahip: { ad: 'sahip', rol: 'sahip' },
} satisfies Record<string, Rol>;

async function ac(page: Page, rol: Rol, genislik: { width: number; height: number }) {
  await page.addInitScript(
    ({ r, o }) => {
      localStorage.setItem('sp-ornek-rol', r);
      if (o) localStorage.setItem('sp-ornek-ortak', o);
      else localStorage.removeItem('sp-ornek-ortak');
    },
    { r: rol.rol, o: rol.ortak ?? null },
  );
  await page.setViewportSize(genislik);
  await page.goto('/', { timeout: 90_000 });
  await expect(page.locator('h1')).toHaveText('Bugün', { timeout: 60_000 });
  await expect(page.locator('main [data-bolum="cevap"]')).toBeVisible({ timeout: 30_000 });
  // Yönetim ekibi ortağa yazılmış soruyu görmez. Kendi sorusunu görür.
  const soru =
    rol.rol === 'sahip' || rol.rol === 'muhasebe' || rol.rol === 'operasyon'
      ? 'Bu ay ortaklar ne kazandı? Ödemeler ne zaman?'
      : 'Bu ay ne kadar kazandım? Ne zaman ödenecek?';
  await expect(page.getByText(soru, { exact: true })).toBeVisible();
}

async function bolumSirasi(page: Page): Promise<string[]> {
  return page
    .locator('main [data-bolum]')
    .evaluateAll((ogeler) => ogeler.map((o) => o.getAttribute('data-bolum') ?? ''));
}

async function ortakDenetimleri(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), 'dokunma alanı en az 44 piksel olmalı').toEqual([]);
  await expect(page.locator('main [data-katalog="cevap-bolumu"]')).toHaveCount(1);
}

const DAR = GENISLIKLER[0];

test.describe('Bugün 320 piksel', () => {
  test('nakit ortak dört bölümü sırayla görür', async ({ page }) => {
    await ac(page, ROLLER.ortak, DAR);
    await expect(page.getByText('Bu ay 55.171,75 ₺ kazandınız.', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Ödemenizi 31 Aralık 2026 Perşembe günü yapacağız.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Oranınız %30 oldu.', { exact: true })).toBeVisible();
    await expect(page.getByText('En üst seviyedesiniz.', { exact: true })).toBeVisible();
    expect(await bolumSirasi(page)).toEqual(['cevap', 'ikinci', 'yapilacaklar', 'hareketler']);
    const hareketler = page.getByRole('list', { name: 'Son hareketler' }).getByRole('link');
    await expect(hareketler).toHaveCount(3);
    await expect(hareketler.first()).toHaveAttribute('href', '/hakedis/2026-11/satir/15');
    const ilkSatir = page
      .getByRole('list', { name: 'Son hareketler' })
      .getByRole('listitem')
      .first();
    await expect(ilkSatir).toContainText('Geri alma');
    await expect(ilkSatir).toContainText('Bu tutar hakedişinizden çıkarılır.');
    await expect(page.getByRole('link', { name: 'Hepsini görün' })).toHaveAttribute(
      'href',
      '/hakedis',
    );
    await ortakDenetimleri(page);
  });
});

for (const genislik of GENISLIKLER) {
  test.describe(`Bugün ${genislik.ad}`, () => {
    test('nakit ortak', async ({ page }) => {
      await ac(page, ROLLER.ortak, genislik);
      await expect(page.getByText('Bu ay 55.171,75 ₺ kazandınız.', { exact: true })).toBeVisible();
      expect(await bolumSirasi(page)).toEqual(['cevap', 'ikinci', 'yapilacaklar', 'hareketler']);
      await ortakDenetimleri(page);
    });

    test('ağ lideri', async ({ page }) => {
      await ac(page, ROLLER.agLideri, genislik);
      await expect(
        page.getByText('Sonraki seviye için 9.656,55 ₺ tahsilat daha gerekiyor.', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Sonraki seviyede oranınız %30 olur.', { exact: true }),
      ).toBeVisible();
      await ortakDenetimleri(page);
    });

    test('kadrolu uzman kotayı doldurdu', async ({ page }) => {
      await ac(page, ROLLER.kadrolu01, genislik);
      await expect(
        page.getByText('Bu ay 50.000 ₺ maaş alacaksınız.', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Bu ay 20.973,64 ₺ prim kazandınız.', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Priminiz maaşınızla birlikte ödenir.', { exact: true }),
      ).toBeVisible();
      expect(await bolumSirasi(page)).toEqual(['cevap', 'ikinci', 'yapilacaklar', 'hareketler']);
      await expect(
        page.getByRole('list', { name: 'Son aylarınız' }).getByRole('link').first(),
      ).toHaveAttribute('href', '/hakedis/2026-11');
      await ortakDenetimleri(page);
    });

    test('kadrolu uzman kotayı dolduramadı', async ({ page }) => {
      await ac(page, ROLLER.kadrolu03, genislik);
      await expect(
        page.getByText('Kotanın dolmasına 14.656,55 ₺ kaldı.', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Kotayı doldurursanız prim kazanırsınız.', { exact: true }),
      ).toBeVisible();
      await ortakDenetimleri(page);
    });

    test('mevcut müşteri hiçbir tutar görmez', async ({ page }) => {
      await ac(page, ROLLER.musteri, genislik);
      await expect(
        page.getByText('Bugüne kadar 12 ay ücretsiz kullanım kazandınız.', { exact: true }),
      ).toBeVisible();
      expect(await bolumSirasi(page)).toEqual(['cevap', 'ikinci', 'yapilacaklar', 'hareketler']);
      expect(await page.locator('main').innerText()).not.toContain('₺');
      await ortakDenetimleri(page);
    });

    test('sahip yönetim özetini görür', async ({ page }) => {
      await ac(page, ROLLER.sahip, genislik);
      await expect(page.getByText(/^Bu ay ortaklara .+ ₺ ödeyeceksiniz\.$/)).toBeVisible();
      await expect(page.getByText(/^Ortaklara ödemeden sonra şirkete .+ ₺ kalır\.$/)).toBeVisible();
      // Özet artık bu ekrandadır. Tek ana düğme kararlara götürür.
      await expect(page.getByRole('button', { name: 'Kararları görün' })).toBeVisible();
      await expect(page.locator('main [data-katalog="ana-dugme"]')).toHaveCount(1);
      await expect(page.locator('main [data-bolum="odeme-dagilimi"]')).toHaveCount(1);
      await expect(page.locator('main [data-bolum="kapanis"]')).toHaveCount(1);
      await expect(page.locator('main [data-bolum="hareketler"]')).toHaveCount(0);
      await ortakDenetimleri(page);
    });
  });
}

/** WCAG 2.2 AA etiketleri. Ciddi ve kritik ihlal testi başarısız yapar. */
const AXE_ETIKETLERI = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
/** `@axe-core/playwright` kendi `playwright-core` kopyasının `Page` türünü ister. */
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const AXE_GENISLIKLERI = GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu');

for (const genislik of AXE_GENISLIKLERI) {
  for (const rol of Object.values(ROLLER)) {
    test(`Bugün ${genislik.ad} ${rol.ad}: axe ciddi ihlal bulmaz`, async ({ page }) => {
      await ac(page, rol, genislik);
      const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
        .withTags(AXE_ETIKETLERI)
        .analyze();
      const agir = sonuc.violations
        .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
        .map((ihlal) => ({
          kural: ihlal.id,
          aciklama: ihlal.help,
          ogeler: ihlal.nodes.map((n) => n.target.join(' ')),
        }));
      expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
    });
  }

  test(`Bugün ${genislik.ad}: Tab tuşu işlere, hareketlere ve "Hepsini görün" bağlantısına ulaşır`, async ({
    page,
    browserName,
  }) => {
    await ac(page, ROLLER.ortak, genislik);
    // Safari bağlantıları Tab sırasına yalnız Option+Tab ile alır. WebKit aynı davranır.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const ulasilan = new Set<string>();
    for (let i = 0; i < 80 && ulasilan.size < 3; i += 1) {
      await page.keyboard.press(tus);
      const odak = await page.evaluate(() => {
        const oge = document.activeElement;
        if (!(oge instanceof HTMLAnchorElement) || !oge.closest('main')) return null;
        return { adres: oge.getAttribute('href'), metin: (oge.textContent ?? '').trim() };
      });
      if (!odak) continue;
      if (odak.adres === '/profil') ulasilan.add('is');
      if (odak.adres === '/hakedis/2026-11/satir/15') ulasilan.add('hareket');
      if (odak.adres === '/hakedis' && odak.metin === 'Hepsini görün') ulasilan.add('hepsi');
    }
    expect([...ulasilan].sort()).toEqual(['hareket', 'hepsi', 'is']);
  });
}
