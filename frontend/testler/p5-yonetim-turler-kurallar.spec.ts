import AxeBuilder from '@axe-core/playwright';
import { expect as temelBeklenti, test, type Page } from '@playwright/test';
import { hareketBitsin } from './hareketYardimci';
import { GENISLIKLER } from './genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Kabul cümleleri (P5 ekran 3):
 * - Sahip bir türün özetini ve kural sürümlerini okur. Açık taslağa "Taslağı açın" ile gider.
 * - Sahip taslak bloğun ayarını çekmecedeki formla değiştirir. Sunucunun yeni özeti görünür.
 * - Sahip senaryoyu çalıştırır, senaryo ekranına gider, döner ve taslağı yayınlar.
 *   Yayından sonra sürüm salt okunur olur.
 * - Yürürlükteki sürüm salt okunurdur. Açık taslak varsa "Açık taslağı görün" bağlantısı görünür.
 * - Koşullu kural çekmecesinde Türkçe önizleme tohum kuralı okur. 120 gün 90 güne iner.
 * - Muhasebe yalnız okur. Ortak bu ekranı göremez. Sayfa başlığı yine görünür.
 * - Her genişlikte sayfa yatay taşmaz. Metin 14 pikselden küçük olmaz. Hedefler 44 pikseldir.
 */

const TUR_BASLIGI = 'Bir tür';
const SURUM_BASLIGI = 'Kural sürümü';
/** Geliştirme sunucusu ilk açılışta modülleri derler. Bu yüzden bekleme süresi uzundur. */
const expect = temelBeklenti.configure({ timeout: 20_000 });
test.setTimeout(120_000);

/** Başlangıç günü bugünden sonra olmalıdır. Sabit gün yazılırsa test o gün gelince düşer. */
const GELECEK_YIL = new Date().getFullYear() + 1;
const YIL_BASI = new Date(GELECEK_YIL, 0, 1).toLocaleDateString('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  weekday: 'long',
});

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

async function rolSec(page: Page, rol: string) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

async function surumAc(page: Page, tur: string, surum: number) {
  await page.goto(`/yonetim/turler/${tur}/kurallar/${surum}`);
  await expect(page.locator('h1')).toHaveText(SURUM_BASLIGI);
  await expect(page.getByRole('heading', { level: 2, name: `Sürüm ${surum}` })).toBeVisible();
}

function blok(page: Page, tur: string) {
  return page.locator(`li[data-blok="${tur}"]`);
}

async function anaDugmeSayisi(page: Page) {
  return page.locator('[data-katalog="ana-dugme"]:visible').count();
}

/**
 * Ölçü denetimi. Anahtarın görünür boyu küçüktür ama dokunma alanı `::after` ile büyür.
 * Ortak yardımcı bu alanı sayar. Bu yüzden ayrık durum yoktur.
 */
async function olculeriDenetle(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

test.describe('320 piksel kabul yolculukları', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
  });

  test('çözüm ortağı taslağı: ayar, senaryo ve yayın', async ({ page }) => {
    await page.goto('/yonetim/turler/cozum-ortagi');
    await expect(page.locator('h1')).toHaveText(TUR_BASLIGI);
    await page.getByRole('button', { name: 'Taslağı açın' }).click();
    await expect(page).toHaveURL(/\/yonetim\/turler\/cozum-ortagi\/kurallar\/2$/);
    await expect(
      page.getByText('Bu taslak yayınlanırsa 1 Ocak 2027 Cuma günü yürürlüğe girer.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);

    await blok(page, 'takip-suresi')
      .getByRole('button', { name: /Takip süresi bloğu için ayarları değiştirin/ })
      .click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await olculeriDenetle(page);
    const alan = cekmece.getByLabel('Geçerlilik süresi (ay)');
    await alan.fill('9');
    await cekmece.getByRole('button', { name: 'Ayarları kaydedin' }).click();
    await expect(cekmece).toBeHidden();
    await expect(blok(page, 'takip-suresi').locator('[data-blok-ozeti]')).toHaveText(
      'Tanıştırma 9 ay içinde satışa dönerse geçerlidir.',
    );

    await page.getByRole('button', { name: 'Senaryoyu çalıştırın' }).click();
    await expect(page).toHaveURL(/\/yonetim\/senaryolar\/S-\d{4}$/);
    await expect(page.locator('h1')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/kurallar\/2$/);
    await expect(page.getByRole('link', { name: 'Son senaryoyu görün' })).toBeVisible();
    await page.getByRole('button', { name: 'Taslağı yayınlayın' }).click();
    const onay = page.getByRole('dialog');
    await expect(onay.getByText('Sürüm 1 Ocak 2027 Cuma günü yürürlüğe girer.')).toBeVisible();
    await onay.getByRole('button', { name: 'Taslağı yayınlayın' }).click();
    await expect(page.getByText('Sürüm 2 yayınlandı.')).toBeVisible();
    await expect(
      page.getByText('Onaylı sürüm değişmez. Değiştirmek için yeni taslak açın.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /ayarları değiştirin/ })).toHaveCount(0);
    await expect(page.getByText('Bu sürüm 1 Ocak 2027 Cuma günü yürürlüğe girecek.')).toBeVisible();
  });

  test('yürürlükteki sürüm salt okunurdur ve açık taslağa bağlanır', async ({ page }) => {
    await surumAc(page, 'cozum-ortagi', 1);
    await expect(
      page.getByText('Bu sürüm 1 Mayıs 2024 Çarşamba gününden beri geçerli.'),
    ).toBeVisible();
    await expect(
      page.getByText('Onaylı sürüm değişmez. Değiştirmek için yeni taslak açın.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni taslak açın' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Açık taslağı görün' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /bloğu çıkarın|ayarları değiştirin/i }),
    ).toHaveCount(0);

    await blok(page, 'taban-oran').getByRole('button', { name: 'Ayarları görün' }).click();
    await expect(blok(page, 'taban-oran').getByText('Satışı kapatanın oranı')).toBeVisible();
    await expect(blok(page, 'taban-oran').getByText('%15', { exact: true })).toBeVisible();
    await olculeriDenetle(page);

    await page.getByRole('link', { name: 'Açık taslağı görün' }).click();
    await expect(page).toHaveURL(/\/kurallar\/2$/);
  });

  test('marka elçisi koşullu kuralı: önizleme ve 90 gün', async ({ page }) => {
    await surumAc(page, 'marka-elcisi', 2);
    const kosul = blok(page, 'kosullu-kural');
    await kosul.getByRole('button', { name: /ayarları değiştirin/ }).click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece.getByText(/Eğer .*120.*/).first()).toBeVisible();
    await olculeriDenetle(page);
    const ikinci = cekmece.getByRole('group', { name: '2. koşul' });
    const deger = ikinci.getByLabel('Değer');
    await deger.fill('90');
    await deger.blur();
    await expect(cekmece.getByText(/Eğer .*90.*/).first()).toBeVisible();
    await cekmece.getByRole('button', { name: 'Ayarları kaydedin' }).click();
    await expect(cekmece).toBeHidden();
    await expect(kosul.locator('[data-blok-ozeti]')).toContainText('90 gün');
  });

  test('kadrolu uzman taslağı: tarih seçilir ve yayınlanır', async ({ page }) => {
    await surumAc(page, 'kadrolu-uzman', 2);
    await expect(page.getByText('Yürürlük tarihi henüz seçilmedi.')).toBeVisible();
    const tarih = page.getByLabel('Yürürlüğe giriş günü');
    await tarih.click();
    await tarih.fill(`${GELECEK_YIL}-01-01`);
    await tarih.press('Enter');
    await page.getByRole('heading', { level: 2, name: 'Yürürlük tarihi' }).click();
    await expect(tarih).toHaveValue(YIL_BASI);
    await page.getByRole('button', { name: 'Tarihi kaydedin' }).click();
    await expect(
      page.getByText(`Bu taslak yayınlanırsa ${YIL_BASI} günü yürürlüğe girer.`),
    ).toBeVisible();
    // Sözleşme: taslak değişince sunucu son senaryoyu boşaltır. Tarih de bir değişikliktir.
    // Bu yüzden tohum senaryo S-0001 düşer ve senaryo yeniden çalışır.
    await expect(page.getByRole('link', { name: 'Son senaryoyu görün' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Senaryoyu çalıştırın' }).click();
    await expect(page).toHaveURL(/\/yonetim\/senaryolar\/S-\d{4}$/);
    await page.goBack();
    await page.getByRole('button', { name: 'Taslağı yayınlayın' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Taslağı yayınlayın' }).click();
    await expect(page.getByText('Sürüm 2 yayınlandı.')).toBeVisible();
  });

  test('kadrolu uzman taslağının tohum senaryosu görünür', async ({ page }) => {
    await surumAc(page, 'kadrolu-uzman', 2);
    await expect(page.getByRole('link', { name: 'Son senaryoyu görün' })).toHaveAttribute(
      'href',
      '/yonetim/senaryolar/S-0001',
    );
    await expect(page.getByText('Önce yürürlük tarihini seçin.')).toBeVisible();
    // Senaryo var ama tarih yok. Yayın düğmesi çıkmaz. Uyarı kutusu nedeni söyler.
    expect(await anaDugmeSayisi(page)).toBe(0);
    await expect(page.getByRole('button', { name: 'Taslağı yayınlayın' })).toHaveCount(0);
  });

  test('koşulsuz koşullu kural kaydedilmez ve hata odak alır', async ({ page }) => {
    let putSayisi = 0;
    page.on('request', (istek) => {
      if (istek.method() === 'PUT') putSayisi += 1;
    });
    await surumAc(page, 'marka-elcisi', 2);
    await blok(page, 'kosullu-kural')
      .getByRole('button', { name: /ayarları değiştirin/ })
      .click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece.getByRole('button', { name: 'Çekmeceyi kapatın' })).toBeVisible();
    await expect(
      cekmece.getByText(
        'Önizleme formdaki sonuca göre yazılır. Sonucu değiştirince önizleme de değişir.',
      ),
    ).toBeVisible();
    const cikarDugmeleri = cekmece.getByRole('button', { name: 'Koşulu çıkarın' });
    while ((await cikarDugmeleri.count()) > 0) {
      await cikarDugmeleri.first().click();
    }
    await cekmece.getByRole('button', { name: 'Ayarları kaydedin' }).click();
    const uyari = cekmece.getByRole('alert').filter({ hasText: 'En az bir koşul ekleyin.' });
    await expect(uyari).toBeVisible();
    await expect(uyari).toBeFocused();
    expect(putSayisi).toBe(0);
    await cekmece.getByRole('button', { name: 'Çekmeceyi kapatın' }).click();
    await expect(cekmece).toBeHidden();
  });

  test('taşıma ve çıkarmadan sonra odak kaybolmaz', async ({ page }) => {
    await surumAc(page, 'cozum-ortagi', 2);
    await page.getByRole('button', { name: 'Takip süresi bloğunu aşağı alın' }).click();
    await expect(page.locator('li[data-blok]').nth(1)).toHaveAttribute('data-blok', 'takip-suresi');
    await expect(
      page.getByRole('button', { name: 'Takip süresi bloğunu aşağı alın' }),
    ).toBeFocused();

    await page.getByRole('button', { name: 'Taban oran adlı bloğu çıkarın' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Bloğu çıkarın' }).click();
    await expect(page.locator('li[data-blok="taban-oran"]')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Takip süresi bloğu için ayarları değiştirin' }),
    ).toBeFocused();

    await page.getByRole('button', { name: 'Ödeme takvimi adlı bloğu çıkarın' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Bloğu çıkarın' }).click();
    await expect(page.locator('li[data-blok="odeme-takvimi"]')).toHaveCount(0);
    await expect(page.getByLabel('Eklenecek blok')).toBeFocused();
  });

  test('muhasebe yalnız okur', async ({ page }) => {
    await rolSec(page, 'muhasebe');
    await page.goto('/yonetim/turler/cozum-ortagi');
    await expect(page.getByText('Kuralları yalnız işletme sahibi değiştirebilir.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni taslak açın' })).toHaveCount(0);
    await surumAc(page, 'cozum-ortagi', 2);
    await expect(page.getByText('Kuralları yalnız işletme sahibi değiştirebilir.')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /ayarları değiştirin|Senaryoyu|yayınlayın/ }),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bloğu ekleyin' })).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(0);
  });

  test('ortak bu ekranları göremez', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.goto('/yonetim/turler/cozum-ortagi');
    await expect(page.locator('h1')).toHaveText(TUR_BASLIGI);
    await expect(page.getByRole('alert')).toContainText('Bu bilgiyi göremezsiniz.');
    await page.goto('/yonetim/turler/cozum-ortagi/kurallar/1');
    await expect(page.locator('h1')).toHaveText(SURUM_BASLIGI);
    await expect(page.getByRole('alert')).toContainText('Bu bilgiyi göremezsiniz.');
  });

  test('bilinmeyen tür ve sürüm bulunamadı der', async ({ page }) => {
    await page.goto('/yonetim/turler/yok-boyle');
    await expect(page.locator('h1')).toHaveText(TUR_BASLIGI);
    await expect(page.getByText('Bu tür bulunamadı.')).toBeVisible();
    await page.goto('/yonetim/turler/cozum-ortagi/kurallar/99');
    await expect(page.locator('h1')).toHaveText(SURUM_BASLIGI);
    await expect(page.getByText('Bu kural sürümü bulunamadı.')).toBeVisible();
  });
});

test.describe('her genişlikte', () => {
  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad}: tür ve taslak ekranları`, async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      const genis = genislik.width >= 1024;

      await page.goto('/yonetim/turler/cozum-ortagi');
      await expect(page.locator('h1')).toHaveText(TUR_BASLIGI);
      await expect(page.getByRole('link', { name: 'Sürüm 2' })).toBeVisible();
      // Sürümler masaüstünde yan bölümde, telefonda sayfanın içinde durur.
      await expect(page.getByRole('complementary', { name: 'Kural sürümleri' })).toHaveCount(
        genis ? 1 : 0,
      );
      // Telefonda da iki küçük seviye tablosu vardır. Tablo kendi bölümünde kayar.
      await expect(page.getByRole('table', { name: 'Satışı kapatanın seviyeleri' })).toBeVisible();
      expect(await anaDugmeSayisi(page)).toBe(1);
      await olculeriDenetle(page);

      await surumAc(page, 'cozum-ortagi', 2);
      expect(await anaDugmeSayisi(page)).toBe(1);
      await expect(page.locator('li[data-blok]')).toHaveCount(8);
      await olculeriDenetle(page);

      await blok(page, 'takip-suresi')
        .getByRole('button', { name: /(yukarı|aşağı) (taşıyın|alın)$/ })
        .last()
        .click();
      await expect(page.locator('li[data-blok]').nth(1)).toHaveAttribute(
        'data-blok',
        'takip-suresi',
      );

      await page.getByLabel('Eklenecek blok').click();
      await expect(
        page.locator('.ant-select-item-option-disabled', { hasText: 'Kota, bu sürümde zaten var' }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
    });
  }
});

test.describe('erişilebilirlik', () => {
  for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
    for (const adres of [
      '/yonetim/turler/cozum-ortagi',
      '/yonetim/turler/cozum-ortagi/kurallar/2',
      '/yonetim/turler/cozum-ortagi/kurallar/1',
    ]) {
      test(`${genislik.ad} ${adres} axe taraması`, async ({ page }) => {
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        await page.goto(adres);
        await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
        // "Yükleniyor" yazısı belirirken bir an soluktur. Tarama yükleme bitince yapılır.
        await expect(page.getByText('Yükleniyor', { exact: true })).toHaveCount(0);
        await hareketBitsin(page);
        const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const agir = sonuc.violations
          .filter((i) => i.impact === 'serious' || i.impact === 'critical')
          .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
        expect(agir).toEqual([]);
      });
    }
  }
});
