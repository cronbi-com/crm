import { expect as temelBeklenti, test, type Page } from '@playwright/test';
import { GENISLIKLER } from './genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Asistan (P6) uçtan uca testleri. Kabul sırası 320 pikselden başlar.
 *
 * Kabul cümleleri:
 * 1. Ortak "Asistan" sayfasında hazır bir soruya dokunur. Önce cevap görünür. Bakılan veriler altta kapalı durur.
 * 2. Cevap "Örnek asistan" olarak etiketlenir. Canlı yapay zekâ gibi görünmez.
 * 3. Sahip taslak ister. Taslak kartı "Taslak" yazar ve kaydedilmediğini söyler.
 * 4. Sahip süren işleri durumlarıyla görür ve bir işi açar.
 * 5. "Ara" kipi sayfayı bulur ve açar.
 * 6. Masaüstünde Ctrl+K niyet yüzeyini açar. Escape kapatır ve odak geri döner.
 */

/**
 * Asistan paneli ayrı bir parça olarak iner. Bu parça Ant Design X ve X Cards içerir.
 * Geliştirme sunucusunda ilk derleme uzun sürebilir. Bu yüzden bekleme süresi uzundur.
 */
test.describe.configure({ timeout: 120_000 });
const expect = temelBeklenti.configure({ timeout: 20_000 });

async function rolSec(page: Page, rol: 'ortak' | 'sahip'): Promise<void> {
  await page.addInitScript((r) => window.localStorage.setItem('sp-ornek-rol', r), rol);
}

async function sayfaDenetimleri(page: Page): Promise<void> {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

for (const genislik of GENISLIKLER) {
  test.describe(`asistan ${genislik.ad}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
    });

    test('ortak hazır soruyu sorar, önce cevabı sonra kaynağı görür', async ({ page }) => {
      await rolSec(page, 'ortak');
      await page.goto('/asistan');
      const ana = page.locator('main');
      await expect(ana.getByRole('heading', { level: 1, name: 'Asistan' })).toBeVisible();
      await expect(ana.getByText('Örnek asistan').first()).toBeVisible();
      await expect(ana.getByRole('radio')).toHaveCount(4);
      await expect(ana.getByRole('button', { name: 'Ay: Kasım 2026' })).toBeVisible();

      await ana.getByRole('button', { name: 'Bu ay ne kadar kazandım?' }).click();

      const cevap = ana.getByRole('region', { name: 'Asistanın cevabı' });
      await expect(cevap).toContainText('Kasım 2026 ayında');
      await expect(cevap).toContainText('kazandınız');
      await expect(ana.getByText('Bu cevap şu kayıtlara dayanır.')).toBeVisible();
      // Cevap önce gelir. Bakılan veriler cevabın altında kapalı durur ve dokununca açılır.
      const ayrinti = ana.getByText(/^Asistan \d+ veriye baktı$/);
      const cevapYeri = await cevap.boundingBox();
      const ayrintiYeri = await ayrinti.boundingBox();
      expect(ayrintiYeri?.y ?? 0).toBeGreaterThan(
        (cevapYeri?.y ?? 0) + (cevapYeri?.height ?? 0) - 1,
      );
      await expect(ana.getByText('Ayın özeti', { exact: true })).toBeHidden();
      await ayrinti.click();
      await expect(ana.getByText('Ayın özeti', { exact: true })).toBeVisible();
      await sayfaDenetimleri(page);
    });

    test('ortak hakediş açıklama kartını görür', async ({ page }) => {
      await rolSec(page, 'ortak');
      await page.goto('/asistan');
      await page
        .locator('main')
        .getByRole('button', { name: 'Son tutarım neden bu kadar?' })
        .click();
      const kart = page.getByRole('article', { name: /hakedişinizin açıklaması$/ });
      await expect(kart).toBeVisible();
      await expect(kart.getByRole('listitem').first()).toBeVisible();
      await expect(kart).toContainText('Kaynak');
      await sayfaDenetimleri(page);
    });

    test('sahip taslak ister ve taslak kartını görür', async ({ page }) => {
      await rolSec(page, 'sahip');
      await page.goto('/asistan');
      const ana = page.locator('main');
      await ana.getByText('Taslak hazırla', { exact: true }).click();
      const soru = ana.getByRole('textbox', { name: 'Sorunuz' });
      await soru.fill('Kadrolu uzman prim kuralı için taslak hazırlayın.');
      await soru.press('Enter');
      await expect(ana.getByRole('radio', { name: 'Taslak hazırla' })).toBeChecked();
      const kart = ana.getByRole('article', { name: 'Kadrolu uzman için kural taslağı' });
      await expect(kart).toContainText('Taslak');
      await expect(ana.getByRole('region', { name: 'Asistanın cevabı' })).toContainText(
        'Taslak kaydedilmedi',
      );
      await expect(kart.getByRole('link', { name: 'Kuralı inceleyin' })).toHaveAttribute(
        'href',
        '/yonetim/turler/kadrolu-uzman/kurallar/1',
      );
      await sayfaDenetimleri(page);
    });

    test('sahip süren işleri görür ve bir işi açar', async ({ page }) => {
      await rolSec(page, 'sahip');
      await page.goto('/asistan');
      const serit = page.locator('main').getByRole('region', { name: 'Süren işler' });
      await expect(serit.getByRole('listitem')).toHaveCount(4);
      await expect(serit).toContainText('Kasım 2026 ay kapanışı');
      await expect(serit).toContainText('Sırada');
      await expect(serit).toContainText('Tamamlandı');
      await sayfaDenetimleri(page);
      await serit.getByRole('link', { name: /Senaryo: Kadrolu uzman prim oranı/ }).click();
      await expect(page).toHaveURL(/\/yonetim\/senaryolar\/S-0001$/);
    });

    test('"Ara" kipi sayfayı bulur ve açar', async ({ page }) => {
      await rolSec(page, 'ortak');
      await page.goto('/asistan');
      const ana = page.locator('main');
      await ana.getByText('Ara', { exact: true }).click();
      await expect(ana.getByRole('radio', { name: 'Ara' })).toBeChecked();
      await ana.getByRole('textbox', { name: 'Sorunuz' }).fill('ödeme');
      await ana.getByRole('textbox', { name: 'Sorunuz' }).press('Enter');
      const sonuclar = ana.getByRole('region', { name: 'Bulunan sayfalar' });
      await sonuclar
        .getByRole('link', { name: /Ödemeler/ })
        .first()
        .click();
      await expect(page).toHaveURL(/\/odemeler$/);
    });
  });
}

test.describe('masaüstü niyet yüzeyi', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('Ctrl+K niyet yüzeyini açar, Escape kapatır', async ({ page }) => {
    await rolSec(page, 'sahip');
    await page.goto('/yonetim');
    const yuva = page.locator('[data-yuva="niyet-yuzeyi"]');
    const ac = yuva.getByRole('button', { name: /Asistana sorun/ });
    await expect(ac).toBeVisible();
    await ac.focus();
    await page.keyboard.press('ControlOrMeta+k');
    const cekmece = page.getByRole('dialog', { name: 'Asistan' });
    await expect(cekmece).toBeVisible();
    await expect(cekmece.getByRole('textbox', { name: 'Sorunuz' })).toBeFocused();
    await expect(cekmece.getByText('Örnek asistan').first()).toBeVisible();
    await expect(cekmece.getByRole('button', { name: /^Sayfa: / })).toBeVisible();
    await cekmece.getByRole('textbox', { name: 'Sorunuz' }).fill('Hangi kararlar beni bekliyor?');
    await cekmece.getByRole('textbox', { name: 'Sorunuz' }).press('Enter');
    await expect(
      cekmece.getByRole('article', { name: 'Ekim 2026 ödemelerini onaylayın' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(cekmece).toBeHidden();
    await expect(ac).toBeFocused();
  });

  test('ağır asistan parçası çekmece açılmadan inmez', async ({ page }) => {
    const istekler: string[] = [];
    page.on('request', (istek) => istekler.push(istek.url()));
    await rolSec(page, 'sahip');
    await page.goto('/yonetim');
    await expect(page.locator('[data-yuva="niyet-yuzeyi"]').getByRole('button')).toBeVisible();
    const agir = (adres: string) => /AsistanPaneli|@ant-design_x(-card)?\.js/.test(adres);
    expect(istekler.filter(agir), 'çekmece açılmadan istek olmamalı').toEqual([]);
    await page.keyboard.press('ControlOrMeta+k');
    await expect(
      page.getByRole('dialog', { name: 'Asistan' }).getByText('Örnek asistan').first(),
    ).toBeVisible();
    expect(istekler.some(agir), 'çekmece açılınca parça inmeli').toBe(true);
  });

  test('süren işler şeridi yalnız yönetim sayfasında görünür', async ({ page }) => {
    await rolSec(page, 'sahip');
    await page.goto('/crm/adaylar');
    await expect(page.locator('[data-yuva="niyet-yuzeyi"]')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Süren işler' })).toHaveCount(0);
    await page.goto('/yonetim/kararlar');
    const yuva = page.locator('[data-yuva="calisma-seridi"]');
    await expect(yuva.getByRole('region', { name: 'Süren işler' })).toBeVisible();
    await expect(yuva.getByRole('listitem')).toHaveCount(4);
  });

  test('ortak için süren işler şeridi görünmez', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.goto('/');
    await expect(page.locator('[data-yuva="niyet-yuzeyi"]')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Süren işler' })).toHaveCount(0);
  });
});

test.describe('asistan klavye ve koyu bölüm', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('kip seçimi klavyeyle değişir ve odak alt çizgiyle görünür', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.goto('/asistan');
    const sor = page.locator('main').getByRole('radio', { name: 'Sor' });
    await expect(sor).toBeChecked();
    // Tab klavye modunu açar. WebKit radyo düğmesine Tab ile gitmez. Bu yüzden odak doğrudan verilir.
    await page.locator('main').getByRole('textbox', { name: 'Sorunuz' }).focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('html')).toHaveAttribute('data-klavye', 'acik');
    await sor.focus();
    await expect(sor).toBeFocused();
    await page.keyboard.press('ArrowRight');
    const taslak = page.locator('main').getByRole('radio', { name: 'Taslak hazırla' });
    await expect(taslak).toBeChecked();
    const stil = await taslak.evaluate((girdi) => {
      const etiket = girdi.closest('label');
      const s = etiket ? getComputedStyle(etiket) : null;
      return { golge: s?.boxShadow ?? '', cizgi: s?.outlineStyle ?? '' };
    });
    expect(stil.cizgi).toBe('none');
    expect(stil.golge, 'alt çizgi gölgesi').toMatch(/0px 3px 0px 0px/);
  });

  test('konuşmalar klavyeyle değişir ve tek koyu bölüm kalır', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.goto('/asistan');
    const ana = page.locator('main');
    await ana.getByRole('button', { name: 'Bu ay ne kadar kazandım?' }).click();
    await expect(ana.getByRole('region', { name: 'Asistanın cevabı' })).toBeVisible();
    await ana.getByRole('textbox', { name: 'Sorunuz' }).fill('Ödemem ne zaman yapılacak?');
    await ana.getByRole('textbox', { name: 'Sorunuz' }).press('Enter');
    await expect(ana.getByRole('region', { name: 'Asistanın cevabı' })).toHaveCount(2);
    expect(await ana.locator('.sp-koyu').count(), 'en çok bir koyu bölüm').toBe(1);

    await ana.getByRole('button', { name: 'Yeni konuşma' }).click();
    await expect(ana.getByRole('region', { name: 'Asistanın cevabı' })).toHaveCount(0);
    const ilk = ana
      .getByRole('region', { name: 'Konuşmalar' })
      .getByRole('button', { name: 'Bu ay ne kadar kazandım?' });
    await ilk.focus();
    await page.keyboard.press('Enter');
    await expect(ana.getByRole('region', { name: 'Asistanın cevabı' })).toHaveCount(2);
    await sayfaDenetimleri(page);
  });
});
