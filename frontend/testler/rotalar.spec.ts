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
/**
 * Bazı sayfalarda başlık genel ad değildir. Kişinin sayfasında başlık kişinin adıdır.
 * Masaüstünde ayrıntı listenin yanında açılır. Bu yüzden orada listenin başlığı görünür.
 * Eski "Özet" adresi Dashboard sayfasına yönlenir.
 */
const OZEL_BASLIKLAR: Record<string, { telefon?: string; masaustu?: string }> = {
  musteri: { telefon: 'Arslan Elektrik', masaustu: 'Müşterilerim' },
  'ag-ortak': { masaustu: 'Ağım' },
  'yonetim-ozet': { telefon: 'Genel özet', masaustu: 'Genel özet' },
  'yonetim-ortak': { telefon: 'Zeynep Doğan', masaustu: 'Ortaklar' },
};

for (const adres of SINANACAK_ADRESLER) {
  test.describe(`${adres.kimlik} (${adres.ornekYol})`, () => {
    for (const genislik of GENISLIKLER) {
      test(`${genislik.ad} genişlikte doğru açılır`, async ({ page }) => {
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        await page.goto(adres.ornekYol);

        const baslik = page.locator('h1');
        await expect(baslik).toHaveCount(1, { timeout: BASLIK_BEKLEME });
        await expect(baslik).toBeVisible();
        const ozel =
          OZEL_BASLIKLAR[adres.kimlik]?.[genislik.width >= 1024 ? 'masaustu' : 'telefon'];
        await expect(baslik).toHaveText(ozel ?? adresMetni(adres, 'baslik'));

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
