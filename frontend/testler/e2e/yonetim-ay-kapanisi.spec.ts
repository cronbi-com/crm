/**
 * Kabul cümlesi:
 * Murat Bey /yonetim/ay-kapanisi/2026-10 ekranında kapanışın dört adımını numaralı liste olarak
 * görür. Sıradaki adımı tek bir düğmeyle ve yalın bir onay penceresinden sonra yapar. Ön
 * kapanıştan sonra sunucunun bulduğu farkları cümleyle görür. Ekran kendi kendine hiçbir adımı
 * çalıştırmaz.
 */
import { expect as temelExpect, test, type Page } from '@playwright/test';
import {
  GENISLIKLER,
  ILK_GENISLIK,
  ORTAK_ROLLERI,
  anaDugmeSayisi,
  axeDenetle,
  rolSec,
  yerlesimiDenetle,
  type Genislik,
  type OrnekRol,
} from './yonetimYardimci';

/**
 * Makine çok yüklüyken Vite modülleri yavaş gelir. Bu yüzden bekleme süresi uzundur.
 * Bekleme süresi yalnız beklemeyi uzatır. Denetimlerin kendisi aynıdır.
 */
const expect = temelExpect.configure({ timeout: 30_000 });
test.describe.configure({ timeout: 180_000 });

/** `yonetimYardimci.ac` ile aynı adımlar. Yalnız ilk başlığı daha uzun bekler. */
async function ac(
  page: Page,
  yol: string,
  { rol = 'sahip', genislik = ILK_GENISLIK }: { rol?: OrnekRol; genislik?: Genislik } = {},
): Promise<void> {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await rolSec(page, rol);
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveCount(1, { timeout: 90_000 });
}

const EKIM = '/yonetim/ay-kapanisi/2026-10';
const KASIM = '/yonetim/ay-kapanisi/2026-11';
const MASAUSTU = GENISLIKLER.find((g) => g.width === 1440) ?? ILK_GENISLIK;

function anaDugme(page: Page) {
  return page.locator('main [data-katalog="ana-dugme"]');
}

function adimlar(page: Page) {
  return page.locator('main [data-katalog="numarali-adimlar"] ol > li');
}

/** Ana düğmeye basar, pencerede onaylar ve sonucun cümlesini bekler. */
async function adimYap(page: Page, dugme: string, sonuc: string) {
  await anaDugme(page).filter({ hasText: dugme }).click();
  const pencere = page.getByRole('dialog');
  await expect(pencere).toBeVisible();
  await pencere.locator('[data-katalog="ana-dugme"]').click();
  await expect(pencere).toBeHidden();
  await expect(page.locator('main').getByText(sonuc)).toBeVisible();
}

test.describe('Ay kapanışı 320 piksel', () => {
  test('dört numaralı adım ve tek ana düğme görünür', async ({ page }) => {
    await ac(page, EKIM, { genislik: ILK_GENISLIK });
    await expect(page.getByRole('heading', { level: 2, name: 'Ekim 2026 kapanışı' })).toBeVisible();
    await expect(adimlar(page)).toHaveCount(4);
    await expect(adimlar(page).nth(0)).toContainText('Ay açılır ve hakedişler yazılır.');
    await expect(adimlar(page).nth(3)).toContainText('Ortaklar için ödeme talepleri açılır.');
    await expect(anaDugme(page)).toHaveCount(1);
    await expect(anaDugme(page)).toHaveText('Ön kapanışı başlatın');
    expect(await anaDugmeSayisi(page)).toBe(1);
    await expect(page.getByText('Farklar ön kapanıştan sonra görünür.')).toBeVisible();
    await expect(page.getByText(/Bu ay \d+ ortağa toplam .+ hakediş yazıldı\./)).toBeVisible();
  });

  test('sayfa kendiliğinden hiçbir adımı çalıştırmaz', async ({ page }) => {
    await ac(page, EKIM);
    await expect(anaDugme(page)).toHaveText('Ön kapanışı başlatın');
    await page.reload();
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(anaDugme(page)).toHaveText('Ön kapanışı başlatın');
    await expect(page.locator('main [data-katalog="durum-etiketi"]')).toHaveText('Açık');
  });

  test('üç pencereyle bütün kapanış yapılır', async ({ page }) => {
    await ac(page, EKIM);

    await anaDugme(page).click();
    const pencere = page.getByRole('dialog');
    await expect(pencere).toContainText('Ekim 2026 için ön kapanışı başlatıyor musunuz?');
    await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
    await expect(pencere).toBeHidden();
    await expect(anaDugme(page)).toHaveText('Ön kapanışı başlatın');
    await expect(page.locator('main [data-katalog="durum-etiketi"]')).toHaveText('Açık');

    await adimYap(
      page,
      'Ön kapanışı başlatın',
      'Ön kapanış başladı. Farkları aşağıda görebilirsiniz.',
    );
    await expect(
      page.getByRole('heading', { level: 2, name: 'Ön kapanış farkları' }),
    ).toBeVisible();
    await expect(page.getByText(/ortağın hakedişi değişti\./)).toBeVisible();
    await expect(page.getByText(/Ön kapanışta .+ düzeltme yapıldı\./)).toBeVisible();
    await expect(page.getByText(/Murat Bey ön kapanışı başlattı\./)).toBeVisible();
    await expect(anaDugme(page)).toHaveText('Ayı kapatın');

    await anaDugme(page).click();
    await expect(page.getByRole('dialog')).toContainText('Ekim 2026 ayını kapatıyor musunuz?');
    await expect(page.getByRole('dialog')).toContainText('Bu işlem geri alınamaz.');
    await page.getByRole('dialog').locator('[data-katalog="ana-dugme"]').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.locator('main').getByText('Ay kapandı.')).toBeVisible();

    await adimYap(page, 'Ödeme taleplerini açın', 'Ödeme talepleri açıldı.');
    await expect(anaDugme(page)).toHaveCount(0);
    // Düğme kalktı. Odak kaybolmaz, sonuç cümlesine gider.
    await expect(
      page.locator('main p[role="status"]').filter({ hasText: 'Ödeme talepleri açıldı.' }),
    ).toBeFocused();
    // Takvimde Eylül taleplerinin bağlantısı da vardır. Bakılan bağlantı sıradaki adımdadır.
    const baglanti = page
      .getByRole('region', { name: 'Sıradaki adım' })
      .getByRole('link', { name: 'Ödeme taleplerini görün' });
    await expect(baglanti).toHaveAttribute('href', '/yonetim/odemeler?ay=2026-10');
    await expect(adimlar(page).filter({ hasText: 'Yapıldı' })).toHaveCount(4);
    await expect(page.locator('main [data-katalog="durum-etiketi"]')).toHaveText(
      'Ödeme talebi açıldı',
    );
  });

  test('Kasım 2026 engeli gösterir ve ana düğme yoktur', async ({ page }) => {
    await ac(page, KASIM);
    await expect(page.locator('main [data-katalog="uyari-kutusu"]')).toContainText('henüz bitmedi');
    await expect(anaDugme(page)).toHaveCount(0);
  });
});

test.describe('Ay kapanışı bütün genişlikler', () => {
  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad} genişlikte yerleşim bozulmaz`, async ({ page }) => {
      await ac(page, EKIM, { genislik });
      await yerlesimiDenetle(page);
      await adimYap(
        page,
        'Ön kapanışı başlatın',
        'Ön kapanış başladı. Farkları aşağıda görebilirsiniz.',
      );
      await expect(page.getByText(/ortağın hakedişi değişti\./)).toBeVisible();
      await yerlesimiDenetle(page);
      expect(await anaDugmeSayisi(page)).toBe(1);
    });
  }
});

test.describe('Ay kapanışı roller', () => {
  for (const rol of ['muhasebe', 'operasyon'] as const) {
    test(`${rol} ekranı görür ama ana düğmeyi görmez`, async ({ page }) => {
      await ac(page, EKIM, { rol });
      await expect(adimlar(page)).toHaveCount(4);
      await expect(anaDugme(page)).toHaveCount(0);
      await expect(
        page.getByText('Bu adımı yapma izniniz yok. Bu adımı Sahip yapar.'),
      ).toBeVisible();
    });
  }

  for (const rol of ORTAK_ROLLERI) {
    test(`${rol} yetki yok ekranına gider`, async ({ page }) => {
      await ac(page, EKIM, { rol });
      await expect(page).toHaveURL(/\/yetki-yok$/);
    });
  }
});

test.describe('Ay kapanışı erişilebilirlik', () => {
  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`${genislik.ad} genişlikte axe ihlali yok`, async ({ page }) => {
      await ac(page, EKIM, { genislik });
      await expect(anaDugme(page)).toBeVisible();
      await axeDenetle(page);
      await anaDugme(page).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      // Açılış hareketi bitmeden saydam metin yanlış karşıtlık sonucu verir.
      await page.waitForFunction(() =>
        document.getAnimations().every((a) => a.playState !== 'running'),
      );
      await axeDenetle(page);
    });
  }

  test('klavyeyle pencere açılır, Escape kapatır ve odak düğmeye döner', async ({
    page,
    browserName,
  }) => {
    // macOS WebKit düğmelere yalnız Option+Tab ile gider. Tuşun adı yine "Tab" olur.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await ac(page, EKIM);
    const dugme = anaDugme(page);
    await expect(dugme).toBeVisible();
    let ulasti = false;
    for (let i = 0; i < 40 && !ulasti; i += 1) {
      await page.keyboard.press(tus);
      ulasti = await dugme.evaluate((d) => d === document.activeElement);
    }
    expect(ulasti, 'Tab ana düğmeye ulaşmalı').toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(dugme).toBeFocused();
    await expect(page.locator('main [data-katalog="durum-etiketi"]')).toHaveText('Açık');
  });
});
