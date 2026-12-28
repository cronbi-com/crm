import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from './hareketYardimci';
import { GENISLIKLER, type Genislik } from './genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: Sahip S-0001 senaryosunu açar. "Bu kural bana kaça mal olur?" sorusunun
 * cevabını sonuç bölümünde sunucunun cümlesiyle görür. Ayrıntılar telefonda açılır panelde,
 * 1024 piksel ve üstünde sekmededir. Aylar önce son 12 ayı gösterir. "Bütün ayları görün" bütün ayları
 * açar ve adresi günceller. Bulunmayan senaryo temiz bir "bulunamadı" durumu gösterir.
 * Muhasebe sonucu okur. Ortak yasak durumunu görür. Başlık her durumda rota başlığıdır.
 */

const SONUC = '/yonetim/senaryolar/S-0001';
const LISTE = '/yonetim/senaryolar';

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Paylaşılan geliştirme sunucusu ilk açılışta yavaş olabilir. İlk başlık için uzun beklenir. */
async function ac(page: Page, genislik: Genislik, yol: string, baslik: string) {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveText(baslik, { timeout: 30_000 });
}

type Ayrinti = 'Aylara göre' | 'Bütün ortaklar';

/** Ayrıntıyı açar. Telefonda düğmeye, masaüstünde sekmeye basılır. */
async function ayrintiyiAc(page: Page, genislik: Genislik, ad: Ayrinti) {
  const rol = genislik.width >= 1024 ? 'tab' : 'button';
  const dugme = page.getByRole(rol, { name: ad, exact: true });
  await expect(dugme).toBeVisible();
  const acik =
    (await dugme.getAttribute('aria-expanded')) === 'true' ||
    (await dugme.getAttribute('aria-selected')) === 'true';
  if (!acik) await dugme.click();
}

/** Ayrıntıdaki satırlar. Telefonda liste ögesi, masaüstünde tablo satırıdır. */
function ayrintiSatirlari(page: Page, genislik: Genislik) {
  const bolum = page.getByRole('region', { name: 'Ayrıntılar', exact: true });
  return genislik.width >= 1024
    ? bolum.locator('tbody tr.ant-table-row:visible')
    : bolum.locator('li:visible');
}

async function rolSec(page: Page, rol: string) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

async function genelDenetim(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 × 44 pikselden küçük hedef olmamalı').toEqual([]);
}

async function sonucuAc(page: Page, genislik: Genislik, yol = SONUC) {
  await ac(page, genislik, yol, 'Senaryo');
  await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible();
}

for (const genislik of GENISLIKLER) {
  test.describe(`${genislik.ad} genişlik`, () => {
    test('senaryo sonucu cevabı ve satırları gösterir', async ({ page }) => {
      await sonucuAc(page, genislik);
      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toHaveCount(1);
      await expect(cevap).toContainText('daha az prim ödenirdi');
      if (genislik.width >= 1024) {
        // Masaüstünde iki tutar yan yana duran karşılaştırmadadır.
        const yanYana = page.getByRole('region', { name: 'Şimdiki kural ve taslak' });
        await expect(yanYana).toContainText('3.100.744,28 ₺');
        await expect(yanYana).toContainText('1.033.581,51 ₺');
      } else {
        await expect(cevap).toContainText('Eski kuralla 3.100.744,28 ₺ ödenirdi.');
        await expect(cevap).toContainText('Taslakla 1.033.581,51 ₺ ödenirdi.');
      }
      await expect(cevap).toContainText('Taslak 2.067.162,77 ₺ daha az ödetir.');
      await expect(
        page.getByText('Senaryo Mayıs 2024 ile Kasım 2026 arasını kapsar.'),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 2, name: 'Kadrolu uzman prim oranı' }),
      ).toBeVisible();
      await expect(page.getByRole('heading', { level: 3, name: 'Şimdiki' })).toBeVisible();
      await expect(page.getByRole('heading', { level: 3, name: 'Taslak' })).toBeVisible();
      await expect(
        page.getByText('Taslak bu türe 2.067.162,77 ₺ daha az ödetir.', { exact: true }),
      ).toBeVisible();
      await expect(page.getByText('Ebru Aslan 686.055,86 ₺ daha az alırdı.')).toBeVisible();
      await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveCount(1);

      await ayrintiyiAc(page, genislik, 'Bütün ortaklar');
      await expect(
        ayrintiSatirlari(page, genislik).filter({ hasText: 'Ebru Aslan' }),
      ).toBeVisible();
      await genelDenetim(page);
    });

    test('"Bütün ayları görün" bütün ayları açar ve adresi günceller', async ({ page }) => {
      await sonucuAc(page, genislik);
      await ayrintiyiAc(page, genislik, 'Aylara göre');
      const aylar = ayrintiSatirlari(page, genislik);
      await expect(aylar).toHaveCount(12);
      await page.getByRole('button', { name: 'Bütün ayları görün' }).click();
      await expect(page).toHaveURL(/aylar=hepsi/);
      await expect(aylar).toHaveCount(31);
      await expect(page.getByRole('button', { name: 'Bütün ayları görün' })).toHaveCount(0);
      await expect(page.locator('h1')).toHaveText('Senaryo');
      await genelDenetim(page);
    });

    test('bulunmayan senaryo bulunamadı durumunu gösterir', async ({ page }) => {
      await ac(page, genislik, '/yonetim/senaryolar/1', 'Senaryo');
      await expect(page.getByRole('heading', { name: 'Bu senaryo bulunamadı.' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Senaryolara dönün' }).first()).toBeVisible();
      await genelDenetim(page);
    });

    test('liste senaryoları gösterir', async ({ page }) => {
      await ac(page, genislik, LISTE, 'Senaryolar');
      await expect(page.getByText('1 senaryo denendi.')).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Kadrolu uzman prim oranı', exact: true }),
      ).toBeVisible();
      // Kabuk yuvasındaki süren işler şeridi de "Tamamlandı" yazar. Yalnız sayfa içeriği sayılır.
      await expect(
        page.getByText('Tamamlandı').locator('xpath=self::*[not(ancestor::*[@data-yuva])]'),
      ).toBeVisible();
      await expect(page.locator('table')).toHaveCount(genislik.width >= 1024 ? 1 : 0);
      await genelDenetim(page);
    });
  });
}

test.describe.configure({ timeout: 90_000 });

test.describe('akış ve roller', () => {
  test('listeden sonuca gider ve geri döner', async ({ page }) => {
    await ac(page, GENISLIKLER[0], LISTE, 'Senaryolar');
    await page.getByRole('link', { name: 'Kadrolu uzman prim oranı', exact: true }).click();
    await expect(page).toHaveURL(/\/yonetim\/senaryolar\/S-0001$/);
    // Sonuç sayfası ayrı parça olarak ilk tıklamada yüklenir.
    await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible({ timeout: 30_000 });
    await page.goBack();
    await expect(page).toHaveURL(/\/yonetim\/senaryolar$/);
    await expect(page.locator('h1')).toHaveText('Senaryolar');
  });

  test('"Taslağa dönün" taslak kural sürümüne gider', async ({ page }) => {
    await ac(page, GENISLIKLER[0], SONUC, 'Senaryo');
    await page.getByRole('button', { name: 'Taslağa dönün' }).click();
    await expect(page).toHaveURL(/\/yonetim\/turler\/kadrolu-uzman\/kurallar\/\d+$/);
  });

  test('muhasebe sonucu okur', async ({ page }) => {
    await rolSec(page, 'muhasebe');
    await sonucuAc(page, GENISLIKLER[0]);
    await expect(page.locator('[data-katalog="cevap-bolumu"]')).toContainText(
      'daha az prim ödenirdi',
    );
  });

  for (const yol of [LISTE, SONUC]) {
    test(`ortak ${yol} adresinde yasak durumunu görür`, async ({ page }) => {
      await rolSec(page, 'ortak');
      await ac(page, GENISLIKLER[0], yol, yol === LISTE ? 'Senaryolar' : 'Senaryo');
      await expect(page.getByRole('heading', { name: 'Bu sayfayı göremezsiniz.' })).toBeVisible();
      await expect(page.getByText('Bu bilgiyi görme izniniz yok.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Tekrar deneyin' })).toHaveCount(0);
    });
  }

  for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
    for (const yol of [LISTE, SONUC]) {
      test(`${genislik.ad} genişlikte ${yol} axe taraması`, async ({ page }) => {
        await ac(page, genislik, yol, yol === LISTE ? 'Senaryolar' : 'Senaryo');
        await expect(
          page
            .getByRole('link', { name: 'Kadrolu uzman prim oranı', exact: true })
            .or(page.locator('[data-katalog="cevap-bolumu"]'))
            .first(),
        ).toBeVisible();
        await hareketBitsin(page);
        const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
          .withTags(ETIKETLER)
          .analyze();
        const agir = sonuc.violations
          .filter((i) => i.impact === 'serious' || i.impact === 'critical')
          .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
        expect(agir).toEqual([]);
      });
    }
  }
});
