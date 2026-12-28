/**
 * Kabul cümleleri:
 * - /ag: Ortak, ağındaki kişileri seviyeleriyle ve politikanın izin verdiği toplamlarla
 *   telefonda bir bakışta görür.
 * - /ag/:kod: Ortak, bir alt ortağın ne getirdiğini, politikanın izin verdiği kadar görür.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER, type Genislik } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

type Rol = 'sahip' | 'muhasebe' | 'operasyon' | 'ag-lideri' | 'ortak';
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
const TELEFON: Genislik = GENISLIKLER[0];
const MASAUSTU: Genislik = GENISLIKLER[7];

async function rolSec(page: Page, rol: Rol) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

async function ac(page: Page, rol: Rol, yol: string, genislik: Genislik = TELEFON) {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await rolSec(page, rol);
  await page.goto(yol);
  // Geliştirme sunucusu ilk açılışta modülleri tek tek verir. Bu yüzden ilk bekleme uzundur.
  await expect(page.locator('h1')).toBeVisible({ timeout: 20_000 });
}

async function genelDenetim(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 × 44 pikselden küçük hedef olmamalı').toEqual([]);
}

async function axeDenetimi(page: Page) {
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  const agir = sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
  expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
}

// Paylaşılan geliştirme sunucusu yükteyken ilk açılış yavaş olabilir.
test.describe.configure({ timeout: 60_000 });

const agListesi = (page: Page) =>
  page.getByRole('list', { name: /^(Ağınızdaki kişiler|Ağdaki ortaklar)$/ });

test.describe('/ag 320 piksel', () => {
  test('ortak yalnız kendini görür ve altında kimse yoktur', async ({ page }) => {
    await ac(page, 'ortak', '/ag');
    await expect(page.getByText('Altınızda henüz kimse yok.')).toBeVisible();
    await expect(page.getByRole('note').getByText(/2 seviye altındaki/)).toBeVisible();
    const liste = agListesi(page);
    await expect(liste.getByRole('listitem')).toHaveCount(1);
    await expect(liste.getByText('Siz', { exact: true })).toBeVisible();
    await expect(liste.getByText(/^Bu ay .* hakediş kazandınız\.$/)).toBeVisible();
    await expect(liste.getByRole('link')).toHaveCount(0);
    await genelDenetim(page);
  });

  test('ağ lideri alt ortaklarını seviye sözleriyle görür', async ({ page }) => {
    await ac(page, 'ag-lideri', '/ag');
    await expect(page.getByText('Altınızda 5 kişi var.')).toBeVisible();
    const liste = agListesi(page);
    await expect(liste.getByText('1. seviye', { exact: true })).toHaveCount(3);
    await expect(liste.getByText('2. seviye', { exact: true })).toHaveCount(2);
    await expect(liste.getByText('Bu kişinin müşteri sayısını göremezsiniz.')).toHaveCount(5);
    await expect(liste.getByRole('link', { name: 'Oğuz Aydın' })).toBeVisible();
    await genelDenetim(page);
  });

  for (const rol of ['sahip', 'muhasebe', 'operasyon'] as const) {
    test(`${rol} bütün ağı görür ve daha fazlasını açabilir`, async ({ page }) => {
      await ac(page, rol, '/ag');
      await expect(page.getByText('Ağda 48 ortak var.')).toBeVisible();
      const ust = agListesi(page).locator(':scope > li');
      await expect(ust).toHaveCount(10);
      await page.getByRole('button', { name: 'Daha fazla ortak gösterin' }).click();
      await expect(ust).toHaveCount(20);
      await expect(ust.nth(10).getByRole('link')).toBeFocused();
      await genelDenetim(page);
    });
  }

  test('alt ortağa gidilir ve geri tuşu ağa döner', async ({ page }) => {
    await ac(page, 'ag-lideri', '/ag');
    // Alt dal kapalı başlar. Önce Oğuz Aydın'ın altı açılır.
    const serkan = page.getByRole('link', { name: 'Serkan Koç' });
    const dal = agListesi(page).getByRole('button', { name: /^Altındakileri gösterin/ });
    while ((await dal.count()) > 0 && !(await serkan.isVisible())) await dal.first().click();
    await serkan.click();
    await expect(page).toHaveURL(/\/ag\/istoc-elci-03$/);
    await expect(page.getByText('Bu kişi ağınızın 2. seviyesinde.')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/ag$/);
    await expect(page.getByText('Altınızda 5 kişi var.')).toBeVisible();
  });

  test('ağ bağlantıları klavyeyle ulaşılır', async ({ page, browserName }) => {
    // WebKit, macOS gibi bağlantılara yalnız Option+Tab ile gider.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await ac(page, 'ag-lideri', '/ag');
    const hedef = page.getByRole('link', { name: 'Oğuz Aydın' });
    let bulundu = false;
    for (let i = 0; i < 60 && !bulundu; i += 1) {
      await page.keyboard.press(tus);
      bulundu = await hedef.evaluate((oge) => oge === document.activeElement);
    }
    expect(bulundu, 'Tab ile alt ortak bağlantısına ulaşılmalı').toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ag\/istoc-elci-01$/);
  });
});

test.describe('/ag/:kod 320 piksel', () => {
  test('ağ lideri 2. seviyedeki kişinin toplamlarını görür, müşterilerini görmez', async ({
    page,
  }) => {
    await ac(page, 'ag-lideri', '/ag/istoc-elci-03');
    await expect(page.getByRole('heading', { level: 2, name: 'Serkan Koç' })).toBeVisible();
    await expect(page.getByText(/^Şimdiye kadar .* hakediş kazandı\.$/)).toBeVisible();
    await expect(page.getByText(/^Kasım 2026 ayında .* hakediş kazandı\.$/)).toBeVisible();
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toHaveCount(1);
    await genelDenetim(page);
  });

  test('ortak başkasının ayrıntısını göremez', async ({ page }) => {
    await ac(page, 'ortak', '/ag/istoc-elci-01');
    await expect(page.getByText('Bu kişinin bilgilerini göremezsiniz.')).toBeVisible();
    await page.getByRole('link', { name: 'Ağıma dönün' }).click();
    await expect(page).toHaveURL(/\/ag$/);
  });

  test('bilinmeyen kod için yalın cümle çizilir', async ({ page }) => {
    await ac(page, 'sahip', '/ag/istoc-yok-99');
    await expect(page.getByText('Bu kodla bir ortak bulunamadı.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ağıma dönün' })).toBeVisible();
  });

  for (const rol of ['sahip', 'muhasebe', 'operasyon'] as const) {
    test(`${rol} istoc-cozum-02 ayrıntısını görür`, async ({ page }) => {
      await ac(page, rol, '/ag/istoc-cozum-02');
      await expect(page.getByRole('heading', { level: 2, name: 'Sinan Koç' })).toBeVisible();
      await expect(page.getByText(/müşterisi var\.$|^Henüz müşterisi yok\.$/)).toBeVisible();
      await genelDenetim(page);
    });
  }
});

test.describe('ağ ekranları bütün genişliklerde', () => {
  for (const genislik of GENISLIKLER) {
    for (const [rol, yol, metin] of [
      ['ortak', '/ag', 'Altınızda henüz kimse yok.'],
      ['ag-lideri', '/ag', 'Altınızda 5 kişi var.'],
      ['sahip', '/ag', 'Ağda 48 ortak var.'],
      ['ag-lideri', '/ag/istoc-elci-03', 'Bu kişi ağınızın 2. seviyesinde.'],
      ['sahip', '/ag/istoc-cozum-02', 'Sinan Koç'],
    ] as const) {
      test(`${genislik.ad} genişlikte ${rol} ${yol}`, async ({ page }) => {
        await ac(page, rol, yol, genislik);
        await expect(page.getByText(metin, { exact: true }).first()).toBeVisible();
        await genelDenetim(page);
      });
    }
  }
});

test.describe('ağ ekranları axe', () => {
  for (const genislik of [TELEFON, MASAUSTU]) {
    for (const [rol, yol, metin] of [
      ['ag-lideri', '/ag', 'Altınızda 5 kişi var.'],
      ['sahip', '/ag', 'Ağda 48 ortak var.'],
      ['ag-lideri', '/ag/istoc-elci-03', 'Bu kişi ağınızın 2. seviyesinde.'],
      ['ortak', '/ag/istoc-elci-01', 'Bu kişinin bilgilerini göremezsiniz.'],
    ] as const) {
      test(`${genislik.ad} genişlikte ${rol} ${yol}`, async ({ page }) => {
        await ac(page, rol, yol, genislik);
        await expect(page.getByText(metin, { exact: true })).toBeVisible();
        await axeDenetimi(page);
      });
    }
  }
});
