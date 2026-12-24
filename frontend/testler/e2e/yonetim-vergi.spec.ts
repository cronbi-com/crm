/**
 * Kabul cümlesi:
 * Murat Bey /yonetim/vergi ekranında her vergi profilinin yasal biçimini, KDV oranını,
 * stopaj oranını ve beklenen belgeyi görür. Ekranda "Oranları mali müşavir onaylamalıdır."
 * uyarısı açıkça görünür.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  ORTAK_ROLLERI,
  rolSec,
  yerlesimiDenetle,
  type Genislik,
  type OrnekRol,
} from './yonetimYardimci';

const MASAUSTU = GENISLIKLER[GENISLIKLER.length - 1];
const YOL = '/yonetim/vergi';
const UYARI = 'Oranları mali müşavir onaylamalıdır.';
const PROFILLER = [
  'Şirket faturası',
  'Serbest meslek makbuzu',
  'Gider pusulası',
  'Bordro',
  'Ücretsiz kullanım',
];

/**
 * Ortak `ac` yardımcısıyla aynı işi yapar. Tek fark başlığı daha uzun beklemesidir.
 * Paylaşılan geliştirme sunucusu yük altında ilk derlemede yavaşlar.
 */
async function ac(
  page: Page,
  yol: string,
  { rol = 'sahip', genislik = ILK_GENISLIK }: { rol?: OrnekRol; genislik?: Genislik } = {},
): Promise<void> {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await rolSec(page, rol);
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveCount(1, { timeout: 30_000 });
}

async function listeHazir(page: Page): Promise<void> {
  await expect(page.getByText('5 vergi profili var.')).toBeVisible({ timeout: 15_000 });
}

test.describe('Vergi profilleri', () => {
  test('320 px: uyarı ilk ekranda, beş profil değerleriyle listelenir', async ({ page }) => {
    await ac(page, YOL, { genislik: ILK_GENISLIK });
    await expect(page.locator('h1')).toHaveText('Vergi profilleri');

    const uyari = page.locator('main [data-katalog="uyari-kutusu"]');
    await expect(uyari).toContainText(UYARI);
    await expect(uyari).toBeInViewport();

    await listeHazir(page);
    for (const ad of PROFILLER) {
      await expect(page.getByRole('main').getByText(ad, { exact: true }).first()).toBeVisible();
    }

    const fatura = page.locator('main li').filter({ hasText: 'Şirket faturası' }).first();
    await expect(fatura).toContainText('%20');
    await expect(fatura).toContainText('Stopaj yok');
    await expect(fatura).toContainText('Şirket');
    await expect(fatura).toContainText('Fatura');

    expect(await anaDugmeSayisi(page)).toBe(0);
    await yerlesimiDenetle(page);
  });

  for (const genislik of GENISLIKLER) {
    test(`${genislik.width}x${genislik.height}: yerleşim bozulmaz`, async ({ page }) => {
      await ac(page, YOL, { genislik });
      await expect(page.getByText(UYARI)).toBeVisible();
      await listeHazir(page);

      if (genislik.width >= 1024) {
        const tablo = page.getByRole('main').locator('table');
        await expect(tablo).toBeVisible();
        for (const ad of ['Profil', 'KDV oranı', 'Stopaj oranı', 'Yasal biçim']) {
          const hucre = tablo.getByRole('columnheader', { name: ad, exact: true });
          await expect(hucre).toBeVisible();
          // Başlık kelime ortasından bölünmez: her kelime tek satırda kalır.
          const satirSayisi = await hucre.evaluate((el) => {
            const aralik = document.createRange();
            aralik.selectNodeContents(el);
            const ustler = new Set(
              Array.from(aralik.getClientRects())
                .filter((r) => r.width > 0)
                .map((r) => Math.round(r.top)),
            );
            return ustler.size;
          });
          expect(satirSayisi, `${ad} başlığı tek satırda kalmalı`).toBe(1);
        }
        const fatura = tablo.locator('tr').filter({ hasText: 'Şirket faturası' });
        await expect(fatura).toContainText('%20');
        await expect(fatura).toContainText('Stopaj yok');
      }
      await yerlesimiDenetle(page);
    });
  }

  for (const rol of ['muhasebe', 'operasyon'] as const) {
    test(`${rol} rolü profilleri görür`, async ({ page }) => {
      await ac(page, YOL, { rol });
      await listeHazir(page);
      await expect(page.getByText(UYARI)).toBeVisible();
    });
  }

  for (const rol of ORTAK_ROLLERI) {
    test(`${rol} rolü yetki yok sayfasına gider`, async ({ page }) => {
      await ac(page, YOL, { rol });
      await expect(page).toHaveURL(/\/yetki-yok$/, { timeout: 15_000 });
    });
  }

  test('axe 320 px', async ({ page }) => {
    await ac(page, YOL, { genislik: ILK_GENISLIK });
    await listeHazir(page);
    await axeDenetle(page);
  });

  test('axe 1440x900', async ({ page }) => {
    await ac(page, YOL, { genislik: MASAUSTU });
    await listeHazir(page);
    await axeDenetle(page);
  });

  test('klavye: tablo bölgesine Tab ile ulaşılır', async ({ page, browserName }) => {
    // WebKit bağlantılara Option + Tab ile gider.
    const ileri = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await ac(page, YOL, { genislik: MASAUSTU });
    await listeHazir(page);
    const bolge = page.getByRole('region', { name: 'Vergi profilleri listesi tablosu' });
    // Menü uzundur. Klavye kullanan kişi ilk sıradaki bağlantıyla menüyü atlar.
    await page.keyboard.press(ileri);
    await expect(page.getByRole('link', { name: 'Ana içeriğe geçin' })).toBeFocused();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press(ileri);
      if (await bolge.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(bolge).toBeFocused();
  });
});
