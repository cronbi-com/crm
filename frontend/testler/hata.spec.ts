import AxeBuilder from '@axe-core/playwright';
import { expect as temelExpect, test } from '@playwright/test';

import { hareketBitsin } from './hareketYardimci';
import { GENISLIKLER } from './genislikler';
import { kucukHedefleriBul, yatayTasma } from './yardimci';

/**
 * Sayfa ilk açılışta örnek API'yi (MSW) başlatır. Yüklü makinede bu birkaç saniye sürer.
 * Bu yüzden bekleme süresi 15 saniyedir. Denetimlerin kendisi değişmez.
 */
const expect = temelExpect.configure({ timeout: 15_000 });

/**
 * Hata ekranları (P7): 403, 404, 500 ve çevrimdışı.
 *
 * Kabul cümlesi: Kullanıcı ne olduğunu yalın Türkçeyle okur.
 * Ne yapacağını tek bir düğmeden anlar.
 */

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

const EKRANLAR = [
  {
    yol: '/yetki-yok',
    baslik: 'Yetkiniz yok',
    metin: 'Bu sayfayı görme izniniz yok.',
    dugme: 'Ana sayfaya dönün',
  },
  {
    yol: '/boyle-bir-sayfa-yok',
    baslik: 'Sayfa bulunamadı',
    metin: 'Bu adreste bir sayfa yok.',
    dugme: 'Ana sayfaya dönün',
  },
  {
    yol: '/sorun',
    baslik: 'Bir sorun oldu',
    metin: 'Sistemde bir sorun oldu.',
    dugme: 'Ana sayfaya dönün',
  },
];

for (const ekran of EKRANLAR) {
  test.describe(`${ekran.yol} ekranı`, () => {
    for (const genislik of GENISLIKLER) {
      test(`${genislik.ad} genişlikte tek eylemle açılır`, async ({ page }) => {
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        await page.goto(ekran.yol);
        await expect(page.locator('h1')).toHaveText(ekran.baslik);
        await expect(page.getByText(ekran.metin)).toBeVisible();
        const ana = page.locator('#ana-icerik');
        await expect(ana.getByRole('button')).toHaveCount(1);
        await expect(ana.getByRole('button')).toHaveText(ekran.dugme);
        expect(await yatayTasma(page)).toBeNull();
        expect(await kucukHedefleriBul(page)).toEqual([]);
      });
    }

    test('düğme ana sayfayı açar', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(ekran.yol);
      await page.getByRole('button', { name: ekran.dugme }).click();
      await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
    });
  });
}

test.describe('sorun ekranı (320 piksel)', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('?donus= varsa "Yeniden deneyin" o sayfayı açar', async ({ page }) => {
    await page.goto('/sorun?donus=%2Fodemeler');
    await page.getByRole('button', { name: 'Yeniden deneyin' }).click();
    await expect(page).toHaveURL(/\/odemeler$/);
  });

  test('bağlantı gidince çevrimdışı ekranına döner, gelince geri döner', async ({
    page,
    context,
  }) => {
    await page.goto('/sorun');
    await expect(page.locator('h1')).toHaveText('Bir sorun oldu');

    await context.setOffline(true);
    await expect(page.locator('h1')).toHaveText('İnternet bağlantınız yok');
    await expect(page.getByText('Cihazınız internete bağlı değil.')).toBeVisible();
    await page.getByRole('button', { name: 'Yeniden deneyin' }).click();
    await expect(page.locator('[data-tur="uyari"]')).toContainText('hâlâ yok');

    await hareketBitsin(page);
    const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const agir = sonuc.violations.filter((i) => ['serious', 'critical'].includes(i.impact ?? ''));
    expect(agir.map((i) => i.id)).toEqual([]);

    await context.setOffline(false);
    await expect(page.locator('h1')).toHaveText('Bir sorun oldu');
  });
});
