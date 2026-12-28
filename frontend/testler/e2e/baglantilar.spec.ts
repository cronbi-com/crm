/**
 * Kabul cümlesi: Ortak, paylaşacağı bağlantıyı tek dokunuşla kopyalar ve bağlantının
 * ne kadar süre geçerli olduğunu anlar.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);

const KOPYALANDI = 'Bağlantı kopyalandı.';
const KOPYALANAMADI = 'Bağlantı kopyalanamadı. Bağlantıyı seçip elle kopyalayın.';

// Geliştirme sunucusu sayfayı ilk açışta yavaş derleyebilir. Bu yüzden süreler uzundur.
test.describe.configure({ timeout: 90_000 });
const ACILIS_SURESI = 60_000;

const DAR = GENISLIKLER[0];
const MASAUSTU = GENISLIKLER[GENISLIKLER.length - 1];

async function ac(page: Page, rol: string, genislik: { width: number; height: number } = DAR) {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.goto('/baglantilar', { timeout: ACILIS_SURESI });
  await expect(page.getByRole('heading', { level: 1, name: 'Bağlantılarım' })).toBeVisible({
    timeout: BASLIK_BEKLEME,
  });
  await expect(page.locator('[data-baglanti]').first()).toBeVisible({ timeout: ACILIS_SURESI });
}

async function olcumler(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

async function axe(page: Page) {
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  const agir = sonuc.violations
    .filter((i) => AGIR_ETKILER.has(i.impact ?? ''))
    .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
  expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
}

test.describe('bağlantılar 320 piksel', () => {
  for (const [rol, kod] of [
    ['ortak', 'istoc-cozum-05'],
    ['ag-lideri', 'istoc-cozum-03'],
  ] as const) {
    test(`${rol} tek bağlantısını, süresini ve ana kopyalama düğmesini görür`, async ({ page }) => {
      await ac(page, rol);
      // Tek bağlantı varsa ekran doğrudan bağlantının kartıyla açılır.
      await expect(page.getByRole('article', { name: 'Sizin bağlantınız' })).toBeInViewport();
      await expect(
        page.getByText(`https://istoc.ornek.test/r/${kod}`, { exact: true }),
      ).toBeVisible();
      await expect(page.getByText('Bu bağlantı 6 ay geçerlidir.')).toBeVisible();
      await expect(page.getByText('Bu nota çerez denir.')).toBeVisible();
      await expect(page.getByText('Tıklama sayısı henüz ölçülmüyor.')).toBeVisible();
      const ana = page.locator('[data-katalog="ana-dugme"]');
      await expect(ana).toHaveCount(1);
      await expect(ana).toHaveText('Bağlantıyı kopyalayın');
      await expect(page.getByRole('button', { name: 'Metni kopyalayın' })).toBeVisible();
      await olcumler(page);
    });
  }

  for (const rol of ['sahip', 'muhasebe', 'operasyon'] as const) {
    test(`${rol} projedeki bağlantıları ortak koduyla görür`, async ({ page }) => {
      await ac(page, rol);
      await expect(page.getByText(/^Projede \d+ bağlantı var\.$/)).toBeVisible();
      await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveCount(0);
      const basliklar = page.getByRole('heading', { level: 2, name: /kodlu ortağın bağlantısı$/ });
      await expect(basliklar).toHaveCount(10);
      await olcumler(page);

      const daha = page.getByRole('button', { name: 'Daha fazla bağlantı gösterin' });
      await daha.click();
      await expect(basliklar).toHaveCount(20);
      await expect(basliklar.nth(10)).toBeFocused();
    });
  }

  test('kopyalama düğmesi onay ya da elle kopyalama cümlesi gösterir', async ({
    page,
    context,
    browserName,
  }) => {
    if (browserName === 'chromium') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    }
    await ac(page, 'ortak');
    await page.getByRole('button', { name: 'Bağlantıyı kopyalayın' }).click();
    const durum = page.getByRole('status').filter({ hasText: /kopyala/ });
    if (browserName === 'chromium') {
      await expect(durum).toHaveText(KOPYALANDI);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'https://istoc.ornek.test/r/istoc-cozum-05',
      );
      await page.getByRole('button', { name: 'Metni kopyalayın' }).click();
      await expect(durum).toHaveText('Metin kopyalandı.');
      const metin = await page.evaluate(() => navigator.clipboard.readText());
      expect(metin).toContain('https://istoc.ornek.test/r/istoc-cozum-05');
    } else {
      await expect(durum).toHaveText(new RegExp(`^(${KOPYALANDI}|${KOPYALANAMADI})$`));
    }
  });

  test('bağlantı metni elle seçilebilir', async ({ page }) => {
    await ac(page, 'ortak');
    const adres = page.getByText('https://istoc.ornek.test/r/istoc-cozum-05', { exact: true });
    const secim = await adres.evaluate((oge) => getComputedStyle(oge).userSelect);
    expect(secim).not.toBe('none');
  });

  test('düğmelere klavyeyle ulaşılır', async ({ page, browserName }) => {
    await ac(page, 'ortak');
    // Safari düğmelere Tab ile değil, Option+Tab ile gider. Bu tarayıcının kendi ayarıdır.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const hedefler = ['Bağlantıyı kopyalayın', 'Metni kopyalayın'];
    for (const ad of hedefler) {
      let bulundu = false;
      for (let i = 0; i < 60 && !bulundu; i += 1) {
        await page.keyboard.press(tus);
        bulundu = await page
          .getByRole('button', { name: ad })
          .evaluate((o) => o === document.activeElement);
      }
      expect(bulundu, `${ad} klavyeyle odaklanmalı`).toBe(true);
    }
  });

  test('axe 320 ve masaüstünde ihlal bulmaz', async ({ page }) => {
    await ac(page, 'ortak');
    await axe(page);
    await ac(page, 'sahip', MASAUSTU);
    await axe(page);
  });
});

test.describe('bağlantılar bütün genişlikler', () => {
  for (const rol of ['ortak', 'sahip'] as const) {
    for (const genislik of GENISLIKLER) {
      test(`${rol} ${genislik.ad} genişlikte taşmaz ve okunur`, async ({ page }) => {
        await ac(page, rol, genislik);
        await expect(page.locator('[data-baglanti]').first()).toBeVisible();
        await olcumler(page);
      });
    }
  }
});
