import { expect, test, type Page } from '@playwright/test';
import { yatayTasma } from '../yardimci';
import { ac, type OrnekRol } from './yonetimYardimci';

/**
 * Sayfanın üst alanı kısadır, kayıtlar yukarıda başlar (sahibin 24 Aralık 2026 isteği).
 *
 * Ölçülen kabul sayıları, örnek veri şeridi sayılmadan:
 * - Liste sayfalarında kayıtların bölümü masaüstünde en geç 240. pikselde başlar.
 * - Aynı bölüm 320 × 480 telefonda en geç 270. pikselde başlar.
 * - Kayıtların üstünde koyu özet kutusu, sekme şeridi ve ayrı karar şeridi yoktur.
 */
test.describe.configure({ timeout: 90_000 });

const MASAUSTU = { width: 1440, height: 900 };
const DAR_MASAUSTU = { width: 1024, height: 768 };
const TELEFON = { width: 320, height: 480 };

const LISTELER: readonly { yol: string; rol: OrnekRol }[] = [
  { yol: '/crm/adaylar', rol: 'sahip' },
  { yol: '/crm/firsatlar', rol: 'sahip' },
  { yol: '/crm/kisiler', rol: 'sahip' },
  { yol: '/crm/kurumlar', rol: 'sahip' },
  { yol: '/crm/gorevler', rol: 'sahip' },
  { yol: '/crm/destek', rol: 'sahip' },
  { yol: '/yonetim/ortaklar', rol: 'sahip' },
  { yol: '/musteriler', rol: 'sahip' },
  { yol: '/yonetim/turler', rol: 'sahip' },
  { yol: '/yonetim/senaryolar', rol: 'sahip' },
  { yol: '/yonetim/odemeler', rol: 'sahip' },
];

/** Kayıtların başladığı yer. Örnek veri şeridi yalnız sahte API açıkken vardır, sayılmaz. */
async function kayitlarinYeri(page: Page): Promise<number> {
  const govde = page.locator('main [data-parca="liste-govdesi"]');
  await expect(govde).toHaveCount(1, { timeout: 30_000 });
  await expect(
    page.locator('main [data-katalog="yukleniyor-durumu"]').locator('visible=true'),
  ).toHaveCount(0, { timeout: 20_000 });
  return govde.evaluate((oge) => {
    const serit = document.querySelector('aside:has([data-yuva="ornek-veri-seridi"])');
    const yer = oge.getBoundingClientRect().top + window.scrollY;
    return Math.round(yer - (serit?.getBoundingClientRect().height ?? 0));
  });
}

for (const { yol, rol } of LISTELER) {
  for (const [ad, genislik, sinir] of [
    ['1440 piksel', MASAUSTU, 240],
    ['1024 piksel', DAR_MASAUSTU, 300],
    ['320 × 480 piksel', TELEFON, 270],
  ] as const) {
    test(`${yol}: kayıtlar ${ad} ekranda en geç ${sinir}. pikselde başlar`, async ({ page }) => {
      await ac(page, yol, { rol, genislik });
      expect(await kayitlarinYeri(page)).toBeLessThanOrEqual(sinir);
      await expect(page.locator('main').getByRole('tablist')).toHaveCount(0);
      expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
    });
  }
}

test('bekleyen karar sayısı üst çubuktadır, sayfanın üstünde ayrı şerit yoktur', async ({
  page,
}) => {
  await ac(page, '/crm/adaylar', { rol: 'sahip', genislik: MASAUSTU });
  const baglanti = page
    .locator('[data-kabuk-cubugu="ust"]')
    .getByRole('link', { name: /karar sizi bekliyor/ });
  await expect(baglanti).toBeVisible({ timeout: 15_000 });
  const kutu = await baglanti.boundingBox();
  expect(kutu?.height ?? 0).toBeGreaterThanOrEqual(44);
  await baglanti.click();
  await expect(page).toHaveURL(/\/yonetim\/kararlar/);
});

test('kapsam çubuğu yalnız yeni bilgi verince görünür', async ({ page }) => {
  await ac(page, '/yonetim/turler', { rol: 'sahip', genislik: MASAUSTU });
  await expect(page.locator('main [data-katalog="kapsam-cubugu"]')).toHaveCount(0);
  await ac(page, '/belgeler?ay=2026-10', {
    rol: 'sahip',
    genislik: MASAUSTU,
  });
  await expect(page.locator('main [data-katalog="kapsam-cubugu"]')).toBeVisible();
  // Ay adresin içindeyse ve üst çubuktaki aydan farklıysa kapsam yine yazar.
  await ac(page, '/hakedis/2026-10', { rol: 'sahip', genislik: MASAUSTU });
  await expect(page.locator('main [data-katalog="kapsam-cubugu"]').first()).toBeVisible();
});
