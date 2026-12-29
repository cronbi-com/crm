/**
 * Kabul cümlesi: Her rol hesabını menüden açar, adını, telefonunu ve parolasını değiştirir.
 * Ortak bilgilerini türünün şemasından çizilen formda görür ve kaydeder.
 * Hata mesajları Türkçedir. Vergi profilinin özetini görür.
 * Şemaya yeni alan eklenince form kod değişmeden o alanı gösterir.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect as temelExpect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import {
  BASLIK_BEKLEME,
  kucukHedefleriBul,
  kesilenYazilar,
  kucukMetinleriBul,
  yatayTasma,
  yaziyiIkiKatYap,
} from '../yardimci';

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
  await expect(page.getByRole('heading', { level: 1, name: 'Hesabım' })).toBeVisible({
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
  await hareketBitsin(page);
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
    await expect(page.getByText('Ortak türünüz Çözüm ortağı.')).toBeVisible();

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

for (const hata of [false, true]) {
  test(`telefonda ortak formunun ${hata ? 'hatası' : 'sonucu'} alt çubuğun üstünde görünür`, async ({
    page,
  }) => {
    if (hata) {
      await page.addInitScript(() => {
        const asil = window.fetch;
        window.fetch = (girdi, secenek) => {
          const istek = new Request(girdi, secenek);
          return istek.method === 'PUT' && istek.url.includes('/profil')
            ? Promise.resolve(new Response('{}', { status: 500 }))
            : asil(istek);
        };
      });
    }
    await ac(page, 'ortak');
    const dugme = page.getByRole('button', { name: KAYDET });
    await dugme.focus();
    await page.keyboard.press('Enter');
    const sonuc = page.getByText(hata ? /Sunucuda bir sorun oldu/ : 'Bilgileriniz kaydedildi.');
    await expect(sonuc).toBeVisible();
    await expect(dugme).toBeFocused();
    const ustte = await sonuc.evaluate((oge) => {
      const kutu = oge.getBoundingClientRect();
      const cubuk = document.querySelector('[data-kabuk-cubugu="alt"]')?.getBoundingClientRect();
      return kutu.top >= 0 && kutu.bottom <= (cubuk?.top ?? window.innerHeight);
    });
    expect(ustte).toBe(true);
    await uzmanlik(page).fill('Lojistik 2');
    if (!hata) await expect(sonuc).toHaveCount(0);
  });
}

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
    ['destek', 'Derya Acar', 'Müşteri desteği'],
  ] as const) {
    test(`${rol} ${genislik.ad} genişlikte kendi bilgilerini görür`, async ({ page }) => {
      await ac(page, rol, genislik);
      await expect(koyuBolum(page)).toContainText(`Siz ${ad} olarak giriş yaptınız.`);
      await expect(koyuBolum(page)).toContainText(`Rolünüz ${rolAdi}.`);
      await expect(page.getByRole('textbox', { name: 'Adınız', exact: true })).toBeVisible();
      await expect(page.getByText(/E-posta adresinizi sistem yöneticisi değiştirir/)).toBeVisible();
      await expect(page.getByRole('button', { name: KAYDET })).toHaveCount(0);
      await olcumler(page);
    });
  }
}

test('telefonda "Hesabım" girişi "Daha fazla" sayfasının başındadır', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'sahip'));
  await page.goto('/');
  await page.getByRole('button', { name: /^Daha fazla/ }).click();
  const hesabim = page.getByRole('link', { name: 'Hesabım Murat Bey' });
  await expect(hesabim).toBeInViewport({ ratio: 1 });
  // Çıkış da listenin sonunda değil, hemen altındadır.
  const cikis = page.getByRole('dialog').getByRole('button', { name: 'Çıkış yapın' });
  await expect(cikis).toBeInViewport({ ratio: 1 });
  // Klavyeyle odaklanınca ikisinin de altında çizgi görünür. Çevresinde çerçeve olmaz.
  await page.keyboard.press('Tab');
  for (const oge of [hesabim, cikis]) {
    await oge.focus();
    const stil = await oge.evaluate((o) => {
      const s = getComputedStyle(o);
      return { golge: s.boxShadow, cerceve: s.outlineStyle, kenar: s.borderTopColor };
    });
    expect(stil.golge).toMatch(/ 0px [1-9]\d*px 0px 0px$/);
    expect(stil.cerceve).toBe('none');
  }
  await hesabim.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hesabım' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('masaüstünde "Hesabım" ve "Çıkış yapın" uzun menüde de kaydırmadan görünür', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'sahip'));
  await page.goto('/yonetim/karlilik');
  const menu = page.getByRole('navigation', { name: 'Ana menü' });
  // Örnek veri şeridi yalnız geliştirmededir ve menüyü aşağı iter. Şerit kadar kaydırılır.
  await expect(menu.getByRole('button', { name: 'Çıkış yapın' })).toBeVisible();
  await menu.evaluate((oge) => window.scrollBy(0, oge.getBoundingClientRect().top));
  await expect(menu.getByRole('link', { name: 'Hesabım Murat Bey' })).toBeInViewport({ ratio: 1 });
  await expect(menu.getByRole('button', { name: 'Çıkış yapın' })).toBeInViewport({ ratio: 1 });
  // Açık sayfanın bağlantısı bu bölümün altında kalmaz.
  const acik = menu.locator('a[aria-current="page"]');
  const alt = await acik.evaluate((oge) => {
    const kutu = oge.getBoundingClientRect();
    return document.elementFromPoint(kutu.x + 20, kutu.bottom - 6)?.closest('a') === oge;
  });
  expect(alt).toBe(true);
});

for (const genislik of [DAR, MASAUSTU]) {
  test(`parola formu ${genislik.ad} genişlikte klavyeyle açılır ve kaydeder`, async ({ page }) => {
    await ac(page, 'sahip', genislik);
    const ac_ = page.getByRole('button', { name: 'Parolanızı değiştirin' });
    await ac_.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Şu anki parolanız')).toBeFocused();
    await page.keyboard.type('ornek-parola');
    await page.getByLabel('Yeni parolanız').fill('uzun-yeni-parola');
    await olcumler(page);
    await axe(page);
    await page.getByLabel('Yeni parolanız').press('Enter');
    await expect(page.getByText(/^Parolanız değişti/)).toBeVisible();
    await expect(ac_).toBeVisible();
  });
}

test('telefonda parola hatası alt çubuğun arkasında kalmaz ve vazgeçince silinir', async ({
  page,
}) => {
  await ac(page, 'sahip', DAR);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'Parolanızı değiştirin' }).click();
  await page.getByLabel('Şu anki parolanız').fill('yanlis-parola');
  await page.getByLabel('Yeni parolanız').fill('uzun-yeni-parola');
  await page.getByRole('button', { name: 'Yeni parolayı kaydedin' }).click();
  const hata = page.getByText(/Şu anki parolanız yanlış/);
  await expect(hata).toBeVisible();
  await expect
    .poll(() =>
      hata.evaluate((oge) => {
        const kutu = oge.getBoundingClientRect();
        const bul = (y: number) => document.elementFromPoint(kutu.x + 10, y);
        return oge.contains(bul(kutu.top + 4)) && oge.contains(bul(kutu.bottom - 4));
      }),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Vazgeçin' }).click();
  await page.getByRole('button', { name: 'Parolanızı değiştirin' }).click();
  await expect(hata).toHaveCount(0);
});

for (const rol of ['sahip', 'ortak']) {
  test(`${rol}: yazı iki kat büyüyünce hiçbir yazı kesilmez`, async ({ page }) => {
    await ac(page, rol);
    await page.getByRole('button', { name: 'Parolanızı değiştirin' }).click();
    await yaziyiIkiKatYap(page);
    expect(await yatayTasma(page)).toBeNull();
    expect(await kesilenYazilar(page, 'main')).toEqual([]);
  });
}

for (const rol of ['sahip', 'ortak']) {
  test(`${rol}: yazı iki kat büyüyünce alt sekmeler ekranda kalır ve çıkış bulunur`, async ({
    page,
  }) => {
    await ac(page, rol);
    await page.setViewportSize({ width: 320, height: 640 });
    const cubuk = page.locator('nav[data-kabuk-cubugu="alt"]');
    const normal = (await cubuk.boundingBox())?.height;
    const geriAl = await yaziyiIkiKatYap(page);
    expect(await kesilenYazilar(page, 'nav[data-kabuk-cubugu="alt"]')).toEqual([]);
    for (const oge of await cubuk.locator('a, button').all()) {
      await expect(oge).toBeInViewport({ ratio: 1 });
    }
    // Çubuk büyüyünce sayfanın sonu onun arkasında kalmaz.
    await expect
      .poll(() =>
        page.evaluate(() => {
          window.scrollTo(0, document.documentElement.scrollHeight);
          const ic = document.querySelector('main')?.lastElementChild?.getBoundingClientRect();
          const alt = document
            .querySelector('nav[data-kabuk-cubugu="alt"]')
            ?.getBoundingClientRect();
          return ic && alt ? ic.bottom <= alt.top : false;
        }),
      )
      .toBe(true);
    await cubuk.getByRole('button', { name: /^Daha fazla/ }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Çıkış yapın' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await geriAl();
    await expect.poll(async () => (await cubuk.boundingBox())?.height).toBe(normal);
  });
}

test('yazı iki kat büyüyünce "Daha fazla" sayfasında hiçbir yazı kesilmez', async ({ page }) => {
  await ac(page, 'sahip');
  await page.getByRole('button', { name: /^Daha fazla/ }).click();
  const cekmece = page.getByRole('dialog');
  await expect(cekmece.getByRole('button', { name: 'Çıkış yapın' })).toBeVisible();
  await yaziyiIkiKatYap(page);
  expect(await yatayTasma(page)).toBeNull();
  expect(await kesilenYazilar(page, '[role="dialog"]')).toEqual([]);
});

test('fare üstündeyken ve basılıyken ikincil düğmenin çevresinde çizgi görünmez', async ({
  page,
}) => {
  await ac(page, 'sahip');
  const dugme = page.getByRole('button', { name: 'Diğer cihazlardan çıkın' });
  await dugme.hover();
  const kenar = () => dugme.evaluate((o) => getComputedStyle(o).borderTopColor);
  await expect.poll(kenar).toBe('rgba(0, 0, 0, 0)');
  await page.mouse.down();
  await page.waitForTimeout(400);
  expect(await kenar()).toBe('rgba(0, 0, 0, 0)');
  await page.mouse.up();
});
