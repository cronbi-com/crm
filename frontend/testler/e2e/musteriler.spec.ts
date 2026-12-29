/**
 * Kabul cümlesi: Ortak, müşterilerini kart kart görür: kim, durumu ne, ne kadar kazandırdı.
 * Karta basınca müşterinin sayfası açılır: ne kadar ödedi, kim getirdi, tanıştırma geçerli mi.
 *
 * Sınananlar:
 * - Her rol 320 piksel genişlikte doğru cümleleri görür.
 * - Ortak ve sahip rolü bütün genişliklerde açılır. Taşma ve küçük metin yoktur.
 * - Süzgeç adrese yazılır. Geri düğmesi önceki listeyi getirir.
 * - Personel ilk 30 müşteriyi görür. Düğme 30 müşteri daha gösterir.
 * - axe ve dokunma alanı 320 piksel ve masaüstünde sınanır.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

type Rol = 'sahip' | 'muhasebe' | 'operasyon' | 'ag-lideri' | 'ortak';
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
const DAR = GENISLIKLER[0];

async function rolSec(page: Page, rol: Rol) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

/** "Müşteri durumu" kutusu. Telefonda "Listeyi ayarlayın" düğmesinin altındadır. */
async function durumKutusu(page: Page) {
  const dugme = page.getByRole('button', { name: 'Listeyi ayarlayın' });
  if ((await dugme.getAttribute('aria-expanded')) !== 'true') await dugme.click();
  await expect(dugme).toHaveAttribute('aria-expanded', 'true');
  return page.getByRole('combobox', { name: 'Müşteri durumu' });
}

/** Kutuyu açar ve bir durum seçer. */
async function durumSec(page: Page, ad: string) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await (await durumKutusu(page)).click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: new RegExp(`^${ad}$`) })
    .click();
}

/** Telefonda müşteri kartlarının listesi. */
function liste(page: Page) {
  return page.getByRole('region', { name: 'Müşteriler', exact: true }).getByRole('list');
}

async function ac(page: Page, rol: Rol, yol = '/musteriler') {
  await rolSec(page, rol);
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveText('Müşterilerim', { timeout: 20_000 });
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
    .filter((i) => AGIR_ETKILER.has(i.impact ?? ''))
    .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
  expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
}

test.describe('müşteriler 320 piksel', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: DAR.width, height: DAR.height });
  });

  test('ortak müşterilerini cümlelerle görür', async ({ page }) => {
    await ac(page, 'ortak');
    await expect(page.getByText('28 müşteriniz var.')).toBeVisible();
    await expect(page.getByText('20 müşteri şu an aktif.')).toBeVisible();
    await expect(liste(page).getByRole('listitem')).toHaveCount(28);
    const kart = liste(page)
      .getByRole('listitem')
      .filter({ has: page.locator('a[href="/musteriler/IST-0037"]') });
    await expect(kart.getByRole('heading', { name: 'Çetin Ayakkabı' })).toBeVisible();
    await expect(kart).toContainText('Aktif');
    await expect(kart).toContainText('Bu müşteri size 93.791,96 ₺ hakediş kazandırdı.');
    await expect(kart).toContainText('Bu satışı siz kapattınız.');
    await expect(page.getByRole('button', { name: 'Daha fazla müşteri gösterin' })).toHaveCount(0);
    await genelDenetim(page);
    await axeDenetimi(page);
  });

  test('karta basınca müşterinin ödemesi ve getireni görünür', async ({ page }) => {
    await ac(page, 'ortak');
    // Aynı adda iki müşteri vardır. Müşteri koduyla seçilir.
    await liste(page).locator('a[href="/musteriler/IST-0037"]').click();
    await expect(page).toHaveURL(/\/musteriler\/IST-0037$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Çetin Ayakkabı', {
      timeout: 20_000,
    });
    const ana = page.getByRole('main');
    await expect(ana.getByText('Satış 8 Nisan 2025 Salı günü kapandı.')).toBeVisible();
    await expect(ana.getByText('441.373,80 ₺').first()).toBeVisible();
    await expect(ana.getByText('Bu satışı siz kapattınız.')).toBeVisible();
    await genelDenetim(page);
    await axeDenetimi(page);
  });

  test('ağ lideri kendi müşterilerini görür', async ({ page }) => {
    await ac(page, 'ag-lideri');
    await expect(page.getByText('15 müşteriniz var.')).toBeVisible();
    await expect(liste(page).getByRole('listitem')).toHaveCount(15);
    await expect(liste(page).getByText('Bu satışı siz kapattınız.').first()).toBeVisible();
    await genelDenetim(page);
  });

  for (const rol of ['sahip', 'muhasebe', 'operasyon'] as const) {
    test(`${rol} projenin müşterilerini 30'ar görür`, async ({ page }) => {
      await ac(page, rol);
      await expect(page.getByText('Projede 350 müşteri var.')).toBeVisible();
      await expect(liste(page).getByRole('listitem')).toHaveCount(30);
      await expect(
        page.getByText('Listede 30 müşteri görünüyor. 320 müşteri daha var.'),
      ).toBeVisible();
      await expect(
        liste(page).getByText('Satışı istoc-cozum-01 kodlu ortak kapattı.').first(),
      ).toBeVisible();
      const dugme = page.getByRole('button', { name: 'Daha fazla müşteri gösterin' });
      await dugme.click();
      await expect(liste(page).getByRole('listitem')).toHaveCount(60);
      await genelDenetim(page);
    });
  }

  test('boş süzgeçte boş durum ve tüm müşterilere dönüş düğmesi görünür', async ({ page }) => {
    await ac(page, 'ortak', '/musteriler?durum=iade');
    await expect(
      page.getByRole('heading', { name: 'Satışı iade edilen müşteri yok.' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Bütün müşterileri gösterin' }).click();
    await expect(page).toHaveURL(/\/musteriler$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(28);
    await genelDenetim(page);
  });

  test('geçersiz durum değeri süzgeç sayılmaz', async ({ page }) => {
    await ac(page, 'ortak', '/musteriler?durum=yanlis');
    await expect(liste(page).getByRole('listitem')).toHaveCount(28);
  });

  test('süzgeç adrese yazılır ve geri düğmesi önceki listeyi getirir', async ({ page }) => {
    await ac(page, 'ortak');
    await expect(liste(page).getByRole('listitem')).toHaveCount(28);
    await durumSec(page, 'Ayrıldı');
    await expect(page).toHaveURL(/\/musteriler\?durum=ayrildi$/);
    await expect(page.getByText('8 müşteriniz ayrıldı.')).toBeVisible();
    await expect(liste(page).getByRole('listitem')).toHaveCount(8);

    await durumSec(page, 'Aktif');
    await expect(page).toHaveURL(/\/musteriler\?durum=aktif$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(20);

    await page.goBack();
    await expect(page).toHaveURL(/\/musteriler\?durum=ayrildi$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(8);
    await expect(
      page.locator('.ant-select', { has: await durumKutusu(page) }).getByText('Ayrıldı'),
    ).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/musteriler$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(28);
  });

  test('süzgeç ve düğme klavyeyle kullanılır', async ({ page }) => {
    await ac(page, 'sahip');
    await (await durumKutusu(page)).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/musteriler\?durum=aktif$/);
    await expect(page.getByText('Projede 263 müşteri şu an aktif.')).toBeVisible();

    const dugme = page.getByRole('button', { name: 'Daha fazla müşteri gösterin' });
    await dugme.focus();
    await page.keyboard.press('Enter');
    await expect(liste(page).getByRole('listitem')).toHaveCount(60);
  });
});

test.describe('müşteriler bütün genişlikler', () => {
  for (const rol of ['ortak', 'sahip'] as const) {
    for (const genislik of GENISLIKLER) {
      test(`${rol} ${genislik.ad} genişlikte doğru açılır`, async ({ page }) => {
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        await ac(page, rol);
        // Telefonda kart listesi, masaüstünde tablo vardır.
        const bolum = page.getByRole('region', { name: 'Müşteriler', exact: true });
        const ilk =
          genislik.width >= 1024
            ? bolum.getByRole('table').getByRole('link').first()
            : bolum.getByRole('listitem').first();
        await expect(ilk).toBeVisible();
        await genelDenetim(page);
        if (genislik.ad === 'masaustu') await axeDenetimi(page);
      });
    }
  }
});
