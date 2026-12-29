/**
 * Kabul cümlesi: İşletme sahibi teklif koşullarını ve yardım kişilerini kendi sayfalarında bulur.
 * Ayar ekranında altyapının adı yazmaz. Denetim kaydı güne göre süzülür ve satır kaydını açar.
 * Asistanın kapsam düğmesinde ortağın kodu yerine adı yazar.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;
const TERIMLER = /Frappe|SMTP|POST|webhook|\bAPI\b|https?:|\/api\//;

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`ayar bölümleri kendi sayfalarında durur: ${genislik.ad}`, async ({ page }, bilgi) => {
    test.setTimeout(120_000);
    await ac(page, '/crm/ayarlar/eposta', { rol: 'sahip', genislik });
    await expect(page.getByText('E-posta gönderimi hazır.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ayarları kaydedin' })).toBeVisible();
    expect(await page.locator('main').innerText()).not.toMatch(TERIMLER);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`eposta-${genislik.ad}.png`), fullPage: true });
    // Teknik bilgi klavyeyle de açılır.
    await page.getByRole('button', { name: 'Teknik bilgi' }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('list', { name: 'Bağlantı adresleri' }).locator('> li'),
    ).toHaveCount(5);
    await yerlesimiDenetle(page);
    await axeDenetle(page);

    // Eski adresle gelen kullanıcı taşınan ayarı buradan bulur.
    await page
      .getByRole('navigation', { name: 'Kendi sayfası olan ayarlar' })
      .getByRole('link', { name: 'Teklif koşulları' })
      .click();
    await expect(page.locator('h1')).toHaveText('Teklif koşulları');
    const kosul = page.getByRole('textbox', { name: 'Teklif koşulları' });
    await kosul.fill('Yeni koşul.');
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`kosul-${genislik.ad}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Değişiklikleri kaydedin' }).click();
    await expect(page.getByText('Değişiklikleri kaydettiniz.')).toBeVisible();
    await expect(kosul).toHaveValue('Yeni koşul.');
  });

  test(`yardım kişileri kendi sayfasında kaydedilir: ${genislik.ad}`, async ({ page }, bilgi) => {
    await ac(page, '/crm/ayarlar/yardim-kisileri', { rol: 'sahip', genislik });
    await expect(page.locator('h1')).toHaveText('Yardım ekranındaki kişiler');
    const ad = page.getByRole('textbox', { name: 'Yardım ekranında muhasebe kişisinin adı' });
    await ad.fill('Deniz Yurt');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`yardim-${genislik.ad}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Değişiklikleri kaydedin' }).click();
    await expect(page.getByText('Değişiklikleri kaydettiniz.')).toBeVisible();
    await expect(ad).toHaveValue('Deniz Yurt');
    await ac(page, '/crm/ayarlar/yardim-kisileri', { rol: 'ortak', genislik });
    await expect(page.getByText('Bu bilgiyi göremezsiniz.')).toBeVisible();
  });

  test(`denetim kaydı güne göre süzülür ve kaydı açar: ${genislik.ad}`, async ({ page }, bilgi) => {
    test.setTimeout(90_000);
    const adres = '/crm/ayarlar/denetim-kaydi?ilk=2026-11-17&son=2026-11-17';
    await ac(page, adres, { rol: 'sahip', genislik });
    const satirlar = page.getByRole('list', { name: 'Denetim kaydı' }).locator('> li');
    await expect(satirlar.first()).toContainText('17 Kasım 2026 Salı');
    await expect(page.getByLabel('İlk gün')).toHaveValue('17 Kasım 2026 Salı');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`denetim-${genislik.ad}.png`), fullPage: true });

    // Takvimden seçilen gün adrese yazılır. Aralık ters kalmaz.
    await page.getByLabel('Son gün').click();
    const takvim = page.locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)');
    // Pazartesi ilk sütundur. Dar ekranda da bütünüyle görünür.
    const pazartesi = takvim.locator('td[title="2026-11-16"]');
    await expect(pazartesi).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: bilgi.outputPath(`takvim-${genislik.ad}.png`) });
    await pazartesi.click();
    await expect(page).toHaveURL(/ilk=2026-11-16&son=2026-11-16$/);
    await expect(satirlar.first()).toContainText('16 Kasım 2026 Pazartesi');
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).click();
    await expect(page).toHaveURL(/denetim-kaydi$/);

    const kayit = satirlar.first().getByRole('link', { name: '“Gül Aydın” kaydını açın' });
    await kayit.click();
    await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0005$/);
    await expect(page.locator('main').getByText('Gül Aydın').first()).toBeVisible();
  });
}

/** Örnek API'nin durumu sayfa belleğindedir. Bu yüzden istek sayfanın içinden gider. */
async function istek<T>(page: Page, yontem: string, yol: string, govde?: object): Promise<T> {
  const { durum, veri } = await page.evaluate(
    async ([y, adres, g]) => {
      const yanit = await fetch(`/api/v1${adres}`, {
        method: y,
        ...(g ? { headers: { 'Content-Type': 'application/json' }, body: g } : {}),
      });
      return { durum: yanit.status, veri: (await yanit.json()) as unknown };
    },
    [yontem, yol, govde ? JSON.stringify(govde) : ''] as const,
  );
  expect(durum, `${yontem} ${yol}`).toBeLessThan(300);
  return veri as T;
}

interface Aday {
  aday: { surum: string };
  form_degerleri: Record<string, unknown>;
}

/** Bin harfe yakın iki not. Farkları yalnız sondadır. */
const uzunNot = (son: string) =>
  `${'Müşteri fiyatı sordu ve iki gün sonra yeniden aranmak istedi. '.repeat(15)}${son}`;
const ESKI_NOT = uzunNot('Salı günü arayın.');
const YENI_NOT = uzunNot('Cuma günü arayın.');

/** Bir adayı düzeltir, iki uzun not düzeltmesi yapar ve başka bir adayı siler. */
async function islemleriYap(page: Page): Promise<void> {
  const oku = (kod: string) => istek<Aday>(page, 'GET', `/crm/adaylar/${kod}`);
  const { aday, form_degerleri } = await oku('ADY-0005');
  await istek(page, 'PATCH', '/crm/adaylar/ADY-0005', {
    surum: aday.surum,
    mukerrer_onayi: true,
    alanlar: {
      ...form_degerleri,
      unvan: 'Satın alma ve tedarik zinciri müdürü',
      telefon: '+90 532 000 00 99',
      eposta: 'istanbul-anadolu-yakasi-musteri-iliskileri-ve-satis@subeler.ornek.test',
      kaynak: 'fuar',
      kurum_adi: 'Aydın Oyuncak ve Hediyelik',
    },
  });
  const { kod } = await istek<{ kod: string }>(page, 'POST', '/crm/notlar', {
    kayit_turu: 'aday',
    kayit_kodu: 'ADY-0005',
    metin: 'Müşteri aradı.',
  });
  await istek(page, 'PATCH', `/crm/notlar/${kod}`, { metin: ESKI_NOT, surum: '1' });
  await istek(page, 'PATCH', `/crm/notlar/${kod}`, { metin: YENI_NOT, surum: '2' });
  const silinecek = await oku('ADY-0002');
  await istek(page, 'DELETE', `/crm/adaylar/ADY-0002?surum=${silinecek.aday.surum}`);
}

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  for (const tema of ['light', 'dark'] as const) {
    test(`denetim satırı eski ve yeni değeri yazar: ${genislik.ad} ${tema}`, async ({
      page,
      browserName,
    }, bilgi) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: tema });
      const goruntu = async (ad: string, oge?: Locator) => {
        await hareketBitsin(page);
        const path = bilgi.outputPath(`${ad}-${genislik.ad}-${tema}.png`);
        if (oge) {
          await oge.screenshot({ path });
          return;
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path, fullPage: true });
      };
      await ac(page, '/crm/ayarlar', { rol: 'sahip', genislik });
      await islemleriYap(page);
      await page.getByRole('link', { name: /^Denetim kaydı/ }).click();
      const satirlar = page.getByRole('list', { name: 'Denetim kaydı' }).locator('> li');
      await expect(satirlar.first()).toContainText('Silme ve geri alma');

      // Silme satırında silinen kaydın adı ve kodu yazar. İkon silmeye de geri almaya da uyar.
      const silme = satirlar.first();
      await expect(silme).toContainText('Kayıt kodu ADY-0002.');
      await expect(silme.locator('[data-icon="file-text"]')).toHaveCount(1);
      await expect(silme.locator('[data-icon="edit"]')).toHaveCount(0);
      await expect(silme.getByRole('definition')).toHaveCount(0);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
      await goruntu('liste');
      await goruntu('silme-satiri', silme);

      // Uzun not satırı şişirmez. Kısa hâl farkı gösterir, bütün metni klavye de açar.
      const notSatiri = satirlar.nth(1);
      const yuksekligi = (oge: Locator) => oge.evaluate((o) => o.getBoundingClientRect().height);
      await expect(notSatiri.getByRole('definition').first()).toContainText('Salı günü arayın.');
      await expect(notSatiri.getByRole('definition').last()).toContainText('Cuma günü arayın.');
      for (const uzun of [notSatiri, satirlar.nth(2)]) {
        expect(await yuksekligi(uzun)).toBeLessThan(genislik === ILK_GENISLIK ? 560 : 260);
      }
      await goruntu('uzun-not-kapali', notSatiri);
      // Sayfadaki yer ölçülür. Odak alan düğme görünür alana kayabilir, sayfadaki yeri değişmez.
      const yeri = (oge: Locator) =>
        oge.evaluate((o) => Math.round(o.getBoundingClientRect().top + window.scrollY));
      const metin = notSatiri.getByRole('button', { name: 'Metnin tamamını gösterin' });
      const metninYeri = await yeri(metin);
      // Düğmeye Tab tuşuyla gelinir. Önceki öğe satırın kaydını açan bağlantıdır.
      await notSatiri.getByRole('link').focus();
      // Safari ailesinde bütün öğeleri gezen tuş Alt ve Tab'dır.
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(metin).toBeFocused();
      await goruntu('klavye-odagi', notSatiri);
      await page.keyboard.press('Enter');
      const kisalt = notSatiri.getByRole('button', { name: 'Metni kısaltın' });
      await expect(kisalt).toBeFocused();
      expect(await yeri(kisalt)).toBe(metninYeri);
      await expect(notSatiri.getByRole('definition')).toHaveText([ESKI_NOT, YENI_NOT]);
      await yerlesimiDenetle(page);
      await goruntu('uzun-not-acik', notSatiri);
      await page.keyboard.press('Enter');
      await expect(notSatiri.getByRole('definition').first()).toContainText('…');

      // Aday düzeltmesinde beş bilgi değişti. İlk ikisi görünür, kalanını klavye de açar.
      const satir = satirlar.filter({ hasText: 'adlı adayın bilgilerini değiştirdi' }).first();
      await expect(satir.getByRole('definition')).toHaveCount(4);
      await goruntu('aday-kapali', satir);
      const dugme = satir.getByRole('button', { name: 'Kalan 3 değişikliği gösterin' });
      await expect(dugme).toBeVisible();
      const once = await yeri(dugme);
      await dugme.press('Enter');
      const gizle = satir.getByRole('button', { name: 'Kalan 3 değişikliği gizleyin' });
      await expect(gizle).toBeFocused();
      expect(await yeri(gizle)).toBe(once);
      await expect(satir.getByRole('definition')).toHaveCount(10);
      await expect(satir.getByText('Boş', { exact: true }).first()).toBeVisible();
      await yerlesimiDenetle(page);
      await axeDenetle(page);
      await goruntu('aday-acik', satir);

      // Yazı iki katına çıkınca da değerler sayfayı taşırmaz.
      // Yazı değişkenleri pikseldir. Bu yüzden kök boyut değil, satırdaki her yazı büyütülür.
      for (const buyuyen of [satir, notSatiri]) {
        await buyuyen.evaluate((oge) => {
          const yazilar = [...oge.querySelectorAll<HTMLElement>('p, dt, dd, a, button, span')];
          const boylar = yazilar.map((o) => parseFloat(getComputedStyle(o).fontSize));
          yazilar.forEach((o, i) => {
            o.style.fontSize = `${String((boylar[i] ?? 16) * 2)}px`;
          });
        });
        await expect(buyuyen.getByRole('definition').first()).toHaveCSS('font-size', '32px');
        const tasan = await buyuyen.evaluate((oge) =>
          [...oge.querySelectorAll('p, dt, dd, a, button')]
            .filter(
              (o) =>
                o.getBoundingClientRect().right > document.documentElement.clientWidth + 1 ||
                o.scrollWidth > o.clientWidth + 1,
            )
            .map((o) => o.textContent),
        );
        expect(tasan).toEqual([]);
      }
      await goruntu('yazi200', satir);
      await gizle.click();
      await expect(satir.getByRole('definition')).toHaveCount(4);
    });
  }
}

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`denetim kaydında bozuk adresten çıkılır: ${genislik.ad}`, async ({ page }, bilgi) => {
    await ac(page, '/crm/ayarlar/denetim-kaydi?eylem=bozuk', { rol: 'sahip', genislik });
    await expect(page.getByRole('alert')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`hata-${genislik.ad}-light.png`) });
    await page.getByRole('button', { name: 'Süzgeci temizleyin' }).press('Enter');
    await expect(page).toHaveURL(/denetim-kaydi$/);
    await expect(
      page.getByRole('list', { name: 'Denetim kaydı' }).locator('> li').first(),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Kayıtları süzün' })).toBeFocused();
    await page.screenshot({ path: bilgi.outputPath(`temizlendi-${genislik.ad}-light.png`) });
  });
}

test('asistanın kapsam düğmesinde ortağın adı yazar', async ({ page }) => {
  await ac(page, '/asistan', { rol: 'ortak', genislik: ILK_GENISLIK });
  await page
    .locator('main')
    .getByRole('button', { name: /^Kapsam/ })
    .click();
  await expect(page.getByText(/^Ortak: Seda Özdemir$/).first()).toBeVisible();
  await expect(page.getByText(/istoc-cozum-05/)).toHaveCount(0);
});
