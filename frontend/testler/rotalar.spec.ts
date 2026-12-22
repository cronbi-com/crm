import { expect, test } from '@playwright/test';
import { GENISLIKLER } from './genislikler';
import {
  BASLIK_BEKLEME,
  SINANACAK_ADRESLER,
  adresMetni,
  kucukMetinleriBul,
  yaziBilgisi,
  yatayTasma,
} from './yardimci';

/**
 * Her adres her genişlikte açılır. Kabul sırası 320 pikselden başlar.
 *
 * Her açılışta şunlar sınanır:
 * - Sayfanın Türkçe başlığı `<h1>` içinde görünür.
 * - Sayfada yatay taşma yoktur.
 * - "Örnek veri" bandı görünür.
 * - Görünen her metin en az 14 CSS pikseldir. Gövde metni 16 CSS pikseldir.
 * - Gövde yazı tipi Roboto ile başlar ve Roboto yüklenmiştir.
 */
for (const adres of SINANACAK_ADRESLER) {
  test.describe(`${adres.kimlik} (${adres.ornekYol})`, () => {
    for (const genislik of GENISLIKLER) {
      test(`${genislik.ad} genişlikte doğru açılır`, async ({ page }) => {
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        await page.goto(adres.ornekYol);

        const baslik = page.locator('h1');
        await expect(baslik).toHaveCount(1, { timeout: BASLIK_BEKLEME });
        await expect(baslik).toBeVisible();
        await expect(baslik).toHaveText(adresMetni(adres, 'baslik'));

        await expect(page.getByText('Örnek veri').filter({ visible: true }).first()).toBeVisible();

        expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();

        const yazi = await yaziBilgisi(page);
        expect(yazi.govdeBoyutu, 'gövde yazı boyutu').toBe('16px');
        expect(yazi.govdeAilesi, 'gövde yazı ailesi').toMatch(/^["']?Roboto\b/);
        expect(yazi.yaziTipiHazir, 'document.fonts.check("16px Roboto")').toBe(true);
        expect(yazi.yaziTipiYuklendi, 'Roboto yazı tipi yüklenmiş olmalı').toBe(true);

        expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
      });
    }
  });
}
