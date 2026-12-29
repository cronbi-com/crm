/**
 * Kabul cümlesi: Uzayan CRM listesi önce ilk sayfasını çizer. Kullanıcı kaç kaydın göründüğünü
 * okur ve "Daha fazla gösterin" düğmesiyle bir sayfa daha açar. Arama bütün kayıtlarda çalışır.
 *
 * Büyük örnek veri yalnız bu testler isteyince üretilir. Test, sayfa açılmadan önce
 * `sp-ornek-buyuk-veri` anahtarına aday sayısını yazar. Anahtar yoksa örnek veri değişmez.
 *
 * 600 aday üretilir. Yönetim ekibi örnek veriyle birlikte 612 aday görür.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  ac,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  rolSec,
  yenidenCizilmeyiBekle,
  yerlesimiDenetle,
  type Genislik,
} from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;
const ADAY = 600;
/** İlk kabul ekranı: 320 x 480 CSS pikseli. En kısa telefon ekranıdır. */
const KISA_TELEFON = { width: 320, height: 480 };

/** Sayfa açılmadan önce büyük örnek veriyi ister. */
async function buyukVeriIste(page: Page, aday = ADAY): Promise<void> {
  await page.addInitScript((adet) => {
    window.localStorage.setItem('sp-ornek-buyuk-veri', String(adet));
  }, aday);
}

async function buyukAc(page: Page, yol: string, genislik: Genislik = ILK_GENISLIK) {
  await buyukVeriIste(page);
  await ac(page, yol, { rol: 'sahip', genislik });
}

function kartlar(page: Page, liste: string): Locator {
  return page.getByRole('list', { name: liste, exact: true }).locator('> li');
}

/** Alt gezinmedeki "Daha fazla" düğmesiyle karışmasın diye ad tam eşleşir. */
function dahaFazla(kapsam: Page | Locator): Locator {
  return kapsam.getByRole('button', { name: 'Daha fazla gösterin', exact: true });
}

test.describe('CRM listeleri sayfa sayfa açılır: adaylar', () => {
  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`${genislik.ad}: liste ilk 24 adayı çizer, düğme bir sayfa ekler ve odağı taşır`, async ({
      page,
    }) => {
      // Geniş ekran listeyi tabloyla açar. Kart listesi adresten seçilir.
      await buyukAc(page, '/crm/adaylar?gorunum=liste', genislik);
      await expect(kartlar(page, 'Adaylar')).toHaveCount(24);
      const cumle = page.getByText('612 adayın 24 tanesi görünüyor.');
      await expect(cumle).toBeVisible();
      await expect(cumle).toHaveAttribute('aria-live', 'polite');
      await expect(dahaFazla(page)).toHaveCount(1);
      await yerlesimiDenetle(page);
      await axeDenetle(page);

      // Düğme klavyeyle çalışır. Odak yeni gelen ilk adayın bağlantısına gider.
      await dahaFazla(page).focus();
      await page.keyboard.press('Enter');
      await expect(kartlar(page, 'Adaylar')).toHaveCount(48);
      await expect(page.getByText('612 adayın 48 tanesi görünüyor.')).toBeVisible();
      await expect(kartlar(page, 'Adaylar').nth(24).getByRole('link').first()).toBeFocused();
      // Düğme yerinde kalır. Kullanıcı bir sayfa daha açar.
      await dahaFazla(page).click();
      await expect(kartlar(page, 'Adaylar')).toHaveCount(72);
      await expect(kartlar(page, 'Adaylar').nth(48).getByRole('link').first()).toBeFocused();
      await yerlesimiDenetle(page);
    });
  }

  test('büyük veri istenmezse liste eskisi gibidir: sayaç cümlesi ve düğme yoktur', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { rol: 'sahip' });
    await expect(kartlar(page, 'Adaylar')).toHaveCount(12);
    await expect(dahaFazla(page)).toHaveCount(0);
    await expect(page.getByText(/tanesi görünüyor/)).toHaveCount(0);
  });

  test('arama bütün adaylarda yapılır ve ilk sayfada olmayan adayı bulur', async ({ page }) => {
    await buyukAc(page, '/crm/adaylar');
    await expect(kartlar(page, 'Adaylar')).toHaveCount(24);
    // 595. üretilen aday listenin sonlarındadır. İlk sayfada yoktur.
    await expect(page.getByText('Tekstil 595')).toHaveCount(0);
    await page
      .getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' })
      .fill('tekstil 595');
    await page.getByRole('button', { name: 'Bulun' }).click();
    await expect(page.getByText('“tekstil 595” için 1 aday bulundu.')).toBeVisible();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(1);
    await expect(kartlar(page, 'Adaylar').first()).toContainText('Tekstil 595');
    await expect(dahaFazla(page)).toHaveCount(0);
  });

  test('arama ve durum süzgeci değişince liste ilk sayfaya döner', async ({ page }) => {
    await buyukAc(page, '/crm/adaylar');
    await dahaFazla(page).click();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(48);
    await page
      .getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' })
      .fill('tekstil');
    await page.getByRole('button', { name: 'Bulun' }).click();
    // 600 adayın 55 tanesinde ve örnek adaylardan birinde "tekstil" geçer.
    await expect(page.getByText('“tekstil” için 56 aday bulundu.')).toBeVisible();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(24);
    await expect(page.getByText('56 adayın 24 tanesi görünüyor.')).toBeVisible();
    await dahaFazla(page).click();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(48);
    await page.goto('/crm/adaylar?ara=tekstil&adim=arama');
    await yenidenCizilmeyiBekle(page);
    await expect(kartlar(page, 'Adaylar').first()).toBeVisible();
    expect(await kartlar(page, 'Adaylar').count()).toBeLessThanOrEqual(24);
  });

  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`${genislik.ad}: tablo ilk 50 satırı çizer ve düğme 50 satır ekler`, async ({ page }) => {
      await buyukAc(page, '/crm/adaylar?gorunum=tablo', genislik);
      // Geniş ekranda tablo satırı, telefonda satır listesi çizilir.
      const satirlar = page.locator('tr[data-row-key], li[data-satir]');
      await expect(satirlar).toHaveCount(50);
      await expect(page.getByText('612 adayın 50 tanesi görünüyor.')).toBeVisible();
      await dahaFazla(page).click();
      await expect(satirlar).toHaveCount(100);
      await expect(page.getByText('612 adayın 100 tanesi görünüyor.')).toBeVisible();
      await expect(satirlar.nth(50).getByRole('link')).toBeFocused();
      await yerlesimiDenetle(page);
    });
  }

  test('pano her sütunda ilk 10 kartı çizer ve her sütun kendi düğmesiyle açılır', async ({
    page,
  }) => {
    await buyukAc(page, '/crm/adaylar?gorunum=pano', MASAUSTU);
    const pano = page.getByRole('region', { name: 'Aday durumları' });
    await expect(pano).toBeVisible();
    const sutunlar = pano.locator('section[data-asama]');
    const yeni = sutunlar.filter({
      has: page.getByRole('heading', { name: 'Arama', exact: true }),
    });
    const uygun = sutunlar.filter({
      has: page.getByRole('heading', { name: 'Kurulum', exact: true }),
    });
    await expect(yeni.locator('li[data-kod]')).toHaveCount(10);
    await expect(uygun.locator('li[data-kod]')).toHaveCount(10);
    await expect(yeni.getByText(/adayın 10 tanesi görünüyor\.$/)).toBeVisible();
    await dahaFazla(yeni).click();
    // Yalnız o sütun açılır. Öteki sütun yerinde kalır.
    await expect(yeni.locator('li[data-kod]')).toHaveCount(20);
    await expect(uygun.locator('li[data-kod]')).toHaveCount(10);
    await expect(yeni.locator('li[data-kod]').nth(10).getByRole('link')).toBeFocused();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('320 pikselde pano sütunları da ilk 10 kartla açılır', async ({ page }) => {
    await buyukAc(page, '/crm/adaylar?gorunum=pano');
    const sutunlar = page.locator('section[data-asama]');
    await expect(sutunlar.first().locator('li[data-kod]')).toHaveCount(10);
    await expect(dahaFazla(sutunlar.first())).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('liste ve ayrıntı: ilk sayfada olmayan seçili aday listede seçili görünür', async ({
    page,
  }) => {
    // Test sayfayı iki kez baştan açar. İki açılış yavaş makinede 30 saniyelik toplam süreyi aşar.
    test.setTimeout(60_000);
    await buyukAc(page, '/crm/adaylar?gorunum=bolunmus', MASAUSTU);
    const liste = page.getByRole('navigation', { name: 'Aday listesi' });
    await expect(liste.getByRole('link')).toHaveCount(30);
    await expect(liste.getByText('612 adayın 30 tanesi görünüyor.')).toBeVisible();
    // Üçüncü sayfadaki bir adayın kodu okunur. Bu aday ilk sayfada yoktur.
    await dahaFazla(liste).click();
    await dahaFazla(liste).click();
    await expect(liste.getByRole('link')).toHaveCount(90);
    const kod = await liste.getByRole('link').nth(70).getAttribute('data-kod');
    expect(kod).toBeTruthy();

    await buyukAc(page, `/crm/adaylar?gorunum=bolunmus&secili=${kod}`, MASAUSTU);
    const secili = liste.locator(`[data-kod="${kod}"]`);
    await expect(secili).toBeVisible();
    await expect(secili).toHaveAttribute('data-secili', 'evet');
    // Pencere seçili adayın sayfasına kadar açılır. Sayfa 30 satırdır.
    await expect(liste.getByRole('link')).toHaveCount(90);
    // Düğme bir sayfa daha açar. Yeni satırlar gerekirse sunucudan gelir. Seçim yerinde kalır.
    await dahaFazla(liste).click();
    await expect(liste.getByRole('link').nth(90)).toBeFocused();
    await expect(secili).toHaveAttribute('data-secili', 'evet');
    await dahaFazla(liste).click();
    await expect(liste.getByRole('link')).toHaveCount(150);
  });

  test('liste ve ayrıntı: daha gelmemiş aday adresle açılınca ayrıntısı görünür', async ({
    page,
  }) => {
    await buyukAc(page, '/crm/adaylar?gorunum=bolunmus&secili=ADY-0300', MASAUSTU);
    const liste = page.getByRole('navigation', { name: 'Aday listesi' });
    await expect(liste.getByRole('link')).toHaveCount(30);
    // Aday ilk parçada yoktur. Liste bütün adayları indirmez, ayrıntı yine de açılır.
    await expect(liste.locator('[data-kod="ADY-0300"]')).toHaveCount(0);
    const ayrinti = page.getByRole('region', { name: 'Seçili aday' });
    await expect(
      ayrinti.getByText('ADY-0300').or(ayrinti.getByRole('heading')).first(),
    ).toBeVisible();
    await expect(liste.locator('[data-secili="evet"]')).toHaveCount(0);
  });

  test('liste sunucudan parça parça gelir, bütün adaylar tek istekte istenmez', async ({
    page,
  }) => {
    const istekler: string[] = [];
    page.on('request', (istek) => {
      const adres = new URL(istek.url());
      if (adres.pathname.endsWith('/api/v1/crm/adaylar')) istekler.push(adres.search);
    });
    await buyukAc(page, '/crm/adaylar');
    await expect(kartlar(page, 'Adaylar')).toHaveCount(24);
    expect(istekler.length).toBeGreaterThan(0);
    expect(istekler.every((s) => s === '?sayfa=1&sayfa_boyutu=100')).toBe(true);
    for (const adet of [48, 72, 96, 120, 144]) {
      await dahaFazla(page).click();
      await expect(kartlar(page, 'Adaylar')).toHaveCount(adet);
    }
    expect(istekler.filter((s) => s === '?sayfa=2&sayfa_boyutu=100')).toHaveLength(1);
    expect(istekler.some((s) => s.includes('sayfa=3'))).toBe(false);
  });
});

test.describe('CRM listeleri sayfa sayfa açılır: kişiler, kurumlar ve görevler', () => {
  test('kişiler: ilk 24 kişi görünür ve arama ilk sayfada olmayan kişiyi bulur', async ({
    page,
  }) => {
    await buyukAc(page, '/crm/kisiler');
    await expect(kartlar(page, 'Kişiler')).toHaveCount(24);
    // 252 üretilen kişi ve 11 örnek kişi.
    await expect(page.getByText('263 kişinin 24 tanesi görünüyor.')).toBeVisible();
    await dahaFazla(page).click();
    await expect(kartlar(page, 'Kişiler')).toHaveCount(48);
    await expect(kartlar(page, 'Kişiler').nth(24).getByRole('link').first()).toBeFocused();
    // Ada göre sıralı listede "Zeynep Kara" sondadır. İlk sayfalarda yoktur.
    await expect(page.getByRole('link', { name: 'Zeynep Kara', exact: true })).toHaveCount(0);
    await page
      .getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' })
      .fill('zeynep kara');
    await page.getByRole('button', { name: 'Bulun' }).click();
    await expect(kartlar(page, 'Kişiler')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Zeynep Kara', exact: true })).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('kişi panosu ilk 12 sütunu çizer ve düğme 12 sütun ekler', async ({ page }) => {
    await buyukAc(page, '/crm/kisiler?gorunum=pano', MASAUSTU);
    const sutunlar = page.locator('section[data-asama]');
    await expect(sutunlar).toHaveCount(12);
    await expect(page.getByText(/sütunun 12 tanesi görünüyor\.$/)).toBeVisible();
    await page
      .getByText(/sütunun 12 tanesi görünüyor\.$/)
      .locator('..')
      .getByRole('button', { name: 'Daha fazla gösterin', exact: true })
      .click();
    await expect(sutunlar).toHaveCount(24);
    await yerlesimiDenetle(page);
  });

  test('kurumlar: ilk 24 kurum görünür ve tablo 50 satırla açılır', async ({ page }) => {
    await buyukAc(page, '/crm/kurumlar');
    await expect(kartlar(page, 'Kurumlar')).toHaveCount(24);
    await expect(page.getByText(/kurumun 24 tanesi görünüyor\.$/)).toBeVisible();
    await page.goto('/crm/kurumlar?gorunum=tablo');
    await yenidenCizilmeyiBekle(page);
    await expect(page.locator('li[data-satir]')).toHaveCount(50);
    await expect(page.getByText(/kurumun 50 tanesi görünüyor\.$/)).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('görevler: her grup ilk 24 görevi çizer ve kendi düğmesiyle açılır', async ({ page }) => {
    await buyukAc(page, '/crm/gorevler');
    const sonraki = page.getByRole('list', { name: 'Sonraki günler', exact: true });
    await expect(sonraki.locator('> li')).toHaveCount(24);
    const bolum = sonraki.locator('..');
    await expect(bolum.getByText(/görevin 24 tanesi görünüyor\.$/)).toBeVisible();
    await dahaFazla(bolum).click();
    await expect(sonraki.locator('> li')).toHaveCount(48);
    // Odak yeni gelen ilk görevin onay kutusuna gider.
    await expect(sonraki.locator('> li').nth(24).getByRole('checkbox')).toBeFocused();
    await yerlesimiDenetle(page);
    // Odak sayfayı kaydırır ve bir düğme üst çubuğun altında kalır. axe onu küçük hedef sayar.
    // Hedeflerin gerçek boyunu `yerlesimiDenetle` ölçer. axe sayfanın başından tarar.
    await page.evaluate(() => window.scrollTo(0, 0));
    await axeDenetle(page);
  });

  test('fırsat panosu her aşamada ilk 10 fırsatı çizer', async ({ page }) => {
    await buyukAc(page, '/crm/firsatlar', MASAUSTU);
    const gorusme = page
      .locator('section[data-asama]')
      .filter({ has: page.getByRole('heading', { name: 'Görüşme', exact: true }) });
    await expect(gorusme.locator('li[data-kod]')).toHaveCount(10);
    await dahaFazla(gorusme).click();
    await expect(gorusme.locator('li[data-kod]')).toHaveCount(20);
    await expect(gorusme.locator('li[data-kod]').nth(10).getByRole('link')).toBeFocused();
  });
});

/**
 * Öğenin ekrandaki yeri ve sabit çubuklar. Üst çubuk yapışkandır, alt gezinme sabittir.
 * `orta` öğenin ortasındaki noktada öğenin kendisi mi duruyor, onu söyler.
 */
async function yerOlc(hedef: Locator) {
  return hedef.evaluate((oge) => {
    const kutu = oge.getBoundingClientRect();
    const sabit = (y: number) => {
      for (
        let e: Element | null = document.elementFromPoint(160, y);
        e !== null;
        e = e.parentElement
      ) {
        const konum = getComputedStyle(e).position;
        if (konum === 'fixed' || konum === 'sticky') return e.getBoundingClientRect();
      }
      return null;
    };
    const ortadaki = document.elementFromPoint(
      kutu.left + kutu.width / 2,
      kutu.top + Math.min(kutu.height / 2, 20),
    );
    return {
      ust: kutu.top,
      alt: kutu.bottom,
      genislik: kutu.width,
      yukseklik: kutu.height,
      ustCubukAlti: sabit(1)?.bottom ?? 0,
      altCubukUstu: sabit(window.innerHeight - 2)?.top ?? window.innerHeight,
      orta: ortadaki !== null && (oge === ortadaki || oge.contains(ortadaki)),
    };
  });
}

/**
 * Öğenin giriş hareketi bitene ve sayfadaki yeri iki ölçüm arasında değişmeyene kadar bekler.
 * Yeni gelen satır yerine kayarak girer. Hareket başlamadan alınan ölçü yanıltır.
 */
async function durulmayiBekle(hedef: Locator): Promise<void> {
  let onceki = Number.NaN;
  await expect(async () => {
    const olcu = await hedef.evaluate((oge) => ({
      yer: oge.getBoundingClientRect().top + window.scrollY,
      suren: oge.getAnimations().filter((a) => a.playState !== 'finished' && a.playState !== 'idle')
        .length,
    }));
    const durdu = olcu.suren === 0 && Math.abs(olcu.yer - onceki) < 0.5;
    onceki = olcu.yer;
    expect(durdu).toBe(true);
  }).toPass({ intervals: [200], timeout: 10_000 });
}

test.describe('CRM listeleri 320 x 480 pikselde: düğme ve yeni satır çubukların altında kalmaz', () => {
  const EKRANLAR = [
    { ad: 'aday listesi', yol: '/crm/adaylar', satir: 'li[data-kod]' },
    { ad: 'aday tablosu', yol: '/crm/adaylar?gorunum=tablo', satir: 'li[data-satir]' },
    { ad: 'aday panosu', yol: '/crm/adaylar?gorunum=pano', satir: 'li[data-kod]' },
    { ad: 'fırsat tablosu', yol: '/crm/firsatlar?gorunum=tablo', satir: 'li[data-satir]' },
    { ad: 'görev listesi', yol: '/crm/gorevler', satir: 'li[data-kod]' },
  ];
  for (const ekran of EKRANLAR) {
    test(`${ekran.ad}: düğmeye ulaşılır, dokunma alanı yeterlidir, yeni satır görünür`, async ({
      page,
    }) => {
      await buyukVeriIste(page);
      await page.setViewportSize(KISA_TELEFON);
      await rolSec(page, 'sahip');
      await page.goto(ekran.yol);
      await yenidenCizilmeyiBekle(page);
      const dugme = dahaFazla(page).first();
      await expect(dugme).toBeVisible();
      await yerlesimiDenetle(page);
      // Sayfanın açılış hareketi bitene kadar beklenir. Hareket sürerken ölçü kayar.
      await durulmayiBekle(dugme);

      // Klavye odağı düğmeye gelince düğme iki çubuğun arasında durur ve örtülmez.
      await dugme.focus();
      const d = await yerOlc(dugme);
      expect(d.yukseklik).toBeGreaterThanOrEqual(44);
      expect(d.genislik).toBeGreaterThanOrEqual(44);
      expect(d.ust).toBeGreaterThanOrEqual(d.ustCubukAlti);
      expect(d.alt).toBeLessThanOrEqual(d.altCubukUstu);
      expect(d.orta).toBe(true);

      const onceki = await page.locator(ekran.satir).count();
      await page.keyboard.press('Enter');
      await expect(page.locator(ekran.satir)).not.toHaveCount(onceki);
      // Odak yeni gelen ilk satırdadır. Satırın başı üst çubuğun altında kalmaz.
      const yeniSatir = page.locator(`${ekran.satir}:has(:focus)`).first();
      await expect(yeniSatir).toBeVisible();
      await durulmayiBekle(yeniSatir);
      const s = await yerOlc(yeniSatir);
      expect(s.ust).toBeGreaterThanOrEqual(s.ustCubukAlti);
      expect(s.orta).toBe(true);
      // Satır boş alana sığıyorsa sonu da alt gezinmenin altında kalmaz.
      if (s.yukseklik <= s.altCubukUstu - s.ustCubukAlti - 16) {
        expect(s.alt).toBeLessThanOrEqual(s.altCubukUstu);
      }
      // Düğme yerinde kalır ve dokunmayla da çalışır.
      await dahaFazla(page).first().click();
      await yerlesimiDenetle(page);
    });
  }
});
