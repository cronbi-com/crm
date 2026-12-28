import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { acilirdanSec, hareketBitsin } from './hareketYardimci';
import { GENISLIKLER } from './genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: İşletme sahibi "Hangi türler var?" sorusunun cevabını tek bakışta görür.
 * Sahip yeni türü kod yazmadan ekler ve yeni türün sayfasına gider.
 * Muhasebe türleri görür ama ekleyemez. Ortak bu ekranı göremez.
 * Her genişlikte yatay taşma, 14 pikselden küçük metin ve 44 pikselden küçük hedef yoktur.
 */

const ADRES = '/yonetim/turler';
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

async function rolSec(page: Page, rol: string) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
}

async function agirIhlaller(page: Page, kapsam?: string) {
  await hareketBitsin(page);
  let tarayici = new AxeBuilder({ page: page as unknown as AxeSayfasi }).withTags(ETIKETLER);
  if (kapsam) tarayici = tarayici.include(kapsam);
  const sonuc = await tarayici.analyze();
  return sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
}

async function secenekSec(page: Page, kutu: Locator, secenek: string) {
  await kutu.click();
  const liste = page.locator('.ant-select-dropdown:visible');
  const aranan = liste.locator('.ant-select-item-option', { hasText: secenek }).first();
  await expect(liste.locator('.ant-select-item-option').first()).toBeVisible();
  // Kısa ekranda liste kısalır. Alttaki seçenek liste kaydırılınca çizilir.
  await expect(async () => {
    if ((await aranan.count()) === 0) {
      await liste.locator('.ant-select-item-option').first().hover();
      await page.mouse.wheel(0, 120);
    }
    await expect(aranan).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 10_000 });
  await acilirdanSec(aranan);
}

/**
 * Sayfayı açar ve başlığı bekler.
 * Geliştirme sunucusu yeni bağlamda modülleri yavaş verir. Bu yüzden ilk bekleme uzundur.
 */
async function sayfayiAc(page: Page) {
  await page.goto(ADRES);
  await expect(page.locator('h1')).toHaveText('Ortak türleri', { timeout: 30_000 });
}

async function olcumleriDenetle(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

test.describe('Ortak türleri listesi', () => {
  test.describe.configure({ timeout: 90_000 });

  test('320 px: sahip yeni türü ekler ve yeni türün sayfasına gider', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await sayfayiAc(page);
    await expect(page.getByText('4 ortak türü var.')).toBeVisible();
    await olcumleriDenetle(page);

    const ac = page.getByRole('button', { name: 'Yeni tür ekleyin' });
    await ac.click();
    const cekmece = page.getByRole('dialog', { name: 'Yeni tür ekleyin' });
    await expect(cekmece).toBeVisible();

    // Boş form gönderilmez. Eksikler yazılır.
    await cekmece.getByRole('button', { name: 'Türü ekleyin' }).click();
    await expect(
      cekmece.getByText('Türün adını yazın. Ad 2 ile 60 harf arasında olur.'),
    ).toBeVisible();
    await expect(cekmece.getByLabel('Ad', { exact: true })).toBeFocused();

    await cekmece.getByLabel('Ad', { exact: true }).fill('Etkinlik ortağı');
    await cekmece.getByLabel('Açıklama', { exact: true }).fill('Etkinlikte müşteri tanıştırır.');
    await cekmece.getByRole('checkbox', { name: /Tanıştırma/ }).check();
    await secenekSec(
      page,
      cekmece.getByRole('combobox', { name: 'Vergi profili' }),
      'Şirket faturası',
    );

    await cekmece.getByRole('button', { name: 'Alan ekleyin' }).click();
    await cekmece.getByRole('button', { name: 'Alan ekleyin' }).click();
    const birinci = cekmece.getByRole('group', { name: '1. alan' });
    const ikinci = cekmece.getByRole('group', { name: '2. alan' });
    await birinci.getByLabel('Başlık').fill('Etkinlik adı');
    await birinci.getByRole('switch', { name: 'Zorunlu' }).click();
    await ikinci.getByLabel('Başlık').fill('Salon');
    await secenekSec(page, ikinci.getByRole('combobox', { name: 'Tür' }), 'Seçenek listesi');
    await ikinci.getByRole('button', { name: 'Seçenek ekleyin' }).click();
    await ikinci.getByRole('button', { name: 'Seçenek ekleyin' }).click();
    await ikinci.getByLabel('1. seçenek').fill('Büyük salon');
    await ikinci.getByLabel('2. seçenek').fill('Küçük salon');

    const onizleme = cekmece.getByRole('list', { name: 'Ortakların dolduracağı alanlar' });
    await expect(onizleme.getByRole('listitem')).toHaveText([
      'Etkinlik adı: metin, zorunlu.',
      'Salon: seçenek listesi (Büyük salon, Küçük salon), isteğe bağlı.',
    ]);
    await olcumleriDenetle(page);

    await cekmece.getByRole('button', { name: 'Türü ekleyin' }).click();
    await expect(page).toHaveURL(/\/yonetim\/turler\/etkinlik-ortagi$/);
    await expect(page.locator('h1')).toHaveText('Bir tür', { timeout: 15_000 });

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${ADRES}$`));
    await expect(page.getByText('5 ortak türü var.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Etkinlik ortağı' })).toBeVisible();
  });

  test('320 px: Escape çekmeceyi kapatır, odak düğmeye döner, değerler kalır', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await sayfayiAc(page);
    const ac = page.getByRole('button', { name: 'Yeni tür ekleyin' });
    await ac.focus();
    await page.keyboard.press('Enter');
    const cekmece = page.getByRole('dialog', { name: 'Yeni tür ekleyin' });
    await expect(cekmece).toBeVisible();
    await cekmece.getByLabel('Ad', { exact: true }).fill('Etkinlik ortağı');
    await page.keyboard.press('Escape');
    await expect(cekmece).toBeHidden();
    await expect(ac).toBeFocused();

    // Telefon yan çevrilince form değerleri kalır.
    await page.setViewportSize({ width: 640, height: 320 });
    await ac.click();
    await expect(cekmece.getByLabel('Ad', { exact: true })).toHaveValue('Etkinlik ortağı');
  });

  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad}: liste, çekmece ve ölçüler`, async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await sayfayiAc(page);
      await expect(page.getByText('4 ortak türü var.')).toBeVisible();
      // Masaüstünde her sütun bir türdür. Telefonda her kart bir türdür.
      const genis = genislik.width >= 1024;
      await expect(page.getByRole('columnheader', { name: 'Çözüm ortağı' })).toHaveCount(
        genis ? 1 : 0,
      );
      await expect(page.getByRole('link', { name: 'Çözüm ortağı' }).first()).toBeVisible();
      if (!genis) await expect(page.getByText('Bu türde 12 ortak var.').first()).toBeVisible();
      await olcumleriDenetle(page);

      await page.getByRole('button', { name: 'Yeni tür ekleyin' }).click();
      const cekmece = page.getByRole('dialog', { name: 'Yeni tür ekleyin' });
      await expect(cekmece).toBeVisible();
      await cekmece.getByRole('button', { name: 'Alan ekleyin' }).click();
      await secenekSec(
        page,
        cekmece.getByRole('group', { name: '1. alan' }).getByRole('combobox', { name: 'Tür' }),
        'Seçenek listesi',
      );
      await cekmece.getByRole('button', { name: 'Seçenek ekleyin' }).click();
      await olcumleriDenetle(page);
    });
  }

  test('muhasebe türleri görür ama yeni tür düğmesini görmez', async ({ page }) => {
    await rolSec(page, 'muhasebe');
    await page.setViewportSize({ width: 320, height: 640 });
    await sayfayiAc(page);
    await expect(page.getByText('4 ortak türü var.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni tür ekleyin' })).toHaveCount(0);
    await expect(page.getByText('Yeni türü yalnız işletme sahibi ekleyebilir.')).toBeVisible();
  });

  test('ortak 403 durumunu görür, başlık aynı kalır', async ({ page }) => {
    await rolSec(page, 'ortak');
    await page.setViewportSize({ width: 320, height: 640 });
    await sayfayiAc(page);
    await expect(page.getByText('Bu bilgiyi görme izniniz yok.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni tür ekleyin' })).toHaveCount(0);
  });

  for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
    test(`${genislik.ad}: axe taraması liste ve çekmecede temizdir`, async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await sayfayiAc(page);
      await expect(page.getByText('4 ortak türü var.')).toBeVisible();
      expect(await agirIhlaller(page), 'listede ağır axe ihlali olmamalı').toEqual([]);

      await page.getByRole('button', { name: 'Yeni tür ekleyin' }).click();
      const cekmece = page.getByRole('dialog', { name: 'Yeni tür ekleyin' });
      await expect(cekmece).toBeVisible();
      await cekmece.getByRole('button', { name: 'Alan ekleyin' }).click();
      await cekmece.getByRole('button', { name: 'Türü ekleyin' }).click();
      expect(await agirIhlaller(page, '.ant-drawer'), 'çekmecede ağır axe ihlali olmamalı').toEqual(
        [],
      );
    });
  }
});
