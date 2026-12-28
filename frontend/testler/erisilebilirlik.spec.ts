import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { hareketBitsin } from './hareketYardimci';
import { GENISLIKLER } from './genislikler';
import { BASLIK_BEKLEME, SINANACAK_ADRESLER, kucukHedefleriBul } from './yardimci';

/**
 * Her adres 320 piksel ve masaüstü genişliğinde axe ile taranır.
 * WCAG 2.2 AA etiketleri kullanılır. Ciddi ve kritik ihlal testi başarısız yapar.
 * Görünen her etkileşimli öğenin dokunma alanı en az 44 × 44 CSS pikseldir.
 */
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
/**
 * `@axe-core/playwright` kendi `playwright-core` kopyasının `Page` türünü ister.
 * Bu kopyanın sürümü `@playwright/test` ile aynı değildir. Çalışma anında nesne aynıdır.
 */
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/**
 * E-posta önizlemesi güvenlik için kod çalıştırmayan bir çerçevede açılır.
 * axe çerçevenin içinde kod çalıştırır ve orada hiç bitmez. Bu yüzden çerçevenin içi taranmaz.
 * Çerçevenin adı ayrıca denetlenir.
 */
const KOD_CALISTIRMAYAN_CERCEVE = 'iframe[sandbox]:not([sandbox*="allow-scripts"])';

const SINANAN_GENISLIKLER = GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu');

for (const adres of SINANACAK_ADRESLER) {
  test.describe(`${adres.kimlik} (${adres.ornekYol}) erişilebilirlik`, () => {
    for (const genislik of SINANAN_GENISLIKLER) {
      test(`${genislik.ad} genişlikte axe ve dokunma alanı`, async ({ page }) => {
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        await page.goto(adres.ornekYol);
        await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
        // Yazılar belirirken bir an soluktur. Tarama yükleme ve hareket bitince yapılır.
        await expect(page.getByText('Yükleniyor', { exact: true })).toHaveCount(0);
        await page.waitForFunction(() =>
          document
            .getAnimations()
            .every(
              (h) => h.playState !== 'running' || h.effect?.getTiming().iterations === Infinity,
            ),
        );

        await hareketBitsin(page);
        const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
          .withTags(ETIKETLER)
          .exclude(KOD_CALISTIRMAYAN_CERCEVE)
          .analyze();
        for (const cerceve of await page.locator(KOD_CALISTIRMAYAN_CERCEVE).all()) {
          await expect(cerceve, 'çerçevenin adı olmalı').toHaveAttribute('title', /\S/);
        }
        const agirIhlaller = sonuc.violations
          .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
          .map((ihlal) => ({
            kural: ihlal.id,
            etki: ihlal.impact,
            aciklama: ihlal.help,
            ogeler: ihlal.nodes.map((n) => n.target.join(' ')),
          }));
        expect(agirIhlaller, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);

        expect(await kucukHedefleriBul(page), '44 × 44 pikselden küçük hedef olmamalı').toEqual([]);
      });
    }
  });
}
