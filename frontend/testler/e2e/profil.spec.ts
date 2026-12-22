/**
 * Kabul cümlesi: Ortak bilgilerini türünün şemasından çizilen formda görür ve kaydeder.
 * Hata mesajları Türkçedir. Vergi profilinin özetini görür.
 * Şemaya yeni alan eklenince form kod değişmeden o alanı gösterir.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect as temelExpect, test, type Page } from '@playwright/test';
import { GENISLIKLER } from '../genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);

/**
 * Geliştirme sunucusu ekran kodunu ilk istekte derler. Yüklü makinede açılış yavaşlar.
 * Bekleme süreleri bu yüzden uzundur. Denetimlerin kendisi değişmez.
 */
const expect = temelExpect.configure({ timeout: 15_000 });
test.beforeEach(() => {
  test.setTimeout(120_000);
});

const DAR = GENISLIKLER[0];
const MASAUSTU = GENISLIKLER[GENISLIKLER.length - 1];
const KAYDET = 'Bilgilerinizi kaydedin';

async function ac(page: Page, rol: string, genislik: { width: number; height: number } = DAR) {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.goto('/profil');
  await expect(page.getByRole('heading', { level: 1, name: 'Profilim' })).toBeVisible({
    timeout: BASLIK_BEKLEME,
  });
}

function koyuBolum(page: Page) {
  return page.locator('[data-katalog="cevap-bolumu"]');
}

function uzmanlik(page: Page) {
  return page.getByRole('textbox', { name: /^Uzmanlık alanı/ });
}

/**
 * Şema formundaki anahtarın görünür boyu 48 × 24 pikseldir.
 * Katalog dokunma alanını `::after` ile en az 44 × 44 piksele büyütür.
 * Ortak yardımcı `::after` alanını ölçmez. Bu yüzden anahtarın alanı burada ayrıca ölçülür.
 * Alanı yeterli olan anahtar küçük hedef listesinden çıkarılır.
 */
async function genisAlanliAnahtarlar(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="switch"]')).map((oge) => {
      const kutu = oge.getBoundingClientRect();
      const sonra = getComputedStyle(oge, '::after');
      return {
        genislik: Math.round(kutu.width),
        yukseklik: Math.round(kutu.height),
        alanGenisligi: parseFloat(sonra.width),
        alanYuksekligi: parseFloat(sonra.height),
      };
    }),
  );
}

async function olcumler(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  const anahtarlar = await genisAlanliAnahtarlar(page);
  for (const a of anahtarlar) {
    expect(a.alanGenisligi, 'anahtarın dokunma genişliği').toBeGreaterThanOrEqual(44);
    expect(a.alanYuksekligi, 'anahtarın dokunma yüksekliği').toBeGreaterThanOrEqual(44);
  }
  const kucukler = (await kucukHedefleriBul(page)).filter(
    (h) =>
      !anahtarlar.some(
        (a) => h.etiket === 'button' && h.genislik === a.genislik && h.yukseklik === a.yukseklik,
      ),
  );
  expect(kucukler, '44 pikselden küçük hedef olmamalı').toEqual([]);
}

async function axe(page: Page) {
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  const agir = sonuc.violations
    .filter((i) => AGIR_ETKILER.has(i.impact ?? ''))
    .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
  expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
}

for (const genislik of GENISLIKLER) {
  test(`ortak ${genislik.ad} genişlikte bilgilerini, formu ve vergi özetini görür`, async ({
    page,
  }) => {
    await ac(page, 'ortak', genislik);
    await expect(koyuBolum(page)).toHaveCount(1);
    await expect(koyuBolum(page)).toContainText('Siz Seda Özdemir olarak giriş yaptınız.');
    await expect(koyuBolum(page)).toContainText('Ortak türünüz Çözüm ortağı.');

    await expect(page.getByRole('heading', { level: 2, name: 'Kişi bilgileriniz' })).toBeVisible();
    await expect(page.getByText('seda.ozdemir.istoc@localhost.test')).toBeVisible();
    await expect(page.getByText('istoc-cozum-05', { exact: true })).toBeVisible();

    await expect(
      page.getByRole('heading', { level: 2, name: 'Türünüzün bilgileri' }),
    ).toBeVisible();
    const sirket = page.getByRole('combobox', { name: /^Şirket türü/ });
    await expect(sirket).toBeAttached();
    await expect(page.locator('.ant-select').filter({ hasText: 'Limited şirket' })).toBeVisible();
    await expect(uzmanlik(page)).toHaveValue('Üretim');
    const demo = page.getByRole('switch', { name: 'Demo yapabilirim' });
    await expect(demo).toBeVisible();
    await expect(demo).toBeChecked();
    const ana = page.getByRole('button', { name: KAYDET });
    await expect(ana).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Vergi profiliniz' })).toBeVisible();
    await expect(page.getByText('Vergi profiliniz Şirket faturası.')).toBeVisible();
    await expect(page.getByText('Ortak her ay hakediş için fatura keser.')).toBeVisible();
    await expect(page.getByText('Stopaj oranını muhasebe ekibi belirleyecek.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Belgelerinize gidin' })).toBeVisible();

    await olcumler(page);
    if (genislik === DAR || genislik === MASAUSTU) {
      await axe(page);
    }
  });
}

test('ortak uzmanlık alanını değiştirip kaydeder', async ({ page }) => {
  await ac(page, 'ortak');
  await uzmanlik(page).fill('Lojistik');
  await page.getByRole('button', { name: KAYDET }).click();
  await expect(page.getByText('Bilgileriniz kaydedildi.')).toBeVisible();
  await expect(uzmanlik(page)).toHaveValue('Lojistik');
});

test('zorunlu alan boşsa Türkçe hata çıkar ve kayıt olmaz', async ({ page }) => {
  await ac(page, 'ortak');
  let putSayisi = 0;
  page.on('request', (istek) => {
    if (istek.method() === 'PUT' && istek.url().includes('/api/v1/profil')) putSayisi += 1;
  });
  await uzmanlik(page).fill('');
  await page.getByRole('button', { name: KAYDET }).click();
  await expect(page.getByText('Bu alanı doldurun.')).toBeVisible();
  await expect(uzmanlik(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Bilgileriniz kaydedildi.')).toHaveCount(0);
  expect(putSayisi).toBe(0);
});

test('şirket türü markalı seçim kutusudur ve klavyeyle seçilir', async ({ page }) => {
  await ac(page, 'ortak');
  await expect(page.locator('select')).toHaveCount(0);
  const sirket = page.getByRole('combobox', { name: /^Şirket türü/ });
  await sirket.focus();
  await page.keyboard.press('ArrowDown');
  await expect(sirket).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option', { name: 'Anonim şirket' })).toBeAttached();
  // Açılan liste seçili satırdan başlar. Bir aşağı inmek "Anonim şirket" satırına gelir.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ant-select').filter({ hasText: 'Anonim şirket' })).toBeVisible();
  await page.getByRole('button', { name: KAYDET }).click();
  await expect(page.getByText('Bilgileriniz kaydedildi.')).toBeVisible();
});

test('telefon döndürülünce yazılan bilgi kaybolmaz', async ({ page }) => {
  await ac(page, 'ortak', { width: 390, height: 844 });
  await uzmanlik(page).fill('Dış ticaret');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(uzmanlik(page)).toHaveValue('Dış ticaret');
  expect(await yatayTasma(page)).toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(uzmanlik(page)).toHaveValue('Dış ticaret');
});

for (const genislik of [DAR, MASAUSTU]) {
  test(`ağ lideri ${genislik.ad} genişlikte kendi formunu görür`, async ({ page }) => {
    await ac(page, 'ag-lideri', genislik);
    await expect(koyuBolum(page)).toContainText('Siz Sibel Şahin olarak giriş yaptınız.');
    await expect(uzmanlik(page)).toHaveValue('Lojistik');
    await expect(page.getByRole('button', { name: KAYDET })).toBeVisible();
    await olcumler(page);
  });

  for (const [rol, ad, rolAdi] of [
    ['sahip', 'Murat Bey', 'Sahip'],
    ['muhasebe', 'Elif Aksoy', 'Muhasebe'],
    ['operasyon', 'Kerem Polat', 'Operasyon'],
  ] as const) {
    test(`${rol} ${genislik.ad} genişlikte kendi bilgilerini görür`, async ({ page }) => {
      await ac(page, rol, genislik);
      await expect(koyuBolum(page)).toContainText(`Siz ${ad} olarak giriş yaptınız.`);
      await expect(koyuBolum(page)).toContainText(`Rolünüz ${rolAdi}.`);
      await expect(
        page.getByText('Ortak bilgileri yalnız satış ortaklarında görünür.'),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: KAYDET })).toHaveCount(0);
      await olcumler(page);
    });
  }
}
