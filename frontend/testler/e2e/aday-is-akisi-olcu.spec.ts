import { expect, test, type Page } from '@playwright/test';
import { adimaGit, isAlani, kaynagiAc } from './akisYardimci';
import { ac } from './yonetimYardimci';

/**
 * Kabul cümlesi: Küçük ekranda da kişi kimin için, kaçıncı adımda olduğunu kaydırmadan okur.
 * Seçtiği sonucun ne yapacağını görür. Adımlar arasında başlık ve düğme boyu oynamaz.
 */
const ALCAK = { width: 320, height: 480 };
const TELEFON = { width: 390, height: 844 };
const YATAY = { width: 844, height: 390 };
const ADIMLAR = ['arama', 'sonuc', 'not', 'sonrasi'] as const;

const adayiAc = (page: Page, genislik: { width: number; height: number }) =>
  ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik });

test('320x480 ekranda her adımda ad ve sıra okunur', async ({ page }) => {
  await adayiAc(page, ALCAK);
  await expect(isAlani(page)).toBeVisible();
  for (const [sira, adim] of ADIMLAR.entries()) {
    if (sira > 0) await adimaGit(page, adim);
    await expect(isAlani(page).getByText(`${sira + 1} / 4`, { exact: true })).toBeInViewport({
      ratio: 1,
    });
    // İlk adımda ad üst karttadır. Öteki adımlarda adımın başındadır.
    const ad =
      sira === 0
        ? page.getByRole('heading', { name: 'Ayşe Korkmaz', exact: true })
        : isAlani(page).getByText('Ayşe Korkmaz', { exact: true }).first();
    await expect(ad).toBeInViewport({ ratio: 1 });
  }
});

for (const ekran of [ALCAK, TELEFON]) {
  test(`${ekran.width}x${ekran.height} ekranda seçilen sonucun takip günü kaydırmadan okunur`, async ({
    page,
  }) => {
    await adayiAc(page, ekran);
    await expect(isAlani(page)).toBeVisible();
    await adimaGit(page, 'sonuc');
    await isAlani(page).getByRole('button', { name: 'Açmadı', exact: true }).click();
    const cumle = isAlani(page).locator('[data-parca="secim-aciklamasi"]');
    await expect(cumle).toContainText('Sonraki takip günü 19 Kasım 2026');
    await expect(cumle).toBeInViewport({ ratio: 1 });
    // Sabit alt çubuk cümlenin üstünü örtmez.
    await expect
      .poll(() =>
        cumle.evaluate((oge) => {
          const kutu = oge.getBoundingClientRect();
          const ustteki = document.elementFromPoint(kutu.left + 8, kutu.bottom - 4);
          return ustteki !== null && (oge.contains(ustteki) || ustteki.contains(oge));
        }),
      )
      .toBe(true);
  });
}

test('alt çubuğun geri düğmesi önceki adıma, ilk adımda listeye döner', async ({ page }) => {
  await adayiAc(page, TELEFON);
  await expect(isAlani(page)).toBeVisible();
  const cubuk = page.locator('[data-parca="alt-eylem-cubugu"]');
  await expect(cubuk.getByRole('link', { name: 'Adaylara dönün' })).toBeVisible();
  await adimaGit(page, 'not');
  await cubuk.getByRole('button', { name: '“Sonuç” adımına dönün' }).click();
  await expect(page.locator('[data-adim="sonuc"]')).toHaveAttribute('aria-current', 'step');
  await cubuk.getByRole('button', { name: '“Arayın” adımına dönün' }).click();
  await expect(page.locator('[data-adim="arama"]')).toHaveAttribute('aria-current', 'step');
  await cubuk.getByRole('link', { name: 'Adaylara dönün' }).click();
  await expect(page).toHaveURL(/\/crm\/adaylar(\?|$)/);
});

for (const ekran of [TELEFON, { width: 1280, height: 900 }]) {
  test(`${ekran.width} ekranda adım başlığının boyu değişmez`, async ({ page }) => {
    await adayiAc(page, ekran);
    await expect(isAlani(page)).toBeVisible();
    const boylar = new Set<string>();
    for (const adim of ADIMLAR) {
      await adimaGit(page, adim);
      boylar.add(
        await isAlani(page)
          .getByRole('heading', { level: 2 })
          .first()
          .evaluate((oge) => getComputedStyle(oge).fontSize),
      );
    }
    expect([...boylar]).toHaveLength(1);
  });
}

test('844x390 ekranda ana düğme ikincilden dar ya da kısa değildir', async ({ page }) => {
  await adayiAc(page, YATAY);
  await expect(isAlani(page)).toBeVisible();
  await adimaGit(page, 'not');
  await isAlani(page).getByRole('textbox', { name: 'Not', exact: true }).fill('Salı dönecek.');
  const ana = await isAlani(page).locator('[data-katalog="ana-dugme"]').boundingBox();
  const ikincil = await isAlani(page)
    .getByRole('button', { name: 'Kaydedin ve sıradaki adaya geçin' })
    .boundingBox();
  expect(ana && ikincil).toBeTruthy();
  expect(ana?.width ?? 0).toBeGreaterThanOrEqual((ikincil?.width ?? 0) - 1);
  expect(ana?.height ?? 0).toBeGreaterThanOrEqual((ikincil?.height ?? 0) - 1);
});

test('telefonda açılan kaynak satırının içinde ikinci gölgeli kutu yoktur', async ({ page }) => {
  await adayiAc(page, TELEFON);
  await expect(isAlani(page)).toBeVisible();
  for (const kod of ['gorevler', 'gecmis', 'kisiler']) {
    const satir = await kaynagiAc(page, kod);
    const golgeli = await satir.evaluate(
      (oge) =>
        [...oge.querySelectorAll('*')].filter(
          (ic) => getComputedStyle(ic).boxShadow !== 'none' && ic.clientWidth > 200,
        ).length,
    );
    expect(golgeli, kod).toBe(0);
  }
});

test('biten, açık ve gelecek adımın çizgisi kalınlık ve işaretle de ayrılır', async ({ page }) => {
  await adayiAc(page, TELEFON);
  await expect(isAlani(page)).toBeVisible();
  await adimaGit(page, 'sonuc');
  await isAlani(page).getByRole('button', { name: 'Açmadı', exact: true }).click();
  await isAlani(page).getByRole('button', { name: 'Not ekleyin' }).click();
  await page.getByRole('button', { name: 'Kaydedin ve devam edin' }).click();
  const biten = page.locator('[data-adim="sonuc"]');
  await expect(biten).toHaveAttribute('data-bitti', /.*/);
  await expect(biten.locator('svg')).toBeVisible();
  await expect(biten).toHaveAccessibleName(/Açmadı, kaydedildi/);
  await expect(page.locator('[data-adim="sonrasi"]')).toHaveAttribute('aria-current', 'step');
});

test('844x390 ekranda müşterinin dört aşaması tek satırdadır', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001?akis=sonuc', {
    rol: 'ortak',
    genislik: { width: 844, height: 390 },
  });
  const asamalar = page.locator('[data-parca="adim"] [data-grup]');
  await expect(asamalar).toHaveCount(4);
  const ustler = await asamalar.evaluateAll((ogeler) =>
    ogeler.map((oge) => Math.round(oge.getBoundingClientRect().top)),
  );
  expect(new Set(ustler).size).toBe(1);
});
