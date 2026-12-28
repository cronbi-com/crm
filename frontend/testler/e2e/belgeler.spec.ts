import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Ortak hangi faturayı keseceğini numaralı adımlarla görür.
 * Faturaya yazacağı tutarları görür.
 * Kestiği faturayı yükler ve eşleşme durumunu görür.
 * Kadrolu uzman "Priminiz bordroya eklenir." cümlesini görür.
 */

const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

// Geliştirme sunucusu ilk açılışta modülleri derler. Testlerin süresi bu yüzden uzundur.
test.describe.configure({ timeout: 90_000 });

const DAR = GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu');

async function ac(page: Page, rol: string, genislik: { width: number; height: number }) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await page.goto('/belgeler');
  await expect(page.locator('h1')).toHaveText('Belgelerim', { timeout: 30_000 });
  await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible({ timeout: 30_000 });
}

async function agirIhlaller(page: Page) {
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  return sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
}

function pdfDosyasi(ad = 'ekim-faturasi.pdf', boyut = 0) {
  const icerik = boyut > 0 ? Buffer.alloc(boyut) : Buffer.from('%PDF-1.4 örnek');
  return { name: ad, mimeType: 'application/pdf', buffer: icerik };
}

test.describe('Belgelerim ortak', () => {
  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad} genişlikte faturayı, tutarları ve adımları gösterir`, async ({ page }) => {
      await ac(page, 'ortak', genislik);
      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap).toContainText('Ekim 2026 için 87.392,04 ₺ tutarında fatura kesin.');
      await expect(cevap).toContainText('Son gün 30 Kasım 2026 Pazartesi.');

      await expect(
        page.getByRole('heading', { level: 2, name: 'Faturaya yazacaklarınız' }),
      ).toBeVisible();
      await expect(page.getByText('KDV hariç tutar 72.826,70 ₺ olur.')).toBeVisible();
      await expect(page.getByText('KDV %20 oranıyla 14.565,34 ₺ olur.')).toBeVisible();
      await expect(page.getByText('Faturanın toplamı 87.392,04 ₺ olur.')).toBeVisible();
      await expect(page.getByText('Bu faturadan stopaj kesilmez.')).toBeVisible();
      await expect(page.getByText('iStoc Örnek Teknoloji Anonim Şirketi').first()).toBeVisible();

      const adimlar = page.locator('[data-katalog="numarali-adimlar"] ol > li');
      expect(await adimlar.count()).toBeGreaterThanOrEqual(5);
      await expect(adimlar.first()).toBeVisible();

      await expect(
        page.getByRole('heading', { level: 2, name: 'Faturanızı yükleyin' }),
      ).toBeVisible();
      await expect(page.getByText('Dosya seçin')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Faturayı yükleyin' })).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 2, name: 'Belgelerin durumu' }),
      ).toBeVisible();
      await expect(page.getByText('Yüklemeniz bekleniyor').first()).toBeVisible();

      expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
      expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
      expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
      if (genislik.ad === '320' || genislik.ad === 'masaustu') {
        expect(await agirIhlaller(page), 'ciddi axe ihlali olmamalı').toEqual([]);
      }
    });
  }

  for (const genislik of DAR) {
    test(`${genislik.ad} genişlikte PDF faturayı yükler`, async ({ page }) => {
      await ac(page, 'ortak', genislik);
      await page.getByLabel('Dosya seçin').setInputFiles(pdfDosyasi());
      await expect(page.getByText('ekim-faturasi.pdf').first()).toBeVisible();
      await page.getByRole('button', { name: 'Faturayı yükleyin' }).click();
      await expect(
        page.getByText('Faturanızı aldık. Muhasebe ödemeyle eşleştiriyor.'),
      ).toBeVisible();
      await expect(page.getByText('Kontrol ediliyor').first()).toBeVisible();
      expect(await yatayTasma(page)).toBeNull();
    });
  }

  test('320 genişlikte metin dosyasını Türkçe mesajla reddeder', async ({ page }) => {
    await ac(page, 'ortak', GENISLIKLER[0]);
    await page
      .getByLabel('Dosya seçin')
      .setInputFiles({ name: 'not.txt', mimeType: 'text/plain', buffer: Buffer.from('merhaba') });
    await page.getByRole('button', { name: 'Faturayı yükleyin' }).click();
    await expect(page.getByText('Dosya PDF, XML, JPG ya da PNG olmalı.')).toBeVisible();
    await expect(page.getByText('Faturanızı aldık.')).toHaveCount(0);
  });

  test('320 genişlikte 5 MB üstündeki dosyayı reddeder', async ({ page }) => {
    await ac(page, 'ortak', GENISLIKLER[0]);
    await page
      .getByLabel('Dosya seçin')
      .setInputFiles(pdfDosyasi('buyuk.pdf', 5 * 1024 * 1024 + 1));
    await page.getByRole('button', { name: 'Faturayı yükleyin' }).click();
    await expect(page.getByText('Dosya en çok 5 MB olmalı.')).toBeVisible();
  });

  test('320 genişlikte dosya seçmeden yüklemeyi durdurur', async ({ page }) => {
    await ac(page, 'ortak', GENISLIKLER[0]);
    await page.getByRole('button', { name: 'Faturayı yükleyin' }).click();
    await expect(page.getByText('Yüklemek için bir dosya seçin.')).toBeVisible();
  });

  test('klavyeyle dosya alanına ve ana düğmeye ulaşılır', async ({ page, browserName }) => {
    // Safari ailesinde Tab yalnız yazı alanlarına gider. Düğmelere Option+Tab ile gidilir.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await ac(page, 'ortak', GENISLIKLER[0]);
    const girdi = page.getByLabel('Dosya seçin');
    const dugme = page.getByRole('button', { name: 'Faturayı yükleyin' });
    let girdiyeUlasti = false;
    let dugmeyeUlasti = false;
    for (let i = 0; i < 80 && !(girdiyeUlasti && dugmeyeUlasti); i += 1) {
      await page.keyboard.press(tus);
      if (await girdi.evaluate((o) => o === document.activeElement)) {
        girdiyeUlasti = true;
        // Girdi gizlidir. Odak çizgisi görünen etiketin altında olmalı. Çizgi çevrelemez.
        const golge = await page
          .locator('label', { hasText: 'Dosya seçin' })
          .evaluate((o) => getComputedStyle(o).boxShadow);
        expect(golge, 'etiketin altında odak çizgisi olmalı').toMatch(
          /^rgb.*\) 0px \d+px 0px 0px$/,
        );
      }
      if (await dugme.evaluate((o) => o === document.activeElement)) dugmeyeUlasti = true;
    }
    expect(girdiyeUlasti, 'Tab dosya alanına ulaşmalı').toBe(true);
    expect(dugmeyeUlasti, 'Tab ana düğmeye ulaşmalı').toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-klavye', 'acik');
  });
});

test.describe('Belgelerim diğer roller', () => {
  for (const rol of ['sahip', 'muhasebe', 'operasyon', 'ag-lideri']) {
    for (const genislik of DAR) {
      test(`${rol} ${genislik.ad} genişlikte açılır`, async ({ page }) => {
        const hatalar: string[] = [];
        page.on('pageerror', (h) => hatalar.push(h.message));
        await ac(page, rol, genislik);
        const cevap = page.locator('[data-katalog="cevap-bolumu"]');
        await expect(cevap).toBeVisible();
        await expect(
          page.getByRole('heading', { level: 2, name: 'Belgelerin durumu' }),
        ).toBeVisible();
        if (rol !== 'ag-lideri') {
          await expect(page.getByText('Belgeyi yalnız ortak yükler.')).toBeVisible();
          await expect(page.locator('input[type="file"]')).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Faturayı yükleyin' })).toHaveCount(0);
        }
        expect(await yatayTasma(page)).toBeNull();
        expect(await kucukMetinleriBul(page)).toEqual([]);
        expect(await kucukHedefleriBul(page)).toEqual([]);
        expect(hatalar).toEqual([]);
      });
    }
  }
});
