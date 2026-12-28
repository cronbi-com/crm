/**
 * Kabul cümlesi: Kullanıcı "Bugün" sayfasında o gün ne yapacağını, Dashboard sayfasında işin nasıl
 * gittiğini görür. Menüde ilk öğe "Genel özet", ikinci öğe "Bugün" olur.
 *
 * Sınananlar:
 * - 320 pikselde ve masaüstünde sahip, muhasebe ve ortak kendi içeriğini görür.
 * - Taşma, 14 pikselden küçük metin ve küçük dokunma hedefi yoktur. axe ciddi ihlal bulmaz.
 * - Bir bölüm hata verirse öteki bölümler çalışır. Hata veren bölüm yeniden denenir.
 * - Bağlantılar süzülmüş listeye ve doğru kayda gider.
 * - Dönem adrese yazılır. Geri düğmesi önceki dönemi getirir.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  yenidenCizilmeyiBekle,
  yerlesimiDenetle,
  type Genislik,
  type OrnekRol,
} from './yonetimYardimci';

/** Ortak geliştirme sunucusu ilk derlemede yavaş açılabilir. Bu yüzden süre geniş tutulur. */
test.describe.configure({ timeout: 120_000 });

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;
const BEKLEME = { timeout: 30_000 };

type BolumAdi =
  'Önce bunlar' | 'Bugünün işleri' | 'Yanıt bekleyenler' | 'Yeni gelenler' | 'Bugün para';

interface RolBeklentisi {
  rol: OrnekRol;
  ozet: string;
  bolumler: BolumAdi[];
  /** "Bugün" sayfasında görünmesi gereken bir satır başlığı. */
  satir: string;
  /** Rolün görmemesi gereken metin. */
  yasak: string;
  /** Dashboard sayfasındaki ana rakam sayısı. */
  gosterge: number;
  /** Dashboard sayfasındaki grafik sayısı. */
  grafik: number;
  /** Dashboard özet cümlesi. */
  dashboardOzeti: string;
}

const ROLLER: RolBeklentisi[] = [
  {
    rol: 'sahip',
    ozet: 'Bugün 1 görüşmeniz ve ekibinizin 7 işi var. Geciken 5 iş ve sizi bekleyen 6 iş var.',
    bolumler: ['Önce bunlar', 'Bugünün işleri', 'Yanıt bekleyenler', 'Yeni gelenler', 'Bugün para'],
    satir: 'Ekim 2026 ayını kapatın.',
    yasak: 'Bu ay 55.171,75 ₺ kazandınız.',
    gosterge: 9,
    grafik: 5,
    dashboardOzeti: 'Bu ay 9 yeni aday geldi ve 2 fırsat kazanıldı.',
  },
  {
    rol: 'muhasebe',
    ozet: 'Geciken 1 iş var.',
    bolumler: ['Önce bunlar', 'Yanıt bekleyenler', 'Bugün para'],
    satir: 'Ekim 2026 ayını kapatın.',
    yasak: 'Fiyat listesini gönderin.',
    gosterge: 3,
    grafik: 0,
    dashboardOzeti: 'Bu ay müşterilerden 3.795.814,68 ₺ tahsil edildi.',
  },
  {
    rol: 'ortak',
    ozet: 'Bugün 2 görüşmeniz ve 5 işiniz var. Geciken 3 iş ve sizi bekleyen 2 iş var.',
    bolumler: ['Önce bunlar', 'Bugünün işleri', 'Yanıt bekleyenler', 'Yeni gelenler', 'Bugün para'],
    satir: 'Fiyat listesini gönderin.',
    yasak: 'Ekim 2026 ayını kapatın.',
    gosterge: 8,
    grafik: 4,
    dashboardOzeti: 'Bu ay 5 yeni aday geldi ve 1 fırsat kazanıldı.',
  },
];

const bolum = (page: Page, ad: string | RegExp) =>
  page.getByRole('region', { name: ad, exact: true });

/** "Bugün" sayfasını açar ve bölümlerin yüklenmesini bekler. */
async function bugunuAc(page: Page, rol: OrnekRol, genislik: Genislik = ILK_GENISLIK) {
  await ac(page, '/', { rol, genislik });
  await expect(page.locator('h1')).toHaveText('Bugün');
  await expect(page.locator('main [data-durum="yukleniyor"]')).toHaveCount(0, BEKLEME);
}

/** Dashboard sayfasını açar ve bütün parçaların yüklenmesini bekler. */
async function dashboardAc(
  page: Page,
  rol: OrnekRol,
  genislik: Genislik = ILK_GENISLIK,
  arama = '',
) {
  await ac(page, `/dashboard${arama}`, { rol, genislik });
  await expect(page.locator('h1')).toHaveText('Genel özet');
  await expect(bolum(page, 'Ana rakamlar').getByRole('listitem').first()).toBeVisible(BEKLEME);
  await expect(page.locator('main [data-durum="yukleniyor"]')).toHaveCount(0, BEKLEME);
  // Grafik motoru sonradan iner. Çizim bitince tuval hazır olur.
  await expect(page.locator('main [data-hazir="hayir"]')).toHaveCount(0, BEKLEME);
}

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test.describe(`Bugün, ${genislik.ad} piksel`, () => {
    for (const beklenti of ROLLER) {
      test(`${beklenti.rol} gününü görür`, async ({ page }) => {
        await bugunuAc(page, beklenti.rol, genislik);
        await expect(page.locator('main [data-alan="tarih"]')).toHaveText('18 Kasım 2026 Çarşamba');
        await expect(page.getByText('Bugün ne yapmalıyım?')).toBeVisible();
        await expect(page.locator('main [data-alan="ozet"] p')).toHaveText(beklenti.ozet);
        // Bölümler sunucunun sırasıyla durur. Sıra telefonda da aynıdır.
        await expect(page.locator('main [data-bolum] h2')).toHaveText(beklenti.bolumler);
        await expect(page.locator('main').getByText(beklenti.satir).first()).toBeVisible();
        await expect(page.locator('main').getByText(beklenti.yasak)).toHaveCount(0);
        expect(await anaDugmeSayisi(page), 'sayfada tek ana düğme olur').toBe(1);
        await yerlesimiDenetle(page);
        await axeDenetle(page);
      });
    }
  });

  test.describe(`Dashboard, ${genislik.ad} piksel`, () => {
    for (const beklenti of ROLLER) {
      test(`${beklenti.rol} dönemin rakamlarını görür`, async ({ page }) => {
        await dashboardAc(page, beklenti.rol, genislik);
        await expect(page.getByText('İş nasıl gidiyor?')).toBeVisible();
        await expect(page.locator('main [data-alan="donem"]')).toContainText(
          beklenti.dashboardOzeti,
        );
        await expect(page.locator('main [data-alan="donem"]')).toContainText(
          '1 Kasım 2026 Pazar ile 18 Kasım 2026 Çarşamba arası.',
        );
        await expect(bolum(page, 'Ana rakamlar').locator('[data-gosterge]')).toHaveCount(
          beklenti.gosterge,
        );
        await expect(page.locator('main [data-bolum="grafikler"] [data-grafik]')).toHaveCount(
          beklenti.grafik,
        );
        await expect(bolum(page, /^Hakediş/)).toBeVisible();
        expect(await anaDugmeSayisi(page), 'sayfada en çok bir ana düğme olur').toBeLessThanOrEqual(
          1,
        );
        await yerlesimiDenetle(page);
        await axeDenetle(page);
      });
    }
  });
}

test.describe('Bugün: içerik', () => {
  test('ortak geciken işini, saatli işini ve parasını satır satır görür', async ({ page }) => {
    await bugunuAc(page, 'ortak');
    const once = bolum(page, 'Önce bunlar');
    await expect(once.getByText('Geciken 3 iş var.')).toBeVisible();
    const ilk = once.getByRole('listitem').first();
    await expect(ilk).toContainText('Fiyat listesini gönderin.');
    await expect(ilk).toContainText('Mehmet Öztürk');
    await expect(ilk).toContainText('2 gün gecikti.');
    const isler = bolum(page, 'Bugünün işleri').getByRole('listitem');
    await expect(isler).toHaveCount(7);
    await expect(isler.first()).toContainText('10:30');
    await expect(isler.first()).toContainText('Teklifi müşteriyle görüşün.');
    await expect(isler.last()).toContainText('Gün içinde');
    await expect(bolum(page, 'Bugün para')).toContainText('Bu ay 55.171,75 ₺ kazandınız.');
    // Ortak başka ortağın işini görmez.
    await expect(page.locator('main').getByText('Ozan Tekin')).toHaveCount(0);
  });

  test('sahip projenin işini sorumlusuyla görür, fazla işi cümleyle öğrenir', async ({ page }) => {
    await bugunuAc(page, 'sahip', MASAUSTU);
    const once = bolum(page, 'Önce bunlar');
    await expect(once.getByRole('listitem').nth(1)).toContainText('Sorumlusu Seda Özdemir.');
    const isler = bolum(page, 'Bugünün işleri');
    await expect(isler.getByText('8 işin ilk 7 tanesi görünüyor.')).toBeVisible();
    await expect(bolum(page, 'Yanıt bekleyenler')).toContainText(
      '6 iş yanıtınızı ya da onayınızı bekliyor.',
    );
  });

  test('masaüstünde işler solda, gelenler sağda durur; telefonda tek sütundur', async ({
    page,
  }) => {
    await bugunuAc(page, 'sahip', MASAUSTU);
    const sol = await bolum(page, 'Önce bunlar').boundingBox();
    const sag = await bolum(page, 'Yanıt bekleyenler').boundingBox();
    expect(sag?.x ?? 0, 'gelenler sağ sütundadır').toBeGreaterThan(
      (sol?.x ?? 0) + (sol?.width ?? 0),
    );
    expect(Math.abs((sag?.y ?? 0) - (sol?.y ?? 0)), 'iki sütun aynı hizada başlar').toBeLessThan(2);
    await page.setViewportSize({ width: ILK_GENISLIK.width, height: ILK_GENISLIK.height });
    // Kabuk telefon kabuğuna geçer ve sayfa yeniden çizilir. Ölçüm çizim bitince yapılır.
    await expect(async () => {
      const ust = await bolum(page, 'Önce bunlar').boundingBox();
      const alt = await bolum(page, 'Yanıt bekleyenler').boundingBox();
      expect(ust && alt, 'iki bölüm de ölçülebilmeli').toBeTruthy();
      expect(
        Math.abs((alt?.x ?? 0) - (ust?.x ?? 0)),
        'telefonda bölümler aynı sütundadır',
      ).toBeLessThan(2);
      expect(alt?.y ?? 0).toBeGreaterThan((ust?.y ?? 0) + (ust?.height ?? 0));
    }).toPass(BEKLEME);
  });

  test('satırların metni kesilmez', async ({ page }) => {
    await bugunuAc(page, 'sahip');
    const kesilen = await page.evaluate(() =>
      [...document.querySelectorAll('main [data-bolum] li *')]
        .filter((oge) => oge.children.length === 0 && (oge.textContent ?? '').trim() !== '')
        // Yalnız ekran okuyucunun okuduğu gizli metin 1 piksellik kutudadır. O metin sayılmaz.
        .filter((oge) => oge.scrollWidth > oge.clientWidth + 1 && oge.clientWidth > 1)
        .map((oge) => oge.textContent),
    );
    expect(kesilen, 'hiçbir satır metni kutusundan taşmamalı').toEqual([]);
  });
});

test.describe('Bugün: bölüm hatası', () => {
  test('bir bölüm hata verirse öteki bölümler çalışır ve bölüm yeniden denenir', async ({
    page,
  }) => {
    // Örnek API servis çalışanında yanıt verir. Hata, sayfanın `fetch` işlevinde taklit edilir.
    await page.addInitScript(() => {
      const pencere = window as unknown as { bozukUclar: string[] };
      pencere.bozukUclar = ['/bugun/bolumler/once'];
      const asil = window.fetch.bind(window);
      window.fetch = (girdi, secenek) => {
        const adres = girdi instanceof Request ? girdi.url : String(girdi);
        if (pencere.bozukUclar.some((uc) => adres.includes(uc))) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ kod: 'sunucu-hatasi', mesaj: 'Sunucu yanıt veremedi.' }),
              {
                status: 500,
                headers: { 'content-type': 'application/json' },
              },
            ),
          );
        }
        return asil(girdi, secenek);
      };
    });
    await ac(page, '/', { rol: 'ortak' });
    const once = bolum(page, 'Önce bunlar');
    await expect(once.getByText('Bu bölüm yüklenemedi.')).toBeVisible(BEKLEME);
    // Öteki bölümler çalışır. Sayfa boşalmaz.
    await expect(bolum(page, 'Bugünün işleri').getByRole('listitem')).toHaveCount(7);
    await expect(bolum(page, 'Bugün para')).toContainText('Bu ay 55.171,75 ₺ kazandınız.');
    await expect(page.locator('main [data-alan="ozet"] p')).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { bozukUclar: string[] }).bozukUclar = [];
    });
    await once.getByRole('button', { name: 'Tekrar deneyin' }).click();
    await expect(once.getByRole('listitem')).toHaveCount(3, BEKLEME);
    await expect(once.getByText('Bu bölüm yüklenemedi.')).toHaveCount(0);
  });
});

test.describe('Bugün ve Dashboard: bağlantılar', () => {
  test('satır kaydı açar, geri düğmesi "Bugün" sayfasına döner', async ({ page }) => {
    await bugunuAc(page, 'ortak');
    await bolum(page, 'Önce bunlar').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
    await expect(page.locator('main').getByText('Mehmet Öztürk').first()).toBeVisible(BEKLEME);
    await page.goBack();
    await expect(page.locator('h1')).toHaveText('Bugün');
  });

  test('ana düğme en çok geciken işi açar', async ({ page }) => {
    await bugunuAc(page, 'ortak');
    await page.getByRole('button', { name: 'En çok geciken işi açın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
  });

  test('"Açık destek taleplerini açın" süzülmüş talep listesini açar', async ({ page }) => {
    await bugunuAc(page, 'ortak');
    await page.getByRole('link', { name: 'Açık destek taleplerini açın' }).click();
    await expect(page).toHaveURL(/\/crm\/destek\?durum=acik$/);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByText('Tanıtım toplantısı istiyor').first()).toBeVisible(BEKLEME);
    // Süzgeç çalışır: yanıtlanan talep listede yoktur.
    await expect(page.getByText('Yıllık paket fiyatı')).toHaveCount(0);
  });

  test('"Yeni adayları açın" yeni adayların listesini açar', async ({ page }) => {
    await bugunuAc(page, 'ortak');
    await page.getByRole('link', { name: 'Yeni adayları açın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\?adim=arama$/);
    await expect(page.getByRole('heading', { name: 'Gül Aydın' })).toBeVisible(BEKLEME);
    // Süzgeç çalışır: görüşülen aday listede yoktur.
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk' })).toHaveCount(0);
  });

  test('muhasebenin geciken işi ay kapanışı sayfasını açar', async ({ page }) => {
    await bugunuAc(page, 'muhasebe');
    await bolum(page, 'Önce bunlar').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/yonetim\/ay-kapanisi\/2026-10$/);
    await expect(page.locator('h1')).toHaveCount(1);
  });

  test('Dashboard rakamı özetlediği listeyi açar', async ({ page }) => {
    await dashboardAc(page, 'ortak');
    const yeniAday = bolum(page, 'Ana rakamlar').locator('[data-gosterge="yeni-aday"]');
    await expect(yeniAday).toContainText('Bu ay 5 yeni aday geldi.');
    await expect(yeniAday).toContainText('4 fazla');
    await expect(yeniAday).toContainText('Geçen ayın ilk 18 gününde 1 aday gelmişti.');
    await yeniAday.getByRole('link').click();
    await expect(page).toHaveURL(/\/crm\/adaylar$/);
    await expect(page.locator('h1')).toHaveText('Adaylarım');
  });

  test('sahibin hakediş bölümü kapanışı ve bekleyen kararları gösterir', async ({ page }) => {
    await dashboardAc(page, 'sahip', MASAUSTU);
    const hakedis = bolum(page, /^Hakediş/);
    await expect(hakedis).toContainText('Kasım 2026 için ortaklara 529.270,90 ₺ ödenecek.');
    await expect(hakedis.locator('[data-gosterge]')).toHaveCount(3);
    await expect(hakedis.locator('[data-alan="kapanis"]')).toContainText(
      'Kasım 2026 ayı açık. Ay bitince kapanışı başlatın.',
    );
    const kararlar = hakedis.locator('[data-alan="kararlar"]');
    await expect(kararlar).toContainText('Onayınızı bekleyen 4 karar var.');
    await expect(kararlar.getByRole('listitem')).toHaveCount(4);
    await kararlar.getByRole('link', { name: 'Bütün kararları açın' }).click();
    await expect(page).toHaveURL(/\/yonetim\/kararlar$/);
  });

  test('ortak hakediş bölümünde yalnız kendi kazancını görür', async ({ page }) => {
    await dashboardAc(page, 'ortak');
    const hakedis = bolum(page, /^Hakediş/);
    await expect(hakedis).toContainText('Bu ay 55.171,75 ₺ kazandınız.');
    await expect(hakedis.locator('[data-gosterge]')).toHaveCount(2);
    await expect(hakedis.locator('[data-alan="kapanis"]')).toHaveCount(0);
    await expect(hakedis.locator('[data-alan="kararlar"]')).toHaveCount(0);
    await expect(page.locator('main [data-grafik="temsilciler"]')).toHaveCount(0);
  });
});

test.describe('Dashboard: dönem', () => {
  test('dönem adrese yazılır ve geri düğmesi önceki dönemi getirir', async ({ page }) => {
    await dashboardAc(page, 'sahip', MASAUSTU);
    const donem = page.locator('main [data-alan="donem"]');
    await donem.getByText('Bu hafta', { exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\?donem=bu-hafta$/);
    await expect(donem).toContainText('16 Kasım 2026 Pazartesi ile 18 Kasım 2026 Çarşamba arası.');
    await expect(donem).toContainText('Geçen haftanın ilk 3 günü');
    await expect(bolum(page, 'Ana rakamlar')).toContainText('Bu hafta 2 yeni aday geldi.', BEKLEME);
    // Veri olmayan grafik çizilmez. Yerine sunucunun cümlesi yazar.
    await expect(page.locator('main [data-grafik="kayip-nedenleri"] [data-alan="bos"]')).toHaveText(
      'Bu dönemde kaybedilen fırsat yok.',
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(donem).toContainText('1 Kasım 2026 Pazar ile 18 Kasım 2026 Çarşamba arası.');
  });

  test('paylaşılan adres dönemi açar', async ({ page }) => {
    await dashboardAc(page, 'sahip', ILK_GENISLIK, '?donem=bu-ceyrek');
    await expect(page.locator('main [data-alan="donem"]')).toContainText(
      '1 Ekim 2026 Perşembe ile 18 Kasım 2026 Çarşamba arası.',
    );
    await expect(bolum(page, 'Ana rakamlar')).toContainText('Bu çeyrek 12 yeni aday geldi.');
  });

  test('dar kartta grafik tablosu değer listesi olur, geniş kartta tablo olur', async ({
    page,
  }) => {
    await dashboardAc(page, 'sahip');
    const huni = page.locator('main [data-grafik="huni"]');
    await expect(huni.locator('[data-tablo="dar"]')).toBeVisible();
    await expect(huni.locator('[data-tablo="genis"]')).toBeHidden();
    await expect(huni.locator('[data-tablo="dar"]')).toContainText('162.000,00 ₺');
    await page.setViewportSize({ width: MASAUSTU.width, height: MASAUSTU.height });
    await expect(huni.locator('[data-tablo="genis"]')).toBeVisible();
    await expect(huni.locator('[data-tablo="dar"]')).toBeHidden();
    await expect(huni.getByRole('table')).toContainText('162.000,00 ₺');
  });
});

test.describe('Dashboard: klavye ve dönem değişimi', () => {
  test('rakam hücresinin odak çizgisi hücrenin içinde kalır ve kırpılmaz', async ({
    page,
    browserName,
  }) => {
    await dashboardAc(page, 'ortak');
    const hucre = bolum(page, 'Ana rakamlar').locator('[data-gosterge]').last();
    const baglanti = hucre.getByRole('link');
    await baglanti.scrollIntoViewIfNeeded();
    // Safari bağlantılara Option ve Tab ile gelir.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await expect(async () => {
      await page.keyboard.press(tus);
      await expect(baglanti).toBeFocused({ timeout: 100 });
    }).toPass(BEKLEME);
    const olcu = await baglanti.evaluate((oge) => ({
      golge: getComputedStyle(oge).boxShadow,
      cerceve: getComputedStyle(oge).outlineStyle,
      altBosluk:
        (oge.parentElement?.getBoundingClientRect().bottom ?? 0) -
        oge.getBoundingClientRect().bottom,
    }));
    expect(olcu.golge, 'odak çizgisi çizilir').not.toBe('none');
    expect(olcu.cerceve, 'çevreleyen odak halkası yoktur').toBe('none');
    // Çizgi 3 pikseldir ve bağlantının altına çizilir. Hücre çizgiye yer bırakır.
    expect(olcu.altBosluk).toBeGreaterThanOrEqual(3);
  });

  test('dönem değişirken sayfa eski rakamı yeni dönemin rakamı gibi sunmaz', async ({ page }) => {
    await dashboardAc(page, 'sahip', MASAUSTU);
    await page.locator('main [data-alan="donem"]').getByText('Bu çeyrek', { exact: true }).click();
    // Yeni rakamlar gelince durum satırı boşalır ve sayfa meşgul görünmez.
    await expect(bolum(page, 'Ana rakamlar')).toContainText(
      'Bu çeyrek 12 yeni aday geldi.',
      BEKLEME,
    );
    await expect(page.locator('main [data-alan="guncelleniyor"]')).toBeEmpty();
    await expect(page.locator('main [data-sayfa="dashboard"]')).toHaveAttribute(
      'aria-busy',
      'false',
    );
  });
});

test.describe('İlk ekran: 320 × 480 piksel', () => {
  // iPhone 4 ekranı. Ortak genişlik listesinde yoktur, bu yüzden burada tanımlanır.
  const KUCUK_TELEFON = { ad: '320x480', width: 320, height: 480 } as unknown as Genislik;

  /** Öğenin alt kenarı ile alt sekmelerin üst kenarı. Öğe sekmelerin üstünde bitmelidir. */
  async function altKenarlar(page: Page, secici: string) {
    return page.evaluate((s) => {
      const oge = document.querySelector(s);
      const sekmeler = [...document.querySelectorAll('nav')].at(-1);
      return {
        oge: oge?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
        sekmeler: sekmeler?.getBoundingClientRect().top ?? 0,
        kaydirma: window.scrollY,
      };
    }, secici);
  }

  for (const rol of ['sahip', 'ortak'] as const) {
    test(`${rol}: "Bugün" sayfasında özet ve ana düğme kaydırmadan görünür`, async ({ page }) => {
      await bugunuAc(page, rol, KUCUK_TELEFON);
      const dugme = await altKenarlar(page, 'main [data-katalog="ana-dugme"]');
      expect(dugme.kaydirma, 'sayfa kaydırılmadı').toBe(0);
      expect(dugme.oge, 'ana düğme alt sekmelerin üstünde biter').toBeLessThanOrEqual(
        dugme.sekmeler,
      );
      const ozet = await altKenarlar(page, 'main [data-alan="ozet"] p');
      expect(ozet.oge).toBeLessThan(dugme.oge);
      await yerlesimiDenetle(page);
    });

    test(`${rol}: Dashboard sayfasında özet ve dönem seçimi kaydırmadan görünür`, async ({
      page,
    }) => {
      await dashboardAc(page, rol, KUCUK_TELEFON);
      const secim = await altKenarlar(page, 'main [data-alan="donem"] .ant-segmented');
      expect(secim.kaydirma, 'sayfa kaydırılmadı').toBe(0);
      expect(secim.oge, 'dönem seçimi alt sekmelerin üstünde biter').toBeLessThanOrEqual(
        secim.sekmeler,
      );
      const ozet = await altKenarlar(page, 'main [data-alan="donem"] p');
      expect(ozet.oge).toBeLessThan(secim.oge);
    });
  }
});

test.describe('Yapay zekâ yüzeyi', () => {
  const UC_EYLEM = ['Açıklayın', 'Asistana sorun', 'Rapor oluşturun'];
  const aiDugmesi = '[data-katalog="ai-dugmesi"]';

  test('açıklanabilir satırda ana yapay zekâ düğmesi üç eylemi açar', async ({ page }) => {
    await bugunuAc(page, 'sahip');
    const once = bolum(page, 'Önce bunlar').getByRole('listitem');
    // Ay kapanışı açıklanabilir. Görevin açıklama ucu yoktur, bu yüzden düğmesi de yoktur.
    await expect(once.nth(0).locator(aiDugmesi)).toHaveCount(1);
    await expect(once.nth(1).locator(aiDugmesi)).toHaveCount(0);
    await expect(once.nth(0)).toHaveAttribute('data-ai-nesne', /ay-kapanisi/);
    // Veri örnektir. Satır bunu dürüstçe işaretler.
    await expect(once.nth(0)).toHaveAttribute('data-ai-uretim', 'ornek');
    await once.nth(0).locator(aiDugmesi).click();
    for (const eylem of UC_EYLEM) {
      await expect(page.getByRole('button', { name: eylem }).first()).toBeVisible(BEKLEME);
    }
    // Düğme bağlantının dışındadır. Düğmeye basmak satırın sayfasını açmaz.
    await expect(page).toHaveURL(/\/$/);
  });

  test('hakediş bölümünün başlığında yapay zekâ düğmesi vardır', async ({ page }) => {
    await dashboardAc(page, 'sahip', MASAUSTU);
    const hakedis = bolum(page, /^Hakediş/);
    const dugme = hakedis.locator(aiDugmesi).first();
    await expect(dugme).toBeVisible();
    await dugme.click();
    for (const eylem of UC_EYLEM) {
      await expect(page.getByRole('button', { name: eylem }).first()).toBeVisible(BEKLEME);
    }
    await expect(hakedis.locator('[data-alan="kararlar"]').locator(aiDugmesi)).toHaveCount(4);
  });
});

test.describe('Gezinme sırası', () => {
  for (const { rol } of ROLLER) {
    test(`${rol}: masaüstü menüsünde ilk öğe Genel özet, ikinci öğe Bugün olur`, async ({
      page,
    }) => {
      await bugunuAc(page, rol, MASAUSTU);
      const menu = page.getByRole('navigation').first().getByRole('link');
      await expect(menu.nth(0)).toHaveText('Genel özet');
      await expect(menu.nth(1)).toHaveText('Bugün');
      await menu.nth(0).click();
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.locator('h1')).toHaveText('Genel özet');
    });

    test(`${rol}: telefonda ilk sekme Bugün olur, Genel özet "Daha fazla" listesinin başındadır`, async ({
      page,
    }) => {
      await dashboardAc(page, rol);
      const sekmeler = page.locator('nav[data-kabuk-cubugu="alt"]').locator('a, button');
      // Ortadaki düğme hızlı kayıttır. Adı simgenin etiketindedir. Yalnız kayıt yazabilen rol görür.
      const orta = rol === 'muhasebe' ? [] : [''];
      await expect(sekmeler).toHaveText(['Bugün', 'Adaylar', ...orta, 'Fırsatlar', 'Daha fazla']);
      await sekmeler.last().click();
      const liste = page.getByRole('dialog').getByRole('link');
      // En üstte kişinin kendi hesabı durur. Sayfaların listesi onun altında başlar.
      await expect(liste.first()).toHaveText(/^Hesabım/);
      await expect(liste.nth(1)).toHaveText('Genel özet');
      await page.keyboard.press('Escape');
      await sekmeler.nth(0).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator('h1')).toHaveText('Bugün');
    });
  }

  test('eski özet adresi Dashboard sayfasına yönlenir', async ({ page }) => {
    await ac(page, '/hakedis', { rol: 'sahip' });
    await page.goto('/yonetim');
    await yenidenCizilmeyiBekle(page);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('h1')).toHaveText('Genel özet');
    await page.goBack();
    await expect(page).toHaveURL(/\/hakedis$/);
  });
});
