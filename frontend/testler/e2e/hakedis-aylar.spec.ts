import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Ortak "/hakedis" adresinde seçili yılın aylarını görür. Önce 320 piksel kabul edilir.
 * Her ayda ay adı, ayrı görünen durum etiketi, kazanç cümlesi ve ödeme günü cümlesi vardır.
 * Yıl adresteki `?yil=` değerinden ya da "Yıl" sekmelerinden gelir.
 * Telefonda ay kartları, 1024 piksel ve üstünde tablo görünür. Sayfa yana taşmaz.
 * Mevcut müşteri ortakta ekranda hiç "₺", "Ödendi", "ödeme" ve "tutar" sözü yoktur.
 * Her rolde 320 ve 1440 pikselde ciddi ya da kritik axe ihlali yoktur.
 * Tab tuşu yıl sekmelerine ve ay bağlantılarına ulaşır.
 */

/** Ortak geliştirme sunucusu birkaç görevliyle paylaşılır. İlk açılış yavaş olabilir. */
const ACILIS_SURESI = 30_000;
test.describe.configure({ timeout: 90_000 });

async function rolKur(page: Page, rol: string, ortak?: string) {
  await page.addInitScript(
    ([r, o]) => {
      localStorage.setItem('sp-ornek-rol', r ?? 'ortak');
      if (o) localStorage.setItem('sp-ornek-ortak', o);
      else localStorage.removeItem('sp-ornek-ortak');
    },
    [rol, ortak ?? ''] as const,
  );
}

/** Sayfayı açar ve ay listesinin gelmesini bekler. */
async function ac(page: Page, yol: string, beklenenGiris: string) {
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveText('Aylar', { timeout: ACILIS_SURESI });
  await expect(page.getByText(beklenenGiris)).toBeVisible({ timeout: ACILIS_SURESI });
}

async function denetle(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

function ana(page: Page) {
  return page.getByRole('main');
}

/** Seçili yılın ay kartları. Bölümün adı listenin başlığından gelir. */
function ayListesi(page: Page, yil: number) {
  return page.getByRole('region', { name: `${yil} yılının ayları` }).getByRole('list');
}

/** Yıl sekmesi. Sekmeler tek seçimli gruptur. */
function yilSekmesi(page: Page, yil: number) {
  return page.getByRole('radiogroup', { name: 'Yıl' }).getByRole('radio', { name: String(yil) });
}

/** Ay adı ödeme cümlesinde de geçebilir. Bu yüzden satır, ayın `time` öğesiyle bulunur. */
function ayOgesi(kap: Locator, ay: string) {
  return kap.getByRole('listitem').filter({ has: kap.page().locator(`time[datetime="${ay}"]`) });
}

test.describe('Aylar ekranı 320 piksel', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('ortak yılın aylarını satır listesinde görür', async ({ page }) => {
    await rolKur(page, 'ortak');
    await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
    await expect(page.getByText('Hangi ay ne kadar kazandım?')).toBeVisible();
    await expect(page.getByText('Hakediş, ortak olarak kazandığınız paradır.')).toBeVisible();
    await expect(yilSekmesi(page, 2026)).toBeChecked();

    const liste = ayListesi(page, 2026);
    await expect(liste).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);

    const kasim = ayOgesi(liste, '2026-11');
    await expect(kasim.locator('[data-ay-durumu="acik"]')).toContainText('Açık');
    await expect(kasim).toContainText(/\d ₺ kazandınız\./);
    await expect(kasim).toContainText('Ödemenizi 31 Aralık 2026 Perşembe günü yapacağız.');
    await expect(kasim).toContainText('Bu ay sürüyor.');
    const ekim = ayOgesi(liste, '2026-10');
    // Ekim 2026 kapanışı örnek API'de açık başlar. Durum ay kapanışından gelir.
    await expect(ekim.locator('[data-ay-durumu="acik"]')).toContainText('Açık');
    const eylul = ayOgesi(liste, '2026-09');
    await expect(eylul.locator('[data-ay-durumu="odendi"]')).toContainText('Ödendi');
    await expect(eylul).toContainText('Ödemenizi 31 Ekim 2026 Cumartesi günü yaptık.');
    await denetle(page);
  });

  test('ay bağlantısı ayın sayfasını açar', async ({ page }) => {
    await rolKur(page, 'ortak');
    await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
    await ayOgesi(ayListesi(page, 2026), '2026-11').getByRole('link').click();
    await expect(page).toHaveURL(/\/hakedis\/2026-11$/, { timeout: ACILIS_SURESI });
  });

  test('adresteki yıl gösterilir', async ({ page }) => {
    await rolKur(page, 'ortak');
    await ac(page, '/hakedis?yil=2025', '2025 yılında 10 ayın kaydı var.');
    await expect(ayListesi(page, 2025)).toBeVisible();
  });

  test('geçersiz yılda en yeni yıl gösterilir', async ({ page }) => {
    await rolKur(page, 'ortak');
    await ac(page, '/hakedis?yil=abc', '2026 yılında 11 ayın kaydı var.');
  });

  test('yıl klavyeyle seçilir ve geri tuşu önceki yıla döner', async ({ page }) => {
    await rolKur(page, 'ortak');
    await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
    await yilSekmesi(page, 2026).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/\?yil=2025$/);
    await expect(page.getByText('2025 yılında 10 ayın kaydı var.')).toBeVisible();
    await page.goBack();
    await expect(page.getByText('2026 yılında 11 ayın kaydı var.')).toBeVisible();
  });

  test('yıl fareyle seçilir', async ({ page }) => {
    await rolKur(page, 'ortak');
    await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
    await page.getByRole('radiogroup', { name: 'Yıl' }).getByText('2025').click();
    await expect(page).toHaveURL(/\?yil=2025$/);
    await expect(page.getByText('2025 yılında 10 ayın kaydı var.')).toBeVisible();
  });

  test('kadrolu uzman prim cümlesini görür', async ({ page }) => {
    await rolKur(page, 'ortak', 'istoc-kadrolu-01');
    await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
    await expect(ana(page)).toContainText('20.973,64 ₺ prim kazandınız.');
    await expect(ana(page)).toContainText('Ödemenizi 30 Kasım 2026 Pazartesi günü yapacağız.');
    await denetle(page);
  });

  test('mevcut müşteri ücretsiz ay cümlesini görür ve hiç ₺ görmez', async ({ page }) => {
    await rolKur(page, 'ortak', 'istoc-musteri-03');
    await ac(page, '/hakedis', '2026 yılında 1 ayın kaydı var.');
    await expect(ana(page)).toContainText('6 ay ücretsiz kullanım kazandınız.');
    await expect(ana(page)).toContainText('Hesaba geçti');
    await expect(ana(page)).toContainText('Ücretsiz kullanım, ürünü bedava kullandığınız aydır.');
    const metin = await ana(page).innerText();
    expect(metin).not.toContain('₺');
    expect(metin).not.toContain('Ödendi');
    expect(metin).not.toMatch(/tutar/i);
    // "ödemeden" sözü terimin açıklamasındadır. Yalnız tek başına "ödeme" kelimesi yasaktır.
    expect(metin).not.toMatch(/(^|[^\p{L}])ödeme([^\p{L}]|$)/iu);
    await denetle(page);
  });

  test('Sahip ortaklara yazılan hakedişi görür', async ({ page }) => {
    await rolKur(page, 'sahip');
    await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
    await expect(ana(page)).toContainText(/Ortaklara .+ ₺ hakediş yazıldı\./);
    await denetle(page);
  });
});

for (const genislik of GENISLIKLER) {
  test.describe(`Aylar ekranı ${genislik.ad}`, () => {
    test.use({ viewport: { width: genislik.width, height: genislik.height } });

    test('doğru görünüm, taşma yok, metin ve hedef boyutu doğru', async ({ page }) => {
      await rolKur(page, 'ortak');
      await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
      if (genislik.width >= 1024) {
        const tablo = page.getByRole('table');
        await expect(tablo).toBeVisible();
        await expect(ayListesi(page, 2026)).toHaveCount(0);
        await expect(tablo.getByRole('columnheader', { name: 'Ödeme günü' })).toBeVisible();
        const satir = tablo
          .getByRole('row')
          .filter({ has: page.locator('time[datetime="2026-11"]') });
        await expect(satir.locator('[data-ay-durumu="acik"]')).toBeVisible();
        await denetle(page);
        await satir.getByRole('link', { name: 'Kasım 2026' }).click();
        await expect(page).toHaveURL(/\/hakedis\/2026-11$/, { timeout: ACILIS_SURESI });
      } else {
        await expect(ayListesi(page, 2026)).toBeVisible();
        await expect(page.getByRole('table')).toHaveCount(0);
        await denetle(page);
      }
    });

    test('Sahip görünümünde taşma yok', async ({ page }) => {
      await rolKur(page, 'sahip');
      await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
      await denetle(page);
    });
  });
}

/** `@axe-core/playwright` kendi `playwright-core` kopyasının `Page` türünü ister. */
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const AXE_ETIKETLERI = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);

const ROLLER = [
  { ad: 'ortak', rol: 'ortak', ortak: undefined, giris: '2026 yılında 11 ayın kaydı var.' },
  {
    ad: 'kadrolu',
    rol: 'ortak',
    ortak: 'istoc-kadrolu-01',
    giris: '2026 yılında 11 ayın kaydı var.',
  },
  {
    ad: 'müşteri',
    rol: 'ortak',
    ortak: 'istoc-musteri-03',
    giris: '2026 yılında 1 ayın kaydı var.',
  },
  { ad: 'Sahip', rol: 'sahip', ortak: undefined, giris: '2026 yılında 11 ayın kaydı var.' },
] as const;

for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
  test.describe(`Aylar ekranı erişilebilirlik ${genislik.ad}`, () => {
    test.use({ viewport: { width: genislik.width, height: genislik.height } });

    for (const r of ROLLER) {
      test(`${r.ad} rolünde axe ihlali yok`, async ({ page }) => {
        await rolKur(page, r.rol, r.ortak);
        await ac(page, '/hakedis', r.giris);
        await hareketBitsin(page);
        const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
          .withTags(AXE_ETIKETLERI)
          .analyze();
        const agir = sonuc.violations
          .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
          .map((ihlal) => ({
            kural: ihlal.id,
            ogeler: ihlal.nodes.map((n) => n.target.join(' ')),
          }));
        expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
      });
    }

    test('Tab yıl sekmelerine ve ay bağlantılarına ulaşır', async ({ page, browserName }) => {
      // macOS WebKit Tab ile bağlantıları atlar. Safari'de bağlantıya Option ile Tab ulaşır.
      const sekme = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
      await rolKur(page, 'ortak');
      await ac(page, '/hakedis', '2026 yılında 11 ayın kaydı var.');
      const secim = yilSekmesi(page, 2026);
      // Masaüstündeki özet de aynı aya bağlanır. Aranan bağlantı ay listesinin içindedir.
      const bolum = page.getByRole('region', { name: '2026 yılının ayları', exact: true });
      const ilkBaglanti = bolum.locator('a[href="/hakedis/2026-11"]');
      let secimeUlasti = false;
      let baglantiyaUlasti = false;
      for (let i = 0; i < 60 && !baglantiyaUlasti; i += 1) {
        await page.keyboard.press(sekme);
        if (await secim.evaluate((o) => o === document.activeElement)) secimeUlasti = true;
        if (await ilkBaglanti.evaluate((o) => o === document.activeElement)) {
          baglantiyaUlasti = true;
        }
      }
      expect(secimeUlasti, 'Tab yıl sekmelerine ulaşmalı').toBe(true);
      expect(baglantiyaUlasti, 'Tab ilk ay bağlantısına ulaşmalı').toBe(true);
      // Kartın yapay zekâ düğmesi araya girebilir. Sıradaki bağlantı bir sonraki aydır.
      const sonrakiBaglanti = bolum.locator('a[href="/hakedis/2026-10"]');
      await page.keyboard.press(sekme);
      if (!(await sonrakiBaglanti.evaluate((o) => o === document.activeElement))) {
        await page.keyboard.press(sekme);
      }
      await expect(sonrakiBaglanti).toBeFocused();
    });
  });
}
