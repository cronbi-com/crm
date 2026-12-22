import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GENISLIKLER } from './genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi:
 * Sahip "Karlılık" ekranını 320 piksel telefonda açar. İlk ekranda koyu cevap bölümünü görür.
 * Bu bölüm müşterilerin ödediği tutarı, ortaklara ödenen tutarı ve katkı payını söyler.
 * İlk ekranda grafik yoktur. Türler ve ortaklar telefonda satır, masaüstünde tablo olur.
 * Sahip ortakları türe göre süzer, bütün ortakları açar ve bir ortağın sayfasına gider.
 * Muhasebe de ekranı okur. Ortak rolü izin yok mesajını görür. Başlık aynı kalır.
 */
// Geliştirme sunucusu paylaşılır ve ilk derleme yavaştır. Her test için süre uzundur.
test.describe.configure({ timeout: 90_000 });

const ADRES = '/yonetim/karlilik';
const BASLIK = 'Karlılık';
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

async function rolSec(page: Page, rol: string) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

async function ac(page: Page, adres = ADRES) {
  await page.goto(adres);
  // Geliştirme sunucusu ilk açılışta modülleri derler. Bu yüzden ilk bekleme uzundur.
  await expect(page.locator('h1')).toHaveText(BASLIK, { timeout: BASLIK_BEKLEME });
  await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible({ timeout: 15_000 });
}

/** Markalı seçim kutusunun açılan listesinden görünen seçeneği seçer. */
async function secenekSec(page: Page, ad: string) {
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option', { hasText: ad })
    .first()
    .click();
}

async function genelDenetim(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

test.describe('Karlılık 320 piksel', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
  });

  test('ilk ekranda koyu cevap var, grafik yok, satırlar liste olarak görünür', async ({
    page,
  }) => {
    await ac(page);
    const cevap = page.locator('[data-katalog="cevap-bolumu"]');
    await expect(cevap).toContainText('iStoc müşterileri');
    await expect(cevap).toContainText('Ortaklara');
    await expect(cevap).toContainText('katkı payı kaldı');
    const cevapKutusu = await cevap.boundingBox();
    expect(cevapKutusu, 'cevap bölümü ölçülmeli').not.toBeNull();
    expect(cevapKutusu?.y ?? 9999, 'cevap ilk ekranda başlamalı').toBeLessThan(640);

    const grafikler = page.locator('figure[data-grafik]');
    await expect(grafikler).toHaveCount(2);
    for (const grafik of await grafikler.all()) {
      const kutu = await grafik.boundingBox();
      expect(kutu?.y ?? 0, 'grafik ilk ekranın altında olmalı').toBeGreaterThan(640);
    }

    await expect(page.getByText('Katkı payı şöyle bulunur:')).toBeVisible();
    await expect(page.getByText('En çok katkı payını Marka elçisi bıraktı.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Ortak türlerine göre katkı payı' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Ortaklara göre katkı payı' })).toBeVisible();
    await expect(page.locator('main .ant-table')).toHaveCount(0);
    await genelDenetim(page);
  });

  test('tür süzgeci adresi ve satırları değiştirir', async ({ page }) => {
    await ac(page);
    const liste = page.getByRole('list', { name: 'Ortaklara göre katkı payı' });
    await expect(liste.getByRole('listitem')).toHaveCount(10);
    await page
      .getByRole('combobox', { name: 'Hangi türün ortaklarını görmek istiyorsunuz?' })
      .click();
    await secenekSec(page, 'Marka elçisi');
    await expect(page).toHaveURL(/tur=marka-elcisi/);
    const satirlar = liste.getByRole('listitem');
    await expect(satirlar.first()).toContainText('Marka elçisi');
    for (const s of await satirlar.all()) {
      await expect(s).toContainText('Marka elçisi');
    }
    await genelDenetim(page);
  });

  test('bütün ortaklar açılır ve ortak bağlantısı ortağın sayfasına gider', async ({ page }) => {
    await ac(page);
    const liste = page.getByRole('list', { name: 'Ortaklara göre katkı payı' });
    await expect(liste.getByRole('listitem')).toHaveCount(10);
    await page.getByRole('button', { name: 'Bütün ortakları görün' }).click();
    await expect(page).toHaveURL(/ortaklar=hepsi/);
    expect(await liste.getByRole('listitem').count()).toBeGreaterThan(10);

    const ilkBaglanti = liste.getByRole('link').first();
    const adres = await ilkBaglanti.getAttribute('href');
    expect(adres).toMatch(/^\/yonetim\/ortaklar\/istoc-[a-z-]+-\d+$/);
    await ilkBaglanti.click();
    await expect(page).toHaveURL(new RegExp(`${adres ?? ''}$`));
    await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
    await expect(page.locator('h1')).not.toHaveText(BASLIK);
  });

  test('grafiklerin veri tablosu açılır', async ({ page }) => {
    await ac(page);
    const aylik = page.locator('figure[data-grafik="aylik"]');
    await expect(aylik.getByRole('img')).toHaveCount(12);
    await aylik.getByText('Grafiğin verilerini görün').click();
    await expect(aylik.getByRole('table')).toBeVisible();
    await expect(aylik.getByRole('table').locator('tbody tr')).toHaveCount(12);
    await genelDenetim(page);
  });

  test('Muhasebe ekranı okur', async ({ page }) => {
    await rolSec(page, 'muhasebe');
    await ac(page);
    await expect(page.locator('[data-katalog="cevap-bolumu"]')).toContainText('katkı payı kaldı');
  });

  test('Ortak izin yok mesajını görür, başlık aynı kalır', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.goto(ADRES);
    await expect(page.locator('h1')).toHaveText(BASLIK, { timeout: BASLIK_BEKLEME });
    await expect(page.locator('[data-katalog="hata-durumu"]')).toContainText(
      'Bu bilgiyi görme izniniz yok.',
    );
    await expect(page.getByRole('button', { name: 'Tekrar deneyin' })).toHaveCount(0);
    await genelDenetim(page);
  });

  test('axe taraması ağır ihlal bulmaz', async ({ page }) => {
    await ac(page);
    await page
      .locator('figure[data-grafik="aylik"]')
      .getByText('Grafiğin verilerini görün')
      .click();
    const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
      .withTags(ETIKETLER)
      .analyze();
    const agir = sonuc.violations
      .filter((i) => AGIR_ETKILER.has(i.impact ?? ''))
      .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
    expect(agir).toEqual([]);
  });
});

for (const genislik of GENISLIKLER) {
  test(`Karlılık ${genislik.ad} genişlikte okunur`, async ({ page }) => {
    await page.setViewportSize({ width: genislik.width, height: genislik.height });
    await ac(page);
    const genis = genislik.width >= 1024;
    const turler = page.getByRole('region', { name: 'Ortak türlerine göre katkı payı tablosu' });
    if (genis) {
      await expect(turler.getByRole('table')).toBeVisible();
      await expect(
        page.getByRole('region', { name: 'Ortaklara göre katkı payı tablosu' }).getByRole('table'),
      ).toBeVisible();
    } else {
      await expect(page.locator('main .ant-table')).toHaveCount(0);
      await expect(
        page.getByRole('list', { name: 'Ortak türlerine göre katkı payı' }),
      ).toBeVisible();
    }
    await genelDenetim(page);
  });
}

test.describe('Karlılık masaüstü', () => {
  test('tablolar, süzgeç ve axe', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await ac(page, `${ADRES}?tur=cozum-ortagi`);
    const bolge = page.getByRole('region', { name: 'Ortaklara göre katkı payı tablosu' });
    const satirlar = bolge.locator('tbody tr');
    expect(await satirlar.count()).toBeGreaterThan(0);
    for (const s of await satirlar.all()) {
      await expect(s).toContainText('Çözüm ortağı');
    }

    // Tarama seçim kutusu açılmadan yapılır. Açılan listenin adı katalog parçasının işidir.
    const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
      .withTags(ETIKETLER)
      .analyze();
    expect(
      sonuc.violations
        .filter((i) => AGIR_ETKILER.has(i.impact ?? ''))
        .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) })),
    ).toEqual([]);
    await genelDenetim(page);

    await page
      .getByRole('combobox', { name: 'Hangi türün ortaklarını görmek istiyorsunuz?' })
      .click();
    await secenekSec(page, 'Bütün türler');
    await expect(page).not.toHaveURL(/tur=/);
    await expect(satirlar).toHaveCount(10);
  });
});
