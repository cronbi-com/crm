/**
 * Kabul cümlesi: Ortak, müşterilerini cümlelerle görür: kim, ne zamandan beri, ne kadar ödedi,
 * tanıştırma geçerli mi ve hangi güne kadar.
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

/** Açılan paneldeki görünen seçenek. Ant Design görünen öğeye rol koymaz. */
function secenek(page: Page, ad: string) {
  return page.locator('.ant-select-item-option').filter({ hasText: new RegExp(`^${ad}$`) });
}

function liste(page: Page) {
  return page.getByRole('list', { name: 'Müşteriler' });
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
    const satir = liste(page).locator('li[data-kod="IST-0037"]');
    await expect(satir.getByRole('heading', { name: 'Çetin Ayakkabı' })).toBeVisible();
    await expect(satir.getByText('8 Nisan 2025 Salı gününden beri müşteriniz.')).toBeVisible();
    await expect(satir.getByText('Bu müşteri şimdiye kadar 441.373,80 ₺ ödedi.')).toBeVisible();
    await expect(satir.getByText('Bu müşteri size 93.791,96 ₺ hakediş kazandırdı.')).toBeVisible();
    await expect(satir.getByText('Bu satışı siz kapattınız.')).toBeVisible();
    await expect(page.getByText(/^Tanıştırma geçersiz\./)).toHaveCount(1);
    await expect(page.getByText(/^Tanıştırma geçerli\./).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Daha fazla müşteri gösterin' })).toHaveCount(0);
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
    const secim = page.getByRole('combobox', { name: 'Müşteri durumu' });
    await secim.click();
    await secenek(page, 'Ayrıldı').click();
    await expect(page).toHaveURL(/\/musteriler\?durum=ayrildi$/);
    await expect(page.getByText('8 müşteriniz ayrıldı.')).toBeVisible();
    await expect(liste(page).getByRole('listitem')).toHaveCount(8);

    await secim.click();
    await secenek(page, 'Aktif').click();
    await expect(page).toHaveURL(/\/musteriler\?durum=aktif$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(20);

    await page.goBack();
    await expect(page).toHaveURL(/\/musteriler\?durum=ayrildi$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(8);
    await expect(secim).toHaveAccessibleName('Müşteri durumu');
    await expect(page.locator('.ant-select').filter({ has: secim })).toContainText('Ayrıldı');

    await page.goBack();
    await expect(page).toHaveURL(/\/musteriler$/);
    await expect(liste(page).getByRole('listitem')).toHaveCount(28);
  });

  test('süzgeç ve düğme klavyeyle kullanılır', async ({ page }) => {
    await ac(page, 'sahip');
    const secim = page.getByRole('combobox', { name: 'Müşteri durumu' });
    await secim.focus();
    await page.keyboard.press('ArrowDown');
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
        await expect(liste(page).getByRole('listitem').first()).toBeVisible();
        await genelDenetim(page);
        if (genislik.ad === 'masaustu') await axeDenetimi(page);
      });
    }
  }
});
