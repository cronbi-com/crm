import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER, type Genislik } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Ortak bir satırın adresini açınca "Bu tutar neden bu kadar?" sorusunun cevabını görür.
 * Koyu cevap bölümünde önce tutar cümlesi vardır. Sonra müşteri ve tarih cümlesi gelir.
 * Hesap adımları numaralıdır. Her adım sunucunun cümlesidir ve sunucunun sırasıyla gelir.
 * Kural sürümü ve tutarı başlatan ödeme cümleyle yazılır.
 * Geri alma satırında "Uyarı" kutusu eski satıra bağlantı verir.
 * Eski satırda "Bu satır daha sonra geri alındı." bilgisi geri alma satırına bağlantı verir.
 * Olmayan satırda "bulunamadı" durumu ve aya dönüş bağlantısı görünür.
 * Yönetim ekibi ortaksız adreste aynı numaralı satırların ortaklarını seçer.
 * Yönetim ekibi "kazandınız" sözünü okumaz. Cümleler ortağın adıyla kurulur.
 * Kabul önce 320 pikselde, sonra bütün genişliklerde sınanır.
 * Dört durumda axe taraması ciddi ve kritik ihlal bulmaz. Tab dönüş ve satır bağlantısına ulaşır.
 */

const BASLIK = 'Tek tutar';
const SORU = 'Bu tutar neden bu kadar?';

async function ortakOl(page: Page, kod?: string) {
  await page.addInitScript((ortak) => {
    localStorage.setItem('sp-ornek-rol', 'ortak');
    if (ortak) localStorage.setItem('sp-ornek-ortak', ortak);
  }, kod ?? null);
}

interface IzVerisi {
  adimlar: string[];
  kuralSurumu: number;
  eskiNo: number | null;
}

/** Sayfanın kullandığı örnek API'den beklenen cümleleri okur. */
async function izVerisi(page: Page, ay: string, no: number, ortak?: string): Promise<IzVerisi> {
  return page.evaluate(
    async ({ ay, no, ortak }) => {
      const sorgu = new URLSearchParams({ ay });
      if (ortak) sorgu.set('ortak', ortak);
      const ayYaniti = (await (await fetch(`/api/v1/hakedis?${sorgu.toString()}`)).json()) as {
        satirlar: Array<{ id: string; no: number; ilgili_satir: { no: number } | null }>;
      };
      const satir = ayYaniti.satirlar.find((s) => s.no === no);
      if (!satir) throw new Error('satır yok');
      const aciklama = (await (
        await fetch(`/api/v1/hakedis/${encodeURIComponent(satir.id)}/aciklama`)
      ).json()) as {
        satir: { kural_surumu: number };
        iz: Array<{ sira: number; aciklama: string }>;
      };
      return {
        adimlar: [...aciklama.iz].sort((a, b) => a.sira - b.sira).map((a) => a.aciklama),
        kuralSurumu: aciklama.satir.kural_surumu,
        eskiNo: satir.ilgili_satir?.no ?? null,
      };
    },
    { ay, no, ortak },
  );
}

async function basligiDenetle(page: Page) {
  // Paylaşılan geliştirme sunucusu ilk açılışta yavaş olabilir.
  await expect(page.locator('h1')).toHaveText(BASLIK, { timeout: 60_000 });
  await expect(page.getByText(SORU, { exact: true }).first()).toBeVisible();
}

async function olculeriDenetle(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), 'dokunma alanı 44 pikselden küçük olmamalı').toEqual([]);
}

function genislikTestleri(genislik: Genislik) {
  test.describe(`${genislik.ad} genişlik`, () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
    });

    test('ortak 1. satırın hesabını adım adım görür', async ({ page }) => {
      await ortakOl(page);
      await page.goto('/hakedis/2026-11/satir/1');
      await basligiDenetle(page);

      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap).toHaveCount(1);
      await expect(cevap.locator('p').first()).toContainText('hakediş kazandınız.');
      await expect(cevap).toContainText('Bu satırın müşterisi');
      await expect(cevap).toContainText('Satırın tarihi');

      const veri = await izVerisi(page, '2026-11', 1);
      expect(veri.kuralSurumu).toBe(1);
      await expect(page.locator('main ol > li')).toContainText(veri.adimlar);
      await expect(page.getByText('Bu hesabı kuralların 1. sürümüyle yaptık.')).toBeVisible();
      await expect(page.getByText('Kurallar değişince yeni sürüm açılır.')).toBeVisible();
      await expect(page.getByText(/^Ödemenin numarası .+\.$/)).toBeVisible();
      await expect(page.getByText(/^Kayıttaki ödeme tutarı .+ ₺\.$/)).toBeVisible();
      await expect(page.locator('[data-katalog="uyari-kutusu"]')).toHaveCount(0);
      await expect(page.locator('main button.ant-btn-primary')).toHaveCount(0);
      await olculeriDenetle(page);
    });

    test('geri alma satırı eski satıra, eski satır geri almaya bağlanır', async ({ page }) => {
      await ortakOl(page);
      await page.goto('/hakedis/2026-11/satir/15');
      await basligiDenetle(page);
      const veri = await izVerisi(page, '2026-11', 15);
      const eskiNo = veri.eskiNo;
      expect(eskiNo).not.toBeNull();

      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap.locator('p').first()).toContainText('Bu satırın tutarı −');
      await expect(cevap).toContainText('Bu tutar hakedişinizden çıkarılır.');
      const uyari = page.locator('[data-katalog="uyari-kutusu"]');
      await expect(uyari).toContainText('Uyarı');
      await expect(uyari).toContainText(`Bu satır bu ayın ${String(eskiNo)}. satırını geri alır.`);
      await expect(page.locator('main ol > li')).toContainText(veri.adimlar);
      await olculeriDenetle(page);

      await uyari.getByRole('link', { name: `${String(eskiNo)}. satırı görün` }).click();
      await expect(page).toHaveURL(new RegExp(`/hakedis/2026-11/satir/${String(eskiNo)}$`));
      await basligiDenetle(page);
      const bilgi = page.locator('[data-katalog="bilgi-kutusu"]');
      await expect(bilgi).toContainText('Bu satır daha sonra geri alındı.');
      await olculeriDenetle(page);

      await bilgi.getByRole('link', { name: 'Geri alma satırını görün' }).click();
      await expect(page).toHaveURL(/\/hakedis\/2026-11\/satir\/15$/);
      await expect(page.locator('[data-katalog="uyari-kutusu"]')).toBeVisible();
    });

    test('olmayan satırda bulunamadı der ve aya döner', async ({ page }) => {
      await ortakOl(page);
      await page.goto('/hakedis/2026-11/satir/999');
      await basligiDenetle(page);
      await expect(page.getByRole('heading', { name: 'Bu satırı bulamadık.' })).toBeVisible();
      await olculeriDenetle(page);
      await page.getByRole('link', { name: 'Kasım 2026 hakedişine dönün' }).click();
      await expect(page).toHaveURL(/\/hakedis\/2026-11$/);
      // Eski ekran geçiş bitene kadar gizli durur. Yalnız görünen başlık okunur.
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aylık hakediş');
    });

    test('dönüş bağlantısı aya döner', async ({ page }) => {
      await ortakOl(page);
      await page.goto('/hakedis/2026-11/satir/1');
      await basligiDenetle(page);
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible();
      await page.getByRole('link', { name: 'Kasım 2026 hakedişine dönün' }).click();
      await expect(page).toHaveURL(/\/hakedis\/2026-11$/);
    });

    test('Sahip ortaksız adreste ortak seçer, sonra ortağın adıyla okur', async ({ page }) => {
      await page.goto('/hakedis/2026-11/satir/1');
      await basligiDenetle(page);
      await expect(
        page.getByRole('heading', { name: 'Bu numarada birden çok ortağın satırı var.' }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toHaveCount(0);
      const liste = page.getByRole('list', { name: 'Ortaklar' });
      const secenekler = liste.getByRole('link');
      expect(await secenekler.count()).toBeGreaterThan(1);
      for (const href of await secenekler.evaluateAll((l) =>
        l.map((a) => a.getAttribute('href')),
      )) {
        expect(href).toMatch(/^\/hakedis\/2026-11\/satir\/1\?ortak=[a-z0-9-]+$/);
      }
      await olculeriDenetle(page);

      const ilk = secenekler.first();
      const ad = (await ilk.innerText()).trim();
      await ilk.click();
      await expect(page).toHaveURL(/\/hakedis\/2026-11\/satir\/1\?ortak=[a-z0-9-]+$/);
      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap.locator('p').first()).toContainText(`${ad} bu satırdan`);
      await expect(cevap).toContainText('hakediş kazandı.');
      await expect(cevap).not.toContainText('kazandınız');

      await page.goto('/hakedis/2026-11/satir/15?ortak=istoc-cozum-05');
      await basligiDenetle(page);
      const veri = await izVerisi(page, '2026-11', 15, 'istoc-cozum-05');
      await expect(page.locator('main ol > li')).toContainText(veri.adimlar);
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).not.toContainText(
        'hakedişinizden',
      );
      const uyari = page.locator('[data-katalog="uyari-kutusu"]');
      await expect(uyari).toBeVisible();
      await expect(uyari.getByRole('link')).toHaveAttribute(
        'href',
        `/hakedis/2026-11/satir/${String(veri.eskiNo)}?ortak=istoc-cozum-05`,
      );
      await expect(page.getByRole('link', { name: 'Kasım 2026 hakedişine dönün' })).toHaveAttribute(
        'href',
        '/hakedis/2026-11?ortak=istoc-cozum-05',
      );
      await olculeriDenetle(page);
    });
  });
}

// Kabul sırası: önce 320 piksel, sonra genişleyen ekranlar.
for (const genislik of GENISLIKLER) genislikTestleri(genislik);

// ---------------------------------------------------------------------------
// Erişilebilirlik: axe taraması ve klavye
// ---------------------------------------------------------------------------

const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
/** `@axe-core/playwright` kendi `playwright-core` kopyasının `Page` türünü ister. */
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

const TARANACAKLAR = [
  { ad: 'ortak 1. satır', rol: 'ortak', yol: '/hakedis/2026-11/satir/1', bekle: 'cevap-bolumu' },
  { ad: 'ortak geri alma', rol: 'ortak', yol: '/hakedis/2026-11/satir/15', bekle: 'uyari-kutusu' },
  {
    ad: 'Sahip ortaklı',
    rol: 'sahip',
    yol: '/hakedis/2026-11/satir/15?ortak=istoc-cozum-05',
    bekle: 'uyari-kutusu',
  },
  { ad: 'Sahip ortak seçimi', rol: 'sahip', yol: '/hakedis/2026-11/satir/1', bekle: null },
] as const;

for (const genislik of GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu')) {
  test.describe(`${genislik.ad} genişlik erişilebilirlik`, () => {
    for (const hedef of TARANACAKLAR) {
      test(`${hedef.ad}: axe ciddi ihlal bulmaz`, async ({ page }) => {
        test.setTimeout(180_000);
        await page.setViewportSize({ width: genislik.width, height: genislik.height });
        if (hedef.rol === 'ortak') await ortakOl(page);
        await page.goto(hedef.yol);
        await basligiDenetle(page);
        if (hedef.bekle) {
          await expect(page.locator(`[data-katalog="${hedef.bekle}"]`)).toBeVisible({
            timeout: 30_000,
          });
        } else {
          await expect(page.getByRole('list', { name: 'Ortaklar' })).toBeVisible({
            timeout: 30_000,
          });
        }
        await hareketBitsin(page);
        const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
          .withTags(ETIKETLER)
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
  });
}

/**
 * Tab ile ilerler. Adı verilen bağlantı odak alınca durur.
 * WebKit varsayılanda bağlantılara yalnız Option+Tab ile gider. Safari ayarı da böyledir.
 */
async function tablaUlas(page: Page, tus: string, ad: string, enCok = 80): Promise<boolean> {
  for (let i = 0; i < enCok; i += 1) {
    await page.keyboard.press(tus);
    const odak = await page.evaluate(() => {
      const oge = document.activeElement;
      return oge?.tagName === 'A' ? (oge.textContent ?? '').trim() : null;
    });
    if (odak === ad) return true;
  }
  return false;
}

test('klavye: Tab dönüş bağlantısına ve eski satır bağlantısına ulaşır', async ({
  page,
  browserName,
}) => {
  const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await ortakOl(page);
  await page.goto('/hakedis/2026-11/satir/15');
  await basligiDenetle(page);
  const uyari = page.locator('[data-katalog="uyari-kutusu"]');
  await expect(uyari).toBeVisible({ timeout: 30_000 });
  const ilgiliAd = (await uyari.getByRole('link').innerText()).trim();

  expect(await tablaUlas(page, tus, 'Kasım 2026 hakedişine dönün')).toBe(true);
  expect(await tablaUlas(page, tus, ilgiliAd)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).not.toHaveURL(/\/satir\/15$/);
  await expect(page.locator('[data-katalog="bilgi-kutusu"]')).toBeVisible();
});
