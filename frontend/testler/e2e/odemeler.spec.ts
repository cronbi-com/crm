import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Ortak hangi ödemenin yapıldığını, hangisinin beklediğini bir bakışta görür.
 * Ekran tek sütundur. Bekleyen ve yapılan ödemeler ayrı listelerdir ve aynı kolaylıkla taranır.
 * Her listenin yalnız ilk sayfası görünür. Satırlar ödeme gününün altında durur.
 * KDV ve stopaj dökümü yalnız istenen satırda açılır. Durum etiketi her satırda vardır.
 */
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/** Ortak geliştirme sunucusu yükteyken ilk açılış yavaş olabilir. */
test.describe.configure({ timeout: 90_000 });

async function rolleAc(page: Page, rol: string): Promise<void> {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.goto('/odemeler');
  await expect(page.locator('h1')).toHaveText('Ödemelerim', { timeout: 30_000 });
}

async function agirIhlaller(page: Page) {
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  return sonuc.violations
    .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
    .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
}

const UC_GENISLIK = GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu');

/** Seçim grubunun kayan dolgusu durana kadar bekler. Böylece ölçüm hareketin ortasına gelmez. */
async function listeSec(page: Page, etiket: string, baslik: string): Promise<void> {
  await page.getByText(etiket, { exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: baslik })).toBeVisible();
  await expect(page.locator('.ant-segmented-thumb')).toHaveCount(0);
}

async function olcuDenetle(page: Page): Promise<void> {
  expect(await yatayTasma(page), 'yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
}

for (const genislik of GENISLIKLER) {
  test.describe(`ödemeler ortak ${genislik.ad}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
    });

    test('sıradaki ödeme, bekleyen satır ve istenen döküm görünür', async ({ page }) => {
      await rolleAc(page, 'ortak');

      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap).toContainText(
        'Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.',
      );
      await expect(cevap).toContainText('Hesabınıza 87.392,04 ₺ yatacak.');

      await expect(page.getByRole('radio', { name: 'Bekleyen (1)' })).toBeChecked();
      await expect(
        page.getByRole('heading', { level: 2, name: 'Bekleyen ödemeler' }),
      ).toBeVisible();
      const gun = page.getByRole('region', { name: '30 Kasım 2026 Pazartesi günü' });
      const satir = gun.locator('[data-odeme]');
      await expect(satir).toHaveCount(1);
      await expect(satir).toContainText('Ekim 2026 hakedişi');
      await expect(satir).toContainText('Hesabınıza 87.392,04 ₺ yatacak.');
      await expect(satir.locator('[data-katalog="durum-etiketi"]')).toHaveText('Bekliyor');

      // Döküm kapalı başlar. Yalnız istenince açılır.
      await expect(page.locator('[data-bolum="dokum"]')).toHaveCount(0);
      await olcuDenetle(page);
      await satir.getByRole('button', { name: 'Dökümü görün' }).click();
      const dokum = satir.locator('[data-bolum="dokum"]');
      await expect(dokum.getByText('KDV hariç hakedişiniz 72.826,70 ₺.')).toBeVisible();
      await expect(dokum.getByText('%20 KDV olarak 14.565,34 ₺ eklenir.')).toBeVisible();
      await expect(dokum.getByText('Bu ödemeden stopaj kesilmez.')).toBeVisible();
      await expect(dokum.getByText('Hesabınıza 87.392,04 ₺ yatacak.')).toBeVisible();
      await expect(dokum.getByRole('link', { name: 'Belgenizi yükleyin' })).toBeVisible();

      await olcuDenetle(page);
      if (genislik.ad === '320' || genislik.ad === 'masaustu') {
        expect(await agirIhlaller(page), 'ciddi axe ihlali olmamalı').toEqual([]);
      }
    });

    test('yapılan liste ilk sayfayı ödeme gününün altında gösterir', async ({ page }) => {
      await rolleAc(page, 'ortak');
      await listeSec(page, 'Yapılan (19)', 'Yapılan ödemeler');
      await expect(page).toHaveURL(/\/odemeler\?liste=yapilan$/);

      await expect(page.locator('[data-odeme]')).toHaveCount(12);
      const gun = page.getByRole('region', { name: '31 Ekim 2026 Cumartesi günü' });
      const satir = gun.locator('[data-odeme]');
      await expect(satir).toContainText('Eylül 2026 hakedişi');
      await expect(satir).toContainText('Hesabınıza 87.392,04 ₺ yattı.');
      await expect(satir.locator('[data-katalog="durum-etiketi"]')).toHaveText('Ödendi');
      await expect(page.locator('[data-bolum="sayac"]')).toHaveText(
        '19 ödemenin 12 tanesi görünüyor.',
      );
      await expect(page.locator('[data-bolum="yil-ozeti"]')).toBeVisible();

      await olcuDenetle(page);
      if (genislik.ad === '320' || genislik.ad === 'masaustu') {
        await expect(async () => {
          expect(await agirIhlaller(page), 'ciddi axe ihlali olmamalı').toEqual([]);
        }).toPass({ timeout: 10_000 });
      }
    });
  });
}

test.describe('ödemeler davranış', () => {
  test('"Daha fazla gösterin" sonraki sayfayı ekler', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await rolleAc(page, 'ortak');
    await listeSec(page, 'Yapılan (19)', 'Yapılan ödemeler');
    const satirlar = page.locator('[data-odeme]');
    await expect(satirlar).toHaveCount(12);
    await page.getByRole('button', { name: 'Daha fazla gösterin' }).click();
    await expect(satirlar).toHaveCount(19);
    await expect(page.locator('[data-bolum="sayac"]')).toHaveText('19 ödemenin hepsi görünüyor.');
    await expect(page.getByRole('button', { name: 'Daha fazla gösterin' })).toHaveCount(0);
  });

  test('adresteki seçim sayfa yenilenince aynı listeyi açar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), 'ortak');
    await page.goto('/odemeler?liste=yapilan');
    await expect(page.getByRole('heading', { level: 2, name: 'Yapılan ödemeler' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('radio', { name: 'Yapılan (19)' })).toBeChecked();
    await expect(page.locator('[data-odeme]')).toHaveCount(12);

    await listeSec(page, 'Bekleyen (1)', 'Bekleyen ödemeler');
    await expect(page).toHaveURL(/\/odemeler$/);
    await expect(page.locator('[data-odeme]')).toHaveCount(1);
  });

  test('belge bağlantısı belgeler sayfasını açar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await rolleAc(page, 'ortak');
    await expect(page.locator('[data-katalog="uyari-kutusu"]')).toContainText('fatura');
    await page.getByRole('link', { name: 'Belgelerime gidin' }).click();
    await expect(page).toHaveURL(/\/belgeler$/);
  });

  test('aynı anda yalnız bir satırın dökümü açıktır', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await rolleAc(page, 'muhasebe');
    const satirlar = page.locator('[data-odeme]');
    await expect(satirlar).toHaveCount(12);
    await satirlar.nth(0).getByRole('button', { name: 'Dökümü görün' }).click();
    await expect(satirlar.nth(0).locator('[data-bolum="dokum"]')).toBeVisible();
    await satirlar.nth(1).getByRole('button', { name: 'Dökümü görün' }).click();
    await expect(page.locator('[data-bolum="dokum"]')).toHaveCount(1);
    await expect(satirlar.nth(1).locator('[data-bolum="dokum"]')).toBeVisible();
    await satirlar.nth(1).getByRole('button', { name: 'Dökümü kapatın' }).click();
    await expect(page.locator('[data-bolum="dokum"]')).toHaveCount(0);
  });

  test('klavyeyle liste seçilir ve döküm açılır', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await rolleAc(page, 'ortak');
    await page.getByRole('radio', { name: 'Bekleyen (1)' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('heading', { level: 2, name: 'Yapılan ödemeler' })).toBeVisible();
    await expect(page).toHaveURL(/liste=yapilan$/);

    const dugme = page.getByRole('button', { name: 'Dökümü görün' }).first();
    await dugme.focus();
    await page.keyboard.press('Enter');
    const acik = page.getByRole('button', { name: 'Dökümü kapatın' });
    await expect(acik).toHaveAttribute('aria-expanded', 'true');
    await expect(acik).toBeFocused();
    await expect(page.locator('[data-bolum="dokum"]')).toContainText(
      'Hesabınıza 87.392,04 ₺ yattı.',
    );
    await page.keyboard.press('Space');
    await expect(page.locator('[data-bolum="dokum"]')).toHaveCount(0);
  });
});

for (const rol of ['sahip', 'muhasebe', 'operasyon', 'ag-lideri']) {
  for (const genislik of UC_GENISLIK) {
    test(`ödemeler ${rol} ${genislik.ad} açılır`, async ({ page }) => {
      const hatalar: string[] = [];
      page.on('pageerror', (h) => hatalar.push(h.message));
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await rolleAc(page, rol);
      const cevap = page.locator('[data-katalog="cevap-bolumu"]');
      await expect(cevap).toBeVisible();
      // Yan sütun yoktur. Ekran tek sütundur.
      await expect(page.locator('main aside')).toHaveCount(0);
      if (rol === 'ag-lideri') {
        await expect(cevap).not.toContainText('Projede');
        await expect(page.locator('[data-odeme]')).toHaveCount(1);
      } else {
        await expect(cevap).toContainText('Projede 28 ödeme bekliyor.');
        await expect(cevap).toContainText('Bekleyen hakedişlerin KDV hariç toplamı 862.976,37 ₺.');
        await expect(cevap).toContainText('Sıradaki ödeme 30 Kasım 2026 Pazartesi günü yapılacak.');
        await expect(page.getByRole('link', { name: 'Ödeme yönetimine gidin' })).toBeVisible();
        // 28 bekleyen ödemenin yalnız ilk sayfası çizilir. Döküm kapalıdır.
        await expect(page.locator('[data-odeme]')).toHaveCount(12);
        await expect(page.locator('[data-bolum="dokum"]')).toHaveCount(0);
        await expect(page.locator('[data-bolum="sayac"]')).toHaveText(
          '28 ödemenin 12 tanesi görünüyor.',
        );
        const gun = page.getByRole('region', { name: '30 Kasım 2026 Pazartesi günü' });
        await expect(gun).toContainText('Bu gün 28 ödeme yapılacak.');
        await expect(gun).toContainText('KDV hariç hakediş toplamı 862.976,37 ₺.');

        await listeSec(page, 'Yapılan (305)', 'Yapılan ödemeler');
        await expect(page.locator('[data-odeme]')).toHaveCount(12);
        await expect(page.locator('[data-bolum="sayac"]')).toHaveText(
          '305 ödemenin 12 tanesi görünüyor.',
        );
      }
      await olcuDenetle(page);
      await expect(async () => {
        expect(await agirIhlaller(page), 'ciddi axe ihlali olmamalı').toEqual([]);
      }).toPass({ timeout: 10_000 });
      expect(hatalar).toEqual([]);
    });
  }
}

/**
 * İlk kabul ekranı 320 x 480 pikseldir. Sabit çubuklar bu alanın bir kısmını kaplar.
 * Kalan alanda kullanıcı nerede olduğunu ve cevabın başını kaydırmadan görür.
 * Klavye odağı sabit çubukların altında kalmaz.
 */
test.describe('ödemeler 320 x 480 ilk ekran', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 480 });
  });

  /** Üstte yapışan çubuğun altı ve altta sabit sekmelerin üstü. Görünür alan bu ikisinin arasıdır. */
  async function gorunurAlan(page: Page): Promise<{ ust: number; alt: number }> {
    return page.evaluate(() => {
      const ustCubuk = document.querySelector('header');
      const altSekme = document.querySelector('nav[aria-label="Ana sekmeler"]');
      return {
        ust:
          ustCubuk && getComputedStyle(ustCubuk).position === 'sticky'
            ? Math.max(0, ustCubuk.getBoundingClientRect().bottom)
            : 0,
        alt: altSekme ? altSekme.getBoundingClientRect().top : window.innerHeight,
      };
    });
  }

  /** Ekranın adını, soruyu ve cevabın ilk satırını ölçer. */
  async function ilkEkraniOlc(page: Page) {
    return page.evaluate(() => {
      const kutu = (secici: string) => {
        const r = document.querySelector(secici)?.getBoundingClientRect();
        return r ? { ust: r.top, alt: r.bottom } : null;
      };
      const ilkCumle = document.querySelector('[data-katalog="cevap-bolumu"] p');
      const satir = ilkCumle ? parseFloat(getComputedStyle(ilkCumle).lineHeight) : 0;
      const ilk = ilkCumle?.getBoundingClientRect();
      return {
        baslik: kutu('main h1'),
        soru: kutu('[data-katalog="cevap-bolumu"] h2'),
        ilkSatirUstu: ilk ? ilk.top : null,
        ilkSatirAlti: ilk ? ilk.top + satir : null,
        kaydirma: window.scrollY,
      };
    });
  }

  for (const rol of ['ortak', 'sahip']) {
    /**
     * Örnek veri şeridi yalnız örnek veride vardır ve 110 piksel yer tutar.
     * Şerit varken ekranın adı ve soru tam görünür. Cevabın ilk satırı alt sekmelerin üstünde başlar.
     */
    test(`${rol}: örnek veri şeridi varken ekranın adı ve soru kaydırmadan görünür`, async ({
      page,
    }) => {
      await rolleAc(page, rol);
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible();
      const alan = await gorunurAlan(page);
      const olcu = await ilkEkraniOlc(page);
      expect(olcu.kaydirma).toBe(0);
      expect(olcu.baslik?.ust ?? -1).toBeGreaterThanOrEqual(alan.ust);
      expect(olcu.soru?.alt ?? Infinity, 'soru alt sekmelerin üstünde').toBeLessThanOrEqual(
        alan.alt,
      );
      expect(
        olcu.ilkSatirUstu ?? Infinity,
        'cevabın ilk satırı alt sekmelerin üstünde başlar',
      ).toBeLessThan(alan.alt);
      await olcuDenetle(page);
    });

    /**
     * Gerçek veride örnek veri şeridi yoktur. Test şeridi gizler ve aynı ekranı ölçer.
     * O zaman cevabın ilk satırı da tam görünür.
     */
    test(`${rol}: örnek veri şeridi yokken cevabın ilk satırı da kaydırmadan görünür`, async ({
      page,
    }) => {
      await rolleAc(page, rol);
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toBeVisible();
      await page
        .locator('aside')
        .filter({ has: page.locator('[data-yuva="ornek-veri-seridi"]') })
        .evaluate((serit) => {
          (serit as HTMLElement).style.display = 'none';
        });
      const alan = await gorunurAlan(page);
      const olcu = await ilkEkraniOlc(page);
      expect(olcu.kaydirma).toBe(0);
      expect(olcu.baslik?.ust ?? -1).toBeGreaterThanOrEqual(alan.ust);
      expect(olcu.soru?.alt ?? Infinity).toBeLessThanOrEqual(alan.alt);
      expect(
        olcu.ilkSatirAlti ?? Infinity,
        'cevabın ilk satırı alt sekmelerin üstünde',
      ).toBeLessThanOrEqual(alan.alt);
      await olcuDenetle(page);
    });
  }

  /**
   * Bir kez Tab'a basar ve odaktaki öğeyi ölçer.
   * Tarayıcı odağı kendi kaydırmasıyla görünür yapar. Test bu kaydırmanın sonucuna bakar.
   */
  async function adimAt(
    page: Page,
    tus: string,
  ): Promise<{ ad: string; listede: boolean; ust: number; alt: number }> {
    await page.keyboard.press(tus);
    return page.evaluate(() => {
      const o = document.activeElement;
      const r = o?.getBoundingClientRect();
      return {
        ad: (o?.textContent?.trim() || o?.getAttribute('aria-label') || '').slice(0, 60),
        listede: Boolean(o?.closest('[data-bolum="bekleyen"], [data-bolum="yapilan"]')),
        ust: r?.top ?? -1,
        alt: r?.bottom ?? -1,
      };
    });
  }

  test('klavye odağı listedeki hiçbir denetimde sabit çubukların altında kalmaz', async ({
    page,
    browserName,
  }) => {
    // WebKit bağlantı ve düğmelere Option + Tab ile gider.
    const ileri = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const geri = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
    await rolleAc(page, 'sahip');
    await expect(page.locator('[data-odeme]')).toHaveCount(12);

    // İleri yürüyüş: odak ekranın altından gelir. Alt sekmelerin altında kalmamalı.
    const gorulen: string[] = [];
    const gizlenen: string[] = [];
    for (let i = 0; i < 90; i += 1) {
      const o = await adimAt(page, ileri);
      if (!o.listede) {
        if (gorulen.length > 0) break;
        continue;
      }
      gorulen.push(o.ad);
      const alan = await gorunurAlan(page);
      if (o.ust < alan.ust || o.alt > alan.alt) {
        gizlenen.push(`ileri ${o.ad} ${Math.round(o.ust)}-${Math.round(o.alt)}`);
      }
    }
    // 12 satırda döküm düğmesi ve AI düğmesi, sonda "Daha fazla gösterin" vardır.
    expect(gorulen.filter((ad) => ad === 'Dökümü görün')).toHaveLength(12);
    expect(gorulen).toContain('Daha fazla gösterin');
    expect(gorulen.length).toBeGreaterThanOrEqual(25);

    // Geri yürüyüş: odak ekranın üstünden gelir. Yapışan üst çubuğun altında kalmamalı.
    let geriAdim = 0;
    for (let i = 0; i < 90; i += 1) {
      const o = await adimAt(page, geri);
      if (!o.listede) {
        if (geriAdim > 0) break;
        continue;
      }
      geriAdim += 1;
      const alan = await gorunurAlan(page);
      if (o.ust < alan.ust || o.alt > alan.alt) {
        gizlenen.push(`geri ${o.ad} ${Math.round(o.ust)}-${Math.round(o.alt)}`);
      }
    }
    expect(geriAdim).toBeGreaterThanOrEqual(25);
    expect(gizlenen, 'sabit çubukların altında kalan odak olmamalı').toEqual([]);
  });
});

/**
 * AI yüzeyi: her kaydın AI düğmesi üçlü çubuğu açar.
 * Sunucuda karşılığı olan eylem açıktır. Karşılığı olmayan eylem kapalıdır ve nedeni yazar.
 * Kaynak etiketi dürüsttür: örnek veri "Örnek veri" diye yazar. Hiçbir sayı yapay zekâya mal edilmez.
 */
test.describe('ödemeler AI yüzeyi 320 x 480', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 480 });
  });

  const cubuk = (page: Page) => page.locator('[data-katalog="ai-eylem-cubugu"]').first();

  test('ödeme satırının AI düğmesi üç eylemi açar ve rapor kaynağını söyler', async ({ page }) => {
    await rolleAc(page, 'sahip');
    const satir = page.locator('[data-odeme]').first();
    await expect(satir.locator('[data-katalog="ai-dugmesi"]')).toHaveCount(1);
    await satir.locator('[data-katalog="ai-dugmesi"]').click();
    for (const ad of [/^Açıklayın/, /^Asistana sorun/, /^Rapor oluşturun/]) {
      const dugme = cubuk(page).getByRole('button', { name: ad });
      await expect(dugme).toBeVisible();
      await expect(dugme).not.toHaveAttribute('aria-disabled', 'true');
    }
    await cubuk(page)
      .getByRole('button', { name: /^Rapor oluşturun/ })
      .click();
    const rapor = page.locator('[data-katalog="rapor-paneli"]');
    await expect(rapor).toBeVisible();
    await expect(rapor).toContainText('Ekim 2026 ödemesi');
    await expect(rapor).toContainText('Kurallar hesapladı');
    await expect(rapor).toContainText('Örnek veri');
    await expect(rapor).not.toContainText('Yapay zekâ yazdı');
  });

  test('ortağın özetinde açıklama sıradaki ödemenin hesap adımlarını açar', async ({ page }) => {
    await rolleAc(page, 'ortak');
    const ozet = page.locator('[data-katalog="cevap-bolumu"]');
    await expect(
      ozet.getByRole('heading', { level: 2, name: 'Hangi ödeme yapıldı? Hangisi bekliyor?' }),
    ).toBeVisible();
    await expect(ozet.locator('[data-katalog="ai-dugmesi"]')).toHaveCount(1);
    await ozet.locator('[data-katalog="ai-dugmesi"]').click();
    await cubuk(page)
      .getByRole('button', { name: /^Açıklayın/ })
      .click();
    const aciklama = page.locator('[data-katalog="aciklama-paneli"]');
    await expect(aciklama).toBeVisible();
    await expect(aciklama).toContainText('Ekim 2026 ödemesi');
    await expect(aciklama).toContainText('Hesabın adımları');
    await expect(aciklama).not.toContainText('Yapay zekâ yazdı');
  });

  test('yönetim ekibinin özetinde açıklama nedeniyle kapalıdır, rapor ayın taleplerini açar', async ({
    page,
  }) => {
    await rolleAc(page, 'sahip');
    await page.locator('[data-katalog="cevap-bolumu"] [data-katalog="ai-dugmesi"]').click();
    const kapali = cubuk(page).getByRole('button', { name: /^Açıklayın/ });
    await expect(kapali).toHaveAttribute('aria-disabled', 'true');
    await expect(cubuk(page)).toContainText(
      'Bu özetin adım adım açıklaması yok. Raporu açabilirsiniz.',
    );
    // Kapalı düğme odak alır ama bir şey yapmaz.
    await kapali.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-katalog="aciklama-paneli"]')).toHaveCount(0);
    await cubuk(page)
      .getByRole('button', { name: /^Rapor oluşturun/ })
      .click();
    const rapor = page.locator('[data-katalog="rapor-paneli"]');
    await expect(rapor).toContainText('Ekim 2026 ödeme talepleri');
    // Raporun toplamı ekrandaki özetle aynıdır. İkisini de sunucu hesaplar.
    await expect(rapor).toContainText('28 ödeme talebinin toplamı 862.976,37 ₺');
  });

  test('yıl özetinde açıklama nedeniyle kapalıdır, rapor açılır', async ({ page }) => {
    await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), 'ortak');
    await page.goto('/odemeler?liste=yapilan');
    const ozet = page.locator('[data-bolum="yil-ozeti"]');
    await expect(ozet).toBeVisible({ timeout: 30_000 });
    await ozet.locator('[data-katalog="ai-dugmesi"]').click();
    await expect(cubuk(page).getByRole('button', { name: /^Açıklayın/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(cubuk(page)).toContainText(
      'Bu özetin adım adım açıklaması yok. Raporu açabilirsiniz.',
    );
    await cubuk(page)
      .getByRole('button', { name: /^Rapor oluşturun/ })
      .click();
    await expect(page.locator('[data-katalog="rapor-paneli"]')).toContainText(
      '2026 yılında size toplam 861.782,69 ₺ ödendi.',
    );
  });

  test('listenin altındaki kaynak etiketi örnek veriyi örnek diye yazar', async ({ page }) => {
    await rolleAc(page, 'ortak');
    const etiket = page.locator('main [data-katalog="uretim-etiketi"]');
    await expect(etiket).toHaveCount(1);
    await expect(etiket).toContainText('Örnek veri');
    await expect(etiket).toContainText(/Veri zamanı: \d{1,2} \S+ \d{4} \S+ \d{2}\.\d{2}/);
    await expect(page.locator('main')).not.toContainText('Yapay zekâ yazdı');
    // Asistanın kapsam çubuğu listeden sonra gelir.
    await expect(page.locator('main [data-katalog="kapsam-cubugu"]')).toContainText('Ödemelerim');
  });
});
