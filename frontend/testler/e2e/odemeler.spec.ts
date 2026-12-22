import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Ortak hangi ödemenin yapıldığını, hangisinin beklediğini bir bakışta görür.
 * Her ödemede tarih cümlesi, KDV hariç tutar, KDV ve stopaj ayrı ve açık adlı satırlardadır.
 * Durum etiketi vardır.
 */
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/** Ortak geliştirme sunucusu yükteyken ilk açılış yavaş olabilir. */
test.describe.configure({ timeout: 90_000 });

async function rolleAc(page: Page, rol: string): Promise<void> {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.goto('/odemeler');
  await expect(page.locator('h1')).toHaveText('Ödemelerim', { timeout: 30_000 });
}

async function agirIhlaller(page: Page) {
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  return sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
}

const UC_GENISLIK = GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu');

for (const genislik of GENISLIKLER) {
  test.describe(`ödemeler ortak ${genislik.ad}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
    });

    test('sıradaki ödeme, döküm ve durum görünür', async ({ page }) => {
      await rolleAc(page, 'ortak');

      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap).toContainText(
        'Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.',
      );
      await expect(cevap).toContainText('Hesabınıza 87.392,04 ₺ yatacak.');

      const blok = page.getByRole('region', { name: 'Ekim 2026 hakedişi' });
      await expect(blok.getByText('Ödeme 30 Kasım 2026 Pazartesi günü yapılacak.')).toBeVisible();
      await expect(blok.getByText('KDV hariç hakedişiniz 72.826,70 ₺.')).toBeVisible();
      await expect(blok.getByText('%20 KDV olarak 14.565,34 ₺ eklenir.')).toBeVisible();
      await expect(blok.getByText('Bu ödemeden stopaj kesilmez.')).toBeVisible();
      await expect(blok.getByText('Hesabınıza 87.392,04 ₺ yatacak.')).toBeVisible();
      await expect(blok.locator('[data-katalog="durum-etiketi"]')).toHaveText('Bekliyor');

      await expect(page.getByRole('heading', { name: 'Yapılan ödemeler' })).toBeVisible();
      await expect(page.getByText('Ödendi').first()).toBeVisible();

      expect(await yatayTasma(page), 'yatay taşma olmamalı').toBeNull();
      expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
      expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
      if (genislik.ad === '320' || genislik.ad === 'masaustu') {
        expect(await agirIhlaller(page), 'ciddi axe ihlali olmamalı').toEqual([]);
      }
    });
  });
}

test.describe('ödemeler davranış', () => {
  test('"Daha fazla gösterin" satır ekler', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await rolleAc(page, 'ortak');
    const liste = page.getByRole('list', { name: 'Yapılan ödemeler' });
    await expect(liste.locator(':scope > li')).toHaveCount(12);
    await page.getByRole('button', { name: 'Daha fazla gösterin' }).click();
    await expect(liste.locator(':scope > li')).toHaveCount(19);
    await expect(page.getByRole('button', { name: 'Daha fazla gösterin' })).toHaveCount(0);
  });

  test('belge bağlantısı belgeler sayfasını açar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await rolleAc(page, 'ortak');
    await expect(page.locator('[data-katalog="uyari-kutusu"]')).toContainText('fatura');
    await page.getByRole('link', { name: 'Belgelerime gidin' }).click();
    await expect(page).toHaveURL(/\/belgeler$/);
  });
});

for (const rol of ['sahip', 'muhasebe', 'operasyon', 'ag-lideri']) {
  for (const genislik of UC_GENISLIK) {
    test(`ödemeler ${rol} ${genislik.ad} açılır`, async ({ page }) => {
      const hatalar: string[] = [];
      page.on('pageerror', (h) => hatalar.push(h.message));
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await rolleAc(page, rol);
      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap).toBeVisible();
      if (rol === 'ag-lideri') {
        await expect(cevap).not.toContainText('Projede');
      } else {
        await expect(cevap).toContainText('Projede');
        await expect(page.getByRole('link', { name: 'Ödeme yönetimine gidin' })).toBeVisible();
      }
      expect(await yatayTasma(page), 'yatay taşma olmamalı').toBeNull();
      expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
      expect(hatalar).toEqual([]);
    });
  }
}
