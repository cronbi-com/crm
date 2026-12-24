/**
 * Kabul cümlesi: Satırın sonundaki asistan düğmesinin sağındaki ve solundaki boşluk eşittir.
 *
 * Düğmenin görünen dairesi ölçülür, dokunma alanı değil. Sol boşluk dairenin solundaki içerikle
 * arasındaki yerdir. Sağ boşluk daire ile satırın sağ kenarı arasındaki yerdir.
 */
import { expect, test, type Page } from '@playwright/test';
import { ac, GENISLIKLER, ILK_GENISLIK, type Genislik } from './yonetimYardimci';

test.describe.configure({ timeout: 120_000 });

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

/** Her satır düğmesi için sol ve sağ boşluk, piksel. */
async function bosluklar(page: Page): Promise<{ sol: number; sag: number }[]> {
  await expect(page.locator('main [data-yer="satir"]').first()).toBeVisible({ timeout: 30_000 });
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main li [data-yer="satir"]')].map((dugme) => {
      const daire = (dugme.querySelector('[class*="karakter"]') ?? dugme).getBoundingClientRect();
      const satir = dugme.closest('li') as HTMLElement;
      let dal: HTMLElement = dugme;
      while (dal.parentElement && dal.parentElement !== satir) dal = dal.parentElement;
      const onceki = dal.previousElementSibling?.getBoundingClientRect();
      const kutu = satir.getBoundingClientRect();
      return {
        sol: Math.round(daire.left - (onceki ? onceki.right : kutu.left)),
        sag: Math.round(kutu.right - daire.right),
      };
    }),
  );
}

for (const [ad, yol, genislik] of [
  ['Dashboard, 320 piksel', '/dashboard', ILK_GENISLIK],
  ['Dashboard, masaüstü', '/dashboard', MASAUSTU],
  ['Kararlar, masaüstü', '/yonetim/kararlar', MASAUSTU],
] as const) {
  test(`${ad}: satır sonundaki asistan düğmesinin iki yanındaki boşluk eşittir`, async ({
    page,
  }) => {
    await ac(page, yol, { genislik });
    const olcumler = await bosluklar(page);
    expect(olcumler.length).toBeGreaterThan(0);
    for (const olcum of olcumler) {
      expect(Math.abs(olcum.sol - olcum.sag), JSON.stringify(olcum)).toBeLessThanOrEqual(1);
    }
  });
}
