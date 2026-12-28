import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from './hareketYardimci';
import { GENISLIKLER } from './genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Kabul cümleleri:
 * - Sahip ortaklar listesini açar. Liste "Kim ne kadar kazandırıyor?" sorusunu cevaplar.
 *   Telefonda satırlar, 1024 piksel ve üstünde tablo görünür.
 * - Sahip türe ve ada göre süzer. Süzgeç adrese yazılır. Geri düğmesi önceki listeye döner.
 * - Sahip bir satıra dokunur ve ortağın sayfasını açar. Dört rakam hakedişi ve
 *   müşterileri söyler. Müşteriler, ödemeler ve kurallar ayrı sekmededir.
 * - Muhasebe iki ekranı da görür. Ortak rolü sunucunun "izin yok" mesajını okur.
 * - Hiçbir genişlikte sayfa yana taşmaz, metin 14 pikselden küçük olmaz.
 *   Etkileşimli öğeler en az 44 × 44 pikseldir.
 */

const LISTE = '/yonetim/ortaklar';
const ORNEK_ORTAK = '/yonetim/ortaklar/istoc-cozum-02';

test.describe.configure({ timeout: 180_000 });

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);

/**
 * Adresi açar ve uygulamanın açılmasını bekler.
 * Geliştirme sunucusu modülleri tek tek verir. İlk açılış birkaç saniye sürebilir.
 */
async function ac(page: Page, yol: string) {
  await page.goto(yol);
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
}

async function rolSec(page: Page, rol: string) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

async function agirIhlaller(page: Page) {
  // Sekme rengi yavaşça değişir. Renkler hareket bitince denetlenir.
  await page.waitForFunction(() =>
    document.getAnimations().every((hareket) => hareket.playState !== 'running'),
  );
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  return sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
}

/** Sonuçların bölümü. Telefonda kartlar, masaüstünde tablo bu bölümde durur. */
function sonuclar(page: Page) {
  return page.getByRole('region', { name: 'Ortaklar ve hakedişleri', exact: true });
}

/** Ortağın sayfası. Telefonda ayrı sayfadır, masaüstünde listenin yanındaki bölümdür. */
function ortakSayilari(page: Page) {
  return page.getByRole('list', { name: 'Ortağın sayıları' });
}

async function genelDenetim(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 × 44 pikselden küçük hedef olmamalı').toEqual([]);
}

test.describe('ortaklar 320 piksel', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
  });

  test('liste satırlarla görünür ve türe göre süzülür', async ({ page }) => {
    await ac(page, LISTE);
    await expect(page.locator('h1')).toHaveText('Ortaklar');
    await expect(sonuclar(page)).toBeVisible();
    await expect(sonuclar(page).getByRole('listitem').first()).toBeVisible();
    await expect(page.locator('main table')).toHaveCount(0);
    await expect(page.getByText(/^\d+ ortak listeleniyor\.$/)).toBeVisible();
    await genelDenetim(page);

    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await page.getByRole('combobox', { name: 'Ortak türü' }).click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option', { hasText: 'Marka elçisi' })
      .click();
    await expect(page).toHaveURL(/tur=marka-elcisi/);
    // Ayarlar kapanınca seçili tür kısa bir satırda görünür kalır.
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await expect(page.getByText('Ortak türü: Marka elçisi')).toBeVisible();
    const satirlar = sonuclar(page).getByRole('listitem');
    await expect(satirlar.first()).toBeVisible();
    const turler = await satirlar.allInnerTexts();
    expect(turler.every((s) => s.includes('Marka elçisi'))).toBe(true);
    await genelDenetim(page);

    await page.goBack();
    await expect(page).not.toHaveURL(/tur=/);
    await expect(page.getByText('Ortak türü: Marka elçisi')).toHaveCount(0);
  });

  test('ad araması ve süzgeçleri temizleme çalışır', async ({ page }) => {
    await ac(page, LISTE);
    await page.getByRole('searchbox', { name: 'Ad ya da kod' }).fill('istoc-cozum-01');
    await page.getByRole('button', { name: 'Bulun' }).click();
    await expect(page).toHaveURL(/ara=istoc-cozum-01/);
    await expect(sonuclar(page).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText('1 ortak listeleniyor.')).toBeVisible();

    await page.getByRole('searchbox', { name: 'Ad ya da kod' }).fill('olmayan kisi');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Bu süzgeçlere uyan ortak yok.')).toBeVisible();
    await genelDenetim(page);
    await page.getByRole('button', { name: 'Süzgeçleri temizleyin' }).first().click();
    await expect(page).not.toHaveURL(/ara=/);
    await expect(sonuclar(page)).toBeVisible();
  });

  test('satırdan ortağın sayfası açılır ve geri dönülür', async ({ page }) => {
    await ac(page, `${LISTE}?ara=istoc-cozum-02`);
    await sonuclar(page).getByRole('link').first().click();
    await expect(page).toHaveURL(/\/yonetim\/ortaklar\/istoc-cozum-02/);
    const baslik = page.getByRole('heading', { level: 1 });
    await expect(baslik).toHaveText('Sinan Koç', { timeout: 45_000 });

    await expect(ortakSayilari(page).getByRole('listitem')).toHaveCount(4);
    await expect(ortakSayilari(page)).toContainText('bugüne kadar');
    await expect(ortakSayilari(page)).toContainText('Bu ay hakediş');
    await expect(
      page.getByRole('region', { name: 'Performans' }).getByRole('listitem').first(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Aylara göre hakediş' })).toBeVisible();
    await expect(page.getByText(/çalışmaya başladı\.$/)).toBeVisible();
    await genelDenetim(page);

    await page.getByRole('tab', { name: 'Müşteriler' }).click();
    await expect(
      page.getByRole('tabpanel', { name: 'Müşteriler' }).getByRole('listitem').first(),
    ).toBeVisible();
    await genelDenetim(page);

    await page.getByRole('button', { name: 'Ortaklara dönün' }).click();
    await expect(page).toHaveURL(/\/yonetim\/ortaklar(\?.*)?$/);
    await expect(baslik).toHaveText('Ortaklar');
  });

  test('bütün aylar adresle açılır, geri düğmesi doğrudan listeye döner', async ({ page }) => {
    await ac(page, `${LISTE}?ara=istoc-cozum-02`);
    await sonuclar(page).getByRole('link').first().click();
    const aylar = page.getByRole('region', { name: 'Aylara göre hakediş' }).getByRole('listitem');
    await expect(aylar).toHaveCount(12);
    await page.getByRole('button', { name: 'Bütün ayları görün' }).click();
    await expect(page).toHaveURL(/aylar=hepsi/);
    expect(await aylar.count()).toBeGreaterThan(12);
    await page.goBack();
    await expect(page).toHaveURL(/\/yonetim\/ortaklar\?ara=istoc-cozum-02$/);
    await expect(sonuclar(page).getByRole('listitem')).toHaveCount(1);
  });

  test('türün alanları şemadaki adlarla görünür', async ({ page }) => {
    await ac(page, '/yonetim/ortaklar/istoc-cozum-01');
    const bilgiler = page.getByRole('region', { name: 'Ortağın bilgileri' });
    await expect(bilgiler).toContainText('Şirket türü');
    await expect(bilgiler).toContainText('Şahıs şirketi');
    // Vergi profilinin adı yazar. Sistemin iç kodu ("fatura") ekrana çıkmaz.
    await expect(bilgiler.getByRole('cell', { name: 'Şirket faturası' })).toBeVisible();
  });

  test('bilinmeyen kodda bulunamadı durumu görünür', async ({ page }) => {
    await ac(page, '/yonetim/ortaklar/olmayan-ortak-99');
    await expect(page.locator('h1')).toHaveText('Bir ortak', { timeout: 45_000 });
    await expect(page.getByText('Bu ortak bulunamadı.')).toBeVisible();
  });

  test('muhasebe iki ekranı da görür', async ({ page }) => {
    await rolSec(page, 'muhasebe');
    await ac(page, LISTE);
    await expect(sonuclar(page)).toBeVisible();
    await ac(page, ORNEK_ORTAK);
    await expect(ortakSayilari(page)).toContainText('bugüne kadar');
  });

  test('ortak rolü izin yok mesajını görür', async ({ page }) => {
    await rolSec(page, 'ortak');
    for (const [adres, baslik] of [
      [LISTE, 'Ortaklar'],
      [ORNEK_ORTAK, 'Bir ortak'],
    ] as const) {
      await ac(page, adres);
      await expect(page.locator('h1')).toHaveText(baslik);
      await expect(page.getByRole('alert')).toContainText('Bu sayfayı göremezsiniz.');
      await expect(page.getByRole('button', { name: 'Tekrar deneyin' })).toHaveCount(0);
    }
  });
});

test.describe('ortaklar bütün genişlikler', () => {
  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad} genişlikte liste ve ayrıntı`, async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      const genis = genislik.width >= 1024;

      await ac(page, LISTE);
      await expect(page.locator('h1')).toHaveText('Ortaklar');
      if (genis) {
        await expect(page.locator('main table')).toBeVisible();
      } else {
        await expect(sonuclar(page).getByRole('listitem').first()).toBeVisible();
        await expect(page.locator('main table')).toHaveCount(0);
      }
      await genelDenetim(page);

      await ac(page, ORNEK_ORTAK);
      await expect(page.getByRole('heading', { name: 'Sinan Koç' })).toBeVisible({
        timeout: 45_000,
      });
      await expect(ortakSayilari(page)).toContainText('bugüne kadar');
      await expect(page.getByRole('heading', { name: 'Performans' })).toBeVisible();
      await genelDenetim(page);
    });
  }

  test('masaüstünde tablodan ortağın sayfası açılır', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await ac(page, `${LISTE}?ara=istoc-cozum-02`);
    await page.locator('main table').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/yonetim\/ortaklar\/istoc-cozum-02/);
    await expect(ortakSayilari(page)).toContainText('bugüne kadar');
  });
});

test.describe('ortaklar erişilebilirlik', () => {
  for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
    test(`${genislik.ad} genişlikte axe`, async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await ac(page, LISTE);
      await expect(page.getByText(/ortak listeleniyor\.$/)).toBeVisible();
      expect(await agirIhlaller(page), 'liste').toEqual([]);
      await ac(page, ORNEK_ORTAK);
      await expect(page.getByRole('heading', { name: 'Performans' })).toBeVisible();
      expect(await agirIhlaller(page), 'ayrıntı').toEqual([]);
    });
  }
});
