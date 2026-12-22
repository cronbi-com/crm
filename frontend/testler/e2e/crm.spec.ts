/**
 * Kabul cümlesi: Ortak, satış işlerini telefonda tek elle yürütür. Adaylarını sıradaki işiyle görür,
 * adayı arar, görevi tamamlar, not yazar ve fırsatı sonraki aşamaya taşır.
 *
 * Sınananlar:
 * - 320 piksel genişlikte her ekran doğru cümleleri gösterir. Taşma, küçük metin ve küçük hedef yoktur.
 * - Süzgeç ve arama adrese yazılır. Geri düğmesi önceki listeyi getirir.
 * - Görev, not, durum ve aşama değişikliği sonucu cümleyle söyler.
 * - Başka ortağın kaydı bulunamadı görünür.
 * - Bütün genişliklerde ekranlar taşmaz. Masaüstünde pano kendi içinde kayar.
 * - axe 320 pikselde ve masaüstünde ciddi ihlal bulmaz.
 */
import { expect, test, type Page } from '@playwright/test';
import { kucukHedefleriBul } from '../yardimci';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  rolSec,
  yerlesimiDenetle,
  type Genislik,
} from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

/** Açılan paneldeki görünen seçenek. Ant Design görünen öğeye rol koymaz. */
function secenek(page: Page, ad: string) {
  return page.locator('.ant-select-item-option').filter({ hasText: new RegExp(`^${ad}$`) });
}

function kartlar(page: Page, liste: string) {
  return page.getByRole('list', { name: liste, exact: true }).locator('> li');
}

test.describe('CRM 320 piksel: adaylar', () => {
  test('ortak adaylarını özetle ve sıradaki işiyle görür', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Adaylarım');
    await expect(page.getByText('6 açık adayınız var.')).toBeVisible();
    await expect(page.getByText('Bugün 2 adayla işiniz var.')).toBeVisible();
    await expect(page.getByText('1 adayın işi gecikti.')).toBeVisible();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(7);
    const ilk = kartlar(page, 'Adaylar').first();
    await expect(ilk.getByRole('heading', { name: 'Mehmet Öztürk' })).toBeVisible();
    await expect(ilk.getByText('Fiyat listesini gönderin.')).toBeVisible();
    await expect(ilk.getByText('Bu iş gecikti. Günü 16 Kasım 2026 Pazartesi idi.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('durum süzgeci adrese yazılır ve geri düğmesi önceki listeyi getirir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page
      .getByRole('combobox', { name: 'Hangi durumdaki adayları görmek istiyorsunuz?' })
      .click();
    await secenek(page, 'Yeni').click();
    await expect(page).toHaveURL(/\/crm\/adaylar\?durum=yeni$/);
    await expect(kartlar(page, 'Adaylar')).toHaveCount(2);
    await page.goBack();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(7);
  });

  test('arama ada ve kuruma bakar', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page.getByRole('searchbox', { name: 'Ad ya da kurum yazın' }).fill('hırdavat');
    await page.getByRole('button', { name: 'Bulun' }).click();
    await expect(page.getByText('“hırdavat” için 1 aday bulundu.')).toBeVisible();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(1);
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(7);
  });

  test('aday sayfasında arama düğmesi tek ana düğmedir ve telefonu arar', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page.getByRole('link', { name: 'Mehmet Öztürk' }).click();
    await expect(page.locator('h1')).toHaveText('Aday');
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk' })).toBeVisible();
    const ara = page.getByRole('link', { name: 'Adayı telefonla arayın' });
    await expect(ara).toHaveAttribute('href', 'tel:+905550000102');
    await expect(page.getByRole('link', { name: 'Adaya e-posta yazın' })).toHaveAttribute(
      'href',
      'mailto:aday02@ornek.test',
    );
    expect(await anaDugmeSayisi(page)).toBe(1);
    await expect(page.getByText('Geciken görevi bugün tamamlayın.')).toBeVisible();
    await expect(page.getByText('Bu adımları kural önerir. Yapay zekâ kullanılmaz.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Adaylara dönün' }).click();
    await expect(page.locator('h1')).toHaveText('Adaylarım');
  });

  test('telefonu olmayan adayda bunu söyler ve e-posta ana düğme olur', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0007', { rol: 'ortak' });
    await expect(page.getByText('Bu adayın telefonu kayıtlı değil.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Adayı telefonla arayın' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Adaya e-posta yazın' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
  });

  test('görev tamamlanır, not yazılır ve durum değişir', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak' });
    const gorev = page.getByRole('checkbox', { name: /Fiyat listesini gönderin\./ });
    await expect(gorev).not.toBeChecked();
    // Sabit alt çubuk ekranın altındaki öğeyi örter. Kutu önce ekranın ortasına getirilir.
    await gorev.evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    await gorev.check();
    await expect(page.getByText('Görevi tamamladınız.')).toBeVisible();
    await expect(gorev).toBeChecked();

    const not = page.getByRole('textbox', { name: 'Yeni not' });
    await not.fill('Cuma günü yeniden arayacağım.');
    await page.getByRole('button', { name: 'Notu kaydedin' }).click();
    await expect(page.getByText('Notu kaydettiniz.')).toBeVisible();
    await expect(
      page.getByRole('log', { name: 'Not günlüğü' }).getByText('Cuma günü yeniden arayacağım.'),
    ).toBeVisible();
    await expect(not).toHaveValue('');

    await page.getByRole('combobox', { name: 'Adayın durumunu seçin' }).click();
    await secenek(page, 'Uygun').click();
    await expect(page.getByText('Adayın durumunu “Uygun” yaptınız.')).toBeVisible();
    await expect(page.getByText('Durumu “Uygun” yaptınız.')).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('başka ortağın adayı bulunamadı görünür', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0008', { rol: 'ortak' });
    await expect(page.getByText('Bu kayıt bulunamadı.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Adaylara dönün' })).toBeVisible();
  });
});

test.describe('CRM 320 piksel: fırsatlar', () => {
  test('pano aşamaları sayısı ve toplamıyla gösterir', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Fırsatlarım');
    await expect(page.getByText('4 açık fırsatınız var.')).toBeVisible();
    await expect(page.getByText('Açık fırsatların toplamı 330.500 ₺.')).toBeVisible();
    const pano = page.getByRole('region', { name: 'Satış aşamaları' });
    for (const ad of ['Görüşme', 'Teklif', 'Pazarlık', 'Kazanıldı', 'Kaybedildi']) {
      await expect(pano.getByRole('heading', { name: ad, exact: true })).toBeVisible();
    }
    const gorusme = pano.locator('section[data-asama="gorusme"]');
    await expect(gorusme.getByText('Bu aşamada 2 fırsat var.')).toBeVisible();
    await expect(gorusme.getByText('Bu aşamadaki fırsatların toplamı 106.000 ₺.')).toBeVisible();
    await expect(kartlar(page, 'Görüşme')).toHaveCount(2);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('fırsat sonraki aşamaya taşınır ve pano bunu gösterir', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak' });
    await page.getByRole('link', { name: 'Demirtaş Lojistik başlangıç paketi' }).click();
    await expect(page.locator('h1')).toHaveText('Fırsat');
    // "Fırsatlar" başlığı da "Fırsat" metnini taşır. Sayım fırsat sayfası çizilince yapılır.
    await expect(
      page.getByRole('heading', { name: 'Demirtaş Lojistik başlangıç paketi', level: 2 }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Fırsatı “Teklif” aşamasına taşıyın' }),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await page.getByRole('button', { name: 'Fırsatı “Teklif” aşamasına taşıyın' }).click();
    const asamaBolumu = page.getByRole('region', { name: 'Satış aşaması' });
    await expect(asamaBolumu.getByRole('status')).toHaveText(
      'Fırsatı “Teklif” aşamasına taşıdınız.',
    );
    await expect(
      page.getByRole('button', { name: 'Fırsatı “Pazarlık” aşamasına taşıyın' }),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Fırsatlara dönün' }).click();
    await expect(kartlar(page, 'Teklif')).toHaveCount(2);
    await expect(kartlar(page, 'Görüşme')).toHaveCount(1);
  });

  test('kazanılan fırsatta taşıma düğmesi yoktur', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0004', { rol: 'ortak' });
    await expect(page.getByText('Bu fırsatı kazandınız.')).toBeVisible();
    await expect(page.getByText('Bu fırsatın tutarı 18.750,50 ₺.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(0);
  });
});

test.describe('CRM 320 piksel: kişiler, kurumlar ve görevler', () => {
  test('kişi listesi ve kişi sayfası', async ({ page }) => {
    await ac(page, '/crm/kisiler', { rol: 'ortak' });
    await expect(kartlar(page, 'Kişiler')).toHaveCount(6);
    await expect(
      page.getByText('Poyraz Gıda adlı kurumda Operasyon müdürü olarak çalışıyor.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Burak Poyraz' }).click();
    await expect(page.locator('h1')).toHaveText('Kişi');
    await expect(page.getByRole('link', { name: 'Kişiyi telefonla arayın' })).toHaveAttribute(
      'href',
      'tel:+905550000204',
    );
    await expect(kartlar(page, 'Bu kişinin fırsatları')).toHaveCount(2);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('kurum listesi ve kurum sayfası', async ({ page }) => {
    await ac(page, '/crm/kurumlar', { rol: 'ortak' });
    await expect(kartlar(page, 'Kurumlar')).toHaveCount(4);
    const akin = kartlar(page, 'Kurumlar').first();
    await expect(akin.getByText('Bu kurumla 1 açık fırsat var.')).toBeVisible();
    await expect(akin.getByText('Açık fırsatların toplamı 96.000 ₺.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Akın Mobilya' }).click();
    await expect(page.locator('h1')).toHaveText('Kurum');
    await expect(kartlar(page, 'Bu kurumdaki kişiler')).toHaveCount(2);
    await expect(kartlar(page, 'Bu kurumun fırsatları')).toHaveCount(2);
    await expect(
      page.getByRole('log', { name: 'Not günlüğü' }).getByText('İki mağazası var.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('görevler gruplanır ve tamamlanan görev listeden çıkar', async ({ page }) => {
    await ac(page, '/crm/gorevler', { rol: 'ortak' });
    await expect(page.getByText('Bugün 3 göreviniz var.')).toBeVisible();
    await expect(page.getByText('2 görev gecikti.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Gecikenler' }).locator('> li')).toHaveCount(2);
    await expect(page.getByRole('list', { name: 'Bugün' }).locator('> li')).toHaveCount(3);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Tamamlanan görev açık listeden çıkar. Bu yüzden kutunun son durumu beklenmez, tıklanır.
    await page
      .getByRole('list', { name: 'Gecikenler' })
      .getByRole('checkbox', { name: /Fiyat listesini gönderin\./ })
      .click();
    await expect(page.getByText('Görevi tamamladınız.')).toBeVisible();
    await expect(page.getByText('1 görev gecikti.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Gecikenler' }).locator('> li')).toHaveCount(1);
    await page.getByText('Tamamlananlar', { exact: true }).click();
    await expect(page).toHaveURL(/durum=tamamlandi/);
    await expect(page.getByRole('list', { name: 'Tamamlananlar' }).locator('> li')).toHaveCount(2);
  });

  test('görevden bağlı kayda gidilir', async ({ page }) => {
    await ac(page, '/crm/gorevler', { rol: 'ortak' });
    await page.getByRole('link', { name: 'Akın Mobilya yıllık paket kaydını açın' }).click();
    await expect(page.locator('h1')).toHaveText('Fırsat');
    await expect(page.getByRole('heading', { name: 'Akın Mobilya yıllık paket' })).toBeVisible();
  });
});

const EKRANLAR = [
  '/crm/adaylar',
  '/crm/adaylar/ADY-0002',
  '/crm/firsatlar',
  '/crm/firsatlar/FRS-0003',
  '/crm/kisiler',
  '/crm/kurumlar/KRM-0001',
  '/crm/gorevler',
] as const;

test.describe('CRM bütün genişlikler', () => {
  for (const genislik of GENISLIKLER.slice(1)) {
    test(`${genislik.ad} genişlikte ekranlar taşmaz`, async ({ page }) => {
      // Yedi ekran sırayla açılır. Varsayılan 30 saniye yetmez.
      test.setTimeout(120_000);
      for (const yol of EKRANLAR) {
        await ac(page, yol, { rol: 'ortak', genislik });
        await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
        await yerlesimiDenetle(page);
      }
    });
  }
});

test.describe('CRM masaüstü', () => {
  test('menüde satış takibi grubu vardır', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: MASAUSTU });
    const menu = page.getByRole('navigation', { name: 'Ana menü' });
    await expect(menu.getByRole('heading', { name: 'Satış takibi' })).toBeVisible();
    for (const ad of ['Adaylar', 'Fırsatlar', 'Kişiler', 'Kurumlar', 'Görevler']) {
      await expect(menu.getByRole('link', { name: ad, exact: true })).toBeVisible();
    }
    await menu.getByRole('link', { name: 'Fırsatlar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Fırsatlarım');
  });

  test('pano yan yana durur, kendi içinde kayar ve klavyeyle odaklanır', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: MASAUSTU });
    const pano = page.getByRole('region', { name: 'Satış aşamaları' });
    await expect(pano).toBeVisible();
    const olcu = await pano.evaluate((oge) => {
      const sutunlar = [...oge.querySelectorAll(':scope > section')].map(
        (s) => s.getBoundingClientRect().left,
      );
      return {
        yanYana: sutunlar.every((sol, i) => i === 0 || sol > (sutunlar[i - 1] ?? 0)),
        icKayar: oge.scrollWidth > oge.clientWidth,
        odaklanir: oge.tabIndex === 0,
      };
    });
    expect(olcu).toEqual({ yanYana: true, icKayar: true, odaklanir: true });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('aday sayfası masaüstünde erişilebilirdir', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: MASAUSTU });
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM telefon menüsü', () => {
  test('"Daha fazla" çekmecesinde satış takibi sayfaları vardır', async ({ page }) => {
    await ac(page, '/', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const cekmece = page.getByRole('navigation', { name: 'Diğer sayfalar' });
    await expect(cekmece.getByRole('heading', { name: 'Satış takibi' })).toBeVisible();
    await cekmece.getByRole('link', { name: 'Adaylar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Adaylarım');
  });
});

/**
 * Kabul cümlesi: Fırsat listesi yedi görünümle açılır: pano, tablo, liste ve ayrıntı, huni,
 * özet tablo, takvim ve zaman çizelgesi. Görünüm adreste durur ve her genişlikte taşmadan çalışır.
 */
const GORUNUM_ADLARI = [
  'Pano',
  'Tablo',
  'Liste ve ayrıntı',
  'Huni',
  'Özet tablo',
  'Takvim',
  'Zaman çizelgesi',
] as const;

test.describe('CRM 320 piksel: fırsat görünümleri', () => {
  test('görünüm sekmesi adrese yazılır ve geri düğmesi panoyu getirir', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak' });
    // Telefonda yedi sekme sığmaz. Görünüm markalı seçim kutusuyla seçilir.
    const secim = page.getByRole('combobox', { name: 'Fırsatları nasıl görmek istiyorsunuz?' });
    await expect(page.getByRole('tab')).toHaveCount(0);
    await secim.click();
    await secenek(page, 'Tablo').click();
    await expect(page).toHaveURL(/\/crm\/firsatlar\?gorunum=tablo$/);
    await expect(page.getByText('Tablo, bütün fırsatları alt alta gösterir.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Akın Mobilya yıllık paket' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.goBack();
    await expect(page.getByRole('region', { name: 'Satış aşamaları' })).toBeVisible();
  });

  test('liste ve ayrıntı telefonda listeyi gösterir ve fırsat sayfasını açar', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=bolunmus', { rol: 'ortak' });
    await expect(page.getByText('Fırsata dokununca ayrıntı sayfası açılır.')).toBeVisible();
    await expect(kartlar(page, 'Fırsat listesi')).toHaveCount(6);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Yıldız Tekstil mağaza paketi' }).click();
    await expect(page.locator('h1')).toHaveText('Fırsat');
  });

  test('huni her adımı sayı ve oran cümlesiyle gösterir', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=huni', { rol: 'ortak' });
    const adimlar = page.getByRole('list', { name: 'Huni adımları' });
    await expect(adimlar.locator('> li')).toHaveCount(4, { timeout: 15_000 });
    const teklif = adimlar.locator('li[data-adim="teklif"]');
    await expect(teklif.getByText('3 fırsat bu aşamaya ulaştı.')).toBeVisible();
    await expect(
      teklif.getByText('Önceki aşamadaki fırsatların %50 kadarı bu aşamaya geçti.'),
    ).toBeVisible();
    await expect(page.getByText('Fırsatlarınızın %16,67 kadarını kazandınız.')).toBeVisible();
    await expect(page.getByText('6 fırsat ilk aşamaya ulaştı. 1 fırsat kazanıldı.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('özet tablo kendi kutusunda kayar, satır ve ölçü adrese yazılır', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=pivot', { rol: 'ortak' });
    const kutu = page.getByRole('region', { name: 'Özet tablo, yatay kayar' });
    // Görünümün kodu ilk açılışta indirilir. Bu yüzden ilk bekleme uzundur.
    await expect(page.getByText('Bu tabloda 6 fırsat var.')).toBeVisible({ timeout: 15_000 });
    const akin = kutu.getByRole('row', { name: /Akın Mobilya/ });
    await expect(akin.getByRole('cell').nth(1)).toHaveText('96.000 ₺');
    await expect(akin.getByRole('cell').last()).toHaveText('127.000 ₺');
    await expect(
      kutu
        .getByRole('row', { name: /^Toplam/ })
        .getByRole('cell')
        .last(),
    ).toHaveText('380.250,50 ₺');
    expect(await kutu.evaluate((oge) => oge.scrollWidth > oge.clientWidth)).toBe(true);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByText('Fırsat sayısı', { exact: true }).click();
    await expect(page).toHaveURL(/gorunum=pivot&olcu=sayi$/);
    await expect(akin.getByRole('cell').last()).toHaveText('2');

    await page.getByRole('combobox', { name: 'Satırlar neye göre olsun?' }).click();
    await secenek(page, 'Beklenen kapanış ayına göre').click();
    await expect(page).toHaveURL(/gorunum=pivot&satir=ay&olcu=sayi$/);
    await expect(kutu.getByRole('rowheader', { name: 'Kasım 2026' })).toBeVisible();
    await expect(
      kutu
        .getByRole('row', { name: /Kasım 2026/ })
        .getByRole('cell')
        .last(),
    ).toHaveText('4');
  });

  test('takvim günlere göre işleri gösterir ve ay değişir', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=takvim', { rol: 'ortak' });
    await expect(page.getByRole('heading', { name: 'Kasım 2026 takvimi' })).toBeVisible();
    await expect(page.getByText('Bu ayda 11 iş var.')).toBeVisible();
    const bugun = page.locator('[data-gun="2026-11-18"]');
    await expect(bugun.getByRole('heading')).toContainText('18 Kasım 2026 Çarşamba');
    await expect(bugun.getByRole('heading')).toContainText('Bugün');
    await expect(bugun.getByRole('listitem')).toHaveCount(3);
    // Ay ızgarası dar ekranda çizilmez. Günlere göre liste yeter.
    await expect(page.getByRole('table', { name: 'Ay takvimi' })).toBeHidden();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Sonraki ayı görün' }).click();
    await expect(page).toHaveURL(/gorunum=takvim&ay=2026-12$/);
    await expect(page.getByRole('heading', { name: 'Aralık 2026 takvimi' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Kasım 2026 takvimi' })).toBeVisible();
  });

  test('zaman çizelgesi haftanın toplamını söyler ve hafta değişir', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=zaman', { rol: 'ortak' });
    await expect(
      page.getByRole('heading', { name: '16 Kasım 2026 Pazartesi günü başlayan hafta' }),
    ).toBeVisible();
    await expect(page.getByText('Bu hafta toplam 5 saat 5 dakika harcandı.')).toBeVisible();
    const kutu = page.getByRole('region', { name: 'Zaman çizelgesi, yatay kayar' });
    const yildiz = kutu.getByRole('row', { name: /Yıldız Tekstil mağaza paketi/ });
    await expect(yildiz.getByRole('cell').first()).toHaveText('1 sa');
    await expect(yildiz.getByRole('cell').last()).toHaveText('3 sa 15 dk');
    await expect(page.getByText('Tabloda “sa” saat, “dk” dakika demektir.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Önceki haftayı görün' }).click();
    await expect(page).toHaveURL(/gorunum=zaman&hafta=2026-11-09$/);
    await expect(page.getByText('Bu hafta toplam 3 saat harcandı.')).toBeVisible();
  });
});

test.describe('CRM masaüstü: fırsat görünümleri', () => {
  test('yedi görünüm sekmesi vardır ve her biri erişilebilir açılır', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: MASAUSTU });
    for (const ad of GORUNUM_ADLARI) {
      await expect(page.getByRole('tab', { name: ad, exact: true })).toBeVisible();
    }
    for (const ad of GORUNUM_ADLARI) {
      const sekme = page.getByRole('tab', { name: ad, exact: true });
      await sekme.click();
      await expect(sekme).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      await expect(page.getByRole('tabpanel')).toBeVisible();
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
  });

  test('görünüm değişince öteki görünümün süzgeci adresten silinir', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=pivot&satir=ay&olcu=sayi', {
      rol: 'ortak',
      genislik: MASAUSTU,
    });
    await page.getByRole('tab', { name: 'Huni', exact: true }).click();
    await expect(page).toHaveURL(/\/crm\/firsatlar\?gorunum=huni$/);
  });

  test('liste ve ayrıntı seçili fırsatı sağda gösterir ve seçim adrese yazılır', async ({
    page,
  }) => {
    await ac(page, '/crm/firsatlar?gorunum=bolunmus', { rol: 'ortak', genislik: MASAUSTU });
    const liste = page.getByRole('navigation', { name: 'Fırsat listesi' });
    const ayrinti = page.getByRole('region', { name: 'Seçili fırsat' });
    await expect(liste.getByRole('link')).toHaveCount(6);
    await expect(liste.locator('[data-secili="evet"]')).toHaveAttribute('data-kod', 'FRS-0002');
    await expect(
      ayrinti.getByRole('heading', { name: 'Demirtaş Lojistik başlangıç paketi' }),
    ).toBeVisible();
    await liste.getByRole('link', { name: /Yıldız Tekstil mağaza paketi/ }).click();
    await expect(page).toHaveURL(/gorunum=bolunmus&secili=FRS-0003$/);
    await expect(
      ayrinti.getByRole('heading', { name: 'Yıldız Tekstil mağaza paketi' }),
    ).toBeVisible();
    const secili = liste.locator('[data-secili="evet"]');
    await expect(secili).toHaveAttribute('data-kod', 'FRS-0003');
    // Seçim adresteyse yönlendirici "page" yazar. Adreste değilse görünüm "true" yazar.
    await expect(secili).toHaveAttribute('aria-current', /^(true|page)$/);
    // Seçili fırsatın taşıma düğmesi ekrandaki tek ana düğmedir.
    expect(await anaDugmeSayisi(page)).toBe(1);
    await page.goBack();
    await expect(
      ayrinti.getByRole('heading', { name: 'Demirtaş Lojistik başlangıç paketi' }),
    ).toBeVisible();
  });

  test('takvim ızgarası bugünü yazıyla gösterir ve gün düğmesi o günün işlerine götürür', async ({
    page,
  }) => {
    await ac(page, '/crm/firsatlar?gorunum=takvim', { rol: 'ortak', genislik: MASAUSTU });
    const izgara = page.getByRole('table', { name: 'Ay takvimi' });
    await expect(izgara).toBeVisible();
    await expect(izgara.getByRole('columnheader')).toHaveText([
      'Pazartesi',
      'Salı',
      'Çarşamba',
      'Perşembe',
      'Cuma',
      'Cumartesi',
      'Pazar',
    ]);
    await expect(izgara.locator('td[data-bugun="evet"]')).toContainText('Bugün');
    await izgara.getByRole('button', { name: '25 Kasım 2026 Çarşamba günü 1 iş var' }).click();
    await expect(page.locator('#crm-gun-2026-11-25')).toBeFocused();
  });
});

/**
 * Kabul cümlesi: Her açık fırsat temel soruları cevaplar. Kullanıcı aday ekler, görüşme kaydeder,
 * görev ekler, adayı fırsata dönüştürür, kayıp nedenini seçer ve mükerrer kayıtları birleştirir.
 */
test.describe('CRM 320 piksel: olmazsa olmazlar', () => {
  test('yeni aday şemadan çizilen formla eklenir ve benzer kayıt yakalanır', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Yeni aday ekleyin' }).click();
    await expect(page.locator('h1')).toHaveText('Yeni aday');
    await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Deniz Aktaş');
    await page.getByRole('textbox', { name: /^Kurum/ }).fill('Aktaş Züccaciye');
    await page.getByRole('textbox', { name: /E-posta/ }).fill('aday02@ornek.test');
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await secenek(page, 'Fuar').click();
    // Açılır liste kapanırken yarı saydamdır. Denetim liste kapandıktan sonra yapılır.
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    // Şirketin kendi alanı da formdadır. Bu alan için ön yüz kodu yazılmadı.
    await expect(page.getByRole('spinbutton', { name: /Çalışan sayısı/ })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    expect(await anaDugmeSayisi(page)).toBe(0);
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await expect(page.getByText('Benzer kayıt var')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mehmet Öztürk kaydını açın' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Ad ve soyad/ })).toHaveValue('Deniz Aktaş');
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Yine de yeni aday ekleyin' }).click();
    await expect(page.locator('h1')).toHaveText('Aday');
    await expect(page.getByRole('heading', { name: 'Deniz Aktaş' })).toBeVisible();
    await expect(page.getByText('Bu kaydı siz açtınız.')).toBeVisible();
  });

  test('görüşme kaydedilir, görev eklenir ve ikisi de sayfada görünür', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0007', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Görüşme kaydedin' }).click();
    const gorusme = page.getByRole('dialog', { name: 'Görüşme kaydı' });
    await expect(gorusme).toBeVisible();
    await gorusme.getByRole('textbox', { name: /Görüşmede ne oldu/ }).fill('Katalog istedi.');
    await axeDenetle(page);
    await gorusme.getByRole('button', { name: 'Görüşmeyi kaydedin' }).click();
    await expect(page.getByText('Görüşmeyi kaydettiniz.')).toBeVisible();
    await expect(gorusme).toBeHidden();
    await expect(page.getByText('Katalog istedi.')).toBeVisible();
    await expect(page.getByText('Telefonla görüştünüz.')).toBeVisible();

    await page.getByRole('button', { name: 'Görev ekleyin' }).click();
    const gorev = page.getByRole('dialog', { name: 'Yeni görev' });
    await gorev
      .getByRole('textbox', { name: /^Görev\b/ })
      .first()
      .fill('Kataloğu gönderin.');
    const gun = gorev.getByRole('textbox', { name: /Görevin günü/ });
    // Kullanıcı günü takvimden seçer. Test, açılan ayın ilk gününe dokunur.
    await gun.click();
    await page
      .locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-cell-in-view')
      .first()
      .click();
    await expect(gun).not.toHaveValue('');
    await gorev.getByRole('button', { name: 'Görevi ekleyin' }).click();
    await expect(page.getByText('Görevi eklediniz.')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Kataloğu gönderin\./ })).toBeVisible();
  });

  test('aday fırsata dönüştürülür ve fırsat sayfası açılır', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0003', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Fırsata dönüştürün' }).click();
    const cekmece = page.getByRole('dialog', { name: 'Adayı fırsata dönüştürün' });
    await expect(cekmece.getByRole('textbox', { name: /Fırsatın adı/ })).toHaveValue(
      'Şahin Ev Tekstili',
    );
    await cekmece.getByRole('spinbutton', { name: /Tutar/ }).fill('75000');
    await cekmece.getByRole('button', { name: 'Fırsatı açın' }).click();
    await expect(page.locator('h1')).toHaveText('Fırsat');
    await expect(
      page.getByRole('heading', { name: 'Şahin Ev Tekstili', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Bu fırsatın tutarı 75.000 ₺.')).toBeVisible();
    await expect(
      page.getByText('Müşterinin ihtiyacı şu: İki mağazasını tek yerden yönetmek istiyor.'),
    ).toBeVisible();
  });

  test('fırsat temel soruları cevaplar ve eksik bilgiyi söyler', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002', { rol: 'ortak' });
    await expect(page.getByText('Bu fırsatta eksik bilgi var')).toBeVisible();
    await expect(page.getByText('Müşterinin ihtiyacını yazın.')).toBeVisible();
    await expect(page.getByText('Bir görüşme kaydedin.')).toBeVisible();
    const ozet = page.getByRole('region', { name: 'Fırsatın özeti' });
    for (const soru of [
      'Müşteri kim?',
      'İlgili kişi kim?',
      'Müşterinin ihtiyacı ne?',
      'Satış temsilcisi kim?',
      'Satış hangi aşamada?',
      'Satış tutarı ne kadar?',
      'Son görüşmede ne oldu?',
      'Sıradaki iş ne?',
      'Ne zaman yapılacak?',
      'Satış kazanıldı mı?',
    ]) {
      await expect(ozet.getByText(soru, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Bu fırsatın beklenen değeri 8.400 ₺.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('fırsat kaybedilirken kayıp nedeni sorulur ve özette görünür', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002', { rol: 'ortak' });
    await page.getByRole('combobox', { name: 'Fırsatın aşamasını seçin' }).click();
    await secenek(page, 'Kaybedildi').click();
    const cekmece = page.getByRole('dialog', { name: 'Kayıp nedeni' });
    await expect(cekmece.getByText('Fırsatı kaybedildi yapmak için nedenini seçin.')).toBeVisible();
    await cekmece.getByRole('combobox', { name: /Fırsat neden kaybedildi/ }).click();
    await secenek(page, 'Rakibi seçti').click();
    await cekmece.getByRole('button', { name: 'Fırsatı kaybedildi yapın' }).click();
    await expect(page.getByText('Bu fırsatı kaybettiniz.')).toBeVisible();
    const ozet = page.getByRole('region', { name: 'Fırsatın özeti' });
    await expect(ozet.getByText('Neden kaybedildi?')).toBeVisible();
    await expect(ozet.getByText('Rakibi seçti')).toBeVisible();
    await expect(page.getByText('Bu fırsatta eksik bilgi var')).toHaveCount(0);
  });

  test('kurum sayfası bağlı kayıtların geçmişini tek akışta gösterir', async ({ page }) => {
    await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'ortak' });
    const gecmis = page.getByRole('region', { name: 'Geçmiş' });
    await expect(gecmis.getByText('Akın Mobilya yıllık paket kaydı').first()).toBeVisible();
    await expect(gecmis.getByText('Selin Akın kaydı').first()).toBeVisible();
    await expect(gecmis.getByText('Sabah saatlerinde aranmak istiyor.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('mükerrer kayıtlar onayla birleştirilir', async ({ page }) => {
    await ac(page, '/crm/kurumlar', { rol: 'ag-lideri' });
    await page.getByRole('link', { name: 'Mükerrer kayıtları görün' }).click();
    await expect(page.locator('h1')).toHaveText('Mükerrer kayıtlar');
    const gruplar = page.getByRole('list', { name: 'Mükerrer kayıt grupları' }).locator('> li');
    await expect(gruplar).toHaveCount(2);
    await page
      .getByRole('button', { name: 'Ege Ambalaj A.Ş. kaydını Ege Ambalaj kaydıyla birleştirin' })
      .click();
    await expect(page.getByText('Bu işlem geri alınmaz')).toBeVisible();
    await expect(
      page.getByText(
        'Sistem Ege Ambalaj A.Ş. kaydını siler. Notlarını ve fırsatlarını Ege Ambalaj kaydına taşır.',
      ),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Kayıtları birleştirin' }).click();
    await expect(page.getByText('Kayıtları birleştirdiniz.')).toBeVisible();
    await expect(gruplar).toHaveCount(1);
  });

  test('ortağın mükerrer kaydı yoksa bunu söyler', async ({ page }) => {
    await ac(page, '/crm/mukerrerler', { rol: 'ortak' });
    await expect(page.getByText('Mükerrer kayıt yok.')).toBeVisible();
    await yerlesimiDenetle(page);
  });
});

test.describe('CRM 320 piksel: rapor ve teklif', () => {
  test('ortak satış raporunda hat değerini, tahmini ve kayıp nedenini okur', async ({ page }) => {
    await ac(page, '/crm/raporlar', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Satış raporu');
    await expect(page.getByText('4 açık fırsatınız var.')).toBeVisible();
    await expect(page.getByText('Açık fırsatların toplamı 330.500 ₺.')).toBeVisible();
    await expect(page.getByText('Bu fırsatların beklenen değeri 172.000 ₺.')).toBeVisible();
    await expect(page.getByText('Kapanan fırsatların %50 kadarını kazandınız.')).toBeVisible();
    const aylar = page.getByRole('list', { name: 'Aylara göre tahmin' }).locator('> li');
    await expect(aylar).toHaveCount(2);
    await expect(aylar.first().getByText('Bu ayın beklenen değeri 150.800 ₺.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sorumlu performansı' })).toBeVisible();
    await expect(page.getByText('Bu neden 1 fırsat kaybettirdi.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('yönetim ekibi raporda projenin bütün sorumlularını görür', async ({ page }) => {
    await ac(page, '/crm/raporlar', { rol: 'sahip' });
    await expect(page.getByText('Projede 7 açık fırsat var.')).toBeVisible();
    await expect(
      page.getByText('Ortaklar kapanan fırsatların %66,67 kadarını kazandı.'),
    ).toBeVisible();
    await expect(page.getByText('Kazanma oranı')).toHaveCount(3);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('teklif hazırlanır, sunucu toplamı hesaplar ve teklif gönderildi yapılır', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'ortak' });
    const teklifler = page.getByRole('list', { name: 'Teklifler' }).locator('> li');
    await expect(teklifler).toHaveCount(1);
    await expect(teklifler.first().getByText('Gönderildi')).toBeVisible();
    await page.getByRole('link', { name: 'Teklif hazırlayın' }).click();
    await expect(page).toHaveURL(/\/crm\/firsatlar\/FRS-0001\/teklif$/);
    await expect(page.locator('h1')).toHaveText('Yeni teklif');
    await expect(page.getByText('Ürün seçince hesap burada görünür.')).toBeVisible();

    await page.getByRole('button', { name: 'Satır ekleyin' }).click();
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await secenek(page, 'Mağaza paketi \\(yıllık\\)').click();
    await page.getByRole('spinbutton', { name: 'Miktar' }).fill('2');
    await page.getByRole('spinbutton', { name: 'İskonto yüzdesi' }).fill('10');

    const hesap = page.getByRole('region', { name: 'Teklif kalemleri, yatay kayar' });
    await expect(hesap.getByRole('row', { name: /Mağaza paketi/ })).toContainText('103.680 ₺');
    await expect(page.getByText('Genel toplam', { exact: true })).toBeVisible();
    await expect(page.locator('dd', { hasText: '103.680 ₺' })).toBeVisible();
    // Açılır liste kapanırken yarı saydamdır. Denetim liste kapandıktan sonra yapılır.
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    // Şema formunun gönder düğmesi katalog işareti taşımaz. Bu yüzden sınıfla sayılır.
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Teklifi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003$/);
    await expect(page.getByRole('heading', { name: 'TKL-0003 numaralı teklif' })).toBeVisible();
    await expect(page.getByText('Teklif Akın Mobilya adlı kuruma hazırlandı.')).toBeVisible();
    await expect(page.getByText('Teklifin genel toplamı 103.680 ₺.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Teklifi gönderildi yapın' }).click();
    await expect(page.getByText('Teklifin durumunu “Gönderildi” yaptınız.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Teklifi kabul edildi yapın' })).toBeVisible();

    await page.getByRole('link', { name: 'Fırsata dönün' }).click();
    await expect(page.getByRole('list', { name: 'Teklifler' }).locator('> li')).toHaveCount(2);
    await expect(page.getByText('Teklif hazırladınız.')).toBeVisible();
  });

  test('yazdırmada menüler basılmaz, teklif basılır', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak' });
    await expect(page.getByRole('heading', { name: 'TKL-0001 numaralı teklif' })).toBeVisible();
    // Kâğıt A4 boyundadır. Bu yüzden ölçüm A4 genişliğinde yapılır.
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('navigation').first()).toBeHidden();
    await expect(page.getByRole('heading', { name: 'TKL-0001 numaralı teklif' })).toBeVisible();
    // Kâğıtta düğme ve geri bağlantısı olmaz. Tablo kutusundan taşmaz.
    await expect(page.getByRole('button', { name: 'Teklifi yazdırın' })).toBeHidden();
    await expect(page.getByRole('link', { name: 'Fırsata dönün' })).toBeHidden();
    const kutu = page.getByRole('region', { name: 'Teklif kalemleri, yatay kayar' });
    expect(await kutu.evaluate((oge) => oge.scrollWidth <= oge.clientWidth)).toBe(true);
    await expect(kutu.getByRole('columnheader', { name: 'Toplam' })).toBeVisible();
    await expect(page.getByText('Bu ekranda örnek veri var')).toBeVisible();
  });

  test('kalem silinince eski hesap ekranda kalmaz', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0001/teklif', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Satır ekleyin' }).click();
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await secenek(page, 'Başlangıç paketi \\(yıllık\\)').click();
    await expect(page.getByRole('status').filter({ hasText: 'Teklifin genel toplamı' })).toHaveText(
      'Teklifin genel toplamı 28.800 ₺.',
    );
    await page.getByRole('button', { name: '1. satırı silin' }).click();
    await expect(page.getByText('Ürün seçince hesap burada görünür.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Teklif kalemleri, yatay kayar' })).toHaveCount(
      0,
    );
  });

  test('kapalı fırsata teklif hazırlanmaz', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0004/teklif', { rol: 'ortak' });
    await expect(
      page.getByText('Bu fırsat kapandı. Kapalı fırsata teklif hazırlanmaz.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Teklifi kaydedin' })).toHaveCount(0);
    await ac(page, '/crm/firsatlar/FRS-0007/teklif', { rol: 'ortak' });
    await expect(page.getByText('Bu kayıt bulunamadı.')).toBeVisible();
  });

  test('başka ortağın teklifi bulunamadı görünür', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0002', { rol: 'ortak' });
    await expect(page.getByText('Bu kayıt bulunamadı.')).toBeVisible();
  });
});

test.describe('CRM masaüstü: rapor ve teklif', () => {
  test('rapor masaüstünde tabloyla açılır ve erişilebilir', async ({ page }) => {
    await ac(page, '/crm/raporlar', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByRole('columnheader', { name: 'Kazanma oranı' })).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(4);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('teklif sayfası masaüstünde kalemleri ve toplamı gösterir', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak', genislik: MASAUSTU });
    await expect(page.getByText('Teklifin genel toplamı 115.200 ₺.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('navigation', { name: 'Ana menü' })).toBeHidden();
  });
});

test.describe('CRM 320 piksel: e-posta', () => {
  test.beforeEach(async ({ page }) => {
    // Önizlemedeki logo dış adrestedir. Test dış ağa bağlı kalmasın diye istek kesilir.
    await page.route('https://www.segika.com/**', (rota) => rota.abort());
  });

  test('ortak adayına tanıtım e-postasını önizler ve gönderir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Tanıtım e-postası hazırlayın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0001\/eposta$/);
    await expect(page.locator('h1')).toHaveText('Tanıtım e-postası');
    await expect(
      page.getByText('E-posta Ayşe Korkmaz adlı kişiye gidecek. Adresi aday01@ornek.test.'),
    ).toBeVisible();
    await expect(page.getByText('Konu: Müşterilerinizin SGK teşvikleri tek panelde')).toBeVisible();
    const cerceve = page.frameLocator('iframe[title="E-postanın önizlemesi"]');
    await expect(cerceve.getByText('Sayın Ayşe Korkmaz,')).toBeVisible();
    await expect(cerceve.getByText('Bu notu Korkmaz Züccaciye için hazırladık.')).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');

    await page.getByRole('combobox', { name: 'Kime yazıyorsunuz?' }).click();
    await secenek(page, 'İK çalışanı').click();
    await expect(
      page.getByText('Konu: Sağlık raporu ve İŞKUR işleri için kısa bir not'),
    ).toBeVisible();
    await page.getByRole('textbox', { name: 'Konu satırı' }).fill('Kısa bir tanışma notu');
    await expect(page.getByText('Konu: Kısa bir tanışma notu')).toBeVisible();

    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    await expect(
      page.getByText(
        'E-postayı gönderim kuyruğuna aldık. Örnek sunucu e-postayı gerçekten göndermez.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'E-postayı gönderin' })).toBeDisabled();
    await page.getByRole('link', { name: 'Adaya dönün' }).click();
    await expect(page.getByText('E-posta gönderdiniz.')).toBeVisible();
  });

  test('taslak teklif e-postayla gönderilir ve teklif gönderildi olur', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/firsatlar/FRS-0001/teklif', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Satır ekleyin' }).click();
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await secenek(page, 'Başlangıç paketi \\(yıllık\\)').click();
    await page.getByRole('button', { name: 'Teklifi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003$/);
    await page.getByRole('button', { name: 'Teklifi e-postayla gönderin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003\/eposta$/);
    await expect(page.getByText('Konu: Fiyat teklifiniz (TKL-0003)')).toBeVisible();
    await expect(page.getByText('Teklif-TKL-0003.pdf')).toBeVisible();
    const belge = page.frameLocator('iframe[title="Teklif belgesinin önizlemesi"]');
    await expect(belge.getByText('Sayın Selin Akın,')).toBeVisible();
    // Belgede genel toplam iki yerde yazar: özet sayfasında ve hesap sayfasında.
    await expect(belge.getByText('Genel toplam').first()).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    await expect(page.getByText(/E-postayı gönderim kuyruğuna aldık\./)).toBeVisible();
    await page.getByRole('link', { name: 'Teklife dönün' }).click();
    await expect(page.getByText('Gönderildi', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Teklifi kabul edildi yapın' })).toBeVisible();
  });

  test('örnek sunucu PDF üretemediğini cümleyle söyler', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Teklifi PDF olarak indirin' }).click();
    await expect(
      page.getByText('Örnek sunucu PDF üretmez. PDF gerçek sunucuda hazırlanır.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
  });

  test('işletme sahibi e-posta ayarını kaydeder, anahtar ekranda kalmaz ve bağlantı sınanır', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/eposta', { rol: 'sahip' });
    await expect(page.locator('h1')).toHaveText('E-posta ayarları');
    await expect(page.getByText('E-posta gönderimi hazır.')).toBeVisible();
    await expect(page.getByText('Mailgun API anahtarı kayıtlı değil.')).toBeVisible();
    await expect(
      page.getByText('POST https://api.mailgun.net/v3/mg.ornek.test/messages'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    const anahtar = page.getByLabel('Mailgun API anahtarı', { exact: true });
    await expect(anahtar).toHaveAttribute('type', 'password');
    await anahtar.fill('key-ornek-gizli-deger');
    await page.getByRole('textbox', { name: 'Mailgun alan adı' }).fill('mg.segika.test');
    await page.getByRole('button', { name: 'Ayarları kaydedin' }).click();
    await expect(page.getByText('Ayarları kaydettiniz.')).toBeVisible();
    await expect(page.getByText('Mailgun API anahtarı kayıtlı.', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Mailgun API anahtarı', { exact: true })).toHaveValue('');
    await expect(
      page.getByText('POST https://api.mailgun.net/v3/mg.segika.test/messages'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Bağlantıyı sınayın' }).click();
    await expect(page.getByText('Bağlantı sınaması geçti.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Sınama adımları' }).locator('> li')).toHaveCount(
      3,
    );
  });

  test('ortak e-posta ayarlarını göremez', async ({ page }) => {
    await ac(page, '/crm/ayarlar/eposta', { rol: 'ortak' });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ayarları kaydedin' })).toHaveCount(0);
  });
});

test.describe('CRM 320 piksel: imza ve teklif belgesi', () => {
  test('kullanıcı imzasını düzenler ve teklif belgesi yeni imzayı gösterir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/teklifler/TKL-0001/eposta', { rol: 'ortak' });
    const belge = page.frameLocator('iframe[title="Teklif belgesinin önizlemesi"]');
    await expect(belge.getByText('Fiyat Teklifi', { exact: true })).toBeVisible();
    await expect(belge.getByText('Akın Mobilya için hazırlandı.')).toBeVisible();
    await page.getByRole('button', { name: 'İmzanızı düzenleyin' }).click();
    await page.getByRole('textbox', { name: 'Unvanınız' }).fill('Kıdemli satış danışmanı');
    await page.getByRole('textbox', { name: 'Telefonunuz' }).fill('0 (532) 000 00 00');
    await page.getByRole('button', { name: 'İmzayı kaydedin' }).click();
    await expect(page.getByText('İmzanızı kaydettiniz.')).toBeVisible();
    await expect(belge.getByText('Kıdemli satış danışmanı')).toBeVisible();
    await expect(belge.getByText('0 (532) 000 00 00')).toBeVisible();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
  });
});

test.describe('CRM masaüstü: e-posta', () => {
  test('e-posta sayfası ve ayarlar masaüstünde taşmaz ve erişilebilir', async ({ page }) => {
    await page.route('https://www.segika.com/**', (rota) => rota.abort());
    await ac(page, '/crm/teklifler/TKL-0001/eposta', { rol: 'ortak', genislik: MASAUSTU });
    await expect(page.getByText('Teklif-TKL-0001.pdf')).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await ac(page, '/crm/ayarlar/eposta', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByRole('link', { name: 'E-posta ayarları' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM 320 piksel: dışa aktarma', () => {
  test('ortak aday listesini CSV dosyası olarak indirir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    const indirme = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Listeyi dışa aktarın' }).click();
    const dosya = await indirme;
    expect(dosya.suggestedFilename()).toBe('adaylar.csv');
    await expect(page.getByText('Dosyayı indirdiniz. Dosya Excel ile açılır.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  for (const [yol, ad] of [
    ['/crm/firsatlar', 'firsatlar.csv'],
    ['/crm/kisiler', 'kisiler.csv'],
    ['/crm/kurumlar', 'kurumlar.csv'],
  ] as const) {
    test(`${yol} listesi ${ad} dosyasını indirir`, async ({ page }) => {
      await ac(page, yol, { rol: 'ortak' });
      const indirme = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Listeyi dışa aktarın' }).click();
      expect((await indirme).suggestedFilename()).toBe(ad);
      await yerlesimiDenetle(page);
    });
  }
});

test.describe('CRM 320 piksel: ana ve alt kurum', () => {
  test('ortak kurumu üst kuruma bağlar ve üst kurumda alt kurumu görür', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kurumlar/KRM-0002', { rol: 'ortak' });
    await expect(page.getByText('Bu kurum başka bir kuruma bağlı değil.')).toBeVisible();
    await page.getByRole('button', { name: 'Üst kurumu seçin' }).click();
    await page.getByRole('combobox', { name: 'Bu kurum hangi kuruma bağlı?' }).click();
    await secenek(page, 'Akın Mobilya').click();
    await page.getByRole('button', { name: 'Üst kurumu kaydedin' }).click();
    await expect(page.getByText('Bu kurum Akın Mobilya adlı kuruma bağlıdır.')).toBeVisible();
    await expect(page.getByText('Üst kurumu kaydettiniz.')).toBeVisible();
    // Çekmece ve açılır liste kapanırken yarı saydamdır. Denetim kapandıktan sonra yapılır.
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Akın Mobilya kurumunu açın' }).click();
    await expect(page).toHaveURL(/\/crm\/kurumlar\/KRM-0001$/);
    const altlar = page.getByRole('list', { name: 'Bağlı kurumlar' }).locator('> li');
    await expect(altlar).toHaveCount(1);
    await yerlesimiDenetle(page);
  });
});

test.describe('CRM 320 piksel: bütün kayıtlarda arama', () => {
  test('ortak tek aramayla kurumu, kişiyi ve fırsatı bulur, kaydı açar ve geri döner', async ({
    page,
  }) => {
    await ac(page, '/crm/ara', { rol: 'ortak' });
    await expect(page.getByText('Aramak için en az 2 harf yazın.')).toBeVisible();
    const kutu = page.getByRole('searchbox').or(page.getByRole('textbox')).first();
    await kutu.fill('akın');
    await kutu.press('Enter');
    await expect(page).toHaveURL(/\/crm\/ara\?ara=ak/);
    await expect(page.getByText('4 kayıt bulundu.')).toBeVisible();
    const sonuclar = page.getByRole('list', { name: 'Arama sonuçları' }).locator('> li');
    await expect(sonuclar).toHaveCount(4);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Akın Mobilya', exact: true }).click();
    await expect(page).toHaveURL(/\/crm\/kurumlar\/KRM-0001$/);
    await page.goBack();
    await expect(sonuclar).toHaveCount(4);
  });

  test('bulamayınca bunu söyler', async ({ page }) => {
    await ac(page, '/crm/ara?ara=zzzz', { rol: 'ortak' });
    await expect(page.getByText('Bu aramaya uyan kayıt yok.')).toBeVisible();
  });
});

test.describe('CRM 320 piksel: içe aktarma', () => {
  test('ortak CSV dosyasıyla aday ekler, benzeri olan satır eklenmez', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Adayları içe aktarın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ice-aktar$/);
    await expect(page.locator('h1')).toHaveText('Adayları içe aktarın');
    await page.getByLabel('CSV dosyası', { exact: true }).setInputFiles({
      name: 'adaylar.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        '\ufeffAd;Kurum;Telefon;E-posta\r\nDeniz Aktaş;Aktaş Züccaciye;;deniz@aktas.test\r\nAyşe Korkmaz;Korkmaz Züccaciye;;aday01@ornek.test\r\n',
        'utf8',
      ),
    });
    await expect(page.getByText('"adaylar.csv" dosyasını seçtiniz.')).toBeVisible();
    await expect(page.getByText('1 aday eklenecek.')).toBeVisible();
    await expect(page.getByText('1 satırın benzeri var. Bu satırlar eklenmeyecek.')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Dosyanın satırları' }).locator('> li'),
    ).toHaveCount(2);
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('combobox', { name: 'Bu adaylar nereden geldi?' }).click();
    await secenek(page, 'Fuar').click();
    await page.getByRole('button', { name: 'Adayları ekleyin' }).click();
    await expect(page.getByText('1 adayı eklediniz. 1 satır eklenmedi.')).toBeVisible();
    await page.getByRole('link', { name: 'Aday listesini açın' }).click();
    await expect(page.getByRole('heading', { name: 'Deniz Aktaş' })).toBeVisible();
  });
});

/**
 * Kabul cümlesi: Kullanıcı aday, fırsat, kişi ve kurum kaydına dosya ekler. Dosyayı indirir ve
 * onaylayarak siler. Sunucu dosyanın boyutunu ve türünü denetler.
 */
test.describe('CRM 320 piksel: dosya ekleri', () => {
  test('ortak adayına dosya ekler, dosyayı indirir ve onaylayarak siler', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak' });
    const bolum = page.getByRole('region', { name: 'Dosyalar' });
    await expect(bolum.getByText('Bu kayıtta dosya yok.')).toBeVisible();
    await expect(bolum.getByText(/^Dosya en çok 10 MB olabilir\./)).toBeVisible();
    await bolum.getByLabel('Eklenecek dosya', { exact: true }).setInputFiles({
      name: 'Fiyat listesi.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 ornek', 'utf8'),
    });
    await expect(bolum.getByText('"Fiyat listesi.pdf" dosyasını eklediniz.')).toBeVisible();
    const satir = bolum.getByRole('list', { name: 'Dosyalar' }).locator('> li');
    await expect(satir).toHaveCount(1);
    await expect(satir.getByRole('heading', { name: 'Fiyat listesi.pdf' })).toBeVisible();
    await expect(satir.getByText('Dosya 14 bayt boyutunda.')).toBeVisible();
    await expect(
      satir.getByText('Bu dosyayı 18 Kasım 2026 Çarşamba günü siz eklediniz.'),
    ).toBeVisible();
    await expect(page.getByText('Dosya eklediniz.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    const indirme = page.waitForEvent('download');
    await satir.getByRole('button', { name: 'Dosyayı indirin' }).click();
    expect((await indirme).suggestedFilename()).toBe('Fiyat listesi.pdf');

    await satir.getByRole('button', { name: 'Dosyayı silin' }).click();
    await expect(
      satir.getByText('"Fiyat listesi.pdf" dosyası silinecek. Silinen dosya geri gelmez.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await satir.getByRole('button', { name: 'Vazgeçin' }).click();
    await expect(satir).toHaveCount(1);
    await satir.getByRole('button', { name: 'Dosyayı silin' }).click();
    await satir.getByRole('button', { name: 'Evet, dosyayı silin' }).click();
    await expect(bolum.getByText('"Fiyat listesi.pdf" dosyasını sildiniz.')).toBeVisible();
    await expect(bolum.getByText('Bu kayıtta dosya yok.')).toBeVisible();
  });

  test('izinsiz dosya türünü sunucunun cümlesiyle reddeder', async ({ page }) => {
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak' });
    const bolum = page.getByRole('region', { name: 'Dosyalar' });
    await bolum.getByLabel('Eklenecek dosya', { exact: true }).setInputFiles({
      name: 'kur.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('MZ', 'utf8'),
    });
    await expect(
      bolum.getByText(
        'Bu dosya türü eklenemez. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ya da TXT dosyası seçin.',
      ),
    ).toBeVisible();
    await expect(bolum.getByText('Bu kayıtta dosya yok.')).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('fırsat ve kurum sayfasında dosyalar bölümü vardır', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'ortak' });
    const satir = page
      .getByRole('region', { name: 'Dosyalar' })
      .getByRole('list', { name: 'Dosyalar' })
      .locator('> li');
    await expect(satir).toHaveCount(1);
    await expect(satir.getByRole('heading', { name: 'Kesif-notlari.txt' })).toBeVisible();
    await yerlesimiDenetle(page);
    await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'ortak' });
    await expect(
      page.getByRole('region', { name: 'Dosyalar' }).getByText('Bu kayıtta dosya yok.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
  });
});

test.describe('CRM masaüstü: dosya ekleri', () => {
  test('yönetim ekibi ortağın dosyasını görür, ekran taşmaz ve erişilebilir', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'sahip', genislik: MASAUSTU });
    const bolum = page.getByRole('region', { name: 'Dosyalar' });
    await expect(bolum.getByRole('heading', { name: 'Kesif-notlari.txt' })).toBeVisible();
    await expect(bolum.getByText(/bu dosyayı 10 Kasım 2026 Salı günü ekledi\.$/)).toBeVisible();
    await expect(bolum.getByRole('button', { name: 'Dosyayı silin' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM masaüstü: sürükle bırak pano', () => {
  test('fırsat fareyle başka aşamaya sürüklenir ve sunucu taşır', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByText('Fırsatı fareyle başka aşamanın üstüne sürükleyip bırakabilirsiniz.'),
    ).toBeVisible();
    const gorusme = page.locator('section[data-asama="gorusme"]');
    const teklif = page.locator('section[data-asama="teklif"]');
    await expect(gorusme.locator('li[data-kod]')).toHaveCount(2);
    const kart = gorusme.locator('li[data-kod]').first();
    const kod = await kart.getAttribute('data-kod');
    await expect(kart).toHaveAttribute('draggable', 'true');
    await kart.dragTo(teklif);
    await expect(page.getByText('Fırsatı “Teklif” aşamasına taşıdınız.')).toBeVisible();
    await expect(teklif.locator(`li[data-kod="${kod}"]`)).toHaveCount(1);
    await expect(gorusme.locator('li[data-kod]')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('sunucu taşımayı reddederse kullanıcı sunucunun cümlesini görür', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: MASAUSTU });
    const kart = page.locator('section[data-asama="gorusme"] li[data-kod]').first();
    await kart.dragTo(page.locator('section[data-asama="kaybedildi"]'));
    await expect(page.getByText('Kayıp nedenini seçin.')).toBeVisible();
    await expect(page.locator('section[data-asama="gorusme"] li[data-kod]')).toHaveCount(2);
  });

  test('telefonda kartlar sürüklenmez, pano yine çalışır', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak' });
    const kart = page.locator('section[data-asama="gorusme"] li[data-kod]').first();
    await expect(kart).toBeVisible();
    await expect(kart).not.toHaveAttribute('draggable', 'true');
  });
});

/**
 * Kabul cümlesi: İşletme sahibi aday formuna alan ekler, alanı düzenler ve kapatır.
 * Aday formu yeni alanı kendiliğinden gösterir. Ön yüzde alan için kod yazılmaz.
 */
test.describe('CRM 320 piksel: özel alanlar', () => {
  test('işletme sahibi alan ekler ve alan yeni aday formunda görünür', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    await expect(page.locator('h1')).toHaveText('Özel alanlar');
    await expect(page.getByText('Aday formunda 2 özel alan açık.')).toBeVisible();
    const alanlar = page.getByRole('list', { name: 'Özel alanlar' }).locator('> li');
    await expect(alanlar).toHaveCount(2);
    await expect(
      alanlar.nth(1).getByText('Seçenekleri şunlardır: Başlangıç, Mağaza, Kurumsal.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Yeni alan ekleyin' }).click();
    await page.getByRole('textbox', { name: 'Alanın adı' }).fill('Bölge');
    await page.getByRole('combobox', { name: 'Alanın türü' }).click();
    await secenek(page, 'Seçim').click();
    await page.getByRole('button', { name: 'Alanı ekleyin' }).click();
    await expect(
      page.getByText('Seçim alanı için en az 2 seçenek yazın. Her seçeneği ayrı satıra yazın.'),
    ).toBeVisible();
    await page.getByRole('textbox', { name: 'Seçenekler' }).fill('Marmara\nEge');
    await page.getByRole('button', { name: 'Alanı ekleyin' }).click();
    await expect(
      page.getByText('Alanı eklediniz. Alan artık aday formunda görünür.'),
    ).toBeVisible();
    await expect(alanlar).toHaveCount(3);
    await expect(page.getByText('Aday formunda 3 özel alan açık.')).toBeVisible();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Örnek API durumu sayfa belleğindedir. Bu yüzden form menüden, sayfa yenilenmeden açılır.
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page
      .getByRole('navigation', { name: 'Diğer sayfalar' })
      .getByRole('link', { name: 'Adaylar', exact: true })
      .click();
    await page.getByRole('button', { name: 'Yeni aday ekleyin' }).click();
    await expect(page.getByRole('combobox', { name: 'Bölge' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Bölge' }).click();
    await expect(secenek(page, 'Ege')).toBeVisible();
  });

  test('işletme sahibi alanı düzenler, kapatır ve yeniden açar', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    const ilk = page.getByRole('list', { name: 'Özel alanlar' }).locator('> li').first();
    await ilk.getByRole('button', { name: 'Alanı düzenleyin' }).click();
    const ad = page.getByRole('textbox', { name: 'Alanın adı' });
    await expect(ad).toHaveValue('Çalışan sayısı');
    await ad.fill('Personel sayısı');
    await page.getByRole('button', { name: 'Alanı kaydedin' }).click();
    await expect(page.getByText('Alanı kaydettiniz.')).toBeVisible();
    await expect(ilk.getByRole('heading', { name: 'Personel sayısı' })).toBeVisible();
    await ilk.getByRole('button', { name: 'Alanı kapatın' }).click();
    await expect(
      page.getByText('Alanı kapattınız. Alan artık aday formunda görünmez.'),
    ).toBeVisible();
    await expect(ilk.getByText('Kapalı', { exact: true })).toBeVisible();
    await expect(page.getByText('Aday formunda 1 özel alan açık.')).toBeVisible();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await ilk.getByRole('button', { name: 'Alanı açın' }).click();
    await expect(
      page.getByText('Alanı açtınız. Alan yeniden aday formunda görünür.'),
    ).toBeVisible();
  });

  test('ortak özel alan ekranını göremez', async ({ page }) => {
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'ortak' });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni alan ekleyin' })).toHaveCount(0);
  });
});

test.describe('CRM masaüstü: özel alanlar', () => {
  test('ekran masaüstünde taşmaz, erişilebilir ve menüde yer alır', async ({ page }) => {
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip', genislik: MASAUSTU });
    await expect(
      page
        .getByRole('navigation', { name: 'Ana menü' })
        .getByRole('link', { name: 'Özel alanlar', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('list', { name: 'Özel alanlar' }).locator('> li')).toHaveCount(2);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: Kullanıcı bildirimlerini okunmamış ve okunmuş olarak ayrı görür. Bildirimi okundu
 * yapar ve bildirimden kaydına gider. Sunucu günü gelen görevi hatırlatır.
 */
test.describe('CRM 320 piksel: bildirimler', () => {
  test('ortak hatırlatmalarını görür, birini okundu yapar ve kaydına gider', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/bildirimler', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Bildirimler');
    await expect(page.getByText('5 okunmamış bildiriminiz var.')).toBeVisible();
    const okunmamis = page.getByRole('list', { name: 'Okunmamış bildirimler' }).locator('> li');
    const okunmus = page.getByRole('list', { name: 'Okunmuş bildirimler' }).locator('> li');
    await expect(okunmamis).toHaveCount(5);
    await expect(okunmus).toHaveCount(1);
    await expect(
      okunmamis.first().getByText('“Sözleşme taslağını gönderin.” görevinin günü bugün.'),
    ).toBeVisible();
    await expect(okunmamis.first().getByText('18 Kasım 2026 Çarşamba')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await okunmamis.first().getByRole('button', { name: 'Okundu yapın' }).click();
    await expect(page.getByText('Bildirimi okundu yaptınız.')).toBeVisible();
    await expect(page.getByText('4 okunmamış bildiriminiz var.')).toBeVisible();
    await expect(okunmamis).toHaveCount(4);
    await expect(okunmus).toHaveCount(2);

    await okunmamis.last().getByRole('link', { name: '“Mehmet Öztürk” kaydını açın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0002$/);
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk' })).toBeVisible();
    await page.goBack();
    await expect(okunmamis).toHaveCount(4);
  });

  test('ortak bütün bildirimleri okundu yapar', async ({ page }) => {
    await ac(page, '/crm/bildirimler', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Hepsini okundu yapın' }).click();
    await expect(page.getByText('Bütün bildirimleri okundu yaptınız.')).toBeVisible();
    await expect(page.getByText('Okunmamış bildiriminiz yok.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Okunmamış bildirimler' })).toHaveCount(0);
    await expect(
      page.getByRole('list', { name: 'Okunmuş bildirimler' }).locator('> li'),
    ).toHaveCount(6);
    expect(await anaDugmeSayisi(page)).toBe(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('bildirimi olmayan kullanıcı bunu okur', async ({ page }) => {
    await ac(page, '/crm/bildirimler', { rol: 'sahip' });
    await expect(page.getByText('Bildiriminiz yok.', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Görevinizin günü gelince burada hatırlatma görürsünüz.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
  });
});

test.describe('CRM masaüstü: bildirimler', () => {
  test('ekran masaüstünde taşmaz, erişilebilir ve menüde yer alır', async ({ page }) => {
    await ac(page, '/crm/bildirimler', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page
        .getByRole('navigation', { name: 'Ana menü' })
        .getByRole('link', { name: 'Bildirimler, 5 okunmamış', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Okunmamış bildirimler' }).locator('> li'),
    ).toHaveCount(5);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: İşletme sahibi kullanıcıların rolünü ve hesabını yönetir. Denetim kaydında kimin
 * ne yaptığını okur, kaydı süzer ve sayfalar. Sunucu son sahibi korur.
 */
test.describe('CRM 320 piksel: kullanıcılar', () => {
  test('işletme sahibi rolü değiştirir, hesabı kapatır ve son sahip korunur', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'sahip' });
    await expect(page.locator('h1')).toHaveText('Kullanıcılar');
    await expect(
      page.getByText('Projede 7 kullanıcı var. 1 kullanıcının hesabı kapalı.'),
    ).toBeVisible();
    const satirlar = page.getByRole('list', { name: 'Kullanıcılar' }).locator('> li');
    await expect(satirlar).toHaveCount(7);
    await expect(page.getByText('Bu hesap sizin hesabınız.')).toHaveCount(1);
    // Ekranın tek ana düğmesi "Kullanıcı davet edin" düğmesidir.
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Son sahibin rolü değişmez. Sunucunun cümlesi görünür.
    await page.getByRole('combobox', { name: 'Murat Bey adlı kullanıcının rolü' }).click();
    await secenek(page, 'Muhasebe').click();
    await expect(
      page.getByText(
        'Projede en az bir etkin sahip kalmalı. Önce başka bir kullanıcıyı sahip yapın.',
      ),
    ).toBeVisible();

    // İlk açılan liste kapanınca sayfada gizli kalır. Bu yüzden yalnız görünen seçenek seçilir.
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.getByRole('combobox', { name: 'Elif Aksoy adlı kullanıcının rolü' }).click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: /^Operasyon$/ })
      .click();
    await expect(
      page.getByText('Elif Aksoy adlı kullanıcının rolünü değiştirdiniz.'),
    ).toBeVisible();

    const elif = satirlar.filter({ hasText: 'Elif Aksoy' });
    await elif.getByRole('button', { name: 'Hesabı kapatın' }).click();
    await expect(page.getByText('Elif Aksoy adlı kullanıcının hesabını kapattınız.')).toBeVisible();
    await expect(elif.getByText('Kapalı', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Projede 7 kullanıcı var. 2 kullanıcının hesabı kapalı.'),
    ).toBeVisible();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Rol ve hesap değişikliği denetim kaydına yazılır. Kayıt menüden, sayfa yenilenmeden açılır.
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page
      .getByRole('navigation', { name: 'Diğer sayfalar' })
      .getByRole('link', { name: 'Denetim kaydı', exact: true })
      .click();
    await expect(page.locator('h1')).toHaveText('Denetim kaydı');
    const kayitlar = page.getByRole('list', { name: 'Denetim kaydı' }).locator('> li');
    await expect(
      kayitlar.first().getByText('Murat Bey Elif Aksoy adlı kullanıcının hesabını kapattı.'),
    ).toBeVisible();
    await expect(
      kayitlar.nth(1).getByText('Murat Bey Elif Aksoy adlı kullanıcının rolünü “Operasyon” yaptı.'),
    ).toBeVisible();
  });

  test('ortak kullanıcı ekranını ve denetim kaydını göremez', async ({ page }) => {
    await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'ortak' });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Kullanıcılar' })).toHaveCount(0);
    await ac(page, '/crm/ayarlar/denetim-kaydi', { rol: 'ortak' });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
  });
});

test.describe('CRM 320 piksel: denetim kaydı', () => {
  test('işletme sahibi kaydı okur, sayfalar ve süzer. Süzgeç adreste durur', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/denetim-kaydi', { rol: 'sahip' });
    await expect(page.getByText('30 kayıt bulundu. 3 sayfanın 1. sayfasındasınız.')).toBeVisible();
    const kayitlar = page.getByRole('list', { name: 'Denetim kaydı' }).locator('> li');
    await expect(kayitlar).toHaveCount(10);
    const ilk = kayitlar.first();
    await expect(
      ilk.getByText('Kerem Polat “Gül Aydın” adlı adayı Seda Özdemir adlı sorumluya atadı.'),
    ).toBeVisible();
    await expect(ilk.getByText('17 Kasım 2026 Salı, saat 16:40')).toBeVisible();
    await expect(
      ilk.getByText('İşlem “Gül Aydın” kaydında yapıldı. Kayıt kodu ADY-0005.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    const sayfalar = page.getByRole('navigation', { name: 'Sayfalar' });
    await expect(sayfalar.getByRole('link', { name: 'Önceki sayfa' })).toHaveCount(0);
    await sayfalar.getByRole('link', { name: 'Sonraki sayfa' }).click();
    await expect(page).toHaveURL(/\/crm\/ayarlar\/denetim-kaydi\?sayfa=2$/);
    await expect(page.getByText('30 kayıt bulundu. 3 sayfanın 2. sayfasındasınız.')).toBeVisible();
    await page.goBack();
    await expect(page.getByText('30 kayıt bulundu. 3 sayfanın 1. sayfasındasınız.')).toBeVisible();

    await page.getByRole('combobox', { name: 'Hangi işlemleri görmek istiyorsunuz?' }).click();
    await secenek(page, 'Ayar değişikliği').click();
    await expect(page).toHaveURL(/\/crm\/ayarlar\/denetim-kaydi\?eylem=ayar$/);
    await expect(page.getByText('1 kayıt bulundu. 1 sayfanın 1. sayfasındasınız.')).toBeVisible();
    await expect(kayitlar).toHaveCount(1);
    await expect(page.getByText('Murat Bey e-posta ayarlarını değiştirdi.')).toBeVisible();

    await page.getByRole('combobox', { name: 'Kimin işlemlerini görmek istiyorsunuz?' }).click();
    await secenek(page, 'Sibel Şahin').click();
    await expect(page.getByText('Bu süzgece uyan kayıt yok.')).toBeVisible();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(page).toHaveURL(/\/crm\/ayarlar\/denetim-kaydi$/);
    await expect(kayitlar).toHaveCount(10);
  });
});

test.describe('CRM masaüstü: yönetim ekranları', () => {
  test('kullanıcılar ve denetim kaydı masaüstünde taşmaz ve erişilebilir', async ({ page }) => {
    await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'sahip', genislik: MASAUSTU });
    const menu = page.getByRole('navigation', { name: 'Ana menü' });
    await expect(menu.getByRole('link', { name: 'Kullanıcılar', exact: true })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Denetim kaydı', exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Kullanıcılar' }).locator('> li')).toHaveCount(7);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/ayarlar/denetim-kaydi?sayfa=3', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByText('30 kayıt bulundu. 3 sayfanın 3. sayfasındasınız.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Önceki sayfa' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sonraki sayfa' })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: İşletme sahibi planını ve bitiş gününü okur, havaleyle yaptığı ödemeyi bildirir.
 * Sahip ya da muhasebe bildirimi onaylar. Onay bitiş gününü bir dönem uzatır. Kart bilgisi istenmez.
 */
test.describe('CRM 320 piksel: abonelik', () => {
  test('işletme sahibi planını okur, ödemesini bildirir ve onaylar', async ({ page }) => {
    test.setTimeout(120_000);
    // Örnek sunucunun günü 18 Kasım 2026 Çarşamba günüdür. Takvim de o ayı açsın diye saat sabitlenir.
    await page.clock.setFixedTime(new Date('2026-11-18T09:00:00+03:00'));
    await ac(page, '/crm/ayarlar/abonelik', { rol: 'sahip' });
    await expect(page.locator('h1')).toHaveText('Abonelik');
    await expect(
      page.getByText('Planınız Ekip planıdır. Bu plan en çok 10 kullanıcıya izin verir.'),
    ).toBeVisible();
    await expect(
      page.getByText('Aboneliğiniz etkin. Abonelik 30 Kasım 2026 Pazartesi günü biter.'),
    ).toBeVisible();
    await expect(page.getByText('Bu ekranda kart bilgisi istenmez.')).toBeVisible();
    const odemeler = page.getByRole('list', { name: 'Ödemeler' }).locator('> li');
    await expect(odemeler).toHaveCount(1);
    await expect(
      odemeler.getByText('Elif Aksoy ödemeyi 29 Ekim 2026 Perşembe günü onayladı.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Ödeme bildirin' }).click();
    const form = page.getByRole('dialog', { name: 'Ödeme bildirimi' });
    await expect(form).toBeVisible();
    const gun = form.getByRole('textbox', { name: /Ödeme günü/ });
    await gun.click();
    await page
      .locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-cell-in-view')
      .first()
      .click();
    await expect(gun).not.toHaveValue('');
    await form.getByRole('spinbutton', { name: /Ödediğiniz tutar/ }).fill('4500');
    await form.getByRole('textbox', { name: /Dekont numarası/ }).fill('2026-11-0107');
    await form.getByRole('button', { name: 'Bildirimi gönderin' }).click();
    await expect(page.getByText('Ödemeyi bildirdiniz. Bildirim onay bekliyor.')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(odemeler).toHaveCount(2);
    const yeni = odemeler.first();
    await expect(yeni.getByText('Onay bekliyor', { exact: true })).toBeVisible();
    await expect(
      yeni.getByText(
        'Murat Bey 1 Kasım 2026 Pazar günü 4.500 ₺ ödediğini bildirdi. Dekont numarası 2026-11-0107.',
      ),
    ).toBeVisible();
    await expect(page.getByText('1 ödeme bildirimi onay bekliyor.')).toBeVisible();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await yeni.getByRole('button', { name: 'Ödemeyi onaylayın' }).click();
    await expect(page.getByText('Ödemeyi onayladınız. Abonelik süresi uzadı.')).toBeVisible();
    await expect(
      page.getByText('Aboneliğiniz etkin. Abonelik 30 Aralık 2026 Çarşamba günü biter.'),
    ).toBeVisible();
    await expect(yeni.getByText('Onaylandı', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ödemeyi onaylayın' })).toHaveCount(0);
    await expect(page.getByText('1 ödeme bildirimi onay bekliyor.')).toHaveCount(0);
  });

  test('muhasebe aboneliği görür ama ödeme bildiremez', async ({ page }) => {
    await ac(page, '/crm/ayarlar/abonelik', { rol: 'muhasebe' });
    await expect(
      page.getByText(
        'Ödemeyi yalnız işletme sahibi bildirir. Siz bildirimi onaylar ya da reddedersiniz.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ödeme bildirin' })).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('ortak abonelik ekranını göremez', async ({ page }) => {
    await ac(page, '/crm/ayarlar/abonelik', { rol: 'ortak' });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Ödemeler' })).toHaveCount(0);
  });
});

test.describe('CRM masaüstü: abonelik', () => {
  test('ekran masaüstünde taşmaz, erişilebilir ve menüde yer alır', async ({ page }) => {
    await ac(page, '/crm/ayarlar/abonelik', { rol: 'sahip', genislik: MASAUSTU });
    await expect(
      page
        .getByRole('navigation', { name: 'Ana menü' })
        .getByRole('link', { name: 'Abonelik', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Ödeme aylık yapılır. Bir dönemin tutarı 4.500 ₺ olur.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: Ekip destek taleplerini tek listede görür. Talebi yanıtlar, iç not yazar, durumunu
 * değiştirir ve kayıt sayfasından yeni talep açar. Sırayı, süreyi ve geçişi sunucu belirler.
 */
test.describe('CRM 320 piksel: destek talepleri', () => {
  test('ortak taleplerini özetle görür, süzer ve panoya geçer', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/destek', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Destek talepleri');
    await expect(page.getByText('5 açık talep var.')).toBeVisible();
    await expect(page.getByText('3 talep yanıtınızı bekliyor.')).toBeVisible();
    await expect(page.getByText('1 talebin çözüm süresi geçti.')).toBeVisible();
    await expect(page.getByText('7 talep görünüyor.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Stok sayımı yanlış çıkıyor' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('combobox', { name: 'Kimin taleplerini görmek istiyorsunuz?' }).click();
    await secenek(page, 'Sorumlusu olmayan talepler').click();
    await expect(page).toHaveURL(/\/crm\/destek\?kapsam=atanmamis$/);
    await expect(page.getByText('1 talep görünüyor.')).toBeVisible();
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(page.getByText('7 talep görünüyor.')).toBeVisible();

    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.getByRole('combobox', { name: 'Talepleri nasıl görmek istiyorsunuz?' }).click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: /^Pano$/ })
      .click();
    await expect(page).toHaveURL(/\/crm\/destek\?gorunum=pano$/);
    const pano = page.getByRole('region', { name: 'Talep durumları' });
    await expect(pano.locator('section[data-asama="acik"] li[data-kod]')).toHaveCount(3);
    await expect(pano.getByText('Bu durumda 3 talep var.')).toBeVisible();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('ortak hazır yanıtla yanıt yazar, talep yanıtlandı olur ve talebi çözer', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/destek/TLP-0001', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Destek talebi');
    await expect(page.getByRole('heading', { name: 'Fatura ekranı açılmıyor' })).toBeVisible();
    await expect(page.getByText('Sıra sizde. Müşteri yanıt bekliyor.')).toBeVisible();
    await expect(
      page.getByText('Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 16:30’da doluyor.'),
    ).toBeVisible();
    const yazisma = page.getByRole('log', { name: 'Talebin yazışması' });
    await expect(yazisma.getByText('Müşteri: Selin Akın')).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('combobox', { name: 'Hazır yanıt kullanmak ister misiniz?' }).click();
    await secenek(page, 'Talebinizi aldık').click();
    const metin = page.getByRole('textbox', { name: 'Metin' });
    await expect(metin).toHaveValue(/^Merhaba Selin Akın,/);
    await expect(
      page.getByText('Hazır yanıt kutuya yazıldı. Göndermeden önce okuyun.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Gönderin' }).click();
    await expect(page.getByText('Yanıtı gönderdiniz. Talep yanıtlandı oldu.')).toBeVisible();
    await expect(page.getByText('Sıra müşteride. Müşterinin yanıtı bekleniyor.')).toBeVisible();
    await expect(
      yazisma.getByText(
        'Yanıt e-posta kuyruğuna alındı. Örnek sunucu e-postayı gerçekten göndermez.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Metin' })).toHaveValue('');

    await page.getByRole('button', { name: 'Talebi çözüldü yapın' }).click();
    await expect(page.getByText('Talebin durumunu “Çözüldü” yaptınız.')).toBeVisible();
    await expect(page.getByText('Bu talep çözüldü.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Talebi yeniden açın' })).toBeVisible();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
  });

  test('kapalı talebe yanıt gitmez ama iç not yazılır', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/destek/TLP-0006', { rol: 'ortak' });
    await page.getByRole('textbox', { name: 'Metin' }).fill('Merhaba.');
    await page.getByRole('button', { name: 'Gönderin' }).click();
    await expect(
      page.getByText('Kapalı talebe yanıt yazılmaz. Önce talebi yeniden açın.'),
    ).toBeVisible();
    await page.getByRole('combobox', { name: 'Ne yazıyorsunuz?' }).click();
    await secenek(page, 'İç not').click();
    await page.getByRole('textbox', { name: 'Metin' }).fill('Müşteri telefonla aradı.');
    await page.getByRole('button', { name: 'Gönderin' }).click();
    await expect(page.getByText('İç notu eklediniz.')).toBeVisible();
    const yazisma = page.getByRole('log', { name: 'Talebin yazışması' });
    await expect(yazisma.getByText('Müşteri telefonla aradı.')).toBeVisible();
    await expect(yazisma.getByText('İç not: siz').last()).toBeVisible();
  });

  test('kişi sayfası bağlı talepleri gösterir ve yeni talep o kişiye bağlı açılır', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak' });
    const bolum = page.getByRole('region', { name: 'Destek talepleri' });
    await expect(bolum.getByRole('list', { name: 'Destek talepleri' }).locator('> li')).toHaveCount(
      3,
    );
    await yerlesimiDenetle(page);
    await bolum.getByRole('link', { name: 'Destek talebi açın' }).click();
    await expect(page).toHaveURL(/\/crm\/destek\/yeni\?kisi=KSI-0001$/);
    await expect(page.locator('h1')).toHaveText('Yeni destek talebi');
    await page.getByRole('textbox', { name: /Talebin konusu/ }).fill('Kurulum günü');
    await page.getByRole('textbox', { name: /Müşteri ne istiyor/ }).fill('Kurulum hangi gün?');
    await page.getByRole('combobox', { name: /Talep hangi konuda/ }).click();
    await secenek(page, 'Satış öncesi soru').click();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Talebi açın' }).click();
    await expect(page).toHaveURL(/\/crm\/destek\/TLP-0011$/);
    await expect(page.getByRole('heading', { name: 'Kurulum günü' })).toBeVisible();
    await expect(page.getByText('Talebi Selin Akın açtı.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Kişi kaydını açın' })).toBeVisible();
  });

  test('destek raporu cümlelerle okunur, muhasebe talebi yalnız okur', async ({ page }) => {
    await ac(page, '/crm/destek/rapor', { rol: 'ortak' });
    await expect(page.getByText('İlk yanıt ortalama 165 dakikada yazıldı.')).toBeVisible();
    await expect(page.getByText('Çözülen taleplerin %50 kadarı süresinde çözüldü.')).toBeVisible();
    await expect(page.getByText('Satış öncesi soru konusunda 3 talep var.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/destek/TLP-0001', { rol: 'muhasebe' });
    await expect(page.getByText('Bu talebi yalnız okuyabilirsiniz.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gönderin' })).toHaveCount(0);
    await ac(page, '/crm/destek/TLP-0007', { rol: 'ortak' });
    await expect(page.getByText('Bu kayıt bulunamadı.')).toBeVisible();
  });

  test('operasyon hazır yanıt ekler ve onaylayarak siler', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/hazir-yanitlar', { rol: 'operasyon' });
    await expect(page.locator('h1')).toHaveText('Hazır yanıtlar');
    const yanitlar = page.getByRole('list', { name: 'Hazır yanıtlar' }).locator('> li');
    await expect(yanitlar).toHaveCount(3);
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Yeni hazır yanıt ekleyin' }).click();
    await page.getByRole('textbox', { name: /Başlık/ }).fill('Teşekkür');
    await page.getByRole('textbox', { name: /Yanıtın metni/ }).fill('Teşekkürler {musteri_adi}.');
    await page.getByRole('button', { name: 'Yanıtı kaydedin' }).click();
    await expect(page.getByText('Hazır yanıtı eklediniz.')).toBeVisible();
    await expect(yanitlar).toHaveCount(4);
    const yeni = yanitlar.filter({ hasText: 'Teşekkürler {musteri_adi}.' });
    await yeni.getByRole('button', { name: 'Yanıtı silin' }).click();
    await yeni.getByRole('button', { name: 'Evet, yanıtı silin' }).click();
    await expect(page.getByText('“Teşekkür” adlı hazır yanıtı sildiniz.')).toBeVisible();
    await expect(yanitlar).toHaveCount(3);
  });
});

test.describe('CRM masaüstü: destek talepleri', () => {
  test('liste dört görünümle açılır, menüde yer alır ve erişilebilir', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/destek', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page
        .getByRole('navigation', { name: 'Ana menü' })
        .getByRole('link', { name: 'Destek talepleri', exact: true }),
    ).toBeVisible();
    for (const ad of ['Tablo', 'Pano', 'Takvim', 'Liste ve ayrıntı']) {
      const sekme = page.getByRole('tab', { name: ad, exact: true });
      await sekme.click();
      await expect(sekme).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      // Renk geçişi sürerken kontrast yanlış ölçülür. Tarama geçişler bitince yapılır.
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
      );
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
    await expect(page).toHaveURL(/\/crm\/destek\?gorunum=bolunmus$/);
    await expect(
      page
        .getByRole('region', { name: 'Seçili talep' })
        .getByRole('heading', { name: 'Stok sayımı yanlış çıkıyor' }),
    ).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
  });

  test('talep panoda başka duruma sürüklenir, izinsiz geçişi sunucu reddeder', async ({ page }) => {
    await ac(page, '/crm/destek?gorunum=pano', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByText('Talebi fareyle başka durumun üstüne sürükleyip bırakabilirsiniz.'),
    ).toBeVisible();
    const acik = page.locator('section[data-asama="acik"] li[data-kod]');
    await expect(acik).toHaveCount(3);
    await acik.first().dragTo(page.locator('section[data-asama="kapali"]'));
    await expect(page.getByText('Talep bu duruma geçemez.')).toBeVisible();
    await expect(acik).toHaveCount(3);
    await acik.first().dragTo(page.locator('section[data-asama="cozuldu"]'));
    await expect(page.getByText('Talebi “Çözüldü” durumuna taşıdınız.')).toBeVisible();
    await expect(acik).toHaveCount(2);
    await expect(page.locator('section[data-asama="cozuldu"] li[data-kod]')).toHaveCount(2);
  });

  test('talep sayfası masaüstünde taşmaz ve erişilebilir', async ({ page }) => {
    await ac(page, '/crm/destek/TLP-0002', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByRole('combobox', { name: 'Talebin sorumlusu' })).toBeVisible();
    await expect(page.getByRole('link', { name: '“Akın Mobilya” kurumunu açın' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: Aday, kişi ve kurum listesi de birden çok görünümle açılır. Görünüm adreste durur.
 * Grupları, sayıları ve oranları sunucu verir. Telefonda görünüm seçim kutusuyla seçilir.
 */
test.describe('CRM 320 piksel: liste görünümleri', () => {
  /** Telefonda görünümü seçim kutusundan seçer. */
  async function gorunumSec(page: Page, etiket: string, ad: string) {
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.getByRole('combobox', { name: etiket }).click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: new RegExp(`^${ad}$`) })
      .click();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  }

  test('adaylar pano, huni, özet tablo ve takvimle açılır', async ({ page }) => {
    test.setTimeout(150_000);
    const etiket = 'Adayları nasıl görmek istiyorsunuz?';
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await gorunumSec(page, etiket, 'Pano');
    await expect(page).toHaveURL(/\/crm\/adaylar\?gorunum=pano$/);
    const pano = page.getByRole('region', { name: 'Aday durumları' });
    await expect(pano.locator('section[data-asama="gorusuluyor"] li[data-kod]')).toHaveCount(3);
    await expect(pano.getByText('Bu durumda 3 aday var.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumSec(page, etiket, 'Huni');
    const adimlar = page.getByRole('list', { name: 'Aday hunisinin adımları' }).locator('> li');
    await expect(adimlar).toHaveCount(4);
    await expect(adimlar.nth(1).getByText('4 aday bu adıma ulaştı.')).toBeVisible();
    await expect(
      adimlar.nth(1).getByText('Önceki adımdaki adayların %57,14 kadarı bu adıma geçti.'),
    ).toBeVisible();
    await expect(page.getByText('1 aday kaybedildi.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumSec(page, etiket, 'Özet tablo');
    await expect(page.getByText('Bu tabloda 7 aday var.')).toBeVisible();
    const tablo = page.getByRole('region', { name: 'Aday özet tablosu, yatay kayar' });
    await expect(tablo.getByRole('row', { name: /^Fuar/ })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumSec(page, etiket, 'Takvim');
    await expect(page).toHaveURL(/\/crm\/adaylar\?gorunum=takvim$/);
    await expect(page.getByText('Bu ayda', { exact: false }).first()).toBeVisible();
    await yerlesimiDenetle(page);

    // Geri tuşu önceki görünümü getirir.
    await page.goBack();
    await expect(page).toHaveURL(/\/crm\/adaylar\?gorunum=pivot$/);
    await expect(page.getByText('Bu tabloda 7 aday var.')).toBeVisible();
  });

  test('süzgeç değişince seçili görünüm adreste kalır', async ({ page }) => {
    await ac(page, '/crm/adaylar?gorunum=tablo', { rol: 'ortak' });
    await page.getByRole('searchbox', { name: 'Ad ya da kurum yazın' }).fill('hırdavat');
    await page.getByRole('button', { name: 'Bulun' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\?ara=h.*&gorunum=tablo$/);
    await expect(page.getByRole('link', { name: 'Mehmet Öztürk' })).toBeVisible();
  });

  test('kişiler kuruma, kurumlar şehre göre panoda dizilir', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/kisiler', { rol: 'ortak' });
    await gorunumSec(page, 'Kişileri nasıl görmek istiyorsunuz?', 'Pano');
    await expect(page).toHaveURL(/\/crm\/kisiler\?gorunum=pano$/);
    const kisiPanosu = page.getByRole('region', { name: 'Kurumlara göre kişiler' });
    await expect(kisiPanosu.getByRole('heading', { name: 'Akın Mobilya' })).toBeVisible();
    await expect(kisiPanosu.getByText('Bu kurumda 2 kişi var.')).toBeVisible();
    await expect(kisiPanosu.getByRole('heading', { name: 'Kurumu olmayanlar' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await ac(page, '/crm/kurumlar?gorunum=pano', { rol: 'ortak' });
    const kurumPanosu = page.getByRole('region', { name: 'Şehirlere göre kurumlar' });
    await expect(kurumPanosu.getByRole('heading', { name: 'Bursa' })).toBeVisible();
    await expect(kurumPanosu.getByText('Bu şehirde 1 kurum var.').first()).toBeVisible();
    await yerlesimiDenetle(page);
    await gorunumSec(page, 'Kurumları nasıl görmek istiyorsunuz?', 'Özet tablo');
    await expect(page.getByText('Bu tabloda 4 kurum var.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM masaüstü: liste görünümleri', () => {
  test('aday listesinin yedi görünümü sekmeyle açılır ve erişilebilir', async ({ page }) => {
    test.setTimeout(150_000);
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: MASAUSTU });
    for (const ad of [
      'Liste',
      'Tablo',
      'Pano',
      'Liste ve ayrıntı',
      'Huni',
      'Özet tablo',
      'Takvim',
    ]) {
      const sekme = page.getByRole('tab', { name: ad, exact: true });
      await sekme.click();
      await expect(sekme).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
      );
      await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
  });

  test('aday panoda başka duruma sürüklenir, dönüşen durumu sunucu reddeder', async ({ page }) => {
    await ac(page, '/crm/adaylar?gorunum=pano', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByText('Adayı fareyle başka durumun üstüne sürükleyip bırakabilirsiniz.'),
    ).toBeVisible();
    const yeni = page.locator('section[data-asama="yeni"] li[data-kod]');
    await expect(yeni).toHaveCount(2);
    await yeni.first().dragTo(page.locator('section[data-asama="donustu"]'));
    await expect(
      page.getByText('Durum yeni, gorusuluyor, uygun ya da kayip olmalı.'),
    ).toBeVisible();
    await yeni.first().dragTo(page.locator('section[data-asama="uygun"]'));
    await expect(page.getByText('Adayın durumunu “Uygun” yaptınız.')).toBeVisible();
    await expect(yeni).toHaveCount(1);
    await expect(page.locator('section[data-asama="uygun"] li[data-kod]')).toHaveCount(2);
  });

  test('kişi ve kurum listesi liste ve ayrıntı görünümünde seçili kaydı gösterir', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/kisiler?gorunum=bolunmus', { rol: 'ortak', genislik: MASAUSTU });
    const kisi = page.getByRole('region', { name: 'Seçili kişi' });
    await expect(kisi.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Kişi listesi' })
      .getByRole('link', { name: /Selin Akın/ })
      .click();
    await expect(page).toHaveURL(/\/crm\/kisiler\?gorunum=bolunmus&secili=KSI-0001$/);
    await expect(kisi.getByRole('heading', { name: 'Selin Akın' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/kurumlar?gorunum=bolunmus', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByRole('region', { name: 'Seçili kurum' }).getByRole('heading', { level: 2 }).first(),
    ).toBeVisible();
    for (const ad of ['Tablo', 'Pano', 'Özet tablo']) {
      await page.getByRole('tab', { name: ad, exact: true }).click();
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
      );
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
  });
});

test.describe('CRM yerleşimi: bölümler birbirinden ayrı durur', () => {
  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`arama sonuçları kendi başlığı altında, süren işler ayrı bölümde durur: ${genislik.ad}`, async ({
      page,
    }) => {
      await ac(page, '/crm/ara?ara=ay%C5%9Fe', { rol: 'sahip', genislik });
      const sonuclar = page.getByRole('region', { name: 'Sonuçlar', exact: true });
      await expect(sonuclar.getByText('1 kayıt bulundu.')).toBeVisible();
      await expect(
        sonuclar.getByRole('list', { name: 'Arama sonuçları' }).locator('> li'),
      ).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Aramayı temizleyin' })).toBeVisible();
      const serit = page.locator('[data-yuva="calisma-seridi"]');
      await expect(serit.getByRole('region', { name: 'Süren işler' })).toBeVisible();
      const olcu = await page.evaluate(() => {
        const bolge = document.querySelector('[data-yuva="calisma-seridi"]') as HTMLElement;
        const liste = document.querySelector('ul[aria-label="Arama sonuçları"]') as HTMLElement;
        const zemin = (oge: Element | null): string => {
          for (let e = oge; e; e = e.parentElement) {
            const renk = getComputedStyle(e).backgroundColor;
            if (renk !== 'rgba(0, 0, 0, 0)' && renk !== 'transparent') return renk;
          }
          return 'yok';
        };
        return {
          bosluk: bolge.getBoundingClientRect().top - liste.getBoundingClientRect().bottom,
          seritZemini: zemin(bolge),
          sayfaZemini: zemin(bolge.parentElement),
        };
      });
      // Ortak bölüm sayfanın sonucuna yapışmaz ve farklı bir yüzeyde durur.
      expect(olcu.bosluk, 'sonuç ile süren işler arasındaki boşluk').toBeGreaterThanOrEqual(40);
      expect(olcu.seritZemini, 'süren işler bölümünün yüzeyi').not.toBe(olcu.sayfaZemini);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    });
  }

  test('masaüstü menüsü gruplara ayrılır ve açık sayfa menüde görünür', async ({ page }) => {
    // Kısa ekranda menü kendi içinde kayar. Açık sayfanın bağlantısı yine de görünmeli.
    await page.setViewportSize({ width: MASAUSTU.width, height: 720 });
    await rolSec(page, 'sahip');
    await page.goto('/crm/ayarlar/abonelik');
    await expect(page.locator('h1')).toHaveCount(1, { timeout: 60_000 });
    const menu = page.getByRole('navigation', { name: 'Ana menü' });
    await expect(
      menu.getByRole('region', { name: 'Müşteri desteği' }).getByRole('link', {
        name: 'Destek talepleri',
      }),
    ).toHaveCount(1);
    const acik = menu
      .getByRole('region', { name: 'Satış ayarları' })
      .getByRole('link', { name: 'Abonelik' });
    await expect(acik).toHaveAttribute('aria-current', 'page');
    await expect(acik).toBeInViewport({ ratio: 1 });
  });

  test('telefon çekmecesi de aynı gruplara ayrılır', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'sahip' });
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece.getByRole('heading', { name: 'Müşteri desteği' })).toBeVisible();
    await expect(cekmece.getByRole('heading', { name: 'Satış ayarları' })).toBeVisible();
  });

  test('teklifte durum düğmeleri ile çıktı düğmeleri ayrı bölümdedir, toplamlar sağa hizalıdır', async ({
    page,
  }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'sahip', genislik: MASAUSTU });
    const durum = page.getByRole('region', { name: 'Teklifin durumu', exact: true });
    await expect(durum.getByRole('button')).toHaveCount(2);
    const cikti = page.getByRole('region', { name: 'Teklifi gönderin ya da kaydedin' });
    await expect(cikti.getByRole('button', { name: 'Teklifi e-postayla gönderin' })).toBeVisible();
    await expect(cikti.getByRole('button', { name: 'Teklifi PDF olarak indirin' })).toBeVisible();
    await expect(cikti.getByRole('button', { name: 'Teklifi yazdırın' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
    const fark = await page.evaluate(() => {
      const tablo = document.querySelector('main table') as HTMLElement;
      const toplam = document.querySelector('[data-toplam="genel"]') as HTMLElement;
      return Math.abs(
        (tablo.parentElement as HTMLElement).getBoundingClientRect().right -
          toplam.getBoundingClientRect().right,
      );
    });
    expect(fark, 'genel toplam tablonun sağ kenarına hizalı olmalı').toBeLessThanOrEqual(2);
  });

  test('iskontosu olmayan teklifte iskonto sütunu ve satırı görünmez', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByRole('columnheader', { name: 'Birim fiyat' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'İskonto' })).toHaveCount(0);
    await expect(page.locator('main').getByText('İskonto', { exact: true })).toHaveCount(0);
  });

  test('masaüstünde süzgeç seçimleri yan yana, telefonda alt alta durur', async ({ page }) => {
    const ustler = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-suzgec-secimleri] [role="combobox"]')].map((e) =>
          Math.round(e.getBoundingClientRect().top),
        ),
      );
    await ac(page, '/crm/destek', { rol: 'sahip', genislik: MASAUSTU });
    await expect.poll(async () => (await ustler()).length).toBeGreaterThanOrEqual(3);
    await expect
      .poll(async () => new Set(await ustler()).size, {
        message: 'masaüstünde seçimler tek satırda',
      })
      .toBe(1);
    await ac(page, '/crm/destek', { rol: 'sahip' });
    await expect.poll(async () => (await ustler()).length).toBeGreaterThanOrEqual(3);
    await expect
      .poll(
        async () => {
          const telefon = await ustler();
          return new Set(telefon).size === telefon.length;
        },
        { message: 'telefonda seçimler alt alta' },
      )
      .toBe(true);
  });
});

test.describe('CRM 320 piksel: satış temsilcisi', () => {
  test('personel yeni adayı girerken satış temsilcisini yazarak seçer', async ({ page }) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'sahip' });
    await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Kartvizit Müşterisi');
    await page.getByRole('textbox', { name: /^Kurum/ }).fill('Kartvizit Ltd');
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await secenek(page, 'Fuar').click();
    await expect(
      page.getByText('Müşteri satın alırsa hakediş bu kişiye yazılır.', { exact: false }),
    ).toBeVisible();
    // Seçmeden kaydedilmez: hakedişin kime yazılacağı belli olmalı.
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await expect(page.locator('h1')).toHaveText('Yeni aday');
    const temsilci = page.getByRole('combobox', { name: /Satış temsilcisi/ });
    await temsilci.click();
    await temsilci.fill('seda ö');
    await expect(page.locator('.ant-select-item-option:visible')).toHaveCount(1);
    await secenek(page, 'Seda Özdemir').click();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await expect(page.locator('h1')).toHaveText('Aday');
    await expect(page.getByRole('heading', { name: 'Kartvizit Müşterisi' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Satış temsilcisini seçin' })).toBeVisible();
    await expect(page.getByText('Seda Özdemir').first()).toBeVisible();
  });

  test('ortağın formunda satış temsilcisi alanı yoktur', async ({ page }) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'ortak' });
    await expect(page.getByRole('textbox', { name: /Ad ve soyad/ })).toBeVisible();
    await expect(page.getByRole('combobox', { name: /Satış temsilcisi/ })).toHaveCount(0);
  });
});

/**
 * Kabul cümlesi: Ekran yalnız kullanıcının yapabildiği işin düğmesini gösterir. İzni sunucu verir.
 * Yalnız okuyan kullanıcı düğmelerin yerine "Bu kaydı yalnız görebilirsiniz." cümlesini okur.
 */
test.describe('CRM 320 piksel: izinler', () => {
  test('muhasebe aday listesinde ekleme düğmesi görmez, nedenini cümleyle okur', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { rol: 'muhasebe' });
    await expect(
      page.getByText('Kayıtları yalnız görebilirsiniz. Yeni kayıt ekleyemezsiniz.'),
    ).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Yeni aday ekleyin' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Adayları içe aktarın' })).toHaveCount(0);
    // Okuma işi olan dışa aktarma düğmesi kalır.
    await expect(kartlar(page, 'Adaylar').first()).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('muhasebe aday sayfasını yalnız okur: yazma düğmesi, kutu ve form yoktur', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'muhasebe' });
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk' })).toBeVisible();
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(1);
    for (const ad of [
      'Görüşme kaydedin',
      'Görev ekleyin',
      'Fırsata dönüştürün',
      'Tanıtım e-postası hazırlayın',
      'Dosya ekleyin',
    ]) {
      await expect(page.getByRole('button', { name: ad })).toHaveCount(0);
    }
    // Görev okunur ama işaretlenemez. Not okunur ama yazılamaz. Durum seçilemez.
    const gorevler = page.getByRole('list', { name: 'Görevler' });
    await expect(gorevler.getByText('Fiyat listesini gönderin.')).toBeVisible();
    await expect(gorevler.getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByText('Görevi bitirince kutuyu işaretleyin.')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Yeni not' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Adayın durumunu seçin' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Destek talebi açın' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Dosyalar' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('muhasebe görevler sayfasında görevi işaretleyemez ve nedenini okur', async ({ page }) => {
    await ac(page, '/crm/gorevler', { rol: 'muhasebe' });
    await expect(
      page.getByText('Görevleri yalnız görebilirsiniz. Görevi tamamlayamazsınız.'),
    ).toBeVisible();
    await expect(page.getByText('Görevi bitirince kutuyu işaretleyin.')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('ortak aynı aday sayfasında yazma düğmelerini görür', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak' });
    await expect(page.getByRole('button', { name: 'Görüşme kaydedin' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dosya ekleyin' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Adayın durumunu seçin' })).toBeVisible();
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(0);
  });

  test('muhasebe fırsatı yalnız okur ama teklifin durumunu değiştirir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'muhasebe' });
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(1);
    await expect(page.getByRole('combobox', { name: 'Fırsatın aşamasını seçin' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /aşamasına taşıyın$/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Teklif hazırlayın' })).toHaveCount(0);
    // Dosya görünür ve iner ama silinemez.
    const dosyalar = page.getByRole('region', { name: 'Dosyalar' });
    await expect(dosyalar.getByRole('button', { name: 'Dosyayı indirin' })).toBeVisible();
    await expect(dosyalar.getByRole('button', { name: 'Dosyayı silin' })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('link', { name: 'TKL-0001 numaralı teklif' }).click();
    await expect(page.locator('h1')).toHaveText('Teklif');
    await expect(page.getByRole('button', { name: 'Teklifi e-postayla gönderin' })).toHaveCount(0);
    await expect(
      page.getByText(
        'Teklifi e-postayla gönderemezsiniz. Teklifi indirebilir ve yazdırabilirsiniz.',
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Teklifi kabul edildi yapın' }).click();
    await expect(page.getByText('Teklifin durumunu “Kabul edildi” yaptınız.')).toBeVisible();
  });

  test('muhasebe yeni aday ve içe aktarma adresinde form yerine cümle okur', async ({ page }) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'muhasebe' });
    await expect(
      page.getByText('Kayıtları yalnız görebilirsiniz. Bu yüzden yeni kayıt ekleyemezsiniz.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adayı kaydedin' })).toHaveCount(0);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/adaylar/ice-aktar', { rol: 'muhasebe' });
    await expect(
      page.getByText('Kayıtları yalnız görebilirsiniz. Bu yüzden yeni kayıt ekleyemezsiniz.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'CSV dosyası seçin' })).toHaveCount(0);
  });

  test('operasyon kayıt birleştiremez ve dosya silemez ama dosya ekler', async ({ page }) => {
    await ac(page, '/crm/mukerrerler', { rol: 'operasyon' });
    await expect(
      page.getByText('Benzer kayıtları yalnız görebilirsiniz. Kayıtları birleştiremezsiniz.'),
    ).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Mükerrer kayıt grupları' }).locator('> li').first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /kaydıyla birleştirin$/ })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'operasyon' });
    const dosyalar = page.getByRole('region', { name: 'Dosyalar' });
    await expect(dosyalar.getByRole('button', { name: 'Dosya ekleyin' })).toBeVisible();
    await expect(dosyalar.getByRole('button', { name: 'Dosyayı silin' })).toHaveCount(0);
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(0);
  });
});

test.describe('CRM masaüstü: izinler', () => {
  test('muhasebe panoda kart sürükleyemez, ortak sürükler', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'muhasebe', genislik: MASAUSTU });
    await expect(page.locator('section[data-asama="gorusme"] li[data-kod]').first()).toBeVisible();
    await expect(
      page.getByText('Fırsatı fareyle başka aşamanın üstüne sürükleyip bırakabilirsiniz.'),
    ).toHaveCount(0);
    await expect(page.locator('li[data-kod][draggable="true"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Yeni fırsat ekleyin' })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByText('Fırsatı fareyle başka aşamanın üstüne sürükleyip bırakabilirsiniz.'),
    ).toBeVisible();
  });

  test('muhasebe destek listesinde talep açamaz', async ({ page }) => {
    await ac(page, '/crm/destek', { rol: 'muhasebe', genislik: MASAUSTU });
    await expect(page.locator('h1')).toHaveText('Destek talepleri');
    await expect(
      page.getByRole('combobox', { name: 'Hangi durumdaki talepleri görmek istiyorsunuz?' }),
    ).toBeVisible();
    await expect(
      page.getByText('Kayıtları yalnız görebilirsiniz. Yeni kayıt ekleyemezsiniz.'),
    ).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Yeni destek talebi açın' })).toHaveCount(0);
  });
});

/**
 * Kabul cümlesi: Kullanıcı destek talebine dosya ekler, dosyayı indirir ve siler.
 * Bölüm aday, fırsat, kişi ve kurum sayfasındaki "Dosyalar" bölümünün aynısıdır.
 */
test.describe('CRM 320 piksel: destek talebinin dosyaları', () => {
  test('ortak talebe dosya ekler, indirir ve onaylayarak siler', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/destek/TLP-0001', { rol: 'ortak' });
    const bolum = page.getByRole('region', { name: 'Dosyalar' });
    await expect(bolum.getByText('Bu kayıtta dosya yok.')).toBeVisible();
    await bolum.getByLabel('Eklenecek dosya', { exact: true }).setInputFiles({
      name: 'Ekran goruntusu.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 ornek', 'utf8'),
    });
    await expect(bolum.getByText('"Ekran goruntusu.pdf" dosyasını eklediniz.')).toBeVisible();
    const satir = bolum.getByRole('list', { name: 'Dosyalar' }).locator('> li');
    await expect(satir).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    const indirme = page.waitForEvent('download');
    await satir.getByRole('button', { name: 'Dosyayı indirin' }).click();
    expect((await indirme).suggestedFilename()).toBe('Ekran goruntusu.pdf');
    await satir.getByRole('button', { name: 'Dosyayı silin' }).click();
    await satir.getByRole('button', { name: 'Evet, dosyayı silin' }).click();
    await expect(bolum.getByText('"Ekran goruntusu.pdf" dosyasını sildiniz.')).toBeVisible();
  });

  test('muhasebe talebin dosyalar bölümünü görür ama dosya ekleyemez', async ({ page }) => {
    await ac(page, '/crm/destek/TLP-0001', { rol: 'muhasebe' });
    const bolum = page.getByRole('region', { name: 'Dosyalar' });
    await expect(bolum.getByText('Bu kayıtta dosya yok.')).toBeVisible();
    await expect(bolum.getByRole('button', { name: 'Dosya ekleyin' })).toHaveCount(0);
    await expect(page.getByText('Bu talebi yalnız okuyabilirsiniz.')).toBeVisible();
  });
});

/**
 * Kabul cümlesi: Destek listesi takvimle de açılır. Her açık talep, çözüm süresinin bittiği
 * günde durur. Günü ve saati sunucu hesaplar.
 */
test.describe('CRM 320 piksel: destek takvimi', () => {
  test('takvim talepleri çözüm süresinin bittiği günde gösterir ve talebi açar', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/destek', { rol: 'ortak' });
    await page.getByRole('combobox', { name: 'Talepleri nasıl görmek istiyorsunuz?' }).click();
    await secenek(page, 'Takvim').click();
    await expect(page).toHaveURL(/\/crm\/destek\?gorunum=takvim$/);
    await expect(page.getByRole('heading', { name: 'Kasım 2026 takvimi' })).toBeVisible();
    await expect(page.getByText('Bu ayda 5 iş var.')).toBeVisible();
    const bugun = page.locator('[data-gun="2026-11-18"]');
    await expect(bugun.getByRole('heading')).toContainText('18 Kasım 2026 Çarşamba');
    await expect(bugun.getByRole('listitem')).toHaveCount(3);
    await expect(bugun.getByText('Çözüm süresi saat 16:30’da doluyor.')).toBeVisible();
    await expect(bugun.getByText('Çözüm süresi saat 09:00’da doldu.')).toBeVisible();
    await expect(page.locator('[data-gun="2026-11-19"]').getByRole('listitem')).toHaveCount(2);
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await bugun.getByRole('link', { name: 'Fatura ekranı açılmıyor talebini açın' }).click();
    await expect(page).toHaveURL(/\/crm\/destek\/TLP-0001$/);
    // Talep sayfası aynı anı bilgi satırı olarak yazar.
    await expect(page.getByText('Çözüm süresinin bittiği an')).toBeVisible();
    await expect(page.getByText('18 Kasım 2026 Çarşamba, saat 16:30')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Kasım 2026 takvimi' })).toBeVisible();
  });

  test('ay değişir ve adres takvimi korur', async ({ page }) => {
    await ac(page, '/crm/destek?gorunum=takvim', { rol: 'ortak' });
    await page.getByRole('link', { name: 'Sonraki ayı görün' }).click();
    await expect(page).toHaveURL(/gorunum=takvim&ay=2026-12$/);
    await expect(page.getByRole('heading', { name: 'Aralık 2026 takvimi' })).toBeVisible();
    await expect(page.getByText('Bu ayda iş yok.').first()).toBeVisible();
  });
});

/**
 * Kabul cümlesi: İşletme sahibi yeni kullanıcıyı ad, e-posta ve rolle davet eder.
 * Form sunucunun şemasından çizilir. Planın kullanıcı sınırını sunucu uygular.
 */
test.describe('CRM 320 piksel: kullanıcı daveti', () => {
  async function davetEt(page: Page, ad: string, eposta: string) {
    await page.getByRole('button', { name: 'Kullanıcı davet edin' }).click();
    const cekmece = page.getByRole('dialog', { name: 'Kullanıcı davet edin' });
    await cekmece.getByRole('textbox', { name: /Adı ve soyadı/ }).fill(ad);
    await cekmece.getByRole('textbox', { name: /E-posta adresi/ }).fill(eposta);
    await cekmece.getByRole('combobox', { name: /Rolü/ }).click();
    await secenek(page, 'Operasyon').click();
    await cekmece.getByRole('button', { name: 'Daveti gönderin' }).click();
    return cekmece;
  }

  test('sahip kullanıcı davet eder, kullanıcı davet bekliyor görünür ve denetime yazılır', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'sahip' });
    await expect(
      page.getByText('Planınız 10 kullanıcıya izin verir. 4 kullanıcı daha davet edebilirsiniz.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Kullanıcı davet edin' }).click();
    const cekmece = page.getByRole('dialog', { name: 'Kullanıcı davet edin' });
    await expect(cekmece.getByRole('textbox', { name: /Adı ve soyadı/ })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Aynı e-postayı sunucu reddeder. Cümle formun altında yazar ve form açık kalır.
    await cekmece.getByRole('textbox', { name: /Adı ve soyadı/ }).fill('Başka Elif');
    await cekmece.getByRole('textbox', { name: /E-posta adresi/ }).fill('muhasebe@ornek.test');
    await cekmece.getByRole('combobox', { name: /Rolü/ }).click();
    await secenek(page, 'Muhasebe').click();
    await cekmece.getByRole('button', { name: 'Daveti gönderin' }).click();
    await expect(cekmece.getByText('Bu e-posta adresiyle bir kullanıcı zaten var.')).toBeVisible();
    await cekmece.getByRole('textbox', { name: /Adı ve soyadı/ }).fill('Deniz Yurt');
    await cekmece.getByRole('textbox', { name: /E-posta adresi/ }).fill('deniz@ornek.test');
    await cekmece.getByRole('button', { name: 'Daveti gönderin' }).click();
    await expect(page.getByText('Deniz Yurt adlı kullanıcıyı davet ettiniz.')).toBeVisible();
    await expect(cekmece).toBeHidden();
    const satirlar = page.getByRole('list', { name: 'Kullanıcılar' }).locator('> li');
    await expect(satirlar).toHaveCount(8);
    const deniz = satirlar.filter({ hasText: 'Deniz Yurt' });
    await expect(deniz.getByText('Davet bekliyor', { exact: true })).toBeVisible();
    await expect(deniz.getByText('Bu kullanıcı daveti henüz kabul etmedi.')).toBeVisible();
    await expect(deniz.getByRole('button', { name: 'Daveti iptal edin' })).toBeVisible();
    await expect(
      page.getByText('Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page
      .getByRole('navigation', { name: 'Diğer sayfalar' })
      .getByRole('link', { name: 'Denetim kaydı', exact: true })
      .click();
    await expect(page.locator('h1')).toHaveText('Denetim kaydı');
    await expect(
      page
        .getByRole('list', { name: 'Denetim kaydı' })
        .locator('> li')
        .first()
        .getByText('Murat Bey Deniz Yurt adlı kullanıcıyı “Muhasebe” rolüyle davet etti.'),
    ).toBeVisible();
  });

  test('planın sınırı dolunca davet düğmesi kalkar ve cümle nedenini söyler', async ({ page }) => {
    test.setTimeout(180_000);
    await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'sahip' });
    for (const no of [1, 2, 3, 4]) {
      const cekmece = await davetEt(page, `Yeni Kişi ${no}`, `yeni${no}@ornek.test`);
      await expect(page.getByText(`Yeni Kişi ${no} adlı kullanıcıyı davet ettiniz.`)).toBeVisible();
      await expect(cekmece).toBeHidden();
    }
    await expect(
      page.getByText(
        'Planınız 10 kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kullanıcı davet edin' })).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(0);
    // Sınır doluyken kapalı hesap da açılmaz. Sunucunun ret cümlesi ekranda yazar.
    const kapali = page
      .getByRole('list', { name: 'Kullanıcılar' })
      .locator('> li')
      .filter({ hasText: 'Sinan Koç' });
    await kapali.getByRole('button', { name: 'Hesabı açın' }).click();
    await expect(
      page.getByText(
        'Planınız 10 kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.',
      ),
    ).toBeVisible();
    await yerlesimiDenetle(page);
  });
});

/**
 * Kabul cümlesi: Menü "Bildirimler" bağlantısının yanında okunmamış bildirim sayısını gösterir.
 * Sayı sunucudan gelir. Kullanıcı bildirimi okuyunca sayı düşer.
 */
test.describe('CRM menüsü: okunmamış bildirim sayısı', () => {
  test('masaüstü menüsü sayıyı gösterir, bildirim okununca sayı düşer', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/bildirimler', { rol: 'ortak', genislik: MASAUSTU });
    const menu = page.getByRole('navigation', { name: 'Ana menü' });
    const baglanti = menu.getByRole('link', { name: 'Bildirimler, 5 okunmamış', exact: true });
    await expect(baglanti).toBeVisible();
    // Sayı CSS ile çizilir. Öznitelik ve çizilen içerik aynı sayıdır.
    await expect(baglanti.locator('[data-menu-sayaci]')).toHaveAttribute('data-menu-sayaci', '5');
    await expect(baglanti.locator('[data-menu-sayaci]')).toHaveAttribute('aria-hidden', 'true');
    const cizilen = await baglanti
      .locator('[data-menu-sayaci]')
      .evaluate((oge) => getComputedStyle(oge, '::before').content);
    expect(cizilen).toBe('"5"');
    const boyut = await baglanti
      .locator('[data-menu-sayaci]')
      .evaluate((oge) => parseFloat(getComputedStyle(oge).fontSize));
    expect(boyut).toBeGreaterThanOrEqual(14);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page
      .getByRole('list', { name: 'Okunmamış bildirimler' })
      .locator('> li')
      .first()
      .getByRole('button', { name: 'Okundu yapın' })
      .click();
    await expect(
      menu.getByRole('link', { name: 'Bildirimler, 4 okunmamış', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Hepsini okundu yapın' }).click();
    const yalin = menu.getByRole('link', { name: 'Bildirimler', exact: true });
    await expect(yalin).toBeVisible();
    await expect(yalin.locator('[data-menu-sayaci]')).toHaveCount(0);
  });

  test('telefon çekmecesi sayıyı gösterir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const cekmece = page.getByRole('navigation', { name: 'Diğer sayfalar' });
    const baglanti = cekmece.getByRole('link', { name: 'Bildirimler, 5 okunmamış', exact: true });
    await expect(baglanti).toBeVisible();
    await expect(baglanti.locator('[data-menu-sayaci]')).toHaveAttribute('data-menu-sayaci', '5');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await baglanti.click();
    await expect(page.locator('h1')).toHaveText('Bildirimler');
  });

  test('bildirimi olmayan kullanıcının menüsünde sayı yoktur', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'sahip', genislik: MASAUSTU });
    const menu = page.getByRole('navigation', { name: 'Ana menü' });
    await expect(menu.getByRole('link', { name: 'Bildirimler', exact: true })).toBeVisible();
    await expect(kartlar(page, 'Adaylar').first()).toBeVisible();
    await expect(menu.locator('[data-menu-sayaci]')).toHaveCount(0);
  });
});

/**
 * Kabul cümlesi: Açılan seçim listesinin her seçeneği en az 44 piksel yüksekliğindedir.
 * Yerleşim denetimi küçük seçeneği yakalar ve açılış hareketi ölçümü bozmaz.
 */
test.describe('CRM 320 piksel: seçim kutusunun seçenekleri', () => {
  async function secenekBoylari(page: Page): Promise<number[]> {
    return page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option',
        ),
      ).map((oge) => oge.offsetHeight),
    );
  }

  test('markalı seçim kutusunun seçenekleri en az 44 pikseldir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page
      .getByRole('combobox', { name: 'Hangi durumdaki adayları görmek istiyorsunuz?' })
      .click();
    await expect(secenek(page, 'Yeni')).toBeVisible();
    // Denetim liste açılırken de çalışır. Açılış ölçeği seçeneği küçük göstermemeli.
    await yerlesimiDenetle(page);
    const boylar = await secenekBoylari(page);
    expect(boylar.length).toBeGreaterThan(1);
    expect(Math.min(...boylar)).toBeGreaterThanOrEqual(44);
    // Açılış bitince ekrandaki kutu da en az 44 pikseldir.
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
    );
    const kutu = await secenek(page, 'Yeni').boundingBox();
    expect(kutu?.height ?? 0).toBeGreaterThanOrEqual(44);
    await yerlesimiDenetle(page);
  });

  test('şema formunun seçim kutusunun seçenekleri en az 44 pikseldir', async ({ page }) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'ortak' });
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await expect(secenek(page, 'Fuar')).toBeVisible();
    await yerlesimiDenetle(page);
    const boylar = await secenekBoylari(page);
    expect(boylar.length).toBeGreaterThan(1);
    expect(Math.min(...boylar)).toBeGreaterThanOrEqual(44);
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
    );
    const kutu = await secenek(page, 'Fuar').boundingBox();
    expect(kutu?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test('yerleşim denetimi 44 pikselden kısa seçeneği yakalar', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page
      .getByRole('combobox', { name: 'Hangi durumdaki adayları görmek istiyorsunuz?' })
      .click();
    await expect(secenek(page, 'Yeni')).toBeVisible();
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
    );
    expect(await kucukHedefleriBul(page)).toEqual([]);
    // Seçenek bilerek kısaltılır. Denetim bu seçeneği bulmalıdır.
    await page.addStyleTag({
      content: '.ant-select-dropdown .ant-select-item-option { min-height: 0; height: 35px; }',
    });
    const kucukler = await kucukHedefleriBul(page);
    expect(kucukler.length).toBeGreaterThan(0);
    expect(kucukler.every((k) => k.yukseklik === 35)).toBe(true);
  });
});
