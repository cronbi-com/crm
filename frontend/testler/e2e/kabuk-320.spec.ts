import { chromium, expect, test, type Locator, type Page } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from '../yardimci';
import { rolSec, type OrnekRol } from './yonetimYardimci';

/**
 * Telefon kabuğu ve katmanlar, 320 × 480 piksel.
 *
 * Ölçülen kabul sayıları:
 * - Başlık ekranda bir kez görünür. Sayfada tek `h1` vardır.
 * - Örnek veri şeridi yokken ilk içerik bloğu en geç 200. pikselde başlar.
 * - Kalıcı çubuklar ekranın en çok yüzde 30'unu alır.
 * - Açılan seçim listesi ekranın içinde kalır ve kendi kutusunu örtmez.
 * - Çekmecenin kapatma düğmesi en az 44 × 44 pikseldir.
 * - Form çekmecesinin ana düğmesi kaydırmadan görünür.
 * - Sığmayan sekmeler alt satıra geçer ya da kendi kabında kayar.
 */
test.describe.configure({ timeout: 120_000 });

interface Boyut {
  width: number;
  height: number;
}

/** İlk kabul ekranı: iPhone 4, 320 × 480 CSS piksel. */
const TELEFON: Boyut = { width: 320, height: 480 };
const MASAUSTU: Boyut = { width: 1440, height: 900 };

/** Boyutu ayarlar, rolü seçer ve adresi açar. Sayfada tek `h1` olana kadar bekler. */
async function ac(
  page: Page,
  yol: string,
  { rol, genislik }: { rol: OrnekRol; genislik: Boyut },
): Promise<void> {
  await page.setViewportSize(genislik);
  await rolSec(page, rol);
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
}

interface Ekran {
  yol: string;
  rol: OrnekRol;
}

const EKRANLAR: readonly Ekran[] = [
  { yol: '/', rol: 'ortak' },
  { yol: '/dashboard', rol: 'ortak' },
  { yol: '/hakedis/2026-11', rol: 'ortak' },
  { yol: '/musteriler', rol: 'ortak' },
  { yol: '/crm/adaylar', rol: 'ortak' },
  { yol: '/crm/adaylar/ADY-0001', rol: 'ortak' },
  { yol: '/yonetim/ortaklar', rol: 'sahip' },
  { yol: '/yonetim/karlilik', rol: 'sahip' },
];

/** Örnek veri şeridi yalnız sahte API açıkken vardır. Gerçek backend ile ekran böyle görünür. */
async function seridiGizle(page: Page): Promise<void> {
  await page.addStyleTag({
    content: 'aside:has([data-yuva="ornek-veri-seridi"]) { display: none !important; }',
  });
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Sayfa içeriği yerine oturana kadar bekler: iskelet gider ve yazı tipi yüklenir. */
async function durul(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () =>
        !Array.from(document.querySelectorAll('[data-katalog="yukleniyor-durumu"]')).some(
          (o) => o.getBoundingClientRect().height > 0,
        ),
      null,
      { timeout: 10_000 },
    )
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(300);
}

interface IlkEkranOlcusu {
  h1Sayisi: number;
  gorunenBaslikSayisi: number;
  ilkIcerikY: number | null;
  ilkIcerik: string;
}

/** Başlığın kaç kez göründüğünü ve sayfa başlığından sonraki ilk bloğun yerini ölçer. */
async function ilkEkraniOlc(page: Page): Promise<IlkEkranOlcusu> {
  return page.evaluate(() => {
    const gorunur = (oge: Element): boolean => {
      for (let o: Element | null = oge; o; o = o.parentElement) {
        const s = getComputedStyle(o);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        if (s.clipPath === 'inset(50%)' || s.clip === 'rect(0px, 0px, 0px, 0px)') return false;
      }
      const k = oge.getBoundingClientRect();
      return k.width > 1 && k.height > 1;
    };
    const ana = document.querySelector('main');
    const h1ler = Array.from(document.querySelectorAll('h1'));
    const baslik = (h1ler[0]?.textContent ?? '').trim();
    // Başlık metnini taşıyan görünür yaprak öğeler: kabuğun başlığı ve sayfanın h1 öğesi.
    const adaylar = Array.from(document.querySelectorAll('body header p, h1')).filter(
      (o) => (o.textContent ?? '').trim() === baslik && gorunur(o),
    );
    const sayfaBasligi = ana?.querySelector('[data-katalog="sayfa-basligi"]') ?? null;
    let ilk: Element | null = null;
    if (ana && sayfaBasligi) {
      for (let o: Element | null = sayfaBasligi; o && o !== ana && !ilk; o = o.parentElement) {
        for (let k = o.nextElementSibling; k; k = k.nextElementSibling) {
          if (gorunur(k) && k.getBoundingClientRect().height > 1) {
            ilk = k;
            break;
          }
        }
      }
    }
    return {
      h1Sayisi: h1ler.length,
      gorunenBaslikSayisi: adaylar.length,
      ilkIcerikY: ilk ? Math.round(ilk.getBoundingClientRect().top + window.scrollY) : null,
      ilkIcerik: ilk ? (ilk.textContent ?? '').trim().slice(0, 40) : '',
    };
  });
}

/** Kaydırılmış sayfada yerinde kalan tam genişlikli çubukların toplam yüksekliği. */
async function kaliciCubuklar(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const kare = () =>
      new Promise<void>((coz) => requestAnimationFrame(() => requestAnimationFrame(() => coz())));
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const adaylar = Array.from(document.body.querySelectorAll('*')).filter((o) => {
      const konum = getComputedStyle(o).position;
      const kutu = o.getBoundingClientRect();
      return (konum === 'fixed' || konum === 'sticky') && kutu.width >= vw * 0.5 && kutu.height > 0;
    });
    const enCok = Math.max(0, document.documentElement.scrollHeight - vh);
    window.scrollTo(0, Math.min(enCok, 120));
    await kare();
    const once = adaylar.map((o) => o.getBoundingClientRect().top);
    window.scrollTo(0, Math.min(enCok, 260));
    await kare();
    let toplam = 0;
    adaylar.forEach((o, sira) => {
      const kutu = o.getBoundingClientRect();
      const yerinde =
        getComputedStyle(o).position === 'fixed' || Math.abs(kutu.top - once[sira]) < 0.6;
      if (!yerinde || kutu.bottom <= 0 || kutu.top >= vh) return;
      toplam += Math.min(vh, kutu.bottom) - Math.max(0, kutu.top);
    });
    window.scrollTo(0, 0);
    await kare();
    return Math.round(toplam * 10) / 10;
  });
}

test.describe('Telefon kabuğu, 320 × 480 piksel', () => {
  for (const ekran of EKRANLAR) {
    test(`${ekran.yol} (${ekran.rol}): başlık bir kez görünür ve içerik ilk ekrandadır`, async ({
      page,
    }) => {
      await ac(page, ekran.yol, { rol: ekran.rol, genislik: TELEFON });
      await durul(page);
      await seridiGizle(page);
      // Sayfanın içeriği sunucudan gelir. İlk blok çizilene kadar beklenir.
      await expect
        .poll(async () => (await ilkEkraniOlc(page)).ilkIcerikY, { timeout: 15_000 })
        .not.toBeNull();
      const olcu = await ilkEkraniOlc(page);
      expect(olcu.h1Sayisi, 'sayfada tek h1 olmalı').toBe(1);
      expect(olcu.gorunenBaslikSayisi, 'başlık ekranda bir kez görünmeli').toBe(1);
      expect(olcu.ilkIcerikY, 'ilk içerik bloğu ölçülebilmeli').not.toBeNull();
      expect(olcu.ilkIcerikY ?? 999, `ilk içerik: ${olcu.ilkIcerik}`).toBeLessThanOrEqual(200);
      // İlk içerikten alt sekmelere kadar olan alan ekranın en az yüzde 45'idir.
      const cubuklar = await kaliciCubuklar(page);
      expect(cubuklar, 'kalıcı çubuklar ekranın en çok yüzde 30’unu almalı').toBeLessThanOrEqual(
        TELEFON.height * 0.3,
      );
      expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
    });
  }

  test('asistan girişi başlık satırındadır, 44 pikseldir ve tek dokunuşla açılır', async ({
    page,
  }) => {
    await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const giris = page
      .locator('body header [data-yuva="niyet-yuzeyi"]')
      .getByRole('button', { name: 'Asistan', exact: true });
    await expect(giris).toBeVisible();
    const kutu = await giris.boundingBox();
    expect(kutu?.height ?? 0, 'asistan girişinin yüksekliği').toBeGreaterThanOrEqual(44);
    expect(kutu?.width ?? 0, 'asistan girişinin genişliği').toBeGreaterThanOrEqual(44);
    // Başlık tek satırdır: ekran adı ve asistan girişi yan yanadır.
    const baslik = await page.locator('body > div header, #root header').first().boundingBox();
    expect(baslik?.height ?? 999, 'başlık satırının yüksekliği').toBeLessThanOrEqual(80);
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(giris, 'kaydırınca da görünür kalmalı').toBeInViewport();
    await giris.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('örnek veri şeridi tek satırlık yer tutar ve örnek veriyi söyler', async ({ page }) => {
    await ac(page, '/', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const serit = page.getByRole('complementary', { name: 'Bilgi' });
    await expect(serit).toContainText('Bu ekranda örnek veri var. Sayılar gerçek değildir.');
    const kutu = await serit.boundingBox();
    expect(kutu?.height ?? 999, 'şerit yüksekliği').toBeLessThanOrEqual(64);
    // Metnin kendisi görünür: kırpılmaz, şeridin dışına taşmaz ve üstünü başka öğe örtmez.
    // `toContainText` kırpılmış metinde de geçer. Bu yüzden metnin kutusu ölçülür.
    const metin = await serit.locator('p').evaluate((p) => {
      const seritKutusu = p.closest('aside')?.getBoundingClientRect();
      const satirlar = Array.from(
        (() => {
          const aralik = document.createRange();
          aralik.selectNodeContents(p);
          return aralik.getClientRects();
        })(),
      ).filter((r) => r.width > 0);
      const ortulen = satirlar.filter((r) => {
        const u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(u && (u === p || p.contains(u)));
      }).length;
      const disarida = satirlar.filter(
        (r) =>
          !seritKutusu ||
          r.top < seritKutusu.top - 0.5 ||
          r.bottom > seritKutusu.bottom + 0.5 ||
          r.left < -0.5 ||
          r.right > window.innerWidth + 0.5,
      ).length;
      return {
        satir: satirlar.length,
        ortulen,
        disarida,
        kirpik: p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1,
      };
    });
    expect(metin.satir, 'metnin satırları ölçülebilmeli').toBeGreaterThan(0);
    expect(metin, 'örnek veri cümlesi tam görünmeli').toMatchObject({
      ortulen: 0,
      disarida: 0,
      kirpik: false,
    });
    const boyut = await serit
      .locator('p')
      .evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
    expect(boyut).toBeGreaterThanOrEqual(14);
    // Şerit varken de ilk içerik ilk ekrandadır.
    const olcu = await ilkEkraniOlc(page);
    expect(olcu.ilkIcerikY ?? 999).toBeLessThanOrEqual(200 + (kutu?.height ?? 0));
  });
});

test.describe('Telefon kabuğu, yatay telefon', () => {
  for (const boyut of [
    { ad: '480 × 320', width: 480, height: 320 },
    { ad: '844 × 390', width: 844, height: 390 },
  ]) {
    test(`${boyut.ad}: kalıcı çubuklar kısa ekranı yemez`, async ({ page }) => {
      await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik: boyut });
      await durul(page);
      const cubuklar = await kaliciCubuklar(page);
      expect(cubuklar, 'kalıcı çubukların toplamı').toBeLessThanOrEqual(boyut.height * 0.3);
      await expect(
        page.locator('body header [data-yuva="niyet-yuzeyi"]').getByRole('button'),
      ).toBeInViewport();
      expect(await yatayTasma(page)).toBeNull();
    });
  }
});

/** Açık katmandaki bir düğmenin kutusunu ve gerçekten dokunulabilen alanını ölçer. */
async function vurusAlani(page: Page, secici: string): Promise<{ g: number; y: number }> {
  return page.evaluate((s) => {
    const oge = Array.from(document.querySelectorAll(s)).find(
      (o) => o.getBoundingClientRect().width > 0,
    );
    if (!oge) return { g: 0, y: 0 };
    const kutu = oge.getBoundingClientRect();
    const cx = kutu.left + kutu.width / 2;
    const cy = kutu.top + kutu.height / 2;
    const ait = (x: number, y: number) => {
      const u = document.elementFromPoint(x, y);
      return !!u && (u === oge || oge.contains(u));
    };
    if (!ait(cx, cy)) return { g: 0, y: 0 };
    let sol = 0;
    let sag = 0;
    let ust = 0;
    let alt = 0;
    while (sol < 40 && ait(cx - sol - 1, cy)) sol++;
    while (sag < 40 && ait(cx + sag + 1, cy)) sag++;
    while (ust < 40 && ait(cx, cy - ust - 1)) ust++;
    while (alt < 40 && ait(cx, cy + alt + 1)) alt++;
    return { g: sol + sag + 1, y: ust + alt + 1 };
  }, secici);
}

/**
 * Görünen alanın taklidi. Sayfa açılmadan önce `visualViewport` yerine geçer.
 * Gerçek klavye yoktur: test klavyeyi, görünen alanın kaymasını ve büyütmeyi buradan bildirir.
 * Gerçek iOS ve Android klavyesi bu testlerle doğrulanmış sayılmaz.
 */
function gorunenAlaniTaklitEt(): void {
  const hedef = new EventTarget();
  const alan = Object.assign(hedef, {
    width: window.innerWidth,
    height: window.innerHeight,
    offsetTop: 0,
    offsetLeft: 0,
    pageTop: 0,
    pageLeft: 0,
    scale: 1,
  });
  Object.defineProperty(window, 'visualViewport', { value: alan, configurable: true });
  (window as unknown as { gorunenAlan: (d: Partial<typeof alan>) => void }).gorunenAlan = (d) => {
    Object.assign(alan, { offsetTop: 0, scale: 1 }, d);
    hedef.dispatchEvent(new Event('resize'));
    hedef.dispatchEvent(new Event('scroll'));
  };
}

async function gorunenAlaniAyarla(
  page: Page,
  deger: { height: number; offsetTop?: number; scale?: number },
): Promise<void> {
  await page.evaluate(
    (d) => (window as unknown as { gorunenAlan: (d: unknown) => void }).gorunenAlan(d),
    deger,
  );
}

/** Öğenin ekrandaki alt kenarı. Ölçülemezse çok büyük bir sayı döner. */
async function altKenar(oge: Locator): Promise<number> {
  const kutu = await oge.boundingBox();
  return kutu ? kutu.y + kutu.height : Number.POSITIVE_INFINITY;
}

/**
 * Açılan katmanın yerine oturmasını bekler.
 * antd katmanı önce görünmez çizer, birkaç kare sonra giriş hareketini başlatır. O arada çalışan
 * hareket yoktur ama katman henüz yerinde değildir: 8 piksel kaymış ve saydamdır.
 * Bu yüzden yalnız "çalışan hareket yok" demek yetmez. Giriş ve çıkış sınıfı da kalmamalıdır.
 */
async function katmanDursun(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const hareketli = Array.from(
      document.querySelectorAll('[class*="-appear"], [class*="-enter"], [class*="-leave"]'),
    ).some((o) => /\bant-[\w-]*-(appear|enter|leave)(-\w+)?\b/.test(o.className.toString()));
    if (hareketli) return false;
    return document
      .getAnimations()
      .every(
        (a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity,
      );
  });
}

test.describe('Katmanlar, 320 × 480 piksel', () => {
  test('açılan seçim listesi ekranın içinde kalır ve kendi kutusunu örtmez', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: TELEFON });
    // Telefonda seçimler "Listeyi ayarlayın" bölümündedir.
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await durul(page);
    const kutu = page.getByRole('combobox', { name: 'Adayın durumu' });
    await kutu.scrollIntoViewIfNeeded();
    await kutu.click();
    const liste = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    await expect(liste).toBeVisible();
    await katmanDursun(page);
    const l = await liste.boundingBox();
    const tetik = await kutu.evaluate((o) => {
      const r = (o.closest('.ant-select') ?? o).getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    });
    expect(l, 'liste ölçülebilmeli').not.toBeNull();
    if (!l) return;
    expect(l.y, 'liste ekranın üstünden taşmamalı').toBeGreaterThanOrEqual(0);
    expect(l.y + l.height, 'liste ekranın altından taşmamalı').toBeLessThanOrEqual(480);
    expect(l.x).toBeGreaterThanOrEqual(0);
    expect(l.x + l.width).toBeLessThanOrEqual(320);
    const ustUste = l.y < tetik.y + tetik.height - 0.5 && l.y + l.height > tetik.y + 0.5;
    expect(
      ustUste,
      `liste kendi seçim kutusunu örtmemeli. Liste ${Math.round(l.y)}–${Math.round(l.y + l.height)}, kutu ${Math.round(tetik.y)}–${Math.round(tetik.y + tetik.height)}`,
    ).toBe(false);
    // Liste kullanıcıya en az üç buçuk seçenek gösterir ya da seçeneklerin hepsini gösterir.
    const secenekSayisi = await page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .count();
    expect(l.height, 'listenin yüksekliği').toBeGreaterThanOrEqual(
      Math.min(secenekSayisi * 44, 3.5 * 44),
    );
    // Klavye çalışır: aşağı ok ve Enter başka bir seçeneği seçer, liste kapanır, odak kutuda kalır.
    const once = await kutu.evaluate(
      (o) => o.closest('.ant-select')?.querySelector('.ant-select-content')?.textContent ?? '',
    );
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(liste).toBeHidden();
    const sonra = await kutu.evaluate(
      (o) => o.closest('.ant-select')?.querySelector('.ant-select-content')?.textContent ?? '',
    );
    expect(sonra).not.toBe(once);
    await expect(kutu).toBeFocused();
  });

  test('yapay zekâ çubuğunun kapatma düğmesi en az 44 × 44 pikseldir', async ({ page }) => {
    await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const dugme = page.locator('main [data-katalog="ai-dugmesi"]:visible').first();
    await dugme.scrollIntoViewIfNeeded();
    await dugme.click();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toBeVisible();
    await katmanDursun(page);
    const alan = await vurusAlani(page, '.ant-drawer-open .ant-drawer-close');
    expect(alan.g, 'kapatma düğmesinin dokunma genişliği').toBeGreaterThanOrEqual(44);
    expect(alan.y, 'kapatma düğmesinin dokunma yüksekliği').toBeGreaterThanOrEqual(44);
  });

  for (const eylem of ['acikla', 'rapor', 'sor'] as const) {
    test(`"${eylem}" panelinin kapatma düğmesi en az 44 × 44 pikseldir`, async ({ page }) => {
      await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik: TELEFON });
      await durul(page);
      const dugme = page.locator('main [data-katalog="ai-dugmesi"]:visible').first();
      await dugme.scrollIntoViewIfNeeded();
      await dugme.click();
      await page.locator(`[data-bicim] [data-eylem="${eylem}"]:visible`).first().click();
      const panel = page.locator('.ant-drawer-open .ant-drawer-content-wrapper').last();
      await expect(panel).toBeVisible();
      await page.waitForTimeout(600);
      await katmanDursun(page);
      const alan = await vurusAlani(page, '.ant-drawer-open .ant-drawer-close');
      expect(alan.g, 'kapatma düğmesinin dokunma genişliği').toBeGreaterThanOrEqual(44);
      expect(alan.y, 'kapatma düğmesinin dokunma yüksekliği').toBeGreaterThanOrEqual(44);
    });
  }

  test('karar çekmecesinin kapatma düğmesi en az 44 × 44 pikseldir', async ({ page }) => {
    await ac(page, '/yonetim/kararlar', { rol: 'sahip', genislik: TELEFON });
    await durul(page);
    await page.getByRole('button', { name: 'Karar verin' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await katmanDursun(page);
    const alan = await vurusAlani(page, '.ant-drawer-open .ant-drawer-close');
    expect(alan.g).toBeGreaterThanOrEqual(44);
    expect(alan.y).toBeGreaterThanOrEqual(44);
  });

  for (const form of [
    {
      yol: '/crm/ayarlar/abonelik',
      rol: 'sahip',
      ac: 'Ödeme bildirin',
      gonder: 'Bildirimi gönderin',
    },
    {
      yol: '/crm/kisiler/KSI-0001',
      rol: 'ortak',
      ac: 'Kişiyi düzenleyin',
      gonder: 'Kişiyi kaydedin',
    },
    {
      yol: '/crm/ayarlar/ozel-alanlar',
      rol: 'sahip',
      ac: 'Yeni alan ekleyin',
      gonder: 'Alanı ekleyin',
    },
  ] as const) {
    test(`${form.yol}: form çekmecesinin ana düğmesi kaydırmadan görünür`, async ({ page }) => {
      await ac(page, form.yol, { rol: form.rol, genislik: TELEFON });
      await durul(page);
      const acan = page.getByRole('button', { name: form.ac }).first();
      await acan.scrollIntoViewIfNeeded();
      await acan.click();
      const cekmece = page.getByRole('dialog');
      await expect(cekmece).toBeVisible();
      const gonder = cekmece.getByRole('button', { name: form.gonder });
      await expect(gonder).toBeVisible();
      await katmanDursun(page);
      const kutu = await gonder.boundingBox();
      expect(kutu, 'ana düğme ölçülebilmeli').not.toBeNull();
      if (!kutu) return;
      expect(kutu.y, 'ana düğme ekranın içinde başlamalı').toBeGreaterThanOrEqual(0);
      expect(kutu.y + kutu.height, 'ana düğme kaydırmadan görünmeli').toBeLessThanOrEqual(480);
      // Düğme gerçekten dokunulabilir: üstünde başka katman yoktur.
      const vuruyor = await gonder.evaluate((o) => {
        const r = o.getBoundingClientRect();
        const u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!u && (u === o || o.contains(u));
      });
      expect(vuruyor, 'ana düğmeye dokunulabilmeli').toBe(true);
      // Gövde kendi içinde kayar. Başlık ve alt alan yerinde kalır.
      const govde = cekmece.locator('.ant-drawer-body');
      const once = await gonder.boundingBox();
      await govde.evaluate((o) => o.scrollTo(0, o.scrollHeight));
      const sonra = await gonder.boundingBox();
      expect(sonra?.y, 'gövde kayınca ana düğme yerinde kalmalı').toBe(once?.y);
      // Kapatma düğmesi 44 pikseldir.
      const alan = await vurusAlani(page, '.ant-drawer-open .ant-drawer-close');
      expect(alan.g).toBeGreaterThanOrEqual(44);
      expect(alan.y).toBeGreaterThanOrEqual(44);
      // Başlık, gövde ve alt alan aynı iç kenarı kullanır: sayfa kenarı, 16 piksel.
      const kenarlar = await cekmece.evaluate((o) => {
        const sol = (s: string) => {
          const e = o.querySelector(s);
          return e ? Math.round(parseFloat(getComputedStyle(e).paddingLeft)) : null;
        };
        return {
          baslik: sol('.ant-drawer-header'),
          govde: sol('.ant-drawer-body'),
          alt: sol('.ant-drawer-footer'),
        };
      });
      expect(kenarlar).toEqual({ baslik: 16, govde: 16, alt: 16 });
    });
  }

  for (const form of [
    {
      yol: '/crm/ayarlar/abonelik',
      rol: 'sahip',
      ac: 'Ödeme bildirin',
      gonder: 'Bildirimi gönderin',
    },
    {
      yol: '/crm/ayarlar/ozel-alanlar',
      rol: 'sahip',
      ac: 'Yeni alan ekleyin',
      gonder: 'Alanı ekleyin',
    },
  ] as const) {
    test(`${form.yol}: eksik alanla gönderince ilk hatalı alan görünür ve odak ona gider`, async ({
      page,
    }) => {
      await ac(page, form.yol, { rol: form.rol, genislik: TELEFON });
      await durul(page);
      const yazmaIstekleri: string[] = [];
      page.on('request', (istek) => {
        if (istek.method() !== 'GET' && istek.url().includes('/api/')) {
          yazmaIstekleri.push(`${istek.method()} ${new URL(istek.url()).pathname}`);
        }
      });
      const acan = page.getByRole('button', { name: form.ac }).first();
      await acan.scrollIntoViewIfNeeded();
      await acan.click();
      const cekmece = page.getByRole('dialog');
      await expect(cekmece).toBeVisible();
      await katmanDursun(page);
      // Kullanıcı formun sonuna kaydırdı. İlk zorunlu alan artık gövdenin görünen yerinde değil.
      const govde = cekmece.locator('.ant-drawer-body');
      await govde.evaluate((o) => o.scrollTo(0, o.scrollHeight));
      // Sabit alt alandaki gerçek düğmeye basılır.
      await cekmece.getByRole('button', { name: form.gonder }).click();
      const ilkHata = cekmece.locator('.ant-form-item-explain-error').first();
      await expect(ilkHata).toBeVisible();
      await expect(ilkHata).toHaveText(/\S/);
      // Hatalı alan işaretlidir ve odak ilk hatalı alandadır.
      const gecersiz = cekmece.locator('[aria-invalid="true"]');
      expect(await gecersiz.count(), 'geçersiz diye işaretlenen alan').toBeGreaterThan(0);
      await expect(gecersiz.first()).toBeFocused();
      // Özet cümlesi ekran okuyucuya duyurulur.
      await expect(cekmece.getByRole('alert')).toContainText('Form gönderilmedi.');
      // İlk hata cümlesi ve alanı gövdenin görünen yerindedir: başlığın altında, alt alanın üstünde.
      await expect
        .poll(() =>
          cekmece.evaluate((o) => {
            const g = o.querySelector('.ant-drawer-body')?.getBoundingClientRect();
            const hata = o.querySelector('.ant-form-item-explain-error')?.getBoundingClientRect();
            const alan = o.querySelector('[aria-invalid="true"]')?.getBoundingClientRect();
            if (!g || !hata || !alan) return 'ölçülemedi';
            const icinde = (r: DOMRect) => r.top >= g.top - 0.5 && r.bottom <= g.bottom + 0.5;
            return icinde(hata) && icinde(alan) ? 'görünür' : 'gövdenin dışında';
          }),
        )
        .toBe('görünür');
      // Form gönderilmedi: backend'e yazma isteği gitmedi ve çekmece açık kaldı.
      expect(yazmaIstekleri).toEqual([]);
      await expect(cekmece).toBeVisible();
    });
  }

  test('alt alandaki düğme geçerli formu bir kez gönderir ve çekmece kapanır', async ({ page }) => {
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const yazmaIstekleri: string[] = [];
    page.on('request', (istek) => {
      if (istek.method() !== 'GET' && istek.url().includes('/api/')) {
        yazmaIstekleri.push(`${istek.method()} ${new URL(istek.url()).pathname}`);
      }
    });
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    await cekmece.getByRole('button', { name: 'Kişiyi kaydedin' }).click();
    await expect(cekmece).toBeHidden();
    expect(yazmaIstekleri, 'tek yazma isteği gitmeli').toHaveLength(1);
  });

  test('alanda Enter tuşu formu tam bir kez gönderir', async ({ page }) => {
    // Gönder düğmesi formun dışındadır ve forma `form` özniteliğiyle bağlıdır.
    // Tarayıcı onu formun varsayılan düğmesi sayar: alanda Enter formu gönderir.
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const yazmaIstekleri: string[] = [];
    page.on('request', (istek) => {
      if (istek.method() !== 'GET' && istek.url().includes('/api/')) {
        yazmaIstekleri.push(`${istek.method()} ${new URL(istek.url()).pathname}`);
      }
    });
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    const alan = cekmece.getByRole('textbox', { name: /Ad ve soyad/ });
    await alan.focus();
    await page.keyboard.press('Enter');
    await expect(cekmece).toBeHidden();
    await page.waitForTimeout(300);
    expect(yazmaIstekleri, 'tek yazma isteği gitmeli').toHaveLength(1);
  });

  test('ekran klavyesi açılınca çekmece görünen alana sığar ve ana düğme görünür kalır', async ({
    page,
  }) => {
    // Gerçek klavye yoktur. Görünen alan küçülmüş gibi bildirilir: 480 pikselin 260 pikseli kalır.
    await page.addInitScript(gorunenAlaniTaklitEt);
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    await gorunenAlaniAyarla(page, { height: 260 });
    const gonder = cekmece.getByRole('button', { name: 'Kişiyi kaydedin' });
    await expect.poll(() => altKenar(gonder)).toBeLessThanOrEqual(260);
    const ust = await cekmece.locator('.ant-drawer-header').boundingBox();
    expect(ust?.y ?? -1, 'çekmecenin başlığı görünen alanın içinde kalmalı').toBeGreaterThanOrEqual(
      0,
    );
    // Pay belgenin köküne yazılmaz, yalnız alt sayfaya yazılır.
    const yazilan = await page.evaluate(() => ({
      kok: document.documentElement.style.getPropertyValue('--klavye-payi'),
      altSayfa: document
        .querySelector<HTMLElement>('.ant-drawer-open')
        ?.style.getPropertyValue('--klavye-payi'),
    }));
    expect(yazilan).toEqual({ kok: '', altSayfa: '220px' });
  });

  test('görünen alan kayınca alt alan klavyenin altında kalmaz', async ({ page }) => {
    // iOS klavye açıkken görünen alanı kaydırır. Pay sürekli azalır, sıfıra atlamaz.
    await page.addInitScript(gorunenAlaniTaklitEt);
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    const gonder = cekmece.getByRole('button', { name: 'Kişiyi kaydedin' });
    for (const ustKayma of [0, 100, 150, 200, 219]) {
      await gorunenAlaniAyarla(page, { height: 260, offsetTop: ustKayma });
      // Görünen alanın alt kenarı yerleşimde `ustKayma + 260` pikseldedir.
      const sinir = ustKayma + 260;
      await expect
        .poll(() => altKenar(gonder), { message: `kayma ${ustKayma}: ana düğmenin alt kenarı` })
        .toBeLessThanOrEqual(sinir);
      // Alt sayfa klavyenin hemen üstündedir: arada boşluk kalmaz.
      const sayfaAlti = await altKenar(cekmece.locator('.ant-drawer-footer'));
      expect(
        Math.abs(sayfaAlti - sinir),
        `kayma ${ustKayma}: alt sayfanın alt kenarı`,
      ).toBeLessThan(1.5);
    }
  });

  test('büyütme varken klavye açılırsa ana düğmeye yine ulaşılır', async ({ page }) => {
    // İki kat büyütme ve 220 piksellik klavye: görünen alan (480 - 220) / 2 = 130 pikseldir.
    await page.addInitScript(gorunenAlaniTaklitEt);
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    await gorunenAlaniAyarla(page, { height: 130, scale: 2 });
    const kok = page.locator('.ant-drawer-open');
    await expect(kok).toHaveAttribute('data-gorunen-alan', 'kisa');
    expect(
      await kok.evaluate((o) => (o as HTMLElement).style.getPropertyValue('--klavye-payi')),
    ).toBe('350px');
    // Alan kısadır: başlık ve alt alan gövdeyle kayar. Sona kaydırınca ana düğme görünür.
    await cekmece.evaluate((o) => o.scrollTo(0, o.scrollHeight));
    const gonder = cekmece.getByRole('button', { name: 'Kişiyi kaydedin' });
    await expect.poll(() => altKenar(gonder)).toBeLessThanOrEqual(130);
    // Büyütme tek başına klavye değildir: klavye kapanınca pay sıfırlanır.
    await gorunenAlaniAyarla(page, { height: 240, scale: 2 });
    await expect(kok).not.toHaveAttribute('data-gorunen-alan', 'kisa');
    expect(
      await kok.evaluate((o) => (o as HTMLElement).style.getPropertyValue('--klavye-payi')),
    ).toBe('0px');
  });
});

test.describe('Katmanlar, yatay telefon ve klavye', () => {
  const YATAY: Boyut = { width: 480, height: 320 };

  test('klavye yokken ana düğme sabit alt alandadır', async ({ page }) => {
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: YATAY });
    await durul(page);
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    const gonder = cekmece.getByRole('button', { name: 'Kişiyi kaydedin' });
    expect(await altKenar(gonder)).toBeLessThanOrEqual(320);
    const govde = await cekmece.locator('.ant-drawer-body').boundingBox();
    expect(govde?.height ?? 0, 'gövdeye kalan yükseklik').toBeGreaterThanOrEqual(150);
  });

  test('klavye açıkken yazılan alan görünür, ana düğmeye kaydırarak ulaşılır', async ({ page }) => {
    // 320 pikselin 180 pikselini klavye alır. Sabit başlık ve alt alan gövdeye 32 piksel bırakıyordu.
    await page.addInitScript(gorunenAlaniTaklitEt);
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: YATAY });
    await durul(page);
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first().click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    await gorunenAlaniAyarla(page, { height: 140 });
    await expect(page.locator('.ant-drawer-open')).toHaveAttribute('data-gorunen-alan', 'kisa');
    // Kullanıcı bir alana yazıyor. Alan ve etiketi klavyenin üstünde görünür.
    const alan = cekmece.getByRole('textbox', { name: /Telefon/ }).first();
    await alan.focus();
    await alan.evaluate((o) => o.scrollIntoView({ block: 'center' }));
    const kutu = await alan.boundingBox();
    expect(kutu, 'alan ölçülebilmeli').not.toBeNull();
    if (!kutu) return;
    expect(kutu.y, 'alanın üst kenarı').toBeGreaterThanOrEqual(0);
    expect(kutu.y + kutu.height, 'alanın alt kenarı klavyenin üstünde').toBeLessThanOrEqual(140);
    const dokunulur = await alan.evaluate((o) => {
      const r = o.getBoundingClientRect();
      const u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!u && (u === o || o.contains(u) || u.contains(o));
    });
    expect(dokunulur, 'alanın üstünü sabit başlık ya da alt alan örtmemeli').toBe(true);
    // Ana düğme formun sonundadır. Sona kaydırınca klavyenin üstüne gelir ve dokunulur.
    await cekmece.evaluate((o) => o.scrollTo(0, o.scrollHeight));
    const gonder = cekmece.getByRole('button', { name: 'Kişiyi kaydedin' });
    await expect.poll(() => altKenar(gonder)).toBeLessThanOrEqual(140);
    const vuruyor = await gonder.evaluate((o) => {
      const r = o.getBoundingClientRect();
      const u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!u && (u === o || o.contains(u));
    });
    expect(vuruyor, 'ana düğmeye dokunulabilmeli').toBe(true);
  });
});

test.describe('Sekme ve süzgeç şeritleri, 320 piksel', () => {
  for (const ekran of [
    { yol: '/yonetim/karlilik', rol: 'sahip' },
    { yol: '/yonetim/ortaklar/istoc-cozum-01', rol: 'sahip' },
  ] as const) {
    test(`${ekran.yol}: sekmelerin hepsi görünür, yazı kesilmez`, async ({ page }) => {
      await ac(page, ekran.yol, { rol: ekran.rol, genislik: TELEFON });
      await durul(page);
      const sekmeler = page.locator('main [role=tab]:visible');
      await expect(sekmeler.first()).toBeVisible();
      await sekmeler.first().scrollIntoViewIfNeeded();
      const kesik = await page.evaluate(() => {
        const sonuc: string[] = [];
        for (const sekme of Array.from(document.querySelectorAll('main [role=tab]'))) {
          const kutu = sekme.getBoundingClientRect();
          if (kutu.width === 0) continue;
          const kap = sekme.closest('.ant-tabs-nav-wrap');
          if (!kap) continue;
          const k = kap.getBoundingClientRect();
          if (kutu.left < k.left - 0.5 || kutu.right > k.right + 0.5) {
            sonuc.push((sekme.textContent ?? '').trim());
          }
          const boyut = parseFloat(getComputedStyle(sekme).fontSize);
          if (boyut < 16) sonuc.push(`${(sekme.textContent ?? '').trim()}: ${boyut}px`);
        }
        return sonuc;
      });
      expect(kesik, 'kesilen ya da küçülen sekme olmamalı').toEqual([]);
      // Son sekme tek dokunuşla seçilir.
      await sekmeler.last().click();
      await expect(sekmeler.last()).toHaveAttribute('aria-selected', 'true');
      expect(await yatayTasma(page)).toBeNull();
    });
  }

  test('ay kapanışı: takvim süzgecinin bütün seçenekleri görünür', async ({ page }) => {
    await ac(page, '/yonetim/ay-kapanisi/2026-11', { rol: 'sahip', genislik: TELEFON });
    await durul(page);
    const grup = page.getByRole('radiogroup', { name: /Takvimde gösterilecek olaylar/ });
    await grup.scrollIntoViewIfNeeded();
    const disarida = await grup.evaluate((o) => {
      const sonuc: string[] = [];
      for (const secenek of Array.from(o.querySelectorAll('.ant-segmented-item'))) {
        const k = secenek.getBoundingClientRect();
        if (k.left < -0.5 || k.right > window.innerWidth + 0.5) {
          sonuc.push((secenek.textContent ?? '').trim());
        }
        const etiket = secenek.querySelector('.ant-segmented-item-label');
        if (etiket && parseFloat(getComputedStyle(etiket).fontSize) < 16) sonuc.push('küçük yazı');
      }
      // Kap yatay kaymaz: bütün seçenekler kabın içindedir.
      const kap = o.parentElement;
      if (kap && kap.scrollWidth > kap.clientWidth + 1) sonuc.push('kap yatay kayıyor');
      return sonuc;
    });
    expect(disarida, 'ekranın dışında kalan seçenek olmamalı').toEqual([]);
    expect(await yatayTasma(page)).toBeNull();
  });
});

test.describe('Masaüstü: sıkışık satırdaki bağlantılar', () => {
  for (const ekran of [
    { yol: '/yonetim/ortaklar', rol: 'sahip' },
    { yol: '/musteriler', rol: 'ortak' },
    { yol: '/yonetim/karlilik', rol: 'sahip' },
    { yol: '/yonetim/turler', rol: 'sahip' },
  ] as const) {
    test(`${ekran.yol}: bağlantıların dokunma alanı en az 44 piksel yüksektir`, async ({
      page,
    }) => {
      await ac(page, ekran.yol, { rol: ekran.rol, genislik: MASAUSTU });
      await durul(page);
      /*
       * Dokunma alanı gerçekten ölçülür: iddia edilen alanın üst ve alt kenarına yakın noktalara
       * dokunulunca bağlantı mı gelir? Hesaplanmış `::after` yüksekliği yeterli kanıt değildir:
       * sözde öğeyi başka bir öğe örtebilir ya da bir kap kırpabilir.
       * Sonra komşular denetlenir: büyüyen alan başka bir bağlantının ya da düğmenin tıklamasını çalmaz.
       */
      const sonuc = await page.evaluate(() => {
        const kucuk: string[] = [];
        const calinan: string[] = [];
        let olculen = 0;
        const etkilesimli = Array.from(
          document.querySelectorAll<HTMLElement>('main a[href], main button, main [role="button"]'),
        ).filter((o) => o.getBoundingClientRect().width > 0);
        const adi = (o: Element) => (o.textContent ?? '').trim().slice(0, 30) || o.tagName;
        const sahip = (x: number, y: number) =>
          document.elementFromPoint(x, y)?.closest('a[href], button, [role="button"]') ?? null;
        for (const a of etkilesimli) {
          if (a.tagName !== 'A') continue;
          const ilk = a.getBoundingClientRect();
          if (ilk.height >= 44) continue;
          const ust = a.parentElement;
          const satirIci =
            getComputedStyle(a).display === 'inline' &&
            getComputedStyle(a, '::after').content === 'none' &&
            (ust?.textContent ?? '').trim().length > (a.textContent ?? '').trim().length;
          if (satirIci) continue;
          a.scrollIntoView({ block: 'center' });
          const k = a.getBoundingClientRect();
          olculen += 1;
          const orta = k.top + k.height / 2;
          // 44 piksellik alanın kenarlarının bir piksel içi. Yatayda yazının başı, ortası ve sonu.
          for (const x of [k.left + 2, k.left + k.width / 2, k.right - 2]) {
            for (const y of [orta - 21, orta + 21]) {
              if (sahip(x, y) !== a) {
                kucuk.push(`${adi(a)} @${Math.round(x - k.left)},${Math.round(y - orta)}`);
              }
            }
          }
        }
        // Komşular: her bağlantının ve düğmenin kendi ortasına dokununca kendisi gelir.
        for (const o of etkilesimli.slice(0, 120)) {
          o.scrollIntoView({ block: 'center' });
          const k = o.getBoundingClientRect();
          if (k.height === 0) continue;
          const gelen = sahip(k.left + k.width / 2, k.top + k.height / 2);
          if (gelen && gelen !== o && !o.contains(gelen) && !gelen.contains(o)) {
            calinan.push(`${adi(o)} <- ${adi(gelen)}`);
          }
        }
        window.scrollTo(0, 0);
        return { olculen, kucuk, calinan };
      });
      expect(sonuc.olculen, 'ölçülen sıkışık bağlantı sayısı').toBeGreaterThan(0);
      expect(sonuc.kucuk, 'dokunma alanının kenarında bağlantı gelmeli').toEqual([]);
      expect(sonuc.calinan, 'komşu öğe tıklamasını kaybetmemeli').toEqual([]);
    });
  }
});

test.describe('Dokunmatik ekran: kaba işaretçi', () => {
  // Parmakla kullanılan ekranda dokunma alanı 48 pikseldir. Masaüstü tarayıcı bunu göremez.
  test.use({ hasTouch: true });

  test('seçim listesinin satırları 48 pikseldir ve son seçenek kesilmez', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0002', {
      rol: 'ortak',
      genislik: { width: 320, height: 640 },
    });
    await durul(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    // Neden listesi beş seçeneklidir. Bu yüzden ekrana kaymadan sığar.
    await page.locator('[data-adim="sonuc"]').tap();
    await page.getByRole('button', { name: 'İstemiyor', exact: true }).tap();
    const kutu = page.getByRole('combobox', { name: 'Neden' });
    // Alan yapışkan başlığın altına gelir. Alanın altında beş satırlık yer kalır.
    await kutu.evaluate((oge) => window.scrollBy(0, oge.getBoundingClientRect().top - 120));
    await kutu.tap();
    const liste = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    await expect(liste).toBeVisible();
    await katmanDursun(page);
    await expect
      .poll(() =>
        liste.evaluate((o) => {
          const kap = o.querySelector('[class*="-list-holder"]:not([class*="-inner"])');
          const secenekler = Array.from(o.querySelectorAll<HTMLElement>('.ant-select-item-option'));
          const son = secenekler.at(-1)?.getBoundingClientRect();
          const l = o.getBoundingClientRect();
          return {
            enKisaSatir: Math.min(...secenekler.map((s) => s.offsetHeight)),
            // Seçeneklerin hepsi sığıyorsa liste kendi içinde kaymaz.
            kayiyor: kap ? kap.scrollHeight > kap.clientHeight + 0.5 : null,
            sonSecenekIceride: son ? son.bottom <= l.bottom + 0.5 : null,
            ekranIcinde: l.top >= 0 && l.bottom <= window.innerHeight,
          };
        }),
      )
      .toEqual({ enKisaSatir: 48, kayiyor: false, sonSecenekIceride: true, ekranIcinde: true });
  });

  test('yer darsa liste kayar, satır yine 48 pikseldir ve son görünen satır yarımdır', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: TELEFON });
    // Seçim kutusu ekranın üstündedir. Yerin daralması için ekran kısaltılır.
    await page.setViewportSize({ width: 320, height: 400 });
    // Telefonda seçimler "Listeyi ayarlayın" bölümündedir.
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await durul(page);
    const kutu = page.getByRole('combobox', { name: 'Adayın durumu' });
    await kutu.scrollIntoViewIfNeeded();
    await kutu.tap();
    const liste = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    await expect(liste).toBeVisible();
    await katmanDursun(page);
    const tetik = await kutu.evaluate((o) => {
      const r = (o.closest('.ant-select') ?? o).getBoundingClientRect();
      return { ust: r.top, alt: r.bottom };
    });
    await expect
      .poll(() =>
        liste.evaluate((o, t) => {
          const kap = o.querySelector('[class*="-list-holder"]:not([class*="-inner"])');
          const satir = o.querySelector<HTMLElement>('.ant-select-item-option')?.offsetHeight ?? 0;
          const l = o.getBoundingClientRect();
          return {
            satir,
            yarimSatir: kap ? (kap.clientHeight / satir) % 1 : null,
            ekranIcinde: l.top >= 0 && l.bottom <= window.innerHeight,
            kutuyuOrter: l.top < t.alt - 0.5 && l.bottom > t.ust + 0.5,
          };
        }, tetik),
      )
      .toEqual({ satir: 48, yarimSatir: 0.5, ekranIcinde: true, kutuyuOrter: false });
  });

  test('form çekmecesinde kapatma düğmesi 48 pikseldir ve ana düğme görünür', async ({ page }) => {
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const acan = page.getByRole('button', { name: 'Kişiyi düzenleyin' }).first();
    await acan.scrollIntoViewIfNeeded();
    await acan.tap();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await katmanDursun(page);
    const alan = await vurusAlani(page, '.ant-drawer-open .ant-drawer-close');
    expect(alan.g, 'kapatma düğmesinin dokunma genişliği').toBeGreaterThanOrEqual(48);
    expect(alan.y, 'kapatma düğmesinin dokunma yüksekliği').toBeGreaterThanOrEqual(48);
    const gonder = cekmece.getByRole('button', { name: 'Kişiyi kaydedin' });
    const kutu = await gonder.boundingBox();
    // Düğmelerin görünen boyu kontrol yüksekliğidir (44 piksel). Kaba işaretçide de böyledir.
    expect(kutu?.height ?? 0, 'ana düğmenin yüksekliği').toBeGreaterThanOrEqual(44);
    expect(
      (kutu?.y ?? 999) + (kutu?.height ?? 0),
      'ana düğme kaydırmadan görünür',
    ).toBeLessThanOrEqual(480);
    // Dokunarak kapatılır.
    await page.locator('.ant-drawer-open .ant-drawer-close').tap();
    await expect(cekmece).toBeHidden();
  });
});

test.describe('Seçim listesi açıkken', () => {
  /** Açık listenin kutusu, kayan kabın boyu, satır boyu ve seçim kutusuyla ilişkisi. */
  async function listeyiOlc(page: Page, kutu: Locator) {
    const tetik = await kutu.evaluate((o) => {
      const r = (o.closest('.ant-select') ?? o).getBoundingClientRect();
      return { ust: r.top, alt: r.bottom };
    });
    return page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
      .evaluate((o, t) => {
        const kap = o.querySelector('[class*="-list-holder"]:not([class*="-inner"])');
        const secenekler = Array.from(o.querySelectorAll<HTMLElement>('.ant-select-item-option'));
        const l = o.getBoundingClientRect();
        return {
          secenek: secenekler.length,
          satir: secenekler[0]?.offsetHeight ?? 0,
          kapBoyu: kap?.clientHeight ?? 0,
          icerikBoyu: kap?.scrollHeight ?? 0,
          ekranIcinde: l.top >= 0 && l.bottom <= window.innerHeight,
          kutuyuOrter: l.top < t.alt - 0.5 && l.bottom > t.ust + 0.5,
        };
      }, tetik);
  }

  test('seçenekler süzülünce ve geri gelince liste yeniden ölçülür, tek satıra kilitlenmez', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'sahip', genislik: { width: 320, height: 640 } });
    await durul(page);
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await page.locator('.ant-select-item-option:visible').filter({ hasText: 'Fuar' }).click();
    const temsilci = page.getByRole('combobox', { name: /Satış temsilcisi/ });
    await temsilci.scrollIntoViewIfNeeded();
    await temsilci.click();
    await expect(page.locator('.ant-select-item-option:visible').first()).toBeVisible();
    await katmanDursun(page);
    const tumu = await listeyiOlc(page, temsilci);
    expect(tumu.secenek, 'listede birden çok kişi olmalı').toBeGreaterThan(1);
    expect(tumu.kapBoyu, 'liste birden çok satır gösterir').toBeGreaterThan(tumu.satir * 1.4);
    expect(tumu).toMatchObject({ ekranIcinde: true, kutuyuOrter: false });
    // Kullanıcı yazınca seçenekler süzülür: tek kişi kalır.
    await temsilci.fill('seda ö');
    await expect(page.locator('.ant-select-item-option:visible')).toHaveCount(1);
    await expect
      .poll(async () => (await listeyiOlc(page, temsilci)).kapBoyu)
      .toBeLessThanOrEqual(tumu.satir + 1);
    expect(await listeyiOlc(page, temsilci)).toMatchObject({
      ekranIcinde: true,
      kutuyuOrter: false,
    });
    // Yazı silinince seçenekler geri gelir. Liste tek satırda kalmaz.
    await temsilci.fill('');
    await expect
      .poll(async () => (await listeyiOlc(page, temsilci)).kapBoyu)
      .toBeGreaterThan(tumu.satir * 1.4);
    expect(await listeyiOlc(page, temsilci)).toMatchObject({
      ekranIcinde: true,
      kutuyuOrter: false,
    });
  });

  test('ekranın boyu değişince açık liste yeniden yerleşir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: TELEFON });
    // Telefonda seçimler "Listeyi ayarlayın" bölümündedir.
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await durul(page);
    const kutu = page.getByRole('combobox', { name: 'Adayın durumu' });
    // Kutu ekranın üst yarısına gelir. Ekran kısalınca iki yanında da az yer kalır.
    await kutu.evaluate((o) => window.scrollBy(0, o.getBoundingClientRect().top - 150));
    await kutu.click();
    await expect(
      page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
    ).toBeVisible();
    await katmanDursun(page);
    const once = await listeyiOlc(page, kutu);
    expect(once).toMatchObject({ ekranIcinde: true, kutuyuOrter: false });
    // Telefon döndü ya da klavye açıldı: yükseklik azaldı.
    await page.setViewportSize({ width: 320, height: 300 });
    await expect
      .poll(async () => {
        const o = await listeyiOlc(page, kutu);
        return { ekranIcinde: o.ekranIcinde, kutuyuOrter: o.kutuyuOrter };
      })
      .toEqual({ ekranIcinde: true, kutuyuOrter: false });
    const sonra = await listeyiOlc(page, kutu);
    expect(sonra.kapBoyu, 'liste yeni yere göre kısaldı').toBeLessThan(once.kapBoyu);
  });
});

test.describe('Yazdırma', () => {
  test('telefon kabuğunda yazdırılan sayfanın başlığı vardır', async ({ page }) => {
    await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const baslik = page.locator('h1');
    // Ekranda ad kabuğun üst satırında yazar, sayfa başlığı kırpılıdır.
    const ekranda = await baslik.boundingBox();
    expect(ekranda?.height ?? 0, 'ekranda kırpılı başlık').toBeLessThanOrEqual(1);
    await page.emulateMedia({ media: 'print' });
    // Yazdırırken kabuğun üst satırı basılmaz. Başlık o zaman görünür olmalıdır.
    await expect(page.locator('[data-kabuk-cubugu="ust"]')).toBeHidden();
    const basimda = await baslik.boundingBox();
    expect(basimda?.height ?? 0, 'basılı sayfada başlığın yüksekliği').toBeGreaterThanOrEqual(20);
    expect(basimda?.width ?? 0, 'basılı sayfada başlığın genişliği').toBeGreaterThan(40);
    expect(
      await baslik.evaluate((o) => getComputedStyle(o).clipPath),
      'başlık basılı sayfada kırpılmaz',
    ).toBe('none');
  });
});

test.describe('Yapışık çubuktaki denetim', () => {
  for (const [ad, genislik] of [
    ['telefon', TELEFON],
    ['masaüstü', MASAUSTU],
  ] as const) {
    test(`${ad}: çubuktaki denetim odak alınca sayfa zıplamaz`, async ({ page, browserName }) => {
      /*
       * Klavye kullanıcısı için kök kaydırma payı yazılır. Pay kalıcıyken çubuğun içindeki denetim
       * her odak aldığında sayfa kayıyordu: Chromium 400 pikselden 198 piksele (masaüstünde sıfıra),
       * WebKit 400 pikselden 348 piksele.
       */
      const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
      const geriTab = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
      await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik });
      await durul(page);
      // Klavye modu açılır ve odak sayfanın bir öğesine gelir.
      await page.keyboard.press(tab);
      const ilk = page.locator('main a:visible, main button:visible').first();
      const denetimler = page.locator(
        '[data-kabuk-cubugu="ust"] button:visible, [data-kabuk-cubugu="ust"] input:visible',
      );
      const sayi = await denetimler.count();
      expect(sayi, 'üst çubukta denetim olmalı').toBeGreaterThan(0);
      for (let sira = 0; sira < sayi; sira++) {
        await ilk.focus();
        await page.evaluate(() => window.scrollTo(0, 400));
        await page.waitForTimeout(120);
        await denetimler.nth(sira).focus();
        await page.waitForTimeout(250);
        expect(
          await page.evaluate(() => window.scrollY),
          `denetim ${sira + 1}: sayfanın yeri`,
        ).toBe(400);
      }
      // Klavyeyle geri gelince de zıplamaz: sayfanın ilk öğesinden Shift+Tab çubuğa girer.
      await ilk.focus();
      await page.evaluate(() => window.scrollTo(0, 400));
      await page.waitForTimeout(120);
      const once = await page.evaluate(() => window.scrollY);
      await page.keyboard.press(geriTab);
      await page.waitForTimeout(250);
      const cubukta = await page.evaluate(
        () => document.activeElement?.closest('[data-kabuk-cubugu]') !== null,
      );
      if (cubukta) expect(await page.evaluate(() => window.scrollY)).toBe(once);
      // Pay kalıcı değildir: kökte yazılı kalmaz.
      await expect
        .poll(() => page.evaluate(() => document.documentElement.style.scrollPaddingTop), {
          message: 'kök kaydırma payı',
        })
        .toBe('');
    });
  }

  test('asistan çekmecesi klavyeyle kapanınca sayfa yerinde kalır', async ({
    page,
    browserName,
  }) => {
    await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await page.locator('main a:visible, main button:visible').first().focus();
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(120);
    const giris = page.locator('header [data-yuva="niyet-yuzeyi"]').getByRole('button');
    await giris.focus();
    await page.keyboard.press('Enter');
    const cekmece = page.getByRole('dialog', { name: 'Asistan' });
    await expect(cekmece).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(cekmece).toBeHidden();
    // Odak üst satırdaki düğmeye döner. Sayfa 400 pikselde kalır.
    await expect(giris).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(400);
  });
});

test.describe('Sarılı şerit kararlıdır', () => {
  test('seçim değişince şerit yön değiştirmez ve boyu oynamaz', async ({ page }) => {
    // Görevler sayfasında seçenekler her çizimde yeni dizidir. Şerit her tıklamada yeniden
    // kurulursa sarılı ile sarısız arasında gidip gelir.
    await ac(page, '/crm/gorevler', { rol: 'ortak', genislik: TELEFON });
    await durul(page);
    const grup = page.locator('main .ant-segmented').first();
    await expect(grup).toBeVisible();
    await grup.scrollIntoViewIfNeeded();
    const olc = () =>
      grup.evaluate((o) => ({
        sarili: o.hasAttribute('data-sarili'),
        boy: Math.round(o.getBoundingClientRect().height),
      }));
    const ilk = await olc();
    const secenekler = grup.locator('.ant-segmented-item');
    const sayi = await secenekler.count();
    const izler: unknown[] = [];
    for (const sira of [1, 0, 1, 0, 1]) {
      await secenekler.nth(sira % sayi).click();
      await page.waitForTimeout(250);
      izler.push(await olc());
    }
    expect(izler).toEqual([ilk, ilk, ilk, ilk, ilk]);
  });

  test('sınır genişlikte kap birkaç piksel oynayınca şerit gidip gelmez', async ({ page }) => {
    await ac(page, '/yonetim/ay-kapanisi/2026-11', { rol: 'sahip', genislik: TELEFON });
    await durul(page);
    const grup = page.getByRole('radiogroup', { name: /Takvimde gösterilecek olaylar/ });
    await grup.scrollIntoViewIfNeeded();
    await expect(grup).toHaveAttribute('data-sarili');
    // Şeridin doğal genişliği kaç piksel? Kap tam o genişliğe getirilir ve çevresinde oynatılır.
    const dogal = await grup.evaluate((o) => {
      let toplam = 0;
      for (const e of Array.from(o.querySelectorAll('.ant-segmented-item-label'))) {
        const aralik = document.createRange();
        aralik.selectNodeContents(e);
        const s = getComputedStyle(e);
        toplam +=
          aralik.getBoundingClientRect().width +
          parseFloat(s.paddingLeft) +
          parseFloat(s.paddingRight);
      }
      return Math.ceil(toplam);
    });
    const izler: boolean[] = [];
    for (const fark of [1, 3, -2, 5, 0, 6, 2]) {
      // Kap 32 piksel sayfa kenarı taşır: ekran genişliği = kap + 32.
      await page.setViewportSize({ width: dogal + 32 + fark, height: 480 });
      await page.waitForTimeout(150);
      izler.push(await grup.evaluate((o) => o.hasAttribute('data-sarili')));
    }
    // Sarılı başlayan şerit, kap ancak rahat sığınca açılır. Sınırda hep sarılı kalır.
    expect(izler).toEqual([true, true, true, true, true, true, true]);
    await page.setViewportSize({ width: dogal + 32 + 24, height: 480 });
    await expect(grup).not.toHaveAttribute('data-sarili');
  });
});

test.describe('Çekmecenin eşiği kabuk yerleşimiyle aynıdır', () => {
  test('tarayıcının yazı boyu 20 pikselken masaüstü çekmecesi masaüstü düzenindedir', async ({
    browserName,
    baseURL,
  }) => {
    /*
     * Eşik "64em" yazılırsa tarayıcının varsayılan yazı boyu 20 pikselken 1280 piksel olur.
     * Kabuk ise 1024 pikselde masaüstüne geçer. 1100 piksel genişlikte çekmece o zaman telefon
     * düzeninde kalır: kapatma düğmesi sağda ve iç kenar sayfa kenarı kadardır.
     * Varsayılan yazı boyu yalnız Chromium'da başlatma seçeneğiyle değişir.
     */
    test.skip(
      browserName !== 'chromium',
      'Varsayılan yazı boyu yalnız Chromium ile değiştirilebilir.',
    );
    const tarayici = await chromium.launch({ args: ['--blink-settings=defaultFontSize=20'] });
    try {
      const baglam = await tarayici.newContext({
        viewport: { width: 1100, height: 800 },
        baseURL,
      });
      const sayfa = await baglam.newPage();
      await rolSec(sayfa, 'ortak');
      await sayfa.goto('/hakedis/2026-11');
      await expect(sayfa.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
      await durul(sayfa);
      // Varsayılan yazı boyu gerçekten 20 piksel mi? 64em o zaman 1280 pikseldir.
      expect(await sayfa.evaluate(() => matchMedia('(min-width: 64em)').matches)).toBe(false);
      expect(await sayfa.evaluate(() => matchMedia('(min-width: 1024px)').matches)).toBe(true);
      // Kabuk masaüstü düzenindedir: asistan çekmecesi yan paneldir.
      await sayfa.locator('[data-yuva="niyet-yuzeyi"]').getByRole('button').first().click();
      const cekmece = sayfa.getByRole('dialog', { name: 'Asistan' });
      await expect(cekmece).toBeVisible();
      const duzen = await sayfa.evaluate(() => {
        const kok = document.querySelector('.ant-drawer-open');
        const baslik = kok?.querySelector('.ant-drawer-header-title');
        const govde = kok?.querySelector('.ant-drawer-body');
        return {
          yon: baslik ? getComputedStyle(baslik).flexDirection : null,
          kenar: govde ? getComputedStyle(govde).paddingLeft : null,
        };
      });
      expect(duzen).toEqual({ yon: 'row', kenar: '24px' });
    } finally {
      await tarayici.close();
    }
  });
});
