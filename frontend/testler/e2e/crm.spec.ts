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
import { readFile } from 'node:fs/promises';
import { butunSayfayiDenetle, adimaGit, isAlani, kaynagiAc } from './akisYardimci';
import { expect, test, type Locator, type Page } from '@playwright/test';
import readXlsxFile from 'read-excel-file/node';
import { EXCEL_TURU, ornekExcelBaytlari } from '../../src/ozellik/crm/test/ornekExcel';
import { acilirdanSec, hareketBitsin } from '../hareketYardimci';
import { kucukHedefleriBul } from '../yardimci';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  rolSec,
  sonaIn,
  yerlesimiDenetle,
  yenidenCizilmeyiBekle,
  type Genislik,
} from './yonetimYardimci';
import { durulmayiBekle } from './hareketOlcer';

/**
 * Telefonda süzgeç, görünüm ve dosya işleri "Listeyi ayarlayın" düğmesinin altındadır.
 * Bölüm kapalıysa açar. Masaüstünde dosya işleri "Dosya aktarın" düğmesinin altındadır.
 */
async function ayarlariAc(page: Page): Promise<void> {
  const dugme = page.getByRole('button', { name: /^(Listeyi ayarlayın|Dosya aktarın)$/ });
  await expect(dugme).toBeVisible({ timeout: 15_000 });
  if ((await dugme.getAttribute('aria-expanded')) === 'false') await dugme.click();
  await expect(dugme).toHaveAttribute('aria-expanded', 'true');
}

/**
 * Dosyayı indirtir ve adını denetler. Uygulamanın verdiği ad `download` özniteliğindedir.
 * Linux WebKit kaydederken boşlukları alt çizgi yapar. Boş bir sayfada da aynısı olur.
 * Bu yüzden ad bağlantıda aynen, inen dosyada boşluk farkıyla sınanır.
 */
async function indirmeyiDenetle(page: Page, dugme: Locator, ad: string): Promise<void> {
  await page.evaluate(() => {
    const tikla = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function izle() {
      document.documentElement.dataset.indirilenAd = this.download;
      HTMLAnchorElement.prototype.click = tikla;
      tikla.call(this);
    };
  });
  const indirme = page.waitForEvent('download');
  await dugme.click();
  const inenAd = (await indirme).suggestedFilename();
  await expect(page.locator('html')).toHaveAttribute('data-indirilen-ad', ad);
  expect([ad, ad.replaceAll(' ', '_')]).toContain(inenAd);
}

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

/** Açılan paneldeki görünen seçenek. Ant Design görünen öğeye rol koymaz. */
function secenek(page: Page, ad: string) {
  return page.locator('.ant-select-item-option').filter({ hasText: new RegExp(`^${ad}$`) });
}

function kartlar(page: Page, liste: string) {
  return page.getByRole('list', { name: liste, exact: true }).locator('> li');
}

/** Konuşulan sonucun yolu: nota geçer, notu yazar ve kaydeder. Son adım açılır. */
async function notlaKaydet(page: Page, metin: string) {
  await page.getByRole('button', { name: 'Devam edin', exact: true }).click();
  await page.getByRole('textbox', { name: 'Not', exact: true }).fill(metin);
  await page.getByRole('button', { name: 'Kaydedin ve devam edin' }).click();
  await expect(page.getByRole('heading', { name: 'Sonraki işi seçin' })).toBeVisible();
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
    await expect(ilk.getByRole('heading', { name: 'Mehmet Öztürk', exact: true })).toBeVisible();
    await expect(ilk.getByText('Fiyat listesini gönderin.')).toBeVisible();
    await expect(ilk.getByText('Bu iş 2 gün gecikti.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('durum süzgeci adrese yazılır ve geri düğmesi önceki listeyi getirir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: 'Adayın durumu' }).click();
    await acilirdanSec(secenek(page, 'Arama'));
    await expect(page).toHaveURL(/\/crm\/adaylar\?adim=arama$/);
    await expect(kartlar(page, 'Adaylar')).toHaveCount(2);
    await page.goBack();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(7);
  });

  test('arama ada ve kuruma bakar', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page
      .getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' })
      .fill('hırdavat');
    await page.getByRole('button', { name: 'Bulun' }).click();
    await expect(page.getByText('“hırdavat” için 1 aday bulundu.')).toBeVisible();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(1);
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(kartlar(page, 'Adaylar')).toHaveCount(7);
  });

  test('aday sayfasında arama düğmesi tek ana düğmedir ve telefonu arar', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await page.getByRole('link', { name: 'Mehmet Öztürk', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Aday');
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk', exact: true })).toBeVisible();
    const ara = page.getByRole('link', { name: 'Adayı telefonla arayın' });
    await expect(ara).toHaveAttribute('href', 'tel:+905550000102');
    expect(await anaDugmeSayisi(page)).toBe(1);
    // Gecikme açık adımda bir kez yazar. Öneriler aynı gecikmeyi yinelemez.
    await expect(isAlani(page).getByText(/gecikti/)).toBeVisible();
    await expect(page.getByText('Geciken görevi bugün tamamlayın.')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sıradaki adımlar' })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);
    // E-postanın tek girişi CRM'in kendi e-posta sayfasıdır. Dış program açılmaz.
    await adimaGit(page, 'sonrasi');
    await expect(page.getByRole('button', { name: 'E-posta hazırlayın' })).toHaveCount(1);
    await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);
    // Alt çubuktaki geri düğmesi önceki adıma, ilk adımda listeye döner.
    await adimaGit(page, 'arama');
    await page.getByRole('link', { name: 'Adaylara dönün' }).click();
    await expect(page.locator('h1')).toHaveText('Adaylarım');
  });

  test('sıradaki aday listenin süzgeciyle açılır ve geri bağlantısı aynı listeye döner', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar?sirala=ad', { rol: 'ortak' });
    // Kartta arama bağlantısı da vardır. Kaydı başlıktaki bağlantı açar.
    const adlar = kartlar(page, 'Adaylar').getByRole('heading').getByRole('link');
    const ikinci = (await adlar.nth(1).textContent()) ?? '';
    await adlar.first().click();
    const gecis = page.getByRole('navigation', { name: 'Adaylar arasında geçiş' });
    await expect(gecis.getByText(/^Listede 1\. aday\./)).toBeVisible();
    await expect(gecis.getByRole('link', { name: /^Önceki aday/ })).toHaveCount(0);
    await gecis.getByRole('link', { name: /^Sıradaki aday/ }).click();
    await expect(page.getByRole('heading', { name: ikinci, exact: true })).toBeVisible();
    await expect(gecis.getByText(/^Listede 2\. aday\./)).toBeVisible();
    await yerlesimiDenetle(page);
    await sonaIn(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Adaylara dönün' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\?sirala=ad$/);
  });

  test('sıradaki fırsat panodaki aynı sütunda açılır', async ({ page }) => {
    await ac(page, '/crm/firsatlar?sirala=-tutar', { rol: 'ortak' });
    const kart = page.locator('main a[href*="sutun=gorusme"]').first();
    await expect(kart).toHaveAttribute('href', /sirala=-tutar/);
    await kart.click();
    const gecis = page.getByRole('navigation', { name: 'Fırsatlar arasında geçiş' });
    await expect(gecis.getByText(/^Listede 1\. fırsat\./)).toBeVisible();
    await expect(gecis.getByRole('link', { name: /^Önceki fırsat/ })).toHaveCount(0);
    await gecis.getByRole('link', { name: /^Sıradaki fırsat/ }).click();
    await expect(gecis.getByText(/^Listede 2\. fırsat\./)).toBeVisible();
    await expect(page).toHaveURL(/sirala=-tutar.*sutun=gorusme/);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('ilk adımda yazmayan öneri kaynağıyla birlikte görünür', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0003', { rol: 'ortak' });
    const oneriler = await kaynagiAc(page, 'oneriler');
    await expect(oneriler.getByRole('listitem').first()).toBeVisible();
    await expect(
      oneriler.getByText('Sistem bu işleri kaydın durumuna bakarak önerir.'),
    ).toBeVisible();
  });

  test('telefonu olmayan adayda bunu söyler ve e-posta ana düğme olur', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0007', { rol: 'ortak' });
    await expect(page.getByText('Bu adayın telefonu kayıtlı değil.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Adayı telefonla arayın' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'E-posta hazırlayın' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
  });

  test('sonuç adımında başlık ile müşterinin yolu aynı karede gelir', async ({ page }) => {
    // Yol sonradan gelirse düğmeler aşağı iner. Kullanıcı o anda yanlış yere basar.
    await page.addInitScript(() => {
      const bak = () => {
        const adim = document.querySelector('[data-parca="adim"]');
        if (!adim) {
          requestAnimationFrame(bak);
          return;
        }
        const yol = document.querySelector('ol[aria-labelledby]:has([data-grup])');
        document.documentElement.dataset.ilkKaredeYol = yol ? 'var' : 'yok';
      };
      requestAnimationFrame(bak);
    });
    await ac(page, '/crm/adaylar/ADY-0002?akis=sonuc', { rol: 'ortak' });
    await expect(page.getByRole('heading', { name: 'Sonucu seçin' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-ilk-karede-yol', 'var');
  });

  test('mağazada görüşürken art arda kısa notlar yazılır', async ({ page }) => {
    // Test uzundur: dört not, yerleşim ve axe. Yavaş makinede 30 saniyeye sığmaz.
    test.setTimeout(60_000);
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak' });
    await adimaGit(page, 'not');
    // Sıra işin sırasıdır: not, takip günü, son not. Kaynaklar sonra gelir.
    const not = page.getByRole('textbox', { name: 'Not', exact: true });
    const sonNotlar = page.getByRole('region', { name: 'Son notlar' });
    const notlar = page.getByRole('list', { name: 'Notlar' }).getByRole('listitem');
    const parcalar = [
      not,
      page.getByRole('textbox', { name: 'Sonraki takip günü' }),
      sonNotlar,
      page.getByRole('heading', { name: 'Gerekirse bakın' }),
    ];
    // Bütün yerler aynı anda ölçülür. Ayrı anlarda ölçülen yerler karşılaştırılamaz.
    const ogeler = await Promise.all(parcalar.map((parca) => parca.elementHandle()));
    const sira = await page.evaluate(
      (hepsi) => hepsi.map((oge) => oge?.getBoundingClientRect().top ?? Number.NaN),
      ogeler,
    );
    expect(sira).toEqual([...sira].sort((a, b) => a - b));

    // Her kayıt son adıma geçer. Kişi çubuktan nota döner ve yenisini yazar.
    for (const metin of [
      'Rafta stok yok.',
      'Cuma yeniden uğrayacağım.',
      'Sahibi öğleden sonra geliyor.',
      'Kasa programı eski.',
    ]) {
      await not.fill(metin);
      // Enter alt satıra geçer. Notu düğme ya da Ctrl ile Enter kaydeder.
      await not.press('Control+Enter');
      await expect(page.getByRole('heading', { name: 'Sonraki işi seçin' })).toBeFocused();
      await adimaGit(page, 'not');
      await expect(not).toHaveValue('');
      await expect(sonNotlar).toContainText(metin);
    }
    // Bütün notlar, saatleri ve düğmeleri kaynak satırındadır.
    const notlarSatiri = await kaynagiAc(page, 'notlar');
    await expect(notlar.first()).toContainText('Kasa programı eski.');
    await expect(notlar.first()).toContainText('Seda Özdemir');
    await expect(notlar.first()).toContainText('10:04');
    await expect(notlar.nth(1)).toContainText('Sahibi öğleden sonra geliyor.');
    // Gün bir kez yazar. Kalan not düğmenin altında değil, akışın devamında açılır.
    await expect(notlar).toHaveCount(5);
    await expect(notlarSatiri.getByText('18 Kasım 2026 Çarşamba')).toHaveCount(1);
    await page.getByRole('button', { name: '1 eski not daha' }).click();
    await expect(notlar).toHaveCount(6);
    // Alt çubuk uzun sayfada bir düğmeyi yarım örtebilir. Sayfa denetimde ekrana bütün sığar.
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);
  });

  for (const yol of [
    '/crm/firsatlar/FRS-0001',
    '/crm/kisiler/KSI-0001',
    '/crm/kurumlar/KRM-0001',
  ]) {
    test(`not kayıt sayfasında yazılır: ${yol}`, async ({ page }) => {
      await ac(page, yol, { rol: 'ortak' });
      // Fırsatta not kendi adımında yazılır, yazılanlar "Notlar" satırında okunur.
      const adimli = yol.includes('/firsatlar/');
      if (adimli) await adimaGit(page, 'not');
      await page.getByRole('textbox', { name: 'Yeni not' }).fill('Kısa bir not.');
      await page
        .getByRole('button', {
          name: adimli ? 'Notu kaydedin ve devam edin' : 'Notu kaydedin',
          exact: true,
        })
        .click();
      if (adimli) await kaynagiAc(page, 'notlar');
      const ilk = page.getByRole('list', { name: 'Notlar' }).getByRole('listitem').first();
      await expect(ilk).toContainText('Kısa bir not.');
      await expect(ilk).toContainText('Seda Özdemir');
      await yerlesimiDenetle(page);
    });
  }

  test('görev tamamlanır, not yazılır ve durum değişir', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak' });
    await adimaGit(page, 'not');
    // Görev işlemleri kaynak satırındadır. Yan bilgi görevi yalnız gösterir.
    await kaynagiAc(page, 'gorevler');
    const gorev = page
      .getByRole('list', { name: 'Görevler' })
      .getByRole('checkbox', { name: /^Fiyat listesini gönderin\./ });
    await expect(gorev).not.toBeChecked();
    // Sabit alt çubuk ekranın altındaki öğeyi örter. Kutu önce ekranın ortasına getirilir.
    await gorev.evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    await gorev.check();
    await expect(page.getByText('Görevi tamamladınız.')).toBeVisible();
    await expect(gorev).toBeChecked();

    const not = page.getByRole('textbox', { name: 'Not', exact: true });
    await not.fill('Cuma günü yeniden arayacağım.');
    await page.getByRole('button', { name: 'Kaydedin ve devam edin' }).click();
    await expect(page.getByRole('heading', { name: 'Sonraki işi seçin' })).toBeFocused();
    await expect(page.getByText('Yazdıklarınızı kaydettiniz.')).toHaveCount(1);
    await adimaGit(page, 'not');
    await expect(
      page.getByRole('region', { name: 'Son notlar' }).getByText('Cuma günü yeniden arayacağım.'),
    ).toBeVisible();
    await expect(not).toHaveValue('');

    // Müşteri ilgilenir. Sıra Kurulum grubuna geçer.
    await adimaGit(page, 'sonuc');
    await page.getByRole('button', { name: 'İlgileniyor', exact: true }).click();
    await notlaKaydet(page, 'Demo istiyor.');
    await expect(page.getByText('Adayın durumunu “Kurulum: Planlanacak” yaptınız.')).toBeVisible();
    await adimaGit(page, 'sonuc');
    await expect(page.getByRole('button', { name: 'Kurulum', exact: true })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await yerlesimiDenetle(page);
  });

  test('durum adım adım seçilir: arama, ilgi, kurulum günü', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak' });
    const dugme = (ad: string) => page.getByRole('button', { name: ad, exact: true });
    await adimaGit(page, 'sonuc');
    // Sırası gelmeyen grup açılmaz.
    await expect(
      page.getByRole('button', { name: 'Kurulum Bu aşama şimdi açılmaz.' }),
    ).toBeDisabled();
    await dugme('Görüşüldü').click();
    await notlaKaydet(page, 'İlk görüşme.');
    await adimaGit(page, 'sonuc');
    await expect(dugme('İlgi')).toHaveAttribute('aria-current', 'true');
    await dugme('İlgileniyor').click();
    await notlaKaydet(page, 'Demo istiyor.');
    await adimaGit(page, 'sonuc');
    await expect(dugme('Kurulum')).toHaveAttribute('aria-current', 'true');
    await dugme('Planlandı').click();
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);
    // Gün seçilmeden kayıt olmaz.
    await dugme('Devam edin').click();
    await page.getByRole('textbox', { name: 'Not', exact: true }).fill('Saati soracağım.');
    await dugme('Kaydedin ve devam edin').click();
    await expect(page.getByRole('heading', { name: 'Sonucu seçin' })).toBeVisible();
    await expect(page.getByText('Sonuç kaydedilmedi. Günü seçin.', { exact: true })).toBeVisible();
    // Açılan takvim farenin altına gelirse, üstünde durulan günü yazar. Fare önce çekilir.
    await page.mouse.move(0, 0);
    await page.getByRole('textbox', { name: 'Gün' }).fill('25.11.2026');
    // Gün, alandan çıkınca seçilir. Boş saatler o zaman okunur.
    await page.keyboard.press('Tab');
    await page.getByRole('combobox', { name: 'Saat' }).click();
    await acilirdanSec(secenek(page, '10:30'));
    await notlaKaydet(page, 'Saat uygun.');
    await expect(page.getByText('Adayın durumunu “Kurulum: Planlandı” yaptınız.')).toBeVisible();
    await expect(await kaynagiAc(page, 'gorevler')).toContainText('10:30');
    // Kullanıcı önceki gruba dönebilir.
    await adimaGit(page, 'sonuc');
    await page.getByRole('button', { name: 'İlgi Bu aşama bitti.' }).click();
    await expect(dugme('Düşünüyor')).toBeVisible();
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);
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
    await page
      .getByRole('link', { name: 'Demirtaş Lojistik başlangıç paketi', exact: true })
      .click();
    await expect(page.locator('h1')).toHaveText('Fırsat');
    // "Fırsatlar" başlığı da "Fırsat" metnini taşır. Sayım fırsat sayfası çizilince yapılır.
    await expect(
      page.getByRole('heading', { name: 'Demirtaş Lojistik başlangıç paketi', level: 2 }),
    ).toBeVisible();
    // Aşama kendi adımında değişir.
    await adimaGit(page, 'asama');
    await expect(page.getByRole('button', { name: '“Teklif” aşamasına geçin' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await page.getByRole('button', { name: '“Teklif” aşamasına geçin' }).click();
    await expect(isAlani(page).getByRole('list', { name: 'Satış aşaması' })).toBeVisible();
    await expect(
      isAlani(page).getByRole('status').getByText('Fırsatı “Teklif” aşamasına taşıdınız.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: '“Pazarlık” aşamasına geçin' })).toBeVisible();
    await yerlesimiDenetle(page);
    // Alt çubuk kaydırılan içeriğin bir bölümünü örter. Denetim sayfanın sonunda yapılır.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await axeDenetle(page);
    await adimaGit(page, 'gorusme');
    await page.getByRole('link', { name: 'Fırsatlara dönün' }).click();
    await expect(kartlar(page, 'Teklif')).toHaveCount(2);
    await expect(kartlar(page, 'Görüşme')).toHaveCount(1);
  });

  test('kazanılan fırsatta taşıma düğmesi yoktur', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0004', { rol: 'ortak' });
    await expect(isAlani(page).getByText('Bu fırsatı kazandınız.')).toBeVisible();
    // Ana düğme yalnız kayıttan çıkarır. Aşamayı hiçbir adımda değiştirmez.
    const tasima = page.getByRole('button', {
      name: /aşamasına geçin$|^(Kazanıldı|Kaybedildi) yapın$/,
    });
    expect(await anaDugmeSayisi(page)).toBe(1);
    await expect(tasima).toHaveCount(0);
    await adimaGit(page, 'asama');
    expect(await anaDugmeSayisi(page)).toBe(1);
    await expect(tasima).toHaveCount(0);
    const bilgiler = await kaynagiAc(page, 'bilgiler');
    await expect(bilgiler.getByText('18.750,50 ₺', { exact: true })).toBeVisible();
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
    await page.getByRole('link', { name: 'Burak Poyraz', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Kişi');
    await expect(page.getByRole('link', { name: 'Kişiyi telefonla arayın' })).toHaveAttribute(
      'href',
      'tel:+902120000204',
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
    await expect(kartlar(page, 'Kişiler')).toHaveCount(2);
    await expect(kartlar(page, 'Bu kurumun fırsatları')).toHaveCount(2);
    await expect(
      page.getByRole('list', { name: 'Notlar' }).getByText('İki mağazası var.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('görevler gruplanır ve tamamlanan görev yerinde kalır', async ({ page }) => {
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
      .getByRole('checkbox', { name: /^Fiyat listesini gönderin\./ })
      .click();
    await expect(page.getByText('Görevi tamamladınız.')).toBeVisible();
    await expect(page.getByText('1 görev gecikti.')).toBeVisible();
    const gecikenler = page.getByRole('list', { name: 'Gecikenler' });
    await expect(gecikenler.locator('> li')).toHaveCount(2);
    await expect(gecikenler.getByRole('button', { name: /^Geri alın: / })).toHaveCount(1);
    await page.getByText('Tamamlanan', { exact: true }).click();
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
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk', exact: true })).toBeVisible();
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
  test('görünüm seçimi adrese yazılır ve geri düğmesi panoyu getirir', async ({ page }) => {
    await ac(page, '/crm/firsatlar', { rol: 'ortak' });
    // Telefonda yedi sekme sığmaz. Görünüm markalı seçim kutusuyla seçilir.
    await ayarlariAc(page);
    const secim = page.getByRole('combobox', { name: 'Fırsatları nasıl görmek istiyorsunuz?' });
    await expect(page.getByRole('tab')).toHaveCount(0);
    await secim.click();
    await acilirdanSec(secenek(page, 'Tablo'));
    await expect(page).toHaveURL(/\/crm\/firsatlar\?gorunum=tablo$/);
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
    await page.getByRole('link', { name: 'Yıldız Tekstil mağaza paketi', exact: true }).click();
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
    await acilirdanSec(secenek(page, 'Beklenen kapanış ayına göre'));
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
  test('yedi görünüm seçim kutusundan açılır ve her biri erişilebilirdir', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/firsatlar', { rol: 'ortak', genislik: MASAUSTU });
    // Açılış görünümü panodur. Pano en sona alınır, böylece her seçim yeni bir görünüm açar.
    for (const ad of [...GORUNUM_ADLARI.slice(1), GORUNUM_ADLARI[0]]) {
      await gorunumuSec(page, 'Fırsatları nasıl görmek istiyorsunuz?', ad);
      await expect(page.locator('main [data-parca="liste-govdesi"]')).toBeVisible();
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
  });

  test('görünüm değişince öteki görünümün süzgeci adresten silinir', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=pivot&satir=ay&olcu=sayi', {
      rol: 'ortak',
      genislik: MASAUSTU,
    });
    await gorunumuSec(page, 'Fırsatları nasıl görmek istiyorsunuz?', 'Huni');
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
    // Düğme hızlı kaydı açar. Ayrıntılı form oradaki bağlantıdadır.
    await page.getByRole('link', { name: 'Ayrıntılı formu açın' }).click();
    await expect(page.locator('h1')).toHaveText('Yeni aday');
    await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Deniz Aktaş');
    await page.getByRole('combobox', { name: /^Kurum/ }).fill('Aktaş Züccaciye');
    await page.getByRole('textbox', { name: /E-posta/ }).fill('aday02@ornek.test');
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await acilirdanSec(secenek(page, 'Fuar'));
    // Açılır liste kapanırken yarı saydamdır. Denetim liste kapandıktan sonra yapılır.
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    // Şirketin kendi alanı da formdadır. Bu alan için ön yüz kodu yazılmadı.
    await expect(page.getByRole('spinbutton', { name: /Çalışan sayısı/ })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Gönder düğmesi telefonda alt çubuktadır ve sayfanın tek ana düğmesidir.
    expect(await anaDugmeSayisi(page)).toBe(1);
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await expect(page.getByText('Benzer kayıt var')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mehmet Öztürk kaydını açın' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Ad ve soyad/ })).toHaveValue('Deniz Aktaş');
    await axeDenetle(page);
    // Form değişince eski onay kalkar. Son bilgiler yeniden denetlenir.
    await page.getByRole('textbox', { name: /Ad ve soyad/ }).fill('Deniz Aktaş Yılmaz');
    await expect(page.getByRole('button', { name: 'Yine de yeni aday ekleyin' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await page.getByRole('button', { name: 'Yine de yeni aday ekleyin' }).click();
    await expect(page.locator('h1')).toHaveText('Aday');
    await expect(
      page.getByRole('heading', { name: 'Deniz Aktaş Yılmaz', exact: true }),
    ).toBeVisible();
    await expect(await kaynagiAc(page, 'gecmis')).toContainText('Bu kaydı siz açtınız.');
    // Sistem ilk arama gününü önerir. Görev kullanıcı kaydedince açılır.
    const ilkArama = await kaynagiAc(page, 'ilk-arama');
    await expect(ilkArama.getByRole('textbox')).toHaveValue('18 Kasım 2026 Çarşamba');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ilkArama.getByRole('button', { name: 'İlk arama gününü kaydedin' }).click();
    await expect(
      ilkArama.getByRole('status').getByText('İlk arama gününü kaydettiniz.'),
    ).toBeVisible();
    await expect(page.getByText('Müşteriyi arayın.').first()).toBeVisible();
  });

  test('görüşme kaydedilir, görev eklenir ve ikisi de sayfada görünür', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0007', { rol: 'ortak' });
    // Aday sayfasında görüşme, sonuç alanında notla birlikte kaydedilir.
    await expect(page.getByRole('button', { name: 'Görüşme kaydedin' })).toHaveCount(0);
    await adimaGit(page, 'not');
    const sonuc = isAlani(page);
    await sonuc.getByRole('textbox', { name: 'Not', exact: true }).fill('Katalog istedi.');
    await sonuc.getByRole('combobox', { name: 'Nasıl görüştünüz?' }).click();
    await acilirdanSec(secenek(page, 'Telefonla'));
    // Seçimden sonra düğmenin 1-2 pikseli sabit alt çubuğun üstünden görünür. axe yarısı örtülü
    // düğmeyi küçük hedef sayar. Kullanıcı gibi düğmeye kaydırılır ve sayfa orada taranır.
    const kaydet = page.getByRole('button', { name: 'Kaydedin ve devam edin' });
    await expect(kaydet).toBeInViewport({ ratio: 1 });
    await sonuc
      .getByRole('combobox', { name: 'Nasıl görüştünüz?' })
      .evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    await axeDenetle(page);
    await kaydet.click();
    await expect(page.getByText('Yazdıklarınızı kaydettiniz.')).toBeVisible();
    // Görüşme geçmişe yazılır. İlk adım da son işlem olarak gösterir.
    await expect(await kaynagiAc(page, 'gecmis')).toContainText('Telefonla görüştünüz.');
    await adimaGit(page, 'arama');
    await expect(page.locator('[data-parca="son-gorusme"]')).toContainText('Telefonla görüştünüz.');

    const islemler = await kaynagiAc(page, 'islemler');
    await islemler.getByRole('button', { name: 'Görev ekleyin', exact: true }).click();
    const gorev = page.getByRole('dialog', { name: 'Yeni görev' });
    await gorev
      .getByRole('textbox', { name: /^Görev\b/ })
      .first()
      .fill('Kataloğu gönderin.');
    const gun = gorev.getByRole('textbox', { name: /Görevin günü/ });
    // Kullanıcı günü takvimden seçer. Test, açılan ayın ilk gününe dokunur.
    await gun.click();
    await acilirdanSec(
      page
        .locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-cell-in-view')
        .first(),
    );
    await expect(gun).not.toHaveValue('');
    await gorev.getByRole('button', { name: 'Görevi ekleyin' }).click();
    await expect(page.getByText('Görevi eklediniz.')).toBeVisible();
    await kaynagiAc(page, 'gorevler');
    await expect(page.getByRole('checkbox', { name: /Kataloğu gönderin\./ })).toBeVisible();
  });

  test('aday fırsata dönüştürülür ve fırsat sayfası açılır', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0003', { rol: 'ortak' });
    await adimaGit(page, 'sonrasi');
    await page.getByRole('button', { name: /^Fırsata dönüştürün/ }).click();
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
    const bilgiler = await kaynagiAc(page, 'bilgiler');
    await expect(bilgiler.getByText('75.000 ₺', { exact: true })).toBeVisible();
    await expect(bilgiler.getByText('İki mağazasını tek yerden yönetmek istiyor.')).toBeVisible();
  });

  test('fırsat temel soruları cevaplar ve eksik bilgiyi söyler', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002', { rol: 'ortak' });
    // Eksikler aşama değişmeden önce, "Aşama" adımında söylenir.
    await adimaGit(page, 'asama');
    await expect(page.getByText('Bu fırsatta eksik bilgi var')).toBeVisible();
    await expect(page.getByText('Müşterinin ihtiyacını yazın.')).toBeVisible();
    await expect(page.getByText('Bir görüşme kaydedin.')).toBeVisible();
    const ozet = await kaynagiAc(page, 'bilgiler');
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
    await expect(ozet.getByText('8.400 ₺', { exact: true })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('fırsat kaybedilirken kayıp nedeni sorulur ve özette görünür', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002', { rol: 'ortak' });
    await adimaGit(page, 'asama');
    await page.getByRole('combobox', { name: 'Fırsatın aşamasını seçin' }).click();
    await acilirdanSec(secenek(page, 'Kaybedildi'));
    const cekmece = page.getByRole('dialog', { name: 'Kayıp nedeni' });
    await expect(cekmece.getByText('Fırsatı kaybedildi yapmak için nedenini seçin.')).toBeVisible();
    await cekmece.getByRole('combobox', { name: /Fırsat neden kaybedildi/ }).click();
    await acilirdanSec(secenek(page, 'Rakibi seçti'));
    await cekmece.getByRole('button', { name: 'Fırsatı kaybedildi yapın' }).click();
    await expect(page.getByText('Bu fırsatı kaybettiniz.')).toBeVisible();
    const ozet = await kaynagiAc(page, 'bilgiler');
    await expect(ozet.getByText('Neden kaybedildi?')).toBeVisible();
    await expect(ozet.getByText('Rakibi seçti')).toBeVisible();
    await expect(page.getByText('Bu fırsatta eksik bilgi var')).toHaveCount(0);
  });

  test('kurum sayfası bağlı kayıtların geçmişini tek akışta gösterir', async ({ page }) => {
    await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'ortak' });
    const gecmis = page.getByRole('region', { name: 'Geçmiş' });
    await gecmis.getByRole('button', { name: 'Daha fazla gösterin' }).click();
    await expect(gecmis.getByText('Akın Mobilya yıllık paket kaydı').first()).toBeVisible();
    await expect(gecmis.getByText('Selin Akın kaydı').first()).toBeVisible();
    await expect(gecmis.getByText('Sabah saatlerinde aranmak istiyor.')).toBeVisible();
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);
  });

  test('mükerrer kayıtlar onayla birleştirilir', async ({ page }) => {
    await ac(page, '/crm/kurumlar', { rol: 'ag-lideri' });
    await ayarlariAc(page);
    await page.getByRole('link', { name: 'Mükerrer kayıtları görün' }).click();
    await expect(page.locator('h1')).toHaveText('Mükerrer kayıtlar');
    const gruplar = page.getByRole('list', { name: 'Mükerrer kayıt grupları' }).locator('> li');
    await expect(gruplar).toHaveCount(2);
    await page.getByRole('button', { name: 'KRM-0005 ile karşılaştırın: KRM-0009' }).click();
    const pencere = page.getByRole('dialog');
    await expect(pencere.getByText('Ege Ambalaj A.Ş., KRM-0009')).toBeVisible();
    await pencere.getByRole('button', { name: 'Devam edin' }).click();
    await expect(
      pencere.getByText(
        'Sistem “Ege Ambalaj A.Ş., KRM-0009” kaydını siler. Bağlı kayıtlarını “Ege Ambalaj, KRM-0005” kaydına taşır.',
      ),
    ).toBeVisible();
    await expect(pencere.getByText('Bu işlem geri alınmaz.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await pencere.getByRole('button', { name: 'Kayıtları birleştirin' }).click();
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
    await expect(page.getByText('Bugün 4 açık fırsatınız var.')).toBeVisible();
    await expect(page.getByText('Açık fırsatların bugünkü toplamı 330.500 ₺.')).toBeVisible();
    await expect(page.getByText('Bu fırsatların bugünkü beklenen değeri 172.000 ₺.')).toBeVisible();
    await expect(
      page.getByText('Bütün tarihlerde kapanan fırsatların %50 kadarını kazandınız.'),
    ).toBeVisible();
    const aylar = page.getByRole('list', { name: 'Aylara göre tahmin' }).locator('> li');
    await expect(aylar).toHaveCount(2);
    await expect(
      aylar.first().getByText('Kasım 2026 ayının beklenen değeri 150.800 ₺.'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sorumlu performansı' })).toBeVisible();
    await expect(page.getByText('Bütün tarihlerde bu neden 1 fırsat kaybettirdi.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('yönetim ekibi raporda projenin bütün sorumlularını görür', async ({ page }) => {
    await ac(page, '/crm/raporlar', { rol: 'sahip' });
    await expect(page.getByText('Projede bugün 7 açık fırsat var.')).toBeVisible();
    await expect(
      page.getByText('Bütün tarihlerde kapanan fırsatların %66,67 kadarını ortaklar kazandı.'),
    ).toBeVisible();
    await expect(page.getByText('Kapanan fırsatları kazanma oranı (bütün tarihler)')).toHaveCount(
      3,
    );
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('teklif hazırlanır, sunucu toplamı hesaplar ve teklif gönderildi yapılır', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'ortak' });
    // Son teklif "Teklif" adımının başındadır.
    await adimaGit(page, 'teklif');
    const ustteki = page.locator('[data-bolum="firsatin-teklifi"]');
    await expect(ustteki.getByRole('link', { name: 'TKL-0001 numaralı teklif' })).toBeVisible();
    await expect(ustteki.getByText('Gönderildi')).toBeVisible();
    // Yeni teklif bu adımın ana düğmesidir.
    await page.getByRole('button', { name: 'Teklif hazırlayın' }).click();
    await expect(page).toHaveURL(/\/crm\/firsatlar\/FRS-0001\/teklif$/);
    await expect(page.locator('h1')).toHaveText('Yeni teklif');
    await expect(page.getByText('Ürün seçince hesap burada görünür.')).toBeVisible();

    // İlk kalem satırı hazır gelir.
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await acilirdanSec(secenek(page, 'Mağaza paketi \\(yıllık\\)'));
    await page.getByRole('spinbutton', { name: 'Miktar' }).fill('2');
    await page.getByRole('spinbutton', { name: 'İskonto yüzdesi' }).fill('10');

    // Telefonda her kalem kendi satırlarında yazar. Birim fiyat, KDV ve toplam görünür.
    const kalem = page.locator('main li[data-urun]').filter({ hasText: 'Mağaza paketi' });
    await expect(kalem).toContainText('103.680 ₺');
    for (const ad of ['Birim fiyat', 'KDV', 'Toplam']) {
      await expect(kalem.getByText(ad, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Genel toplam', { exact: true })).toBeVisible();
    await expect(page.locator('dd[data-toplam="genel"]')).toHaveText('103.680 ₺');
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
    await sonaIn(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Teklifi gönderildi yapın' }).click();
    await expect(page.getByText('Teklifin durumunu “Gönderildi” yaptınız.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Teklifi kabul edildi yapın' })).toBeVisible();

    await page.getByRole('link', { name: 'Fırsata dönün' }).click();
    // Kişi kaldığı işe döner.
    await expect(page.locator('[data-adim="teklif"]')).toHaveAttribute('aria-current', 'step');
    await expect(ustteki.getByRole('link', { name: 'TKL-0003 numaralı teklif' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Eski teklifler' }).locator('> li')).toHaveCount(1);
    const gecmis = await kaynagiAc(page, 'gecmis');
    await expect(gecmis.getByRole('listitem').getByText('Teklif hazırladınız.')).toBeVisible();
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
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await acilirdanSec(secenek(page, 'Başlangıç paketi \\(yıllık\\)'));
    await expect(page.getByRole('status').filter({ hasText: 'Teklifin genel toplamı' })).toHaveText(
      'Teklifin genel toplamı 28.800 ₺.',
    );
    await page.getByRole('button', { name: '1. satırı silin' }).click();
    await expect(page.getByText('Ürün seçince hesap burada görünür.')).toBeVisible();
    await expect(page.locator('main li[data-urun]')).toHaveCount(0);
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
    await expect(
      page.getByRole('columnheader', { name: 'Kapanan fırsatları kazanma oranı (bütün tarihler)' }),
    ).toBeVisible();
    const kazanma = page
      .getByRole('table')
      .filter({ hasText: 'Kapanan fırsatları kazanma oranı (bütün tarihler)' });
    await expect(kazanma.getByRole('row')).toHaveCount(4);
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

  /** Düzenlenen e-posta. Metinler işaretiyle bulunur. */
  const sablon = (page: Page) =>
    page.frameLocator('iframe[title="E-postanın metni. Yazıları buradan değiştirebilirsiniz."]');
  const metin = (page: Page, anahtar: string) =>
    sablon(page).locator(`[data-metin="${anahtar}"]`).first();
  const sonYaz = async (page: Page, anahtar: string, yazi: string) => {
    await metin(page, anahtar).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(yazi);
  };
  const kaydedildi = (page: Page) => page.getByText('Yazdıklarınız kaydedildi.');

  test('ortak e-postayı şablonun üstünde değiştirir, önizler ve gönderir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak' });
    await adimaGit(page, 'sonrasi');
    await page.getByRole('button', { name: 'E-posta hazırlayın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0001\/eposta$/);
    await expect(page.locator('h1')).toHaveText('Müşteriye e-posta');
    await expect(
      page.getByText('E-posta Ayşe Korkmaz adlı kişiye gidecek. Adresi aday01@ornek.test.'),
    ).toBeVisible();
    const konu = page.getByRole('textbox', { name: 'Konu' });
    await expect(konu).toHaveValue('Müşterilerinizin SGK teşvikleri tek panelde');
    await expect(
      sablon(page).getByText('Bu notu Korkmaz Züccaciye için hazırladık.'),
    ).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    // Sayfanın sonunda gönderme çubuğu kendi yerindedir. Taranan hiçbir düğmenin üstüne gelmez.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await axeDenetle(page, 'iframe');

    // İçerik seçimi e-postayı değiştirir.
    await page.getByRole('button', { name: 'İçeriği seçin' }).click();
    await page.getByRole('combobox', { name: 'Kime yazıyorsunuz?' }).click();
    await acilirdanSec(secenek(page, 'İK çalışanı'));
    await page.getByRole('button', { name: 'Uygulayın' }).click();
    await expect(konu).toHaveValue('Sağlık raporu ve İŞKUR işleri için kısa bir not');
    // Pencere kapanınca odak açan düğmeye döner. Daha erken yazılan metin o düğmeye gider ve kaybolur.
    await expect(page.getByRole('button', { name: 'İçeriği seçin' })).toBeFocused();
    await konu.fill('Kısa bir tanışma notu');
    await expect(konu).toHaveValue('Kısa bir tanışma notu');

    // Kullanıcı metne ve imzasına şablonun üstünde yazar. Yazdığı kendiliğinden kaydedilir.
    await sonYaz(page, 'selam', 'Merhaba Ayşe Hanım,');
    await expect(kaydedildi(page)).toBeVisible();
    await sonYaz(page, 'imza:unvan', 'Bölge sorumlusu');
    await page.getByText('Önizleme', { exact: true }).click();
    const onizleme = page.frameLocator('iframe[title="E-postanın önizlemesi"]');
    await expect(onizleme.getByText('Merhaba Ayşe Hanım,')).toBeVisible();
    await expect(onizleme.getByText('Bölge sorumlusu')).toBeVisible();
    await expect(onizleme.locator('[data-metin], [contenteditable]')).toHaveCount(0);
    await expect(page.getByText('Konu: Kısa bir tanışma notu')).toBeVisible();
    await page.getByText('Düzenleme', { exact: true }).click();

    // Son harf yazılır yazılmaz gönderilir. Giden istek ekrandaki metni taşır.
    await sonYaz(page, 'selam', 'Son hâli budur,');
    const istek = page.waitForRequest((i) => i.url().endsWith('/crm/eposta/gonder'));
    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    expect((await istek).postDataJSON()).toMatchObject({
      metinler: { selam: 'Son hâli budur,' },
      alanlar: { kitle: 'ik-calisan' },
    });
    // Sıradaki e-posta gönderildi diye yazılmaz. Ekran gerçek sonucu kendisi yeniler.
    await expect(page.getByText('E-posta gönderim sırasında bekliyor.')).toBeVisible();
    await expect(page.getByText('E-postayı gönderdik.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'E-postayı gönderin' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Adaya dönün' }).click();
    // Olay geçmişte durur. İlk adım da son işlemi söyler.
    const gecmis = await kaynagiAc(page, 'gecmis');
    await expect(gecmis.getByText('E-posta gönderdiniz.', { exact: true })).toBeVisible();
    await expect(page.locator('[data-parca="son-gorusme"]')).toContainText('E-posta gönderdiniz.');
  });

  test('ekranda görünen metin ile giden metin ayrılmaz', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    const selam = metin(page, 'selam');
    await expect(selam).toHaveText('Sayın Ayşe Korkmaz,');

    // Boş bırakılan metin hazır metne döner. Öteki metinde yazılan kaybolmaz.
    await sonYaz(page, 'kart:tesvik:baslik', 'Yeni başlık');
    await selam.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await metin(page, 'urun-basligi').click();
    await page.getByRole('heading', { name: 'Alıcı ve gönderen' }).click();
    await expect(selam).toHaveText('Sayın Ayşe Korkmaz,');
    await expect(metin(page, 'kart:tesvik:baslik')).toHaveText('Yeni başlık');

    // Sunucunun reddettiği uzun metin ekranda kalır ve e-posta gitmez.
    const uzun = 'Uzun metin '.repeat(40).trim();
    await selam.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(uzun);
    await page.getByRole('heading', { name: 'Alıcı ve gönderen' }).click();
    await expect(page.getByText('Son değişikliğiniz kaydedilmedi', { exact: true })).toBeVisible();
    await expect(selam).toHaveText(uzun);
    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    await expect(page.getByText(/Bu yüzden e-postayı göndermedik\./)).toBeVisible();

    // Hazır metne dönünce ekrandaki uzun metin de kalkar.
    await page.getByRole('button', { name: 'Hazır metne dönün' }).click();
    await expect(selam).toHaveText('Sayın Ayşe Korkmaz,');
    await expect(metin(page, 'kart:tesvik:baslik')).not.toHaveText('Yeni başlık');
  });

  test('e-posta giderken metin değişmez, gönderim başarısız olursa yazılanlar durur', async ({
    page,
  }) => {
    // Gönderme isteği test bırakana kadar bekler, sonra hata verir.
    await page.addInitScript(() => {
      const asil = window.fetch;
      window.fetch = async (girdi, secenek) => {
        const adres = girdi instanceof Request ? girdi.url : String(girdi);
        if (!adres.endsWith('/crm/eposta/gonder')) return asil(girdi, secenek);
        await new Promise((bitti) => window.addEventListener('birak', bitti, { once: true }));
        return Response.json({ kod: 'hata', mesaj: 'E-posta gönderilemedi.' }, { status: 500 });
      };
    });
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await sonYaz(page, 'selam', 'Merhaba,');
    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    const selam = metin(page, 'selam');
    await expect(selam).toHaveAttribute('contenteditable', 'false');
    await selam.click();
    await page.keyboard.type('EK');
    await page.evaluate(() => window.dispatchEvent(new Event('birak')));
    await expect(selam).not.toHaveAttribute('contenteditable', 'false');
    await expect(selam).toHaveText('Merhaba,');
    await expect(page.getByRole('button', { name: 'E-postayı gönderin' })).toBeEnabled();
  });

  test('klavye yalnız yazılabilir metinleri gezer, odakta çevre halkası olmaz', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await expect(sablon(page).locator('a[href]')).toHaveCount(0);
    const metinler = sablon(page).locator('[data-metin]');
    await expect(metinler.first()).toHaveAttribute('role', 'textbox');
    for (const oge of await metinler.all()) await expect(oge).toHaveAttribute('aria-label', /\S/);
    await metin(page, 'selam').click();
    await page.keyboard.press('Tab');
    const odak = await sablon(page)
      .locator('[data-metin]:focus')
      .evaluate((oge) => {
        const stil = getComputedStyle(oge);
        return { cerceve: stil.outlineStyle, golge: stil.boxShadow, sira: oge.dataset.metin };
      });
    expect(odak.sira).not.toBe('selam');
    expect(odak.cerceve).toBe('none');
    expect(odak.golge).toContain('inset');
  });

  test('düzenlenen e-postada betik ve ağ isteği çalışmaz', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await expect(metin(page, 'selam')).toBeVisible();
    const kural = await page.evaluate(async () => {
      const asil = document.querySelector<HTMLIFrameElement>('iframe[sandbox*="allow-scripts"]');
      const deneme = document.createElement('iframe');
      deneme.setAttribute('sandbox', asil?.getAttribute('sandbox') ?? '');
      // Sunucunun belgesine zararlı kod girdiği varsayılır. Kural bu kodu yine de durdurur.
      deneme.srcdoc = (asil?.srcdoc ?? '').replace(
        /<body[^>]*>/,
        `$&<script>parent.sizdi = 1</script><img src="x" onerror="parent.sizdi = 2">`,
      );
      await new Promise((bitti) => {
        deneme.onload = bitti;
        document.body.append(deneme);
      });
      await new Promise((bitti) => setTimeout(bitti, 300));
      const adresler = [...(deneme.contentDocument?.querySelectorAll('img') ?? [])].map(
        (oge) => oge.getAttribute('src') ?? '',
      );
      const resim = adresler.filter((adres) => adres === 'x').length;
      // Logo e-postanın içindedir. Ondan başka resim olmamalıdır.
      const disari = adresler.filter(
        (adres) => adres !== 'x' && !adres.startsWith('data:image/png;base64,'),
      );
      const bicim = deneme.contentDocument?.compatMode;
      deneme.remove();
      return { resim, disari, bicim, sizdi: (window as { sizdi?: number }).sizdi ?? null };
    });
    expect(kural).toEqual({ resim: 1, disari: [], bicim: 'CSS1Compat', sizdi: null });
  });

  test('uzun adres telefonda e-postayı yana taşırmaz', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await sonYaz(page, 'imza:eposta', `${'uzunadres'.repeat(6)}@ornek.test`);
    await expect(kaydedildi(page)).toBeVisible();
    const tasma = await sablon(page)
      .locator('html')
      .evaluate((kok) => kok.scrollWidth - kok.clientWidth);
    expect(tasma).toBe(0);
  });

  test('muhasebe yalnız kendi imzasını değiştirir', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001/eposta', { rol: 'muhasebe' });
    await page.getByText('Düzenleme', { exact: true }).click();
    await expect(page.getByText(/Burada yalnız imzanızı değiştirebilirsiniz\./)).toBeVisible();
    await expect(sablon(page).locator('[contenteditable]')).toHaveCount(4);
    await sonYaz(page, 'imza:unvan', 'Muhasebe uzmanı');
    await expect(kaydedildi(page)).toBeVisible();
    const belge = page.frameLocator('iframe[title="Teklif belgesinin önizlemesi"]');
    await expect(belge.getByText('Muhasebe uzmanı').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'E-postayı gönderin' })).toHaveCount(0);
  });

  test('tam ekran önizlemede cihaz ve yön seçilir', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Tam ekran önizleyin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Tam ekran önizleme' });
    const en = () =>
      pencere.locator('iframe').evaluate((oge) => (oge as HTMLIFrameElement).clientWidth);
    await expect.poll(en).toBe(390);
    await pencere.getByTitle('Yatay').click();
    await expect.poll(en).toBe(844);
    await pencere.getByTitle('Tablet').click();
    await expect.poll(en).toBe(1180);
    await pencere.getByTitle('Dizüstü').click();
    await expect.poll(en).toBe(1366);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
  });

  test('taslak teklif e-postayla gönderilir ve teklif gönderildi olur', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/firsatlar/FRS-0001/teklif', { rol: 'ortak' });
    await page.getByRole('combobox', { name: 'Ürün' }).click();
    await acilirdanSec(secenek(page, 'Başlangıç paketi \\(yıllık\\)'));
    await page.getByRole('button', { name: 'Teklifi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003$/);
    await page.getByRole('button', { name: 'Teklifi e-postayla gönderin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-0003\/eposta$/);
    await expect(page.getByRole('textbox', { name: 'Konu' })).toHaveValue(
      'Fiyat teklifiniz (TKL-0003)',
    );
    await expect(
      page.getByRole('list', { name: 'Ekler' }).getByText('Teklif-TKL-0003.pdf'),
    ).toBeVisible();
    const belge = page.frameLocator('iframe[title="Teklif belgesinin önizlemesi"]');
    await expect(belge.getByText('Sayın Selin Akın,')).toBeVisible();
    // Belgede genel toplam iki yerde yazar: özet sayfasında ve hesap sayfasında.
    await expect(belge.getByText('Genel toplam').first()).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await page.getByRole('button', { name: 'E-postayı gönderin' }).click();
    await expect(page.getByText('E-posta gönderim sırasında bekliyor.')).toBeVisible();
    await page.getByRole('link', { name: 'Teklife dönün' }).click();
    // Sonuç gelmeden teklif taslak kalır. Sonuç gelince teklifin durumu kendiliğinden yenilenir.
    const ust = page.getByRole('region', { name: 'TKL-0003 numaralı teklif' });
    await expect(ust.getByText('Gönderildi', { exact: true })).toBeVisible({ timeout: 15_000 });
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
    await expect(page.getByText('Mailgun gönderim anahtarı kayıtlı değil.')).toBeVisible();
    // Bağlantı adresleri kapalı "Teknik bilgi" bölümündedir.
    const adres = page.getByText('POST https://api.mailgun.net/v3/mg.ornek.test/messages');
    await expect(adres).toBeHidden();
    await page.getByRole('button', { name: 'Teknik bilgi' }).click();
    await expect(adres).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    const anahtar = page.getByLabel('Mailgun gönderim anahtarı', { exact: true });
    await expect(anahtar).toHaveAttribute('type', 'password');
    await anahtar.fill('key-ornek-gizli-deger');
    await page.getByRole('textbox', { name: 'Mailgun alan adı' }).fill('mg.segika.test');
    await page.getByRole('button', { name: 'Ayarları kaydedin' }).click();
    await expect(page.getByText('Ayarları kaydettiniz.')).toBeVisible();
    await expect(
      page.getByText('Mailgun gönderim anahtarı kayıtlı.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Mailgun gönderim anahtarı', { exact: true })).toHaveValue('');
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
    const sablon = page.frameLocator(
      'iframe[title="E-postanın metni. Yazıları buradan değiştirebilirsiniz."]',
    );
    for (const [alan, yazi] of [
      ['unvan', 'Kıdemli satış danışmanı'],
      ['telefon', '0 (532) 000 00 00'],
    ] as const) {
      await sablon.locator(`[data-metin="imza:${alan}"]`).click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(yazi);
    }
    await expect(page.getByText('Yazdıklarınız kaydedildi.')).toBeVisible();
    await expect(belge.getByText('Kıdemli satış danışmanı')).toBeVisible();
    await expect(belge.getByText('0 (532) 000 00 00')).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
  });
});

test.describe('CRM masaüstü: e-posta', () => {
  test('e-posta sayfası ve ayarlar masaüstünde taşmaz ve erişilebilir', async ({ page }) => {
    await page.route('https://www.segika.com/**', (rota) => rota.abort());
    await ac(page, '/crm/teklifler/TKL-0001/eposta', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByRole('list', { name: 'Ekler' }).getByText('Teklif-TKL-0001.pdf'),
    ).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
    await ac(page, '/crm/ayarlar/eposta', { rol: 'sahip', genislik: MASAUSTU });
    await expect(
      page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: 'Ayarlar' }),
    ).toHaveAttribute('aria-current', 'page');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: Kullanıcı listesini dışa aktarmadan önce dosya türünü seçer. İlk ve varsayılan tür
 * Excel dosyasıdır. Öteki tür CSV dosyasıdır. Dosyayı sunucu hazırlar.
 */
test.describe('CRM 320 piksel: dışa aktarma', () => {
  const DOSYA_TURU = 'Dosya türünü seçin';

  test('ortak aday listesini Excel dosyası olarak indirir ve dosya başlık satırıyla açılır', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await ayarlariAc(page);
    // Dosya türü önce seçilir. İlk seçenek Excel dosyasıdır ve seçili gelir.
    const secim = page.getByRole('radiogroup', { name: DOSYA_TURU });
    await expect(secim.getByRole('radio')).toHaveCount(2);
    await expect(secim.locator('label')).toHaveText(['Excel dosyası', 'CSV dosyası']);
    await expect(secim.getByRole('radio', { name: 'Excel dosyası' })).toBeChecked();
    await expect(page.getByText('Excel dosyası tek sayfalıdır ve Excel ile açılır.')).toBeVisible();
    const indirme = page.waitForEvent('download');
    await ayarlariAc(page);
    await page.getByRole('button', { name: 'Listeyi dışa aktarın' }).click();
    const dosya = await indirme;
    expect(dosya.suggestedFilename()).toBe('adaylar.xlsx');
    await expect(page.getByText('Dosyayı indirdiniz. Dosya Excel ile açılır.')).toBeVisible();
    // Dosya gerçek bir Excel dosyasıdır: tek sayfa, başlık satırı ve ortağın yedi adayı.
    const sayfalar = (await readXlsxFile(await readFile(await dosya.path()))) as {
      sheet: string;
      data: unknown[][];
    }[];
    expect(sayfalar.map((s) => s.sheet)).toEqual(['Adaylar']);
    expect(sayfalar[0]?.data[0]).toEqual([
      'Kod',
      'Ad',
      'Kurum',
      'Telefon',
      'E-posta',
      'Durum',
      'Sorumlu',
      'Kayıt günü',
      'Şehir',
      'İlçe',
      'İş merkezi',
      'Çalışan sayısı',
      'İlgilendiği paket',
    ]);
    expect(sayfalar[0]?.data).toHaveLength(8);
    // Sayı alanı sayı hücresidir. Öteki değerler metin hücresidir.
    expect(sayfalar[0]?.data.find((satir) => satir[0] === 'ADY-0002')?.slice(7)).toEqual([
      '2026-11-05',
      'İstanbul',
      'Bağcılar',
      'İSTOÇ',
      12,
      'Mağaza',
    ]);
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('ortak aday listesini CSV dosyası olarak indirir', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByText('CSV dosyası', { exact: true }).click();
    await expect(
      page.getByText('CSV dosyası düz metindir. Başka programlar da bu dosyayı açar.'),
    ).toBeVisible();
    const indirme = page.waitForEvent('download');
    await ayarlariAc(page);
    await page.getByRole('button', { name: 'Listeyi dışa aktarın' }).click();
    const dosya = await indirme;
    expect(dosya.suggestedFilename()).toBe('adaylar.csv');
    await expect(page.getByText('Dosyayı indirdiniz. Dosya Excel ile açılır.')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'CSV dosyası' })).toBeChecked();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    // Seçim grubunun zemini kayarken renkler ara değerdedir. Denetim hareket bitince geçmelidir.
    await expect(page.locator('.ant-segmented-thumb')).toHaveCount(0);
    await expect(async () => {
      await axeDenetle(page);
    }).toPass({ timeout: 10_000 });
  });

  for (const [yol, ad] of [
    ['/crm/firsatlar', 'firsatlar'],
    ['/crm/kisiler', 'kisiler'],
    ['/crm/kurumlar', 'kurumlar'],
  ] as const) {
    test(`${yol} listesi ${ad} dosyasını Excel ve CSV olarak indirir`, async ({ page }) => {
      await ac(page, yol, { rol: 'ortak' });
      const excel = page.waitForEvent('download');
      await ayarlariAc(page);
      await page.getByRole('button', { name: 'Listeyi dışa aktarın' }).click();
      expect((await excel).suggestedFilename()).toBe(`${ad}.xlsx`);
      await page.getByText('CSV dosyası', { exact: true }).click();
      const csv = page.waitForEvent('download');
      await ayarlariAc(page);
      await page.getByRole('button', { name: 'Listeyi dışa aktarın' }).click();
      expect((await csv).suggestedFilename()).toBe(`${ad}.csv`);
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
    await acilirdanSec(secenek(page, 'Akın Mobilya'));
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
    await expect(page.getByText('5 kayıt bulundu.')).toBeVisible();
    const sonuclar = page.getByRole('list', { name: 'Arama sonuçları' }).locator('> li');
    await expect(sonuclar).toHaveCount(5);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Akın Mobilya', exact: true }).click();
    await expect(page).toHaveURL(/\/crm\/kurumlar\/KRM-0001$/);
    await page.goBack();
    await expect(sonuclar).toHaveCount(5);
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
    await ayarlariAc(page);
    await page.getByRole('button', { name: 'Adayları içe aktarın' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ice-aktar$/);
    await expect(page.locator('h1')).toHaveText('Adayları içe aktarın');
    await page.getByLabel('Excel ya da CSV dosyası', { exact: true }).setInputFiles({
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
    await acilirdanSec(secenek(page, 'Fuar'));
    await page.getByRole('button', { name: 'Adayları ekleyin' }).click();
    await expect(page.getByText('1 adayı eklediniz. 1 satır eklenmedi.')).toBeVisible();
    await page.getByRole('link', { name: 'Aday listesini açın' }).click();
    await expect(page.getByRole('heading', { name: 'Deniz Aktaş' })).toBeVisible();
  });

  test('ortak özel alan sütunlu dosyayı ekler, önizleme okunan değerleri gösterir', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ice-aktar', { rol: 'ortak' });
    await expect(
      page.getByText('Sütunun başlığı bir özel alanın adıysa sunucu o sütunu da okur.'),
    ).toBeVisible();
    await page.getByLabel('Excel ya da CSV dosyası', { exact: true }).setInputFiles({
      name: 'adaylar.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        '\ufeffAd;Kurum;E-posta;Çalışan sayısı;İlgilendiği paket\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;12,5;mağaza\r\nMurat Kaya;Kaya Hırdavat;murat@kaya.test;on iki;\r\n',
        'utf8',
      ),
    });
    await expect(page.getByText('1 aday eklenecek.')).toBeVisible();
    await expect(
      page.getByText('1 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.'),
    ).toBeVisible();
    const satirlar = page.getByRole('list', { name: 'Dosyanın satırları' }).locator('> li');
    await expect(satirlar).toHaveCount(2);
    // Eklenecek satır okunan özel alanları kayıt sayfasındaki yazımıyla gösterir.
    await expect(satirlar.nth(0).getByRole('term')).toHaveText([
      'Çalışan sayısı',
      'İlgilendiği paket',
    ]);
    await expect(satirlar.nth(0).getByRole('definition')).toHaveText(['12.5', 'Mağaza']);
    // Geçersiz değer satırı hatalı yapar. Cümle sütunun adını söyler.
    await expect(satirlar.nth(1)).toContainText('Çalışan sayısı alanını düzeltin.');
    await expect(satirlar.nth(1).getByRole('term')).toHaveCount(0);
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('combobox', { name: 'Bu adaylar nereden geldi?' }).click();
    await acilirdanSec(secenek(page, 'Fuar'));
    await page.getByRole('button', { name: 'Adayları ekleyin' }).click();
    await expect(page.getByText('1 adayı eklediniz. 1 satır eklenmedi.')).toBeVisible();
    await page.getByRole('link', { name: 'Aday listesini açın' }).click();
    await page.getByRole('link', { name: 'Deniz Aktaş' }).click();
    await kaynagiAc(page, 'bilgiler');
    await expect(page.getByText('12.5', { exact: true })).toBeVisible();
    await expect(page.getByText('Mağaza', { exact: true })).toBeVisible();
  });
});

/**
 * Kabul cümlesi: Kullanıcı örnek dosyayı indirir, dosyasını alana bırakır ve sütunları kendi eşler.
 * Büyük dosya arka planda aktarılır. Kullanıcı ilerlemeyi ve sonucu görür.
 */
test.describe('CRM 320 piksel: sütun eşleme ve büyük dosya', () => {
  test('ortak örnek dosyayı indirir, bıraktığı dosyanın sütununu eşler', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ice-aktar', { rol: 'ortak' });
    const inen = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Örnek Excel dosyasını indirin' }).click();
    expect((await inen).suggestedFilename()).toBe('ornek-adaylar.xlsx');
    await expect(page.getByText(/^Örnek dosyayı indirdiniz\./)).toBeVisible();

    // Dosya fareyle alana bırakılır. Klavye ve dokunma "Dosya seçin" düğmesini kullanır.
    const veri = await page.evaluateHandle(() => {
      const aktarim = new DataTransfer();
      const metin =
        'Müşteri Adı;Firma;Mail;Mağaza Sorumlusu\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;Ece';
      aktarim.items.add(new File([metin], 'liste.csv', { type: 'text/csv' }));
      return aktarim;
    });
    const dugme = page.getByRole('button', { name: 'Dosya seçin' });
    await dugme.dispatchEvent('dragover', { dataTransfer: veri });
    await dugme.dispatchEvent('drop', { dataTransfer: veri });
    await expect(
      page.getByText('Dosyada 4 sütun var. Şu sütunları tanımadık: Mağaza Sorumlusu.'),
    ).toBeVisible();
    await expect(page.getByText('1 aday eklenecek.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Aynı bilgi iki sütuna seçilince sunucu uyarır. Kullanıcı düzeltince denetim yenilenir.
    const kutu = page.getByRole('combobox', { name: '“Mağaza Sorumlusu” sütunu' });
    await kutu.click();
    await acilirdanSec(secenek(page, 'Ad'));
    await expect(
      page.getByText('“Ad” alanını iki sütun için seçtiniz. Birini değiştirin.'),
    ).toBeVisible();
    await kutu.click();
    await acilirdanSec(secenek(page, 'Bu sütunu almayın'));
    await expect(page.getByText('1 aday eklenecek.')).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
  });

  test('ortak 500 satırdan büyük dosyayı arka planda aktarır', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/kurumlar/ice-aktar', { rol: 'ortak' });
    const satirlar = Array.from({ length: 600 }, (_, i) => `Aktarılan Kurum ${i};Ticaret;Adana`);
    await page.getByLabel('Excel ya da CSV dosyası', { exact: true }).setInputFiles({
      name: 'buyuk.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(['Firma Adı;Sektör;İl', ...satirlar, 'Eksik;;'].join('\r\n'), 'utf8'),
    });
    await expect(
      page.getByText(/^Dosyada 601 satır var\. İlk 500 satırı denetledik\./),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Kurumları ekleyin' }).click();
    await expect(page.getByRole('heading', { name: 'Aktarımın ilerlemesi' })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Aktarımın ilerlemesi' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await expect(page.getByText('600 kurumu eklediniz. 1 satır eklenmedi.')).toBeVisible({
      timeout: 20_000,
    });
    await page.getByText('Eklenmeyen satırlar').click();
    await expect(page.getByRole('heading', { name: '601. satır' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('eksik yazılan telefonu tamamlar ve süren aktarımı onayla bırakır', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/adaylar/ice-aktar', { rol: 'ortak' });
    const satirlar = Array.from(
      { length: 600 },
      (_, i) => `Aktarılan Aday ${i};Aktarılan Firma ${i};0532 ${String(1_000_000 + i)}`,
    );
    await page.getByLabel('Excel ya da CSV dosyası', { exact: true }).setInputFiles({
      name: 'telefonlar.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(['Ad;Firma;Telefon', ...satirlar].join('\r\n'), 'utf8'),
    });
    await expect(page.getByText(/^\d+ telefon numarasını \+90 ile tamamladık\.$/)).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('combobox', { name: 'Bu adaylar nereden geldi?' }).click();
    await acilirdanSec(secenek(page, 'Fuar'));
    await page.getByRole('button', { name: 'Adayları ekleyin' }).click();
    await page.getByRole('button', { name: 'Aktarımı bırakın', exact: true }).click();
    await expect(page.getByText('Aktarımı bırakmak istiyor musunuz?')).toBeVisible();
    // Örnek API işi her soruşta ilerletir. Arka plandaki sayfa sormaz, iş denetim sırasında bitmez.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Evet, aktarımı bırakın' }).click();
    await expect(
      page.getByText(/^Aktarımı bıraktınız\. .*Dosyanın satırları silindi\.$/),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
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
    const bolum = await kaynagiAc(page, 'dosyalar');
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
    await expect(
      (await kaynagiAc(page, 'gecmis')).getByText('Dosya eklediniz.', { exact: true }),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);

    await indirmeyiDenetle(
      page,
      satir.getByRole('button', { name: 'Dosyayı indirin' }),
      'Fiyat listesi.pdf',
    );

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
    const satir = (await kaynagiAc(page, 'dosyalar'))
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
    const bolum = await kaynagiAc(page, 'dosyalar');
    await expect(
      bolum.getByRole('heading', { name: 'Kesif-notlari.txt', exact: true }),
    ).toBeVisible();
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
    const alanlar = page.getByRole('list', { name: 'Aday formunun özel alanları' }).locator('> li');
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
    await acilirdanSec(secenek(page, 'Seçim'));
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
    await page.getByRole('link', { name: 'Ayrıntılı formu açın' }).click();
    await expect(page.getByRole('combobox', { name: 'Bölge' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Bölge' }).click();
    await expect(secenek(page, 'Ege')).toBeVisible();
  });

  test('işletme sahibi alanı düzenler, kapatır ve yeniden açar', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    const ilk = page
      .getByRole('list', { name: 'Aday formunun özel alanları' })
      .locator('> li')
      .first();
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
        .getByRole('link', { name: 'Ayarlar', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('list', { name: 'Aday formunun özel alanları' }).locator('> li'),
    ).toHaveCount(2);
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
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk', exact: true })).toBeVisible();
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
      page.getByText('Projede 8 kullanıcı var. 1 kullanıcının hesabı kapalı.'),
    ).toBeVisible();
    const satirlar = page.getByRole('list', { name: 'Kullanıcılar' }).locator('> li');
    await expect(satirlar).toHaveCount(8);
    await expect(page.getByText('Bu hesap sizin hesabınız.')).toHaveCount(1);
    // Ekranın tek ana düğmesi "Kullanıcı davet edin" düğmesidir.
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Son sahibin rolü değişmez. Sunucunun cümlesi görünür.
    await page.getByRole('combobox', { name: 'Murat Bey adlı kullanıcının rolü' }).click();
    await acilirdanSec(secenek(page, 'Muhasebe'));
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
    await acilirdanSec(
      page
        .locator('.ant-select-dropdown:visible .ant-select-item-option')
        .filter({ hasText: /^Operasyon$/ }),
    );
    await expect(
      page.getByText('Elif Aksoy adlı kullanıcının rolünü değiştirdiniz.'),
    ).toBeVisible();

    const elif = satirlar.filter({ hasText: 'Elif Aksoy' });
    await elif.getByRole('button', { name: 'Hesabı kapatın' }).click();
    await expect(page.getByText('Elif Aksoy adlı kullanıcının hesabını kapattınız.')).toBeVisible();
    await expect(elif.getByText('Kapalı', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Projede 8 kullanıcı var. 2 kullanıcının hesabı kapalı.'),
    ).toBeVisible();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Rol ve hesap değişikliği denetim kaydına yazılır. Kayıt “Ayarlar” içinden, sayfa yenilenmeden açılır.
    await page.getByRole('main').getByRole('link', { name: 'Ayarlar', exact: true }).click();
    await page.getByRole('link', { name: /^Denetim kaydı/ }).click();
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
    await acilirdanSec(secenek(page, 'Ayar değişikliği'));
    await expect(page).toHaveURL(/\/crm\/ayarlar\/denetim-kaydi\?eylem=ayar$/);
    await expect(page.getByText('1 kayıt bulundu. 1 sayfanın 1. sayfasındasınız.')).toBeVisible();
    await expect(kayitlar).toHaveCount(1);
    await expect(page.getByText('Murat Bey e-posta ayarlarını değiştirdi.')).toBeVisible();

    await page.getByRole('combobox', { name: 'Kimin işlemlerini görmek istiyorsunuz?' }).click();
    await acilirdanSec(secenek(page, 'Sibel Şahin'));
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
    await expect(menu.getByRole('link', { name: 'Ayarlar', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('list', { name: 'Kullanıcılar' }).locator('> li')).toHaveCount(8);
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
    await acilirdanSec(
      page
        .locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-cell-in-view')
        .first(),
    );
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
        .getByRole('link', { name: 'Ayarlar', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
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
    await expect(page.getByText('7 talep bulundu.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Stok sayımı yanlış çıkıyor' })).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await ayarlariAc(page);
    await page.getByRole('combobox', { name: 'Talebin sorumlusu' }).click();
    await acilirdanSec(secenek(page, 'Sorumlusu olmayan talepler'));
    await expect(page).toHaveURL(/\/crm\/destek\?kapsam=atanmamis$/);
    await expect(page.getByText('1 talep bulundu.')).toBeVisible();
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(page.getByText('7 talep bulundu.')).toBeVisible();

    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: 'Talepleri nasıl görmek istiyorsunuz?' }).click();
    await acilirdanSec(
      page
        .locator('.ant-select-dropdown:visible .ant-select-item-option')
        .filter({ hasText: /^Pano$/ }),
    );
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
    await acilirdanSec(secenek(page, 'Talebinizi aldık'));
    const metin = page.getByRole('textbox', { name: 'Metin' });
    await expect(metin).toHaveValue(/^Merhaba Selin Akın,/);
    await expect(
      page.getByText('Hazır yanıt kutuya yazıldı. Göndermeden önce okuyun.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Müşteriye gönderin' }).click();
    await expect(
      page.getByText(
        'Yanıtınızı gönderim sırasına aldık. Sonuç, yanıtın altında yazar. Talep “Yanıtlandı” oldu.',
      ),
    ).toBeVisible();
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
    await page.getByRole('button', { name: 'Müşteriye gönderin' }).click();
    await expect(
      page.getByText('Kapalı talebe yanıt yazılmaz. Önce talebi yeniden açın.'),
    ).toBeVisible();
    await page.getByRole('tab', { name: 'İç not' }).click();
    await page.getByRole('textbox', { name: 'Metin' }).fill('Müşteri telefonla aradı.');
    await page.getByRole('button', { name: 'İç notu kaydedin' }).click();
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
    await acilirdanSec(secenek(page, 'Satış öncesi soru'));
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
    await expect(page.getByText('İlk yanıtın ortalama süresi 2 saat 45 dakika.')).toBeVisible();
    await expect(page.getByText('Çözülen taleplerin %50 kadarı süresinde çözüldü.')).toBeVisible();
    await expect(page.getByText('Satış öncesi soru konusunda 3 talep var.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/destek/TLP-0001', { rol: 'muhasebe' });
    await expect(page.getByText('Bu talebi yalnız okuyabilirsiniz.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Müşteriye gönderin' })).toHaveCount(0);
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
    // Liste tabloyla açılır. Sonra öteki üç görünüm seçilir.
    for (const ad of ['Tablo', 'Pano', 'Takvim', 'Liste ve ayrıntı']) {
      await gorunumuSec(page, 'Talepleri nasıl görmek istiyorsunuz?', ad);
      // Renk geçişi sürerken kontrast yanlış ölçülür. Tarama geçişler bitince yapılır.
      await durulmayiBekle(page);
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
    // Öncelik ve sorumlu, öteki kayıtlardaki gibi üst karttaki düğmeyle değişir.
    await page.getByRole('button', { name: 'Talebi düzenleyin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Talebi düzenleyin' });
    await expect(pencere.getByRole('combobox', { name: 'Talebin sorumlusu' })).toBeVisible();
    await pencere.getByRole('button', { name: 'Pencereyi kapatın' }).click();
    await expect(pencere).toBeHidden();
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
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: etiket }).click();
    await acilirdanSec(
      page
        .locator('.ant-select-dropdown:visible .ant-select-item-option')
        .filter({ hasText: new RegExp(`^${ad}$`) }),
    );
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
    await expect(pano.locator('section[data-asama="ilgi"] li[data-kod]')).toHaveCount(3);
    await expect(pano.getByText('Bu durumda 3 aday var.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumSec(page, etiket, 'Huni');
    const adimlar = page.getByRole('list', { name: 'Aday hunisinin adımları' }).locator('> li');
    await expect(adimlar).toHaveCount(5);
    await expect(adimlar.nth(1).getByText('5 aday bu adıma ulaştı.')).toBeVisible();
    await expect(
      adimlar.nth(1).getByText('Önceki adımdaki adayların %71,43 kadarı bu adıma geçti.'),
    ).toBeVisible();
    await expect(page.getByText('1 adayın kaydı kapandı.')).toBeVisible();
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
    await page
      .getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' })
      .fill('hırdavat');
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
    // Kaydırılan sayfada arama düğmesinin yarısı yapışık üst satırın altındadır. Denetim sayfanın başında yapılır.
    await page.evaluate(() => window.scrollTo(0, 0));
    await axeDenetle(page);
  });
});

test.describe('CRM masaüstü: liste görünümleri', () => {
  test('aday listesinin yedi görünümü seçim kutusundan açılır ve erişilebilir', async ({
    page,
  }) => {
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
      await gorunumuSec(page, 'Adayları nasıl görmek istiyorsunuz?', ad);
      await durulmayiBekle(page);
      await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
  });

  test('aday panoda başka sütuna sürüklenir, bilgi isteyen sütun adayı açtırır', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar?gorunum=pano', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByText('Adayı fareyle başka sütuna sürükleyip bırakabilirsiniz.'),
    ).toBeVisible();
    const yeni = page.locator('section[data-asama="arama"] li[data-kod]');
    await expect(yeni).toHaveCount(2);
    await yeni.first().dragTo(page.locator('section[data-asama="abonelik"]'));
    await expect(
      page.getByText('Bu sütun yeni bilgi ister. Adayı açın ve durumu orada seçin.'),
    ).toBeVisible();
    await yeni.first().dragTo(page.locator('section[data-asama="tanisma"]'));
    await expect(page.getByText('Adayın durumunu “Kurulum: Planlanacak” yaptınız.')).toBeVisible();
    await expect(yeni).toHaveCount(1);
    await expect(page.locator('section[data-asama="tanisma"] li[data-kod]')).toHaveCount(2);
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
      await gorunumuSec(page, 'Kurumları nasıl görmek istiyorsunuz?', ad);
      await durulmayiBekle(page);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    }
  });
});

test.describe('CRM yerleşimi: bölümler birbirinden ayrı durur', () => {
  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`arama sonuçları kendi başlığı altındadır, süren işler yönetim sayfasında ayrı durur: ${genislik.ad}`, async ({
      page,
    }) => {
      await ac(page, '/crm/ara?ara=ay%C5%9Fe', { rol: 'sahip', genislik });
      const sonuclar = page.getByRole('region', { name: 'Sonuçlar', exact: true });
      await expect(sonuclar.getByText('1 kayıt bulundu.')).toBeVisible();
      await expect(
        sonuclar.getByRole('list', { name: 'Arama sonuçları' }).locator('> li'),
      ).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Aramayı temizleyin' })).toBeVisible();
      // Süren işler yönetim ekibinin işidir. Satış takibi ekranında görünmez.
      const serit = page.locator('[data-yuva="calisma-seridi"]');
      await expect(serit.getByRole('region', { name: 'Süren işler' })).toHaveCount(0);
      await yerlesimiDenetle(page);
      await axeDenetle(page);

      await page.goto('/yonetim/vergi');
      await yenidenCizilmeyiBekle(page);
      await expect(serit.getByRole('region', { name: 'Süren işler' })).toBeVisible();
      const olcu = await page.evaluate(() => {
        const bolge = document.querySelector('[data-yuva="calisma-seridi"]') as HTMLElement;
        const sayfa = bolge.previousElementSibling as HTMLElement;
        const zemin = (oge: Element | null): string => {
          for (let e = oge; e; e = e.parentElement) {
            const renk = getComputedStyle(e).backgroundColor;
            if (renk !== 'rgba(0, 0, 0, 0)' && renk !== 'transparent') return renk;
          }
          return 'yok';
        };
        return {
          bosluk: bolge.getBoundingClientRect().top - sayfa.getBoundingClientRect().bottom,
          seritZemini: zemin(bolge),
          sayfaZemini: zemin(bolge.parentElement),
        };
      });
      // Ortak bölüm sayfanın sonucuna yapışmaz ve farklı bir yüzeyde durur.
      expect(olcu.bosluk, 'sayfa ile süren işler arasındaki boşluk').toBeGreaterThanOrEqual(40);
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
      .getByRole('region', { name: 'Diğer' })
      .getByRole('link', { name: 'Ayarlar', exact: true });
    await expect(acik).toHaveAttribute('aria-current', 'page');
    await expect(acik).toBeInViewport({ ratio: 1 });
  });

  test('telefon çekmecesi de aynı gruplara ayrılır', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'sahip' });
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece.getByRole('heading', { name: 'Müşteri desteği' })).toBeVisible();
    await expect(cekmece.getByRole('link', { name: 'Ayarlar', exact: true })).toBeVisible();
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
    await ayarlariAc(page);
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
    await page.getByRole('combobox', { name: /^Kurum/ }).fill('Kartvizit Ltd');
    await page.getByRole('textbox', { name: /E-posta/ }).fill('kartvizit@ornek.test');
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await acilirdanSec(secenek(page, 'Fuar'));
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
    await acilirdanSec(secenek(page, 'Seda Özdemir'));
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Adayı kaydedin' }).click();
    await expect(page.locator('h1')).toHaveText('Aday');
    await expect(
      page.getByRole('heading', { name: 'Kartvizit Müşterisi', exact: true }),
    ).toBeVisible();
    await adimaGit(page, 'sonrasi');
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
    await expect(page.getByRole('heading', { name: 'Mehmet Öztürk', exact: true })).toBeVisible();
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(1);
    for (const ad of [
      'Sonuca geçin',
      'Görev ekleyin',
      'Fırsata dönüştürün',
      'E-posta hazırlayın',
      'Dosya ekleyin',
    ]) {
      await expect(page.getByRole('button', { name: ad })).toHaveCount(0);
    }
    await expect(page.getByRole('list', { name: 'Görüşmenin adımları' })).toHaveCount(0);
    await kaynagiAc(page, 'gorevler');
    await kaynagiAc(page, 'destek');
    const dosyalar = await kaynagiAc(page, 'dosyalar');
    // Görev okunur ama işaretlenemez. Not okunur ama yazılamaz. Durum seçilemez.
    const gorevler = page.getByRole('list', { name: 'Görevler' });
    await expect(gorevler.getByText('Fiyat listesini gönderin.')).toBeVisible();
    await expect(gorevler.getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByText('Görevi bitirince kutuyu işaretleyin.')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Not', exact: true })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Müşterinin yolu' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Destek talebi açın' })).toHaveCount(0);
    await expect(
      dosyalar.getByRole('paragraph').filter({ hasText: 'Bu kayıtta dosya yok.' }),
    ).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'Sonuca geçin' })).toBeVisible();
    const dosyalar = await kaynagiAc(page, 'dosyalar');
    await expect(dosyalar.getByRole('button', { name: 'Dosya ekleyin' })).toBeVisible();
    await adimaGit(page, 'sonuc');
    await expect(page.getByRole('list', { name: 'Müşterinin yolu' })).toBeVisible();
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(0);
  });

  test('muhasebe fırsatı yalnız okur ama teklifin durumunu değiştirir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'muhasebe' });
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.')).toHaveCount(1);
    await expect(page.getByRole('combobox', { name: 'Fırsatın aşamasını seçin' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /aşamasına geçin$/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Teklif hazırlayın' })).toHaveCount(0);
    // Dosya görünür ve iner ama silinemez.
    const dosyalar = await kaynagiAc(page, 'dosyalar');
    await expect(dosyalar.getByRole('button', { name: 'Dosyayı indirin' })).toBeVisible();
    await expect(dosyalar.getByRole('button', { name: 'Dosyayı silin' })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);

    await kaynagiAc(page, 'teklifler');
    await page.getByRole('link', { name: 'TKL-0001 numaralı teklif' }).click();
    await expect(page.locator('h1')).toHaveText('Teklif');
    await expect(page.getByRole('button', { name: 'Teklifi e-postayla gönderin' })).toHaveCount(0);
    await expect(
      page.getByText(
        'Teklifi e-postayla gönderemezsiniz. Teklifi indirebilir ve yazdırabilirsiniz.',
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Teklifi kabul edildi yapın' }).click();
    const onay = page.getByRole('dialog', { name: 'Müşteri bu teklifi kabul etti mi?' });
    await onay.getByRole('button', { name: 'Teklifi kabul edildi yapın' }).click();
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
    await expect(page.getByRole('button', { name: 'Dosya seçin' })).toHaveCount(0);
  });

  test('operasyon kayıt birleştiremez ama dosya ekler ve siler', async ({ page }) => {
    await ac(page, '/crm/mukerrerler', { rol: 'operasyon' });
    await expect(
      page.getByText('Benzer kayıtları yalnız görebilirsiniz. Kayıtları birleştiremezsiniz.'),
    ).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Mükerrer kayıt grupları' }).locator('> li').first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /ile karşılaştırın/ })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'operasyon' });
    const dosyalar = await kaynagiAc(page, 'dosyalar');
    await expect(dosyalar.getByRole('button', { name: 'Dosya ekleyin' })).toBeVisible();
    await expect(dosyalar.getByRole('button', { name: 'Dosyayı silin' }).first()).toBeVisible();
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
    await expect(page.getByRole('combobox', { name: 'Talebin durumu' })).toBeVisible();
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
    await indirmeyiDenetle(
      page,
      satir.getByRole('button', { name: 'Dosyayı indirin' }),
      'Ekran goruntusu.pdf',
    );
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
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: 'Talepleri nasıl görmek istiyorsunuz?' }).click();
    await acilirdanSec(secenek(page, 'Takvim'));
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
    await acilirdanSec(secenek(page, 'Operasyon'));
    await cekmece.getByRole('button', { name: 'Daveti gönderin' }).click();
    return cekmece;
  }

  test('sahip kullanıcı davet eder, kullanıcı davet bekliyor görünür ve denetime yazılır', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'sahip' });
    await expect(
      page.getByText('Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz.'),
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
    await acilirdanSec(secenek(page, 'Muhasebe'));
    await cekmece.getByRole('button', { name: 'Daveti gönderin' }).click();
    await expect(cekmece.getByText('Bu e-posta adresiyle bir kullanıcı zaten var.')).toBeVisible();
    await cekmece.getByRole('textbox', { name: /Adı ve soyadı/ }).fill('Deniz Yurt');
    await cekmece.getByRole('textbox', { name: /E-posta adresi/ }).fill('deniz@ornek.test');
    await cekmece.getByRole('button', { name: 'Daveti gönderin' }).click();
    await expect(page.getByText('Deniz Yurt adlı kullanıcıyı davet ettiniz.')).toBeVisible();
    await expect(cekmece).toBeHidden();
    const satirlar = page.getByRole('list', { name: 'Kullanıcılar' }).locator('> li');
    await expect(satirlar).toHaveCount(9);
    const deniz = satirlar.filter({ hasText: 'Deniz Yurt' });
    await expect(deniz.getByText('Davet bekliyor', { exact: true })).toBeVisible();
    // Davet e-postasını sunucu gönderir. Ekran bunu ve şifre adımını tek satırda söyler.
    await expect(
      deniz.getByText(
        'Sunucu bu kişiye davet e-postası gönderir. Kişi şifresini o e-postadan belirler.',
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Sunucu bu kişiye davet e-postası gönderir. Kişi şifresini o e-postadan belirler.',
      ),
    ).toHaveCount(1);
    await expect(deniz.getByText('Bu kullanıcı daveti henüz kabul etmedi.')).toBeVisible();
    await expect(deniz.getByRole('button', { name: 'Daveti iptal edin' })).toBeVisible();
    await expect(
      page.getByText('Planınız 10 kullanıcıya izin verir. 2 kullanıcı daha davet edebilirsiniz.'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Denetim kaydı “Ayarlar” sayfasından açılır.
    await page.getByRole('main').getByRole('link', { name: 'Ayarlar', exact: true }).click();
    await page.getByRole('link', { name: /^Denetim kaydı/ }).click();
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
    for (const no of [1, 2, 3]) {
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
    await ac(page, '/crm/adaylar?gorunum=liste', { rol: 'sahip', genislik: MASAUSTU });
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
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: 'Adayın durumu' }).click();
    await expect(secenek(page, 'Arama')).toBeVisible();
    // Denetim liste açılırken de çalışır. Açılış ölçeği seçeneği küçük göstermemeli.
    await yerlesimiDenetle(page);
    const boylar = await secenekBoylari(page);
    expect(boylar.length).toBeGreaterThan(1);
    expect(Math.min(...boylar)).toBeGreaterThanOrEqual(44);
    // Açılış bitince ekrandaki kutu da en az 44 pikseldir.
    await durulmayiBekle(page);
    const kutu = await secenek(page, 'Arama').boundingBox();
    expect(kutu?.height ?? 0).toBeGreaterThanOrEqual(44);
    await yerlesimiDenetle(page);
  });

  test('şema formunun seçim kutusunun seçenekleri en az 44 pikseldir', async ({ page }) => {
    await ac(page, '/crm/adaylar/yeni', { rol: 'ortak' });
    await page.getByRole('combobox', { name: /Aday nereden geldi/ }).click();
    await expect(secenek(page, 'Fuar')).toBeVisible();
    // Ölçüm durulmuş listede yapılır. Önce açılan listenin hareketinin bitmesi beklenir.
    await page.evaluate(() =>
      Promise.all(
        Array.from(document.querySelectorAll('.ant-select-dropdown'))
          .flatMap((liste) => liste.getAnimations({ subtree: true }))
          .map((a) => a.finished.catch(() => null)),
      ),
    );
    await yerlesimiDenetle(page);
    const boylar = await secenekBoylari(page);
    expect(boylar.length).toBeGreaterThan(1);
    expect(Math.min(...boylar)).toBeGreaterThanOrEqual(44);
    const kutu = await secenek(page, 'Fuar').boundingBox();
    expect(kutu?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test('yerleşim denetimi 44 pikselden kısa seçeneği yakalar', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: 'Adayın durumu' }).click();
    await expect(secenek(page, 'Arama')).toBeVisible();
    await durulmayiBekle(page);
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

/**
 * Katalog projeye özeldir. Üç Segika paketi Segika projesindedir. Örnek sunucu projeyi alan
 * adından seçer. Bu yüzden ürün testleri Segika alan adını açar. Alan adı aynı yerel sunucuya gider.
 */
const segika = (yol: string) => `http://segika.localhost:${process.env.E2E_PORT ?? 5601}${yol}`;

/**
 * Kabul cümlesi: İşletme sahibi ürün kataloğunu yönetir. Ürünün özellikleri teklif ekranında ve
 * teklif belgesinde ürün adının altında yazar. Uzun özellik listesi belgede kesilmez.
 */
test.describe('CRM 320 piksel: ürünler', () => {
  const urunler = (page: Page) => page.getByRole('list', { name: 'Ürünler', exact: true });

  test('işletme sahibi Segika paketlerini özellikleriyle görür ve ürün ekler', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, segika('/crm/ayarlar/urunler'), { rol: 'sahip' });
    await expect(page.locator('h1')).toHaveText('Ürünler');
    await expect(page.getByText('Katalogda 3 ürün açık.')).toBeVisible();
    await expect(urunler(page).locator('> li')).toHaveCount(3);
    const otomasyon = urunler(page).locator('> li[data-kod="URN-0007"]');
    await expect(otomasyon.getByRole('heading', { name: 'Otomasyon' })).toBeVisible();
    await expect(
      otomasyon.getByRole('list', { name: 'Otomasyon ürününün özellikleri' }).locator('li'),
    ).toHaveCount(9);
    await expect(
      urunler(page)
        .locator('> li[data-kod="URN-0008"]')
        .getByRole('list', { name: 'Teşvik + Otomasyon ürününün özellikleri' })
        .locator('li'),
    ).toHaveCount(10);
    await expect(
      urunler(page).locator('> li[data-kod="URN-0006"]').getByText('SGK teşvik hesaplama'),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Yeni ürün ekleyin' }).click();
    await page.getByRole('textbox', { name: 'Ürünün adı' }).fill('Teşvik');
    await page.getByRole('spinbutton', { name: 'Birim fiyat (₺)' }).fill('12000');
    await page.getByRole('button', { name: 'Ürünü ekleyin' }).click();
    await expect(page.getByText('Bu adla bir ürün zaten var.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Ürünün adı' }).fill('Danışmanlık');
    await page.getByRole('textbox', { name: 'Özellikler' }).fill('Yerinde kurulum\nAylık rapor');
    await page.getByRole('button', { name: 'Ürünü ekleyin' }).click();
    await expect(
      page.getByText('Ürünü eklediniz. Ürün artık teklif formunda görünür.'),
    ).toBeVisible();
    await expect(page.getByText('Katalogda 4 ürün açık.')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Danışmanlık ürününün özellikleri' }).locator('li'),
    ).toHaveText(['Yerinde kurulum', 'Aylık rapor']);
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await yerlesimiDenetle(page);
  });

  test('işletme sahibi ürünü düzenler, kapatır ve yeniden açar', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, segika('/crm/ayarlar/urunler'), { rol: 'sahip' });
    const tesvik = urunler(page).locator('> li[data-kod="URN-0006"]');
    await tesvik.getByRole('button', { name: 'Ürünü düzenleyin' }).click();
    await expect(page.getByRole('textbox', { name: 'Ürünün adı' })).toHaveValue('Teşvik');
    await expect(page.getByRole('textbox', { name: 'Özellikler' })).toHaveValue(
      'SGK teşvik hesaplama',
    );
    await page
      .getByRole('textbox', { name: 'Özellikler' })
      .fill('SGK teşvik hesaplama\nTeşvik raporu');
    await page.getByRole('button', { name: 'Ürünü kaydedin' }).click();
    await expect(page.getByText('Ürünü kaydettiniz.')).toBeVisible();
    await expect(tesvik.getByText('Teşvik raporu')).toBeVisible();
    await tesvik.getByRole('button', { name: 'Ürünü kapatın' }).click();
    await expect(
      page.getByText('Ürünü kapattınız. Ürün artık teklif formunda görünmez.'),
    ).toBeVisible();
    await expect(tesvik.getByText('Kapalı', { exact: true })).toBeVisible();
    await expect(page.getByText('Katalogda 2 ürün açık.')).toBeVisible();
    await yerlesimiDenetle(page);
    await tesvik.getByRole('button', { name: 'Ürünü açın' }).click();
    await expect(
      page.getByText('Ürünü açtınız. Ürün yeniden teklif formunda görünür.'),
    ).toBeVisible();
  });

  test('ortak kataloğu yalnız okur', async ({ page }) => {
    await ac(page, segika('/crm/ayarlar/urunler'), { rol: 'ortak' });
    await expect(urunler(page).locator('> li')).toHaveCount(3);
    await expect(
      page.getByText(
        'Ürünleri yalnız görebilirsiniz. Ürünleri işletme sahibi ve operasyon ekibi değiştirir.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni ürün ekleyin' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ürünü düzenleyin' })).toHaveCount(0);
    await yerlesimiDenetle(page);
  });

  test('teklif ekranı ve teklif belgesi özellikleri ürün adının altında yazar', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    // Segika'nın örnek fırsatı FRS-5001 kodludur. Segika'nın örnek kodları 5001'den başlar.
    await ac(page, segika('/crm/firsatlar/FRS-5001/teklif'), { rol: 'ortak' });
    // Üç kalem de on özellikli pakettir. Böylece belgenin hesap sayfası uzar.
    // İlk satır hazır gelir.
    for (let sira = 0; sira < 3; sira += 1) {
      if (sira > 0) await page.getByRole('button', { name: 'Satır ekleyin' }).click();
      await page.getByRole('combobox', { name: 'Ürün' }).nth(sira).click();
      // Segika'nın kataloğunda üç ürün vardır. Üçü de açılan listede çizilir. Paket doğrudan seçilir.
      // Ok tuşuyla inmek yük altında yanlış ürünü seçebiliyordu. Tıklama bu yarışı kaldırır.
      await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(1);
      await acilirdanSec(
        page
          .locator('.ant-select-dropdown:visible .ant-select-item-option')
          .filter({ hasText: /^Teşvik \+ Otomasyon$/ }),
      );
      await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Teklifi kaydedin' }).click();
    await expect(page).toHaveURL(/\/crm\/teklifler\/TKL-5001$/);
    const ozellikler = page.getByRole('list', { name: 'Teşvik + Otomasyon ürününün özellikleri' });
    await expect(ozellikler).toHaveCount(3);
    await expect(ozellikler.first().locator('li')).toHaveCount(10);
    await expect(ozellikler.first().getByText('SGK teşvik hesaplama')).toBeVisible();
    await expect(
      ozellikler.first().getByText('Otomatik Emniyet ve Jandarma kimlik bildirimi'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await sonaIn(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Teklifi e-postayla gönderin' }).click();
    const cerceve = page.locator('iframe[title="Teklif belgesinin önizlemesi"]');
    const belge = page.frameLocator('iframe[title="Teklif belgesinin önizlemesi"]');
    await expect(belge.getByText('✓ SGK teşvik hesaplama').first()).toBeAttached();
    await expect(belge.getByText('✓ Toplu işlem')).toHaveCount(3);
    // Belge dikey A4 genişliğindedir. Yana taşmaz, sonu kesilmez ve yazısı 16 pikselden küçük değildir.
    await expect
      .poll(() =>
        cerceve.evaluate((oge: HTMLIFrameElement) => {
          const govde = oge.contentDocument?.body;
          return govde ? oge.clientHeight - govde.scrollHeight : -1;
        }),
      )
      .toBeGreaterThanOrEqual(0);
    const olcum = await cerceve.evaluate((oge: HTMLIFrameElement) => {
      const dokuman = oge.contentDocument as Document;
      const sayfa = dokuman.querySelector('[data-sayfa="hesap"]') as HTMLElement;
      const tablo = dokuman.querySelector('table.kalem') as HTMLElement;
      const boyutlar = [...dokuman.querySelectorAll('p, td, th, li, h1, h2, span')].map((o) =>
        parseFloat(getComputedStyle(o).fontSize),
      );
      return {
        cerceveGenisligi: oge.clientWidth,
        govdeGenisligi: dokuman.body.scrollWidth,
        sayfaGenisligi: sayfa.getBoundingClientRect().width,
        tabloSagi: tablo.getBoundingClientRect().right,
        sayfaSagi: sayfa.getBoundingClientRect().right,
        enKucukYazi: Math.min(...boyutlar),
        sonOzellikAlti: [...dokuman.querySelectorAll('td.u')].at(-1)?.getBoundingClientRect()
          .bottom,
        govdeBoyu: dokuman.body.scrollHeight,
      };
    });
    expect(olcum.cerceveGenisligi).toBe(794);
    expect(olcum.govdeGenisligi).toBeLessThanOrEqual(794);
    expect(Math.round(olcum.sayfaGenisligi)).toBe(794);
    expect(olcum.tabloSagi).toBeLessThanOrEqual(olcum.sayfaSagi);
    expect(olcum.enKucukYazi).toBeGreaterThanOrEqual(16);
    expect(olcum.sonOzellikAlti ?? 0).toBeLessThanOrEqual(olcum.govdeBoyu);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
  });
});

test.describe('CRM masaüstü: ürünler', () => {
  test('ekran masaüstünde taşmaz, erişilebilir ve menüde yer alır', async ({ page }) => {
    await ac(page, segika('/crm/ayarlar/urunler'), { rol: 'operasyon', genislik: MASAUSTU });
    await expect(
      page
        .getByRole('navigation', { name: 'Ana menü' })
        .getByRole('link', { name: 'Ayarlar', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Yeni ürün ekleyin' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Ürünler', exact: true }).locator('> li'),
    ).toHaveCount(3);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: Temsilci adayın randevu bağlantısını kopyalar. Adres dar ekranda da taşmaz.
 * Görüşmesi biten adayda ve yazamayan kullanıcıda düğme yoktur.
 */
test.describe('CRM: randevu bağlantısı', () => {
  const DUGME = 'Randevu bağlantısını kopyalayın';

  for (const genislik of GENISLIKLER) {
    test(`ortak ${genislik.ad} genişliğinde bağlantıyı kopyalar ve iptal eder`, async ({
      page,
      context,
      browserName,
    }) => {
      if (browserName === 'chromium') {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      }
      await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik });
      await adimaGit(page, 'sonrasi');
      await page.getByRole('button', { name: DUGME }).click();
      const bolum = page.locator('[data-bolum="randevu-baglantisi"]');
      await expect(
        bolum.getByText('Bu bağlantı 18 Aralık 2026 Cuma gününe kadar çalışır.'),
      ).toBeVisible();
      const adres = (await bolum.locator('p').nth(3).textContent()) ?? '';
      expect(adres).toMatch(/\/randevu\/[A-Za-z0-9_-]{32,}$/);
      if (browserName === 'chromium') {
        await expect(page.getByText('Randevu bağlantısını kopyaladınız.')).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(adres);
      }
      expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
      await yerlesimiDenetle(page);
      // Sabit çubuk bir düğmenin yarısını örterse axe düğmeyi küçük sayar. Tarama uzun ekranda yapılır.
      await page.setViewportSize({ width: genislik.width, height: 5000 });
      await axeDenetle(page);
      await page.setViewportSize({ width: genislik.width, height: genislik.height });
      await page.getByRole('button', { name: 'Randevu bağlantısını iptal edin' }).click();
      await expect(page.getByText('Randevu bağlantısını iptal ettiniz.')).toBeVisible();
      await expect(bolum).toHaveCount(0);
    });
  }

  test('muhasebe randevu düğmesini görmez', async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001', { rol: 'muhasebe' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Bu kaydı yalnız görebilirsiniz.').first()).toBeVisible();
    await expect(page.getByRole('button', { name: DUGME })).toHaveCount(0);
  });
});

/**
 * Kabul cümlesi: Kullanıcı teklifin web bağlantısını kopyalar. Müşteri bağlantıyı menüsüz ve
 * oturumsuz sayfada açar ve teklif belgesini görür.
 */
test.describe('CRM: teklifin web bağlantısı', () => {
  const KUMLE = 'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.';

  test('ortak bağlantıyı kopyalar, açık sayfayı açar ve bağlantıyı iptal eder', async ({
    page,
    context,
    browserName,
  }) => {
    test.setTimeout(120_000);
    // Chromium panoyu sınama için açar. WebKit'te pano izni verilemez.
    if (browserName === 'chromium') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    }
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak' });
    await expect(
      page.getByText(
        'Düğmeye basınca teklif için bir web bağlantısı oluşur. Müşteri bağlantıyı giriş yapmadan açar.',
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Bağlantıyı kopyalayın' }).click();
    const bolum = page.locator('[data-bolum="teklif-baglantisi"]');
    await expect(bolum.getByText(KUMLE)).toBeVisible();
    const adres = (await bolum.locator('p').nth(3).textContent()) ?? '';
    // Adreste yalnız opak belirteç vardır. Kişi, kurum ve teklif kodu yoktur.
    expect(adres).toMatch(/\/teklif\/[A-Za-z0-9_-]{32,}$/);
    expect(adres).not.toMatch(/TKL|Selin|Ak[ıi]n/i);
    if (browserName === 'chromium') {
      await expect(
        page.getByText('Bağlantıyı kopyaladınız. Bağlantıyı müşteriye gönderebilirsiniz.'),
      ).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(adres);
    } else {
      await expect(
        page.getByText(/Bağlantıyı kopyaladınız\.|Bağlantı kopyalanamadı\./).first(),
      ).toBeVisible();
    }
    await expect(
      page.getByText(
        'Örnek veri: Bu bağlantı yalnız bu sekmede çalışır. Sayfa yenilenince bağlantı silinir.',
      ),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Açık sayfa uygulama içinden açılır. Örnek API durumu sayfa belleğindedir.
    await page.getByRole('link', { name: 'Müşterinin göreceği sayfayı açın' }).click();
    await expect(page).toHaveURL(/\/teklif\/[A-Za-z0-9_-]{32,}$/);
    await expect(page.locator('h1')).toHaveText('Fiyat teklifi');
    await expect(page.getByText(KUMLE)).toBeVisible();
    // Açık sayfada menü ve sekme çubuğu yoktur. Tek ana düğme müşterinin onay düğmesidir.
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Daha fazla' })).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(1);
    const cerceve = page.locator('iframe[title="Teklif belgesi"]');
    await expect(cerceve).toHaveAttribute('sandbox', 'allow-same-origin');
    const belge = page.frameLocator('iframe[title="Teklif belgesi"]');
    await expect(belge.getByText('Akın Mobilya için hazırlandı.')).toBeVisible();
    await expect(belge.getByText('Teklif numarası: TKL-0001')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');

    await page.goBack();
    await page.getByRole('button', { name: 'Bağlantıyı iptal edin' }).click();
    await expect(
      page.getByText('Bağlantıyı iptal ettiniz. Eski bağlantı artık açılmaz.'),
    ).toBeVisible();
    await expect(bolum).toHaveCount(0);
    // İptal edilen bağlantı açılmaz.
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Bu bağlantı çalışmıyor.' })).toBeVisible();
  });

  test('bilinmeyen bağlantı yalın bir cümleyle karşılanır', async ({ page }) => {
    await ac(page, '/teklif/ornek-belirtec-0123456789abcdefghijkl', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Fiyat teklifi');
    await expect(page.getByRole('heading', { name: 'Bu bağlantı çalışmıyor.' })).toBeVisible();
    await expect(page.getByText('Teklifi gönderen kişiden yeni bağlantı isteyin.')).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('muhasebe bağlantı düğmesini görmez', async ({ page }) => {
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'muhasebe' });
    await expect(page.getByRole('button', { name: 'Teklifi PDF olarak indirin' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bağlantıyı kopyalayın' })).toHaveCount(0);
  });

  test('açık sayfa masaüstünde belgeyi A4 genişliğinde gösterir ve taşmaz', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/teklifler/TKL-0001', { rol: 'ortak', genislik: MASAUSTU });
    await page.getByRole('button', { name: 'Bağlantıyı kopyalayın' }).click();
    await page.getByRole('link', { name: 'Müşterinin göreceği sayfayı açın' }).click();
    await expect(page.locator('h1')).toHaveText('Fiyat teklifi');
    const cerceve = page.locator('iframe[title="Teklif belgesi"]');
    await expect(cerceve).toBeVisible();
    const kutu = await page.getByRole('region', { name: 'Teklif belgesi' }).boundingBox();
    expect(Math.round(kutu?.width ?? 0)).toBe(794);
    // Belgenin sonu kesilmez: çerçeve belgenin boyu kadardır.
    await expect
      .poll(() =>
        cerceve.evaluate((oge: HTMLIFrameElement) => {
          const govde = oge.contentDocument?.body;
          return govde ? oge.clientHeight - govde.scrollHeight : -1;
        }),
      )
      .toBeGreaterThanOrEqual(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page, 'iframe');
  });
});

/**
 * Kabul cümlesi: Görev, destek, kurum, kişi ve aday listeleri yeni görünümlerle açılır.
 * Görünüm adreste durur. Grupları, sayıları ve çizelge hücrelerini sunucu hesaplar.
 */
/**
 * Açılan listeyi başa ya da sona kaydırır. Liste sanaldır ve yalnız görünen seçenekleri çizer.
 * Liste ve yedi görünüm sekiz seçenek eder. Son seçenek ancak liste kayınca çizilir.
 */
async function listeyiKaydir(page: Page, yer: 'bas' | 'son') {
  await page
    .locator('.ant-select-dropdown:visible .ant-select-dropdown-list-holder')
    .evaluate((oge, sona) => {
      oge.scrollTop = sona ? oge.scrollHeight : 0;
    }, yer === 'son');
}

/** Telefonda görünümü markalı seçim kutusundan seçer ve açılan listenin kapanmasını bekler. */
async function gorunumuSec(page: Page, etiket: string, ad: string) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, { timeout: 15_000 });
  // Telefonda görünüm ayar bölümündedir. Geniş ekranda araç satırında durur.
  if ((page.viewportSize()?.width ?? 0) < 1024) await ayarlariAc(page);
  await page.getByRole('combobox', { name: etiket }).click();
  const secenekler = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
  const hedef = secenekler.filter({ hasText: new RegExp(`^${ad}$`) });
  await expect(secenekler).not.toHaveCount(0);
  // Seçenek çizilmediyse liste sona kayar. Kullanıcı da listeyi kaydırarak seçer.
  await expect(async () => {
    if ((await hedef.count()) === 0) await listeyiKaydir(page, 'son');
    await hareketBitsin(page);
    await hedef.click({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
}

/**
 * Açık seçim kutusunun bütün seçeneklerini sırasıyla denetler.
 * Önce listenin başındaki seçenekleri okur. Sonra listenin sonuna kayar ve kalanları okur.
 */
async function secenekleriBekle(page: Page, beklenen: readonly string[]) {
  const secenekler = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
  await listeyiKaydir(page, 'bas');
  await expect(secenekler.first()).toHaveText(beklenen[0] ?? '');
  const bastakiler = await secenekler.allTextContents();
  await listeyiKaydir(page, 'son');
  await expect(secenekler.last()).toHaveText(beklenen.at(-1) ?? '');
  const sondakiler = await secenekler.allTextContents();
  expect([...new Set([...bastakiler, ...sondakiler])]).toEqual([...beklenen]);
}

test.describe('CRM 320 piksel: görev görünümleri', () => {
  const ETIKET = 'Görevleri nasıl görmek istiyorsunuz?';

  test('varsayılan liste aynı kalır ve yedi görünüm seçilebilir', async ({ page }) => {
    await ac(page, '/crm/gorevler', { rol: 'ortak' });
    await expect(page.getByRole('heading', { name: 'Gecikenler' })).toBeVisible();
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: ETIKET }).click();
    await secenekleriBekle(page, [
      'Liste',
      'Tablo',
      'Pano',
      'Liste ve ayrıntı',
      'Takvim',
      'Zaman çizelgesi',
      'Özet tablo',
      'Huni',
    ]);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0, { timeout: 15_000 });
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('pano görevleri gününe ve durumuna göre dizer', async ({ page }) => {
    await ac(page, '/crm/gorevler', { rol: 'ortak' });
    await gorunumuSec(page, ETIKET, 'Pano');
    await expect(page).toHaveURL(/\/crm\/gorevler\?gorunum=pano$/);
    for (const [kod, ad, sayi] of [
      ['gecikti', 'Gecikmiş', 2],
      ['bugun', 'Bugün', 3],
      ['sonra', 'Sonra', 4],
      ['tamamlandi', 'Tamamlandı', 1],
    ] as const) {
      const sutun = page.locator(`section[data-asama="${kod}"]`);
      await expect(sutun.getByRole('heading', { name: ad, exact: true })).toBeVisible();
      await expect(sutun.getByText(`Bu sütunda ${sayi} görev var.`)).toBeVisible();
      await expect(sutun.locator('li[data-kod]')).toHaveCount(sayi);
    }
    // Telefonda kart sürüklenmez.
    await expect(
      page.locator('section[data-asama="gecikti"] li[data-kod]').first(),
    ).not.toHaveAttribute('draggable', 'true');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('tablo, özet tablo ve takvim sunucunun verisini gösterir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/gorevler?gorunum=tablo', { rol: 'ortak' });
    await expect(page.getByText('Fiyat listesini gönderin.').first()).toBeVisible();
    await yerlesimiDenetle(page);

    await gorunumuSec(page, ETIKET, 'Özet tablo');
    await expect(page).toHaveURL(/gorunum=pivot/);
    await expect(page.getByText('Bu tabloda 10 görev var.')).toBeVisible();
    const tablo = page.getByRole('region', { name: 'Görev özet tablosu, yatay kayar' });
    await expect(tablo.getByRole('columnheader')).toHaveText([
      'Sorumlu',
      'Gecikmiş',
      'Bugün',
      'Sonra',
      'Tamamlandı',
      'Toplam',
    ]);
    await expect(tablo.locator('tfoot td')).toHaveText(['2', '3', '4', '1', '10']);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumuSec(page, ETIKET, 'Takvim');
    await expect(page).toHaveURL(/gorunum=takvim/);
    await expect(page.getByText('Bu ayda 9 iş var.')).toBeVisible();
    await expect(page.getByText('Fırsatın beklenen kapanış günü.')).toHaveCount(0);
    await yerlesimiDenetle(page);
  });

  test('zaman çizelgesi haftanın görevlerini gününde gösterir ve hafta adreste durur', async ({
    page,
  }) => {
    await ac(page, '/crm/gorevler?gorunum=zaman', { rol: 'ortak' });
    await expect(page.getByText('Bu hafta 7 açık görevin günü var.')).toBeVisible();
    const tablo = page.getByRole('region', { name: 'Görev çizelgesi, yatay kayar' });
    const satir = tablo.locator('tr[data-kayit="GRV-0002"]');
    await expect(satir.getByRole('link', { name: 'Fiyat listesini gönderin.' })).toHaveAttribute(
      'href',
      /\/crm\/adaylar\/ADY-0002$/,
    );
    await expect(satir.locator('td[data-isaret="gun"]')).toHaveText(['Günü']);
    await expect(satir.locator('td[data-isaret="bos"]')).toHaveCount(6);
    await expect(
      page
        .getByRole('list', { name: 'Haftanın görevleri' })
        .getByText('Görevin günü 16 Kasım 2026 Pazartesi. Kayıt: Mehmet Öztürk.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Sonraki haftayı görün' }).click();
    await expect(page).toHaveURL(/gorunum=zaman&hafta=2026-11-23$/);
    await expect(page.getByText('Bu hafta 2 açık görevin günü var.')).toBeVisible();
    await page.goBack();
    await expect(page.getByText('Bu hafta 7 açık görevin günü var.')).toBeVisible();
  });
});

test.describe('CRM masaüstü: görev görünümleri', () => {
  test('pano bırakması görevin gününü ya da durumunu değiştirir', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/gorevler?gorunum=pano', { rol: 'ortak', genislik: MASAUSTU });
    await expect(
      page.getByText('Kartı başka sütuna bırakınca görevin günü ya da durumu değişir.'),
    ).toBeVisible();
    const gecikmis = page.locator('section[data-asama="gecikti"] li[data-kod]');
    await expect(gecikmis).toHaveCount(2);
    // Kart sütunun başlığına bırakılır. Böylece sürükleme sırasında sayfa kaymaz.
    const birak = { targetPosition: { x: 60, y: 24 } };
    await gecikmis.first().dragTo(page.locator('section[data-asama="sonra"]'), birak);
    await expect(page.getByText('Görevin yeni günü 19 Kasım 2026 Perşembe.')).toBeVisible();
    await expect(gecikmis).toHaveCount(1);
    await gecikmis.first().dragTo(page.locator('section[data-asama="tamamlandi"]'), birak);
    await expect(page.getByText('Görevi tamamladınız.')).toBeVisible();
    await expect(gecikmis).toHaveCount(0);
    await expect(page.locator('section[data-asama="tamamlandi"] li[data-kod]')).toHaveCount(2);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('tablo sorumluyu gösterir, liste ve ayrıntı görevi tamamlatır', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/gorevler?gorunum=tablo', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByRole('columnheader', { name: 'Sorumlu' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Günü' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumuSec(page, 'Görevleri nasıl görmek istiyorsunuz?', 'Liste ve ayrıntı');
    await expect(page).toHaveURL(/gorunum=bolunmus/);
    await page
      .getByRole('navigation', { name: 'Görev listesi' })
      .locator('a[data-kod="GRV-0007"]')
      .click();
    await expect(page).toHaveURL(/secili=GRV-0007/);
    const ayrinti = page.getByRole('region', { name: 'Seçili görev' });
    await expect(ayrinti.getByRole('heading', { name: 'Teklifin cevabını sorun.' })).toBeVisible();
    await expect(ayrinti.getByText('Görevin günü 17 Kasım 2026 Salı.')).toBeVisible();
    await expect(
      ayrinti.getByText('Görev “Akın Mobilya yıllık paket” kaydına bağlı.'),
    ).toBeVisible();
    await ayrinti.getByRole('checkbox').check();
    await expect(page.getByText('Görevi tamamladınız.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM 320 piksel: destek, kurum, kişi ve aday görünümleri', () => {
  test('destek hunisi, özet tablosu ve zaman çizelgesi açılır', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/destek?gorunum=huni', { rol: 'sahip' });
    const adimlar = page.getByRole('list', { name: 'Talep hunisinin adımları' }).locator('> li');
    await expect(adimlar.getByRole('heading')).toHaveText([
      'Açılan',
      'Yanıtlanan',
      'Çözülen',
      'Kapanan',
    ]);
    await expect(page.getByText(/^\d+ talebin \d+ tanesi çözüldü\.$/)).toBeVisible();
    await expect(page.getByText('Beklemedeki talep “Yanıtlanan” adımında sayılır.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumuSec(page, 'Talepleri nasıl görmek istiyorsunuz?', 'Özet tablo');
    await expect(page).toHaveURL(/gorunum=pivot/);
    const tablo = page.getByRole('region', { name: 'Talep özet tablosu, yatay kayar' });
    await expect(tablo.getByRole('columnheader')).toHaveText([
      'Konu',
      'Düşük',
      'Orta',
      'Yüksek',
      'Acil',
      'Toplam',
    ]);
    await expect(tablo.getByRole('rowheader')).toHaveText([
      'Satış öncesi soru',
      'Satış sonrası destek',
      'Toplam',
    ]);
    await yerlesimiDenetle(page);

    await gorunumuSec(page, 'Talepleri nasıl görmek istiyorsunuz?', 'Zaman çizelgesi');
    await expect(page).toHaveURL(/gorunum=zaman/);
    await expect(page.getByText(/^Bu hafta \d+ açık talebin süresi işliyor\.$/)).toBeVisible();
    const satir = page
      .getByRole('region', { name: 'Talep çizelgesi, yatay kayar' })
      .locator('tr[data-kayit="TLP-0001"]');
    await expect(satir.getByRole('link', { name: 'Fatura ekranı açılmıyor' })).toBeVisible();
    await expect(satir.locator('td:not([data-isaret="bos"])').first()).toContainText('Açıldı');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('kurum takvimi ve zaman çizelgesi fırsatlardan ve görevlerden kurulur', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kurumlar?gorunum=takvim', { rol: 'ortak' });
    const gun = page.locator('[data-gun="2026-11-17"]');
    await expect(gun.getByText('Teklifin cevabını sorun.')).toBeVisible();
    await expect(gun.getByText('Akın Mobilya', { exact: true })).toBeVisible();
    await expect(
      page.locator('[data-gun="2026-11-30"]').getByText('Fırsatın beklenen kapanış günü.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await gorunumuSec(page, 'Kurumları nasıl görmek istiyorsunuz?', 'Zaman çizelgesi');
    await expect(page).toHaveURL(/gorunum=zaman/);
    const satir = page
      .getByRole('region', { name: 'Kurum çizelgesi, yatay kayar' })
      .locator('tr[data-kayit="KRM-0001"]');
    await expect(satir.locator('td[data-isaret="is"]')).toHaveText(['1 iş']);
    await expect(page.getByText('Bu hafta bu kurumla 1 iş var.').first()).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('kişi takvimi kişinin görevlerini gösterir', async ({ page }) => {
    await ac(page, '/crm/kisiler?gorunum=takvim', { rol: 'ortak' });
    const gun = page.locator('[data-gun="2026-11-17"]');
    await expect(gun.getByText('Teklifin cevabını sorun.')).toBeVisible();
    await expect(gun.getByText('Selin Akın', { exact: true })).toBeVisible();
    await expect(page.getByText('Fırsatın beklenen kapanış günü.')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('aday zaman çizelgesi adaylara harcanan süreyi gösterir', async ({ page }) => {
    await ac(page, '/crm/adaylar?gorunum=zaman', { rol: 'ortak' });
    await expect(page.getByText('Bu hafta toplam 35 dakika harcandı.')).toBeVisible();
    const tablo = page.getByRole('region', { name: 'Zaman çizelgesi, yatay kayar' });
    await expect(tablo.locator('tbody tr')).toHaveCount(2);
    await expect(tablo.getByRole('link', { name: 'Mehmet Öztürk' })).toBeVisible();
    await page.getByRole('link', { name: 'Sonraki haftayı görün' }).click();
    await expect(page).toHaveURL(/\/crm\/adaylar\?gorunum=zaman&hafta=2026-11-23$/);
    await expect(page.getByText('Bu hafta için süre kaydı yok.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM 1024 piksel: görünüm seçici', () => {
  test('görünüm her genişlikte araç satırındaki tek seçim kutusundadır', async ({ page }) => {
    test.setTimeout(90_000);
    const dar = GENISLIKLER.find((g) => g.ad === '1024x768') as Genislik;
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: dar });
    await gorunumuSec(page, 'Adayları nasıl görmek istiyorsunuz?', 'Huni');
    await expect(page).toHaveURL(/gorunum=huni/);
    await expect(page.getByRole('list', { name: 'Aday hunisinin adımları' })).toBeVisible();
    for (const genislik of [dar, MASAUSTU]) {
      await ac(page, '/crm/gorevler', { rol: 'ortak', genislik });
      const kutu = page.getByRole('combobox', { name: 'Görevleri nasıl görmek istiyorsunuz?' });
      await expect(kutu).toBeVisible();
      await expect(page.locator('main').getByRole('tab')).toHaveCount(0);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
      await kutu.click();
      await secenekleriBekle(page, [
        'Liste',
        'Tablo',
        'Pano',
        'Liste ve ayrıntı',
        'Takvim',
        'Zaman çizelgesi',
        'Özet tablo',
        'Huni',
      ]);
    }
  });
});

/**
 * Kabul cümlesi: Kişi, kurum ve görev listesi de yedi görünümün hepsini sunar: tablo, pano, özet
 * tablo, zaman çizelgesi, takvim, liste ve ayrıntı, huni. Yeni görünümlerin sayılarını, oranlarını
 * ve cümlelerini sunucu verir.
 */
test.describe('CRM 320 piksel: kişi, kurum ve görev listesinde yedi görünüm', () => {
  const KISI = 'Kişileri nasıl görmek istiyorsunuz?';
  const KURUM = 'Kurumları nasıl görmek istiyorsunuz?';
  const SEKIZ_SECENEK = [
    'Liste',
    'Tablo',
    'Pano',
    'Liste ve ayrıntı',
    'Huni',
    'Özet tablo',
    'Takvim',
    'Zaman çizelgesi',
  ];
  test('kişi listesi yedi görünümü sunar ve huni ilişkinin nereye vardığını gösterir', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kisiler', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: KISI }).click();
    await secenekleriBekle(page, SEKIZ_SECENEK);
    await page.keyboard.press('Escape');
    await gorunumuSec(page, KISI, 'Huni');
    await expect(page).toHaveURL(/\/crm\/kisiler\?gorunum=huni$/);
    await expect(
      page.getByText('Huni, kişilerle ilişkinin fırsattan satışa nasıl ilerlediğini gösterir.'),
    ).toBeVisible();
    await expect(page.getByText('6 kişinin 1 tanesiyle satış kazanıldı.')).toBeVisible();
    const adimlar = page.getByRole('list', { name: 'Kişi hunisinin adımları' }).locator('> li');
    await expect(adimlar.getByRole('heading')).toHaveText([
      'Kişi',
      'Fırsatı olan',
      'Teklif alan',
      'Kazanılan',
    ]);
    await expect(adimlar.nth(0)).toContainText('Listenizde 6 kişi var.');
    await expect(adimlar.nth(1)).toContainText('5 kişinin fırsatı var.');
    await expect(adimlar.nth(1)).toContainText('Bu sayı ilk adımın %83,33 kadarıdır.');
    await expect(adimlar.nth(2)).toContainText('3 kişi teklif aldı.');
    await expect(adimlar.nth(2)).toContainText('Bu sayı ilk adımın %50 kadarıdır.');
    await expect(adimlar.nth(3)).toContainText('1 kişiyle satış kazanıldı.');
    await expect(
      page.getByText(
        'Adımı kişinin en ileri fırsatı belirler. Kaybedilen fırsat yalnız “Fırsatı olan” adımında sayılır.',
      ),
    ).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Görünüm adreste durur. Geri tuşu listeyi getirir.
    await page.goBack();
    await expect(page).toHaveURL(/\/crm\/kisiler$/);
    await expect(page.getByRole('list', { name: 'Kişi hunisinin adımları' })).toHaveCount(0);
  });

  test('kişi özet tablosu kişileri kurumunun şehrine ve sektörüne göre sayar', async ({ page }) => {
    await ac(page, '/crm/kisiler?gorunum=pivot', { rol: 'ortak' });
    await expect(
      page.getByText('Özet tablo, kişileri kurumunun şehrine ve sektörüne göre sayar.'),
    ).toBeVisible();
    await expect(page.getByText('Bu tabloda 6 kişi var.')).toBeVisible();
    const tablo = page.getByRole('region', { name: 'Kişi özet tablosu, yatay kayar' });
    await expect(tablo.getByRole('columnheader')).toHaveText([
      'Şehir',
      'Gıda',
      'Lojistik',
      'Mobilya',
      'Tekstil',
      'Kurumu yok',
      'Toplam',
    ]);
    await expect(tablo.getByRole('rowheader')).toHaveText([
      'Bursa',
      'Denizli',
      'İstanbul',
      'İzmir',
      'Kurumu yok',
      'Toplam',
    ]);
    await expect(tablo.locator('tr[data-kod="Bursa"] td')).toHaveText([
      '0',
      '0',
      '2',
      '0',
      '0',
      '2',
    ]);
    await expect(tablo.locator('tr[data-kod="kurumsuz"] td')).toHaveText([
      '0',
      '0',
      '0',
      '0',
      '1',
      '1',
    ]);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('kişi zaman çizelgesi görüşmeleri gün gün gösterir ve hafta adreste durur', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kisiler?gorunum=zaman', { rol: 'ortak' });
    await expect(
      page.getByText(
        'Zaman çizelgesi, her kişiyle o hafta kaç görüşme yapıldığını gün gün gösterir.',
      ),
    ).toBeVisible();
    await expect(page.getByText('Bu hafta 2 kişiyle görüşme yapıldı.')).toBeVisible();
    const tablo = page.getByRole('region', { name: 'Kişi çizelgesi, yatay kayar' });
    const satir = tablo.locator('tr[data-kayit="KSI-0001"]');
    await expect(satir.getByRole('link', { name: 'Selin Akın' })).toHaveAttribute(
      'href',
      /\/crm\/kisiler\/KSI-0001$/,
    );
    await expect(satir.locator('td[data-isaret="gorusme"]')).toHaveText(['2 görüşme', '1 görüşme']);
    await expect(satir.locator('td[data-isaret="bos"]')).toHaveCount(5);
    await expect(
      page
        .getByRole('list', { name: 'Haftanın kişileri' })
        .getByText('Bu hafta bu kişiyle 3 görüşme yapıldı.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('link', { name: 'Sonraki haftayı görün' }).click();
    await expect(page).toHaveURL(/\/crm\/kisiler\?gorunum=zaman&hafta=2026-11-23$/);
    await expect(page.getByText('Bu hafta kişilerle görüşme yapılmadı.')).toBeVisible();
    await yerlesimiDenetle(page);
    await page.goBack();
    await expect(page.getByText('Bu hafta 2 kişiyle görüşme yapıldı.')).toBeVisible();
  });

  test('kurum listesi yedi görünümü sunar ve huni kurumun en ileri fırsatını sayar', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kurumlar', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByRole('combobox', { name: KURUM }).click();
    await secenekleriBekle(page, SEKIZ_SECENEK);
    await page.keyboard.press('Escape');
    await gorunumuSec(page, KURUM, 'Huni');
    await expect(page).toHaveURL(/\/crm\/kurumlar\?gorunum=huni$/);
    await expect(
      page.getByText('Huni, kurumlarla ilişkinin fırsattan satışa nasıl ilerlediğini gösterir.'),
    ).toBeVisible();
    await expect(page.getByText('4 kurumun 1 tanesiyle satış kazanıldı.')).toBeVisible();
    const adimlar = page.getByRole('list', { name: 'Kurum hunisinin adımları' }).locator('> li');
    await expect(adimlar.getByRole('heading')).toHaveText([
      'Kurum',
      'Fırsatı olan',
      'Teklif alan',
      'Kazanılan',
    ]);
    await expect(adimlar.nth(0)).toContainText('Listenizde 4 kurum var.');
    await expect(adimlar.nth(1)).toContainText('4 kurumun fırsatı var.');
    await expect(adimlar.nth(1)).toContainText('Bu sayı ilk adımın %100 kadarıdır.');
    await expect(adimlar.nth(2)).toContainText('3 kurum teklif aldı.');
    await expect(adimlar.nth(3)).toContainText('1 kurumla satış kazanıldı.');
    await expect(adimlar.nth(3)).toContainText('Bu sayı ilk adımın %25 kadarıdır.');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('görev hunisi günü gelen, tamamlanan ve zamanında tamamlanan görevi sayar', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/gorevler', { rol: 'ortak' });
    await gorunumuSec(page, 'Görevleri nasıl görmek istiyorsunuz?', 'Huni');
    await expect(page).toHaveURL(/\/crm\/gorevler\?gorunum=huni$/);
    await expect(
      page.getByText('Huni, bütün görevlerin kaçının gününde tamamlandığını adım adım gösterir.'),
    ).toBeVisible();
    await expect(page.getByText('Günü gelen 6 görevin 1 tanesi tamamlandı.')).toBeVisible();
    const adimlar = page.getByRole('list', { name: 'Görev hunisinin adımları' }).locator('> li');
    await expect(adimlar.getByRole('heading')).toHaveText([
      'Açılan görev',
      'Günü gelen',
      'Tamamlanan',
      'Zamanında tamamlanan',
    ]);
    await expect(adimlar.nth(0)).toContainText('10 görev açıldı.');
    await expect(adimlar.nth(1)).toContainText('6 görevin günü geldi.');
    await expect(adimlar.nth(1)).toContainText('Bu sayı ilk adımın %60 kadarıdır.');
    await expect(adimlar.nth(2)).toContainText('Günü gelen görevlerin 1 tanesi tamamlandı.');
    await expect(adimlar.nth(3)).toContainText('1 görev gününde ya da daha önce tamamlandı.');
    await expect(
      page.getByText(
        'Huni açık ve tamamlanan bütün görevleri sayar. Günü gelmeyen görev yalnız ilk adımda sayılır.',
      ),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // "Tamamlanan" seçimi huniyi değiştirmez. Huni bütün görevleri sayar.
    await page.locator('main').getByText('Tamamlanan', { exact: true }).first().click();
    await expect(page).toHaveURL(/durum=tamamlandi/);
    await expect(page.getByText('Günü gelen 6 görevin 1 tanesi tamamlandı.')).toBeVisible();
  });
});

/**
 * Kabul cümlesi: Her kullanıcı kendi e-posta ve takvim hesabını bağlar. Bağlı kutunun e-postaları
 * müşteri kaydının geçmişine düşer. Görev, sorumlusunun bağlı takvimine yazılır. Ekran şifre istemez.
 * Örnek veride gerçek hesaba bağlanılmaz. Ekran bunu tek cümleyle söyler.
 */
test.describe('CRM 320 piksel: hesap bağlantıları', () => {
  const BAGLANTILAR = /\/crm\/ayarlar\/baglantilar$/;
  const kart = (page: Page, tur: string) =>
    page.getByRole('list', { name: / hesapları$/ }).locator(`> li[data-tur="${tur}"]`);

  /** Bağlantıyı başlatır ve örnek izin sayfasında onaylar. */
  async function bagla(page: Page, ad: string) {
    await page.getByRole('button', { name: `${ad} hesabını bağlayın` }).click();
    await expect(page.locator('h1')).toHaveText('Örnek izin sayfası');
    await page.getByRole('button', { name: 'Örnek hesabı bağlayın' }).click();
    await expect(page).toHaveURL(BAGLANTILAR);
  }

  /** Telefon menüsünden sayfa açar. Sayfa yenilenmez. Böylece örnek veri bellekte kalır. */
  async function menudenAc(page: Page, ad: string) {
    // Geçmişteki "Daha fazla gösterin" düğmesiyle karışmaz.
    await page.getByRole('button', { name: /^Daha fazla(,|$)/ }).click();
    await page
      .getByRole('navigation', { name: 'Diğer sayfalar' })
      .getByRole('link', { name: ad, exact: true })
      .click();
  }

  test('ortak Gmail hesabını bağlar ve e-postalar adayın geçmişine düşer', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'ortak' });
    await expect(page.locator('h1')).toHaveText('Hesap bağlantıları');
    await expect(
      page.getByText('Bu ekran örnek veriyle çalışır. Gerçek hesabınıza bağlanmaz.'),
    ).toBeVisible();
    await expect(page.getByText('Henüz bağlı hesabınız yok.')).toBeVisible();
    for (const ad of ['Google hesapları', 'Microsoft hesapları'])
      await expect(page.getByRole('list', { name: ad }).locator('> li')).toHaveCount(3);
    await expect(kart(page, 'gmail').getByText('Bağlı değil', { exact: true })).toBeVisible();
    // Google ve Microsoft hesabı şifre ya da belirteç istemez. Parolayı yalnız şirket e-postası ister.
    for (const ad of ['Google', 'Microsoft'])
      await expect(page.getByRole('region', { name: ad }).locator('input')).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Gmail hesabını bağlayın' }).click();
    await expect(page).toHaveURL(/\/crm\/ayarlar\/baglantilar\/ornek-onay\?tur=gmail$/);
    await expect(page.locator('h1')).toHaveText('Örnek izin sayfası');
    await expect(
      page.getByText(
        'Bu sayfa örnek veridir. Gerçek kullanımda burada Google ya da Microsoft izin sayfası açılır.',
      ),
    ).toBeVisible();
    await expect(page.getByText('Gmail örnek hesabını bağlamak istiyor musunuz?')).toBeVisible();
    await expect(page.locator('main input')).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await page.getByRole('button', { name: 'Örnek hesabı bağlayın' }).click();
    await expect(page).toHaveURL(BAGLANTILAR);
    const gmail = kart(page, 'gmail');
    await expect(gmail).toHaveAttribute('data-durum', 'bagli');
    await expect(gmail.getByText('Bağlı', { exact: true })).toBeVisible();
    await expect(gmail.getByText(/^\S+@\S+$/)).toBeVisible();
    await expect(
      gmail.getByText(/^Son eşitleme 18 Kasım 2026 Çarşamba günü saat \d\d\.\d\d idi\.$/),
    ).toBeVisible();
    await expect(page.getByText('1 hesabınız bağlı.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await menudenAc(page, 'Adaylar');
    await page.getByRole('link', { name: 'Ayşe Korkmaz', exact: true }).click();
    await kaynagiAc(page, 'gecmis');
    const gelen = page.locator('[data-posta="gelen"]');
    await expect(gelen).toHaveCount(1);
    await expect(gelen.getByText('Gelen e-posta', { exact: true })).toBeVisible();
    await expect(gelen.getByText('Gmail', { exact: true })).toBeVisible();
    await expect(gelen.getByText('Müşteri e-postanızı yanıtladı.')).toBeVisible();
    await expect(
      gelen.getByText('Bu e-postayı Ayşe Korkmaz (aday01@ornek.test) gönderdi.'),
    ).toBeVisible();
    await expect(gelen.getByText('E-postanın konusu “Ynt: Fiyat listemiz”.')).toBeVisible();
    await expect(
      gelen.getByText('Teşekkür ederim. Listeyi inceledim. Perşembe günü görüşebilir miyiz?'),
    ).toBeVisible();
    const giden = page.locator('[data-posta="giden"]');
    await expect(giden.getByText('Giden e-posta', { exact: true })).toBeVisible();
    await expect(giden.getByText('Posta kutunuzdan e-posta gönderdiniz.')).toBeVisible();
    await yerlesimiDenetle(page);
    await butunSayfayiDenetle(page);
  });

  test('fırsatın e-postaları kişinin ve kurumun geçmişinde de görünür', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'ortak' });
    await bagla(page, 'Outlook');
    await menudenAc(page, 'Kişiler');
    await page.getByRole('link', { name: 'Selin Akın', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Selin Akın' })).toBeVisible();
    const gelen = page.locator('[data-posta="gelen"]');
    await expect(gelen).toHaveCount(1);
    await expect(gelen.getByText('Outlook', { exact: true })).toBeVisible();
    await expect(
      gelen.getByText('Bu e-postayı Selin Akın (kisi01@ornek.test) gönderdi.'),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    // Kayıt sayfasında alt sekmelerin yerinde kaydın düğmesi durur. Sekmeler listeye dönünce görünür.
    await page.goBack();
    await menudenAc(page, 'Kurumlar');
    await page.getByRole('link', { name: 'Akın Mobilya', exact: true }).click();
    await expect(page.locator('[data-posta="gelen"]')).toHaveCount(1);
    await expect(page.locator('[data-posta="giden"]')).toHaveCount(1);
    await yerlesimiDenetle(page);
  });

  test('takvim bağlanınca görev takvimde olduğunu söyler', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'ortak' });
    await bagla(page, 'Google Takvim');
    await expect(kart(page, 'google-takvim')).toHaveAttribute('data-durum', 'bagli');
    await menudenAc(page, 'Görevler');
    await expect(page.locator('h1')).toHaveText('Görevlerim');
    const cumle = page.getByText('Bu görev Google Takvim hesabınıza yazıldı.');
    await expect(cumle.first()).toBeVisible();
    expect(await cumle.count()).toBeGreaterThan(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Görevin bağlı olduğu kayıt sayfası da aynı cümleyi yazar.
    await menudenAc(page, 'Adaylar');
    await page.getByRole('link', { name: 'Ayşe Korkmaz', exact: true }).click();
    await kaynagiAc(page, 'gorevler');
    await expect(page.getByText('Bu görev Google Takvim hesabınıza yazıldı.')).toBeVisible();
  });

  test('bağlı hesap eşitlenir ve iki adımda kaldırılır', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'muhasebe' });
    await bagla(page, 'Outlook');
    const outlook = kart(page, 'outlook');
    await expect(outlook.getByText('muhasebe@ornek.test')).toBeVisible();
    await page.getByRole('button', { name: 'Outlook hesabını eşitleyin' }).click();
    await expect(page.getByText('Outlook eşitlemesi bitti.')).toBeVisible();
    await page.getByRole('button', { name: 'Outlook bağlantısını kaldırın' }).click();
    await expect(page.getByText('Bağlantıyı kaldırmak istiyor musunuz?')).toBeVisible();
    await expect(
      page.getByText(
        'Outlook bağlantısını kaldırırsanız eşitleme durur. Eski e-postalar kayıtlarda kalır.',
      ),
    ).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Vazgeçin' }).click();
    await expect(outlook).toHaveAttribute('data-durum', 'bagli');
    // Soru kapanınca klavye kullanan kişi satırda kalır.
    const kaldir = page.getByRole('button', { name: 'Outlook bağlantısını kaldırın' });
    await expect(kaldir).toBeFocused();
    await kaldir.press('Enter');
    await page.getByRole('button', { name: 'Evet, bağlantıyı kaldırın' }).press('Enter');
    await expect(page.getByText('Bağlantıyı kaldırdınız. Eşitleme durdu.')).toBeVisible();
    await expect(outlook).toHaveAttribute('data-durum', 'bagli-degil');
    await expect(page.getByRole('button', { name: 'Outlook hesabını bağlayın' })).toBeFocused();
  });

  test('kurulmamış bağlantının düğmesi yoktur, çalışmayan bağlantı yeniden bağlanır', async ({
    page,
  }) => {
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'operasyon' });
    const microsoft = kart(page, 'microsoft-takvim');
    await expect(microsoft.getByText('Yöneticiniz bu bağlantıyı henüz kurmadı.')).toBeVisible();
    await expect(microsoft.getByRole('button')).toHaveCount(0);
    const gmail = kart(page, 'gmail');
    await expect(gmail).toHaveAttribute('data-durum', 'hata');
    await expect(
      gmail.getByText('Gmail bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.'),
    ).toBeVisible();
    await expect(gmail.getByRole('button')).toHaveCount(1);
    // Kurulum durumunu yalnız işletme sahibi görür.
    await expect(page.getByRole('heading', { name: 'Yönetici kurulumu' })).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Gmail hesabını yeniden bağlayın' }).click();
    await page.getByRole('button', { name: 'Örnek hesabı bağlayın' }).click();
    await expect(page).toHaveURL(BAGLANTILAR);
    await expect(gmail).toHaveAttribute('data-durum', 'bagli');
  });

  test('işletme sahibi her bağlantının kurulum durumunu görür', async ({ page }) => {
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'sahip' });
    await expect(page.getByRole('heading', { name: 'Yönetici kurulumu' })).toBeVisible();
    await expect(page.getByText('Bu bölümü yalnız işletme sahibi görür.')).toBeVisible();
    const kurulum = page.getByRole('list', { name: 'Kurulum durumu' }).locator('> li');
    await expect(kurulum).toHaveCount(6);
    await expect(
      kurulum.filter({ hasText: 'Microsoft Takvim' }).getByText('Kurulmadı'),
    ).toBeVisible();
    await expect(kurulum.filter({ hasText: 'Gmail' }).getByText('Kuruldu')).toBeVisible();
    await expect(kurulum.locator('input')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('ortak rehberini bağlar, yalnız seçtiği kişiyi CRM kaydı yapar', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'ortak' });
    await bagla(page, 'Google Kişiler');
    const rehberDugmesi = page.getByRole('button', {
      name: 'Google Kişiler rehberinden kişi seçin',
    });
    await rehberDugmesi.press('Enter');
    const pencere = page.getByRole('dialog', { name: 'Rehberden kişi seçin' });
    await expect(pencere.getByText("Rehberinizde CRM'de olmayan 3 kişi var.")).toBeVisible();
    await expect(pencere.getByRole('button', { name: 'Seçtiklerinizi ekleyin' })).toBeDisabled();
    await pencere.getByRole('searchbox').fill('çiğdem');
    await expect(pencere.getByRole('checkbox', { name: /Kemal/ })).toHaveCount(0);
    await pencere.getByRole('checkbox', { name: /Çiğdem/ }).press('Space');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await pencere.getByRole('button', { name: '1 kişiyi ekleyin' }).press('Enter');
    await expect(pencere.getByText("1 kişi CRM'e eklendi.")).toBeVisible();
    // Ekleme düğmesi kapanır. Klavye kullanıcısının odağı sonuç cümlesine geçer, sayfanın başına düşmez.
    await expect(pencere.locator('[data-rehber-sonucu]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pencere).toBeHidden();
    await expect(rehberDugmesi).toBeFocused();
    await menudenAc(page, 'Kişiler');
    await expect(page.getByRole('link', { name: 'Çiğdem Örnek', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Kemal Örnek' })).toHaveCount(0);
  });

  test('kişi kartı telefona kaydedilecek dosya olarak iner', async ({ page }) => {
    await ac(page, '/crm/ayarlar/baglantilar', { rol: 'ortak' });
    const hepsi = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Kişilerimi indirin' }).click();
    expect((await hepsi).suggestedFilename()).toBe('crm-kisileri.vcf');
    await expect(page.getByText('Dosya indi. Dosyayı açın ve rehberinize ekleyin.')).toBeVisible();
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'ortak' });
    const tek = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Telefona kaydedin' }).click();
    expect((await tek).suggestedFilename()).toBe('KSI-0001.vcf');
    await yerlesimiDenetle(page);
  });

  test('izin verilmeyen dönüşte ekran nedenini söyler', async ({ page }) => {
    const sorgu = 'baglanti_sonucu=yonetici-onayi&tur=microsoft-kisiler';
    await ac(page, `/crm/ayarlar/baglantilar?${sorgu}`, { rol: 'ortak' });
    await expect(page.getByText('Hesabınız bağlanmadı')).toBeVisible();
    await expect(page).toHaveURL(BAGLANTILAR);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('örnek izin sayfası doğrudan açılınca hesabı bağlamaz', async ({ page }) => {
    await ac(page, '/crm/ayarlar/baglantilar/ornek-onay?tur=gmail', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Örnek hesabı bağlayın' }).click();
    await expect(
      page.getByText('Hesap bağlanamadı. Bağlantılar ekranından yeniden başlatın.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Hesap bağlantılarına dönün' }).click();
    await expect(page).toHaveURL(BAGLANTILAR);
    await expect(kart(page, 'gmail')).toHaveAttribute('data-durum', 'bagli-degil');
  });

  test('bilinmeyen türde örnek izin sayfası düğme göstermez', async ({ page }) => {
    await ac(page, '/crm/ayarlar/baglantilar/ornek-onay?tur=yahoo', { rol: 'ortak' });
    await expect(
      page.getByText(
        'Bu sayfa yalnız bağlantı başlatılınca açılır. Hesap bağlantıları ekranına dönün.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Örnek hesabı bağlayın' })).toHaveCount(0);
    await yerlesimiDenetle(page);
  });
});

test.describe('CRM masaüstü: hesap bağlantıları', () => {
  test('menüde "Hesap bağlantıları" her rolde vardır ve ekran taşmaz', async ({ page }) => {
    test.setTimeout(120_000);
    for (const rol of ['ortak', 'muhasebe', 'sahip'] as const) {
      await ac(page, '/crm/adaylar', { rol, genislik: MASAUSTU });
      const menu = page.getByRole('navigation', { name: 'Ana menü' });
      await menu.getByRole('link', { name: 'Hesap bağlantıları', exact: true }).click();
      await expect(page.locator('h1')).toHaveText('Hesap bağlantıları');
      await expect(
        page.getByRole('list', { name: 'Google hesapları' }).locator('> li'),
      ).toHaveCount(3);
      await yerlesimiDenetle(page);
    }
    await axeDenetle(page);
  });

  for (const genislik of GENISLIKLER.slice(1)) {
    test(`${genislik.ad} genişlikte bağlantılar ekranı taşmaz`, async ({ page }) => {
      await ac(page, '/crm/ayarlar/baglantilar', { rol: 'sahip', genislik });
      await expect(page.getByRole('list', { name: 'Kurulum durumu' }).locator('> li')).toHaveCount(
        6,
      );
      await yerlesimiDenetle(page);
    });
  }
});

/**
 * Kabul cümlesi: İşletme sahibi özel alanı fırsat, kurum ya da kişi formuna da ekler. Alan o kaydın
 * düzenleme formunda ve sayfasında kendiliğinden görünür. Ayar ekranı alanları forma göre gruplar.
 */
test.describe('CRM 320 piksel: özel alanların formu', () => {
  /** Ayar ekranında yeni bir metin alanı ekler. */
  async function alanEkle(page: Page, form: string, ad: string) {
    await page.getByRole('button', { name: 'Yeni alan ekleyin' }).click();
    await page.getByRole('combobox', { name: 'Alan hangi formda görünsün?' }).click();
    await acilirdanSec(secenek(page, form));
    await page.getByRole('textbox', { name: 'Alanın adı' }).fill(ad);
    await page.getByRole('combobox', { name: 'Alanın türü' }).click();
    await acilirdanSec(secenek(page, 'Metin'));
    await page.getByRole('button', { name: 'Alanı ekleyin' }).click();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
  }

  async function menudenAc(page: Page, ad: string) {
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    await page
      .getByRole('navigation', { name: 'Diğer sayfalar' })
      .getByRole('link', { name: ad, exact: true })
      .click();
  }

  test('ayar ekranı alanları forma göre gruplar', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    await expect(page.getByText('Bütün formlarda 2 özel alan açık.')).toBeVisible();
    for (const ad of ['Aday', 'Fırsat', 'Kurum', 'Kişi']) {
      await expect(page.getByRole('heading', { name: `${ad} formunun ek alanları` })).toBeVisible();
    }
    await expect(page.getByText('Kurum formunda açık özel alan yok.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Kurum formunun özel alanları' })).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    await alanEkle(page, 'Kurum formu', 'Vergi dairesi');
    await expect(
      page.getByText('Alanı eklediniz. Alan artık kurum formunda görünür.'),
    ).toBeVisible();
    await expect(page.getByText('Kurum formunda 1 özel alan açık.')).toBeVisible();
    await expect(page.getByText('Bütün formlarda 3 özel alan açık.')).toBeVisible();
    const kurumAlanlari = page
      .getByRole('list', { name: 'Kurum formunun özel alanları' })
      .locator('> li');
    await expect(kurumAlanlari).toHaveCount(1);
    await expect(kurumAlanlari.getByRole('heading', { name: 'Vergi dairesi' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Aday formunun özel alanları' }).locator('> li'),
    ).toHaveCount(2);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('kurumun özel alanı düzenleme formunda ve kurum sayfasında görünür', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    await alanEkle(page, 'Kurum formu', 'Vergi dairesi');
    await menudenAc(page, 'Kurumlar');
    await page.getByRole('link', { name: 'Akın Mobilya', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Kurum bilgileri' })).toBeVisible();
    await page.getByRole('button', { name: 'Kurumu düzenleyin' }).click();
    // İlk değerleri sunucu hazırlar.
    await expect(page.getByRole('textbox', { name: 'Kurumun adı' })).toHaveValue('Akın Mobilya');
    await expect(page.getByRole('textbox', { name: 'Sektör' })).toHaveValue('Mobilya');
    await page.getByRole('combobox', { name: 'Şehir' }).fill('İzmir');
    await page.getByRole('textbox', { name: 'Vergi dairesi' }).fill('Konak');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Kurumu kaydedin' }).click();
    await expect(page.getByText('Kurumun bilgilerini kaydettiniz.')).toBeVisible();
    const bilgiler = page.getByRole('region', { name: 'Kurum bilgileri' });
    await expect(bilgiler.getByText('İzmir', { exact: true })).toBeVisible();
    await expect(bilgiler.getByText('Vergi dairesi', { exact: true })).toBeVisible();
    await expect(bilgiler.getByText('Konak', { exact: true })).toBeVisible();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Form yeniden açılınca kayıtlı değerle gelir.
    await page.getByRole('button', { name: 'Kurumu düzenleyin' }).click();
    await expect(page.getByRole('textbox', { name: 'Vergi dairesi' })).toHaveValue('Konak');
  });

  test('kişi düzenlenir ve kişinin özel alanı sayfada yazar', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    await alanEkle(page, 'Kişi formu', 'Takma ad');
    await expect(
      page.getByText('Alanı eklediniz. Alan artık kişi formunda görünür.'),
    ).toBeVisible();
    await menudenAc(page, 'Kişiler');
    await page.getByRole('link', { name: 'Selin Akın', exact: true }).click();
    await page.getByRole('button', { name: 'Kişiyi düzenleyin' }).click();
    await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Selin Akın');
    await page.getByRole('textbox', { name: 'Kurumdaki görevi' }).fill('Genel müdür');
    await page.getByRole('textbox', { name: 'Takma ad' }).fill('Selo');
    await yerlesimiDenetle(page);
    await page.getByRole('button', { name: 'Kişiyi kaydedin' }).click();
    await expect(page.getByText('Kişinin bilgilerini kaydettiniz.')).toBeVisible();
    const bilgiler = page.getByRole('region', { name: 'Kişi bilgileri' });
    await expect(bilgiler.getByText('Genel müdür', { exact: true })).toBeVisible();
    await expect(bilgiler.getByText('Takma ad', { exact: true })).toBeVisible();
    await expect(bilgiler.getByText('Selo', { exact: true })).toBeVisible();
    await yerlesimiDenetle(page);
    await sonaIn(page);
    await axeDenetle(page);
  });

  test('fırsatın özel alanı yeni fırsat ve düzenleme formunda görünür', async ({ page }) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip' });
    await alanEkle(page, 'Fırsat formu', 'Rakip firma');
    await menudenAc(page, 'Fırsatlar');
    await page.getByRole('button', { name: 'Yeni fırsat ekleyin' }).click();
    await expect(page.getByRole('textbox', { name: 'Rakip firma' })).toBeVisible();
    // Aday formunun alanı fırsat formuna sızmaz.
    await expect(page.getByRole('spinbutton', { name: 'Çalışan sayısı' })).toHaveCount(0);
    await page.goBack();
    await page.getByRole('link', { name: 'Akın Mobilya yıllık paket' }).first().click();
    await page.getByRole('button', { name: 'Fırsatı düzenleyin' }).click();
    await page.getByRole('textbox', { name: 'Rakip firma' }).fill('Yok');
    await page.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(0);
    const bilgiler = await kaynagiAc(page, 'bilgiler');
    await expect(bilgiler.getByText('Rakip firma', { exact: true })).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('ortak kurumu düzenler, muhasebe düzenleme düğmesi görmez', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'ortak' });
    await page.getByRole('button', { name: 'Kurumu düzenleyin' }).click();
    await page.getByRole('combobox', { name: 'Şehir' }).fill('');
    await page.getByRole('button', { name: 'Kurumu kaydedin' }).click();
    // Zorunlu alan boşsa form kapanmaz.
    await expect(page.locator('.ant-drawer-content-wrapper:visible')).toHaveCount(1);
    await page.getByRole('combobox', { name: 'Şehir' }).fill('Ankara');
    await page.getByRole('button', { name: 'Kurumu kaydedin' }).click();
    await expect(page.getByText('Kurumun bilgilerini kaydettiniz.')).toBeVisible();
    await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'muhasebe' });
    await expect(page.getByRole('heading', { name: 'Kurum bilgileri' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kurumu düzenleyin' })).toHaveCount(0);
    await ac(page, '/crm/kisiler/KSI-0001', { rol: 'muhasebe' });
    await expect(page.getByRole('heading', { name: 'Selin Akın' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kişiyi düzenleyin' })).toHaveCount(0);
  });
});

test.describe('CRM masaüstü: özel alanların formu', () => {
  test('gruplu ayar ekranı ve kurum sayfası masaüstünde taşmaz', async ({ page }) => {
    await ac(page, '/crm/ayarlar/ozel-alanlar', { rol: 'sahip', genislik: MASAUSTU });
    await expect(page.getByRole('heading', { name: 'Kişi formunun ek alanları' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'ortak', genislik: MASAUSTU });
    await expect(page.getByRole('heading', { name: 'Kurum bilgileri' })).toBeVisible();
    await page.getByRole('button', { name: 'Kurumu düzenleyin' }).click();
    await expect(page.getByRole('textbox', { name: 'Kurumun adı' })).toHaveValue('Akın Mobilya');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

/**
 * Kabul cümlesi: Kullanıcı kişileri ve kurumları da dosyadan ekler. Excel dosyası (.xlsx) de kabul
 * edilir. Tarayıcı Excel dosyasını yalnız satırlara çevirir. Satırları sunucu denetler.
 */
test.describe('CRM 320 piksel: kişi ve kurum içe aktarma', () => {
  const excel = (name: string) => ({
    name,
    mimeType: EXCEL_TURU,
    buffer: Buffer.from(ornekExcelBaytlari()),
  });

  test('ortak Excel dosyasıyla kurum ekler, benzeri olan ve hatalı satır eklenmez', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kurumlar', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByRole('button', { name: 'Kurumları içe aktarın' }).click();
    await expect(page).toHaveURL(/\/crm\/kurumlar\/ice-aktar$/);
    await expect(page.locator('h1')).toHaveText('Kurumları içe aktarın');
    await expect(
      page.getByText(
        'Dosya Excel (.xlsx) ya da CSV olmalı. İlk satırda sütunların başlıkları bulunur. Ad, Sektör ve Şehir sütunları zorunludur.',
      ),
    ).toBeVisible();
    await page
      .getByLabel('Excel ya da CSV dosyası', { exact: true })
      .setInputFiles(excel('kurumlar.xlsx'));
    await expect(page.getByText('"kurumlar.xlsx" dosyasını seçtiniz.')).toBeVisible();
    await expect(page.getByText('1 kurum eklenecek.')).toBeVisible();
    await expect(page.getByText('1 satırın benzeri var. Bu satırlar eklenmeyecek.')).toBeVisible();
    await expect(
      page.getByText('1 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.'),
    ).toBeVisible();
    const satirlar = page.getByRole('list', { name: 'Dosyanın satırları' }).locator('> li');
    await expect(satirlar).toHaveCount(3);
    await expect(satirlar.nth(0).getByText('Aktaş Züccaciye, Züccaciye, İstanbul')).toBeVisible();
    await expect(satirlar.nth(2).getByText('Sektör alanını doldurun.')).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Kurumları ekleyin' }).click();
    await expect(page.getByText('1 kurumu eklediniz. 2 satır eklenmedi.')).toBeVisible();
    await page.getByRole('link', { name: 'Kurum listesini açın' }).click();
    await expect(page.getByRole('heading', { name: 'Aktaş Züccaciye' })).toBeVisible();
  });

  test('ortak CSV dosyasıyla kişi ekler ve kişi kurumuna bağlanır', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kisiler', { rol: 'ortak' });
    await ayarlariAc(page);
    await page.getByRole('button', { name: 'Kişileri içe aktarın' }).click();
    await expect(page).toHaveURL(/\/crm\/kisiler\/ice-aktar$/);
    await expect(page.locator('h1')).toHaveText('Kişileri içe aktarın');
    await page.getByLabel('Excel ya da CSV dosyası', { exact: true }).setInputFiles({
      name: 'kisiler.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        '\ufeffAd;Kurum;Görevi;E-posta\r\nDeniz Aktaş;Akın Mobilya;Uzman;deniz@akin.test\r\nYabancı Kişi;Olmayan Kurum;;\r\nSelin Akın;Akın Mobilya;;\r\n',
        'utf8',
      ),
    });
    await expect(page.getByText('1 kişi eklenecek.')).toBeVisible();
    await expect(
      page.getByText('“Olmayan Kurum” adlı kurum kayıtlı değil. Önce kurumu ekleyin.'),
    ).toBeVisible();
    await expect(page.getByText('Benzer bir kayıt zaten var.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.getByRole('button', { name: 'Kişileri ekleyin' }).click();
    await expect(page.getByText('1 kişiyi eklediniz. 2 satır eklenmedi.')).toBeVisible();
    await page.getByRole('link', { name: 'Kişi listesini açın' }).click();
    await page.getByRole('link', { name: 'Deniz Aktaş' }).click();
    await expect(page.getByText('Akın Mobilya adlı kurumda Uzman olarak çalışıyor.')).toBeVisible();
  });

  test('Excel dosyasındaki eksik aday satırı eklenmez', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/adaylar/ice-aktar', { rol: 'ortak' });
    // Örnek dosyada iletişim bilgisi yoktur. Sunucu nedenini satır satır söyler.
    await page
      .getByLabel('Excel ya da CSV dosyası', { exact: true })
      .setInputFiles(excel('adaylar.xlsx'));
    await expect(
      page.getByText('3 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adayları ekleyin' })).toBeDisabled();
    await yerlesimiDenetle(page);
  });

  test('eski .xls dosyası ve bozuk dosya cümleyle reddedilir', async ({ page }) => {
    await ac(page, '/crm/kurumlar/ice-aktar', { rol: 'ortak' });
    const girdi = page.getByLabel('Excel ya da CSV dosyası', { exact: true });
    await girdi.setInputFiles({
      name: 'eski.xls',
      mimeType: 'application/vnd.ms-excel',
      buffer: Buffer.from('x'),
    });
    await expect(
      page.getByText(
        'Eski Excel dosyası (.xls) okunamaz. Dosyayı .xlsx ya da CSV olarak kaydedin.',
      ),
    ).toBeVisible();
    await girdi.setInputFiles({
      name: 'bozuk.xlsx',
      mimeType: EXCEL_TURU,
      buffer: Buffer.from('x'),
    });
    await expect(page.getByText('Dosya okunamadı. Lütfen başka bir dosya seçin.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('personel kurumları eklerken satış temsilcisini seçer', async ({ page }) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/kurumlar/ice-aktar', { rol: 'operasyon' });
    await page
      .getByLabel('Excel ya da CSV dosyası', { exact: true })
      .setInputFiles(excel('kurumlar.xlsx'));
    await expect(
      page.getByRole('list', { name: 'Dosyanın satırları' }).locator('> li'),
    ).toHaveCount(3);
    await expect(page.getByRole('combobox', { name: 'Satış temsilcisi' })).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('muhasebe kişi ve kurum listesinde içe aktarma düğmesi görmez', async ({ page }) => {
    await ac(page, '/crm/kurumlar', { rol: 'muhasebe' });
    await ayarlariAc(page);
    await expect(page.getByRole('button', { name: 'Listeyi dışa aktarın' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kurumları içe aktarın' })).toHaveCount(0);
    await ac(page, '/crm/kisiler', { rol: 'muhasebe' });
    await ayarlariAc(page);
    await expect(page.getByRole('button', { name: 'Listeyi dışa aktarın' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kişileri içe aktarın' })).toHaveCount(0);
    await ac(page, '/crm/kisiler/ice-aktar', { rol: 'muhasebe' });
    await expect(page.getByLabel('Excel ya da CSV dosyası', { exact: true })).toHaveCount(0);
  });
});

test.describe('CRM masaüstü: kişi ve kurum içe aktarma', () => {
  test('kurum içe aktarma masaüstünde taşmaz ve Excel parçası yalnız gerekince iner', async ({
    page,
  }) => {
    // Yayın derlemesi dosyaya paketin adını vermez. İki adresin ortak parçası aranır.
    const excelParcasi = /read-excel-file|universal-single-thread/;
    const istekler: string[] = [];
    page.on('request', (istek) => istekler.push(istek.url()));
    await ac(page, '/crm/kurumlar/ice-aktar', { rol: 'ortak', genislik: MASAUSTU });
    await expect(page.getByRole('button', { name: 'Dosya seçin' })).toBeVisible();
    // Dosya seçilmeden Excel okuma kitaplığı istenmez.
    expect(istekler.filter((adres) => excelParcasi.test(adres))).toEqual([]);
    await page.getByLabel('Excel ya da CSV dosyası', { exact: true }).setInputFiles({
      name: 'kurumlar.xlsx',
      mimeType: EXCEL_TURU,
      buffer: Buffer.from(ornekExcelBaytlari()),
    });
    await expect(page.getByText('1 kurum eklenecek.')).toBeVisible();
    expect(istekler.some((adres) => excelParcasi.test(adres))).toBe(true);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });
});

test.describe('CRM yerleşimi: kayıt ilk ekranlarda başlar', () => {
  /** Listenin ilk kaydının sayfadaki yeri, piksel. */
  async function ilkKayitYeri(page: Page, yol: string): Promise<number> {
    // Kaydın adı bağlantıdır ve adresi kaydın koduyla biter. Örnek: /crm/adaylar/ADY-0001.
    const kart = page.locator(`main a[href^="${yol}/"][href*="-0"]`).first();
    await expect(kart).toBeVisible({ timeout: 15_000 });
    return kart.evaluate((oge) => Math.round(oge.getBoundingClientRect().top + window.scrollY));
  }

  // Eski düzende ilk aday telefonda 1278, masaüstünde 1367 pikselde başlıyordu.
  for (const yol of ['/crm/adaylar', '/crm/kisiler', '/crm/kurumlar', '/crm/destek']) {
    test(`${yol}: ilk kayıt telefonda 700, masaüstünde 800 pikselden önce başlar`, async ({
      page,
    }) => {
      await ac(page, yol, { rol: 'sahip' });
      expect(await ilkKayitYeri(page, yol)).toBeLessThan(700);
      await ac(page, yol, { rol: 'sahip', genislik: MASAUSTU });
      expect(await ilkKayitYeri(page, yol)).toBeLessThan(800);
    });
  }

  test('kayıt sayfası başından açılır, geri dönünce liste yerini bulur', async ({ page }) => {
    await ac(page, '/crm/adaylar', { rol: 'sahip' });
    const hedef = page.locator('main li[data-kod]').nth(6).getByRole('link').first();
    await hedef.evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    const listeYeri = await page.evaluate(() => Math.round(window.scrollY));
    expect(listeYeri).toBeGreaterThan(900);
    await hedef.click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-/);
    await expect(page.getByRole('heading', { name: 'Adayı arayın' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(hedef).toBeVisible();
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - listeYeri))
      .toBeLessThanOrEqual(2);
  });

  test('aşama kutusu orta alan genişliğini aşmaz, sekmeler sığmayınca kutunun altı boş kalmaz', async ({
    page,
  }) => {
    await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'sahip', genislik: MASAUSTU });
    await adimaGit(page, 'asama');
    const asama = page.getByRole('combobox', { name: 'Fırsatın aşamasını seçin' });
    await expect(asama).toBeVisible();
    const kutu = await asama.evaluate(
      (oge) => oge.closest('.ant-select')?.getBoundingClientRect().width ?? 0,
    );
    // Ortak ölçü: orta alan 32rem genişliktedir (docs/tasarim/SISTEM.md, alan-3).
    expect(kutu).toBeLessThanOrEqual(512);
    await ac(page, '/crm/adaylar?gorunum=liste', {
      rol: 'sahip',
      genislik: { width: 1056, height: 768 },
    });
    await expect(kartlar(page, 'Adaylar').first()).toBeVisible();
    // Araçlar iki satır olabilir. Boşluk son araç satırından ilk karta kadar ölçülür.
    const bosluk = await page.locator('[data-parca="liste-araclari"]').evaluate((araclar) => {
      const ilk = document.querySelector('main li[data-kod]') as HTMLElement;
      return ilk.getBoundingClientRect().top - araclar.getBoundingClientRect().bottom;
    });
    expect(bosluk).toBeLessThan(80);
  });
});
