/**
 * Kabul cümlesi: Sahadaki kişi yalnız numarayı ve adı yazar. Not ve randevuyu dokunarak seçer.
 * Yarım kalan, internetsiz kalan ve saati dolan kayıt kaybolmaz ve ikinci kez açılmaz.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  IPHONE4,
  yerlesimiDenetle,
} from './yonetimYardimci';

const YOL = '/crm/hizli-kayit';
/** Numara alanı klavye açıkken bu boyda bir ekranda kalır: 480 − 230 piksellik sayı klavyesi. */
const KLAVYE_ACIK = { width: 320, height: 250 } as const;

const dugme = (page: Page, ad: string | RegExp) =>
  page.getByRole('button', { name: ad, exact: typeof ad === 'string' });
const onay = (page: Page, ad: string) => page.getByRole('checkbox', { name: ad });
const secenek = (page: Page, ad: string | RegExp) => page.getByRole('radio', { name: ad });
const numara = (page: Page) => page.getByRole('textbox', { name: /Telefon numarası/ });
const soru = (page: Page, ad: string) =>
  expect(page.getByRole('heading', { level: 2, name: ad })).toBeVisible({ timeout: 15_000 });

async function musteriyiKaydet(page: Page, hane = '5550102030') {
  await numara(page).pressSequentially(hane);
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
}

/** Dokunma alanı 48, yazı 16 pikselden küçük olmamalı. Bu ekran sahada tek elle kullanılır. */
async function sahaOlculeri(page: Page) {
  const kucukler = await page.locator('[data-sayfa="hizli-kayit"]').evaluate((kok) =>
    [...kok.querySelectorAll<HTMLElement>('button, a, input')]
      .filter((o) => o.offsetParent !== null && o.getClientRects().length > 0)
      .flatMap((o) => {
        // Onay kutusunda ve yuvarlak işarette dokunma alanı satırın bütünüdür.
        const satir = o.closest<HTMLElement>(
          'label:has(input:is([type="checkbox"], [type="radio"]))',
        );
        const hedef = o.matches('input')
          ? (satir ?? o.closest<HTMLElement>('.ant-select, [class*="alan"]') ?? o)
          : o;
        const boy = hedef.getBoundingClientRect().height;
        const yazi = parseFloat(getComputedStyle(satir ?? o).fontSize);
        const ad = o.getAttribute('aria-label') ?? o.textContent ?? '';
        return boy < 47.5 || yazi < 16 ? [`${ad} ${boy.toFixed(0)}px yazı ${yazi}`] : [];
      }),
  );
  expect(kucukler).toEqual([]);
}

async function goruntude(page: Page, ad: string) {
  await expect(dugme(page, ad)).toBeInViewport({ ratio: 1 });
}

test('320 × 480: yeni müşteri, iki hazır not ve randevu', async ({ page }) => {
  await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: IPHONE4 });
  await page.getByRole('link', { name: 'Yeni müşteri kaydedin' }).click();
  await expect(numara(page)).toBeFocused();
  await expect(page.getByText('4 adımın 1.si')).toBeVisible();
  await expect(page.getByText('Örnek veri', { exact: true })).toBeVisible();
  const denetle = async () => {
    await yerlesimiDenetle(page);
    await sahaOlculeri(page);
    await axeDenetle(page);
    expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
  };
  await denetle();
  await numara(page).pressSequentially('5550102030');
  await expect(numara(page)).toHaveValue('555 010 20 30');
  await dugme(page, 'Devam edin').click();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toBeFocused();
  await dugme(page, 'Diğer bilgileri yazın').click();
  await denetle();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await onay(page, 'Fiyat sordu.').click();
  await onay(page, 'Broşür verdim.').click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await denetle();
  await dugme(page, 'Randevuya geçin').click();
  await soru(page, 'Ne yapacaksınız?');
  await denetle();
  await secenek(page, 'Ziyaret').click();
  await soru(page, 'Hangi gün?');
  await denetle();
  await secenek(page, /^Yarın/).click();
  await soru(page, 'Saat kaçta?');
  await expect(dugme(page, '10.30')).toBeVisible();
  await denetle();
  await dugme(page, '10.30').click();
  await expect(page.getByText(/günü saat 10\.30'da ziyaret\.$/)).toBeVisible();
  await denetle();
  await dugme(page, 'Randevuyu kaydedin').click();
  await soru(page, 'Kayıt tamam');
  await expect(page.getByText('2 not yazdınız.')).toBeVisible();
  await denetle();
  await dugme(page, 'Kaydı açın').click();
  await expect(page.getByRole('heading', { name: 'Deniz Örnek' }).first()).toBeVisible();
  await expect(page.getByText('Broşür verdim.').first()).toBeVisible();
  // Aday sayfasında da aynı iki iş tek dokunuştadır.
  await expect(dugme(page, 'Not ekleyin')).toBeVisible();
  await expect(dugme(page, 'Randevu verin')).toBeVisible();
});

test('klavye açıkken etkin alan ve ana düğme görünür kalır', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await expect(numara(page)).toBeFocused();
  await page.setViewportSize(KLAVYE_ACIK);
  await expect(numara(page)).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Devam edin');
  await page.setViewportSize(IPHONE4);
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await dugme(page, 'Diğer bilgileri yazın').click();
  await page.getByRole('textbox', { name: 'Şehir' }).focus();
  await page.setViewportSize(KLAVYE_ACIK);
  await expect(page.getByRole('textbox', { name: 'Şehir' })).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Müşteriyi kaydedin');
  await page.setViewportSize(IPHONE4);
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await dugme(page, 'Başka not yazın').click();
  const not = page.getByRole('textbox', { name: 'Notunuz' });
  await expect(not).toBeFocused();
  await page.setViewportSize(KLAVYE_ACIK);
  await not.pressSequentially('Yeni fiyat istedi');
  await not.press('Enter');
  // Klavye kapanmaz: odak alanda kalır ve sıradaki not yazılır.
  await expect(not).toBeFocused();
  await expect(not).toHaveValue('');
  await dugme(page, 'Ekleyin').click();
  await expect(not).toBeFocused();
  await expect(not).toBeInViewport({ ratio: 1 });
  await goruntude(page, 'Randevuya geçin');
});

test('var olan numara kaydı bulur, not ve randevu o kayda yazılır', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak' });
  const tel = await page.locator('a[href^="tel:"]').first().getAttribute('href');
  await page.getByRole('link', { name: 'Yeni müşteri kaydedin' }).click();
  await numara(page).pressSequentially((tel ?? '').replace(/\D/g, '').slice(-10));
  await expect(page.getByText(/^Bu numara .+ adına kayıtlı\.$/)).toBeVisible();
  await yerlesimiDenetle(page);
  await dugme(page, 'Bu kayda devam edin').click();
  await soru(page, 'Ne konuştunuz?');
  await expect(page.getByText('3 adımın 2.si')).toBeVisible();
  await onay(page, 'Fiyat sordu.').click();
  await dugme(page, 'Randevuya geçin').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await dugme(page, 'Kaydı açın').click();
  await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0001$/);
  await expect(page.getByText('Fiyat sordu.').first()).toBeVisible();
});

test('internet kesilince yazılan bekler, bağlantı gelince bir kez gider', async ({
  page,
  context,
}) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await context.setOffline(true);
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await onay(page, 'Fiyat sordu.').click();
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeVisible();
  await yerlesimiDenetle(page);
  await axeDenetle(page);
  await context.setOffline(false);
  await expect(page.getByText('İnternet yok. Notunuz bekliyor.')).toBeHidden({ timeout: 15_000 });
  await dugme(page, 'Randevuya geçin').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await soru(page, 'Kayıt tamam');
  await dugme(page, 'Kaydı açın').click();
  await expect(page.getByText('Fiyat sordu.')).toHaveCount(1);
});

test('saat o sırada dolarsa en yakın boş saatler görünür', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await musteriyiKaydet(page);
  await dugme(page, 'Randevuya geçin').click();
  await secenek(page, 'Ziyaret').click();
  await secenek(page, /^Yarın/).click();
  await dugme(page, '10.30').click();
  await soru(page, 'Randevu doğru mu?');
  // Aynı temsilcinin öteki adayına aynı saat verilir. Saat bu yüzden gerçekten dolar.
  const durum = await page.evaluate(async () => {
    const taslak = Object.entries(window.localStorage).find(([ad]) => ad.startsWith('sp:saha:'));
    const { tarih } = (
      JSON.parse(taslak?.[1] ?? '{}') as { taslak: { randevu: { tarih: string } } }
    ).taslak.randevu;
    const yanit = await fetch('/api/v1/crm/adaylar/ADY-0001/randevu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'sinama-anahtari-1' },
      body: JSON.stringify({ tur: 'ziyaret', tarih, saat: '10:30' }),
    });
    return yanit.status;
  });
  expect(durum).toBe(201);
  await dugme(page, 'Randevuyu kaydedin').click();
  await expect(page.getByText('Saat 10.30 az önce doldu. Başka bir saat seçin.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'En yakın boş saatler' })).toBeVisible();
  await expect(dugme(page, '10.30')).toHaveCount(0);
  await yerlesimiDenetle(page);
  await axeDenetle(page);
});

test('sayfa yenilenince yazılan durur', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Deniz');
  await expect(page.getByText('Yarım kalan kaydınız açıldı.')).toBeVisible();
  await yerlesimiDenetle(page);
  await dugme(page, 'Önceki adıma dönün').click();
  await expect(numara(page)).toHaveValue('555 010 20 30');
});

test('büyük fotoğraf küçülür ve kayda eklenir', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  const png = await page.evaluate(() => {
    const tuval = document.createElement('canvas');
    tuval.width = 3000;
    tuval.height = 2000;
    tuval.getContext('2d')?.fillRect(0, 0, 3000, 1000);
    return tuval.toDataURL('image/png').split(',')[1] ?? '';
  });
  const girdi = page.locator('input[type="file"]');
  await expect(girdi).toHaveAttribute('accept', 'image/*');
  await expect(girdi).toHaveAttribute('capture', 'environment');
  await girdi.setInputFiles({
    name: 'kart.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  const onizleme = page.getByRole('img', { name: 'Kartvizitin fotoğrafı' });
  await expect(onizleme).toBeVisible();
  expect(await onizleme.evaluate((o: HTMLImageElement) => o.naturalWidth)).toBe(1400);
  await yerlesimiDenetle(page);
  await dugme(page, 'Müşteriyi kaydedin').click();
  await dugme(page, 'Randevuya geçin').click();
  await dugme(page, 'Randevu yok, bitirin').click();
  await soru(page, 'Kayıt tamam');
  await dugme(page, 'Kaydı açın').click();
  await expect(page.getByText('kartvizit.jpg').first()).toBeVisible();
});

const KART = {
  ad: 'Ege',
  soyad: 'Kartlı',
  unvan: 'Satın Alma Müdürü',
  kurum: 'Kart Firması',
  telefonlar: ['+90 555 999 88 77'],
  eposta: 'ege@ornek.test',
  adres: 'İstoç 5. Ada No 12, İstanbul',
  site: 'kart.ornek.test',
};

/** Örnek API kartı okumaz. Test kendi cevabını aynı modüle yazar. */
async function kartCevabi(page: Page, cevap: Partial<typeof KART> & { kontrol?: string[] }) {
  await page.evaluate(async (c) => {
    const yol = '/src/baglanti/api/mock/kartvizit.ts';
    const modul = (await import(yol)) as { kartvizitCevabiSec: (c: unknown) => void };
    modul.kartvizitCevabiSec(c);
  }, cevap);
}

/** Konum bilgisi taşıyan bir JPEG. Bilgi EXIF bölümündedir. */
async function konumluFotograf(page: Page): Promise<Buffer> {
  const jpeg = await page.evaluate(() => {
    const tuval = document.createElement('canvas');
    tuval.width = 900;
    tuval.height = 520;
    const kalem = tuval.getContext('2d');
    if (kalem) {
      kalem.fillStyle = '#ffffff';
      kalem.fillRect(0, 0, 900, 520);
      kalem.fillStyle = '#222222';
      kalem.font = '48px sans-serif';
      kalem.fillText('Ege Kartlı', 60, 120);
      kalem.fillText('Kart Firması', 60, 200);
    }
    return tuval.toDataURL('image/jpeg').split(',')[1] ?? '';
  });
  const ham = Buffer.from(jpeg, 'base64');
  const exif = Buffer.from('Exif\0\0II*\0\x08\0\0\0\0\0\0\0\0\0GizliKonum', 'latin1');
  const boy = Buffer.alloc(2);
  boy.writeUInt16BE(exif.length + 2);
  return Buffer.concat([ham.subarray(0, 2), Buffer.from([0xff, 0xe1]), boy, exif, ham.subarray(2)]);
}

test('320 × 480: kart okunur, boş alanlar dolar ve kişi görüp kaydeder', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await kartCevabi(page, KART);
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await expect(page.getByText(/yapay zekâ hizmetine gider/)).toBeVisible();
  await page.getByRole('textbox', { name: /Firma/ }).fill('Benim Yazdığım');
  const buffer = await konumluFotograf(page);
  expect(buffer.toString('latin1')).toContain('GizliKonum');
  const secim = page.waitForEvent('filechooser');
  await dugme(page, /Kartvizitin fotoğrafını çekin/).click();
  await (await secim).setFiles({ name: 'kart.jpg', mimeType: 'image/jpeg', buffer });

  const ad = page.getByRole('textbox', { name: 'Ad ve soyad' });
  await expect(ad).toHaveValue('Ege Kartlı');
  await expect(page.getByRole('textbox', { name: 'Görevi' })).toHaveValue('Satın Alma Müdürü');
  await expect(page.getByRole('textbox', { name: 'E-posta' })).toHaveValue('ege@ornek.test');
  await expect(page.getByRole('textbox', { name: /Firma/ })).toHaveValue('Benim Yazdığım');
  await expect(page.getByText('Kart okundu. Dolan alanları kontrol edin.')).toBeVisible();
  await expect(page.getByText('Karttan okundu.')).toHaveCount(3);
  // Giden fotoğraf yeniden çizilir. Konum bilgisi cihazdan çıkmaz.
  const saklanan = await page.evaluate(() => {
    const taslak = Object.entries(window.localStorage).find(([a]) => a.startsWith('sp:saha:'));
    return (JSON.parse(taslak?.[1] ?? '{}') as { taslak: { foto: { veri: string } } }).taslak.foto
      .veri;
  });
  const giden = Buffer.from(saklanan.split(',')[1] ?? '', 'base64').toString('latin1');
  expect(giden).not.toContain('GizliKonum');
  await yerlesimiDenetle(page);
  await sahaOlculeri(page);
  await axeDenetle(page);
  expect(await anaDugmeSayisi(page)).toBe(1);
  await goruntude(page, 'Müşteriyi kaydedin');

  await dugme(page, 'Bunları nota ekleyin').click();
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await expect(page.getByRole('textbox', { name: 'Notunuz' })).toHaveValue(
    'İstoç 5. Ada No 12, İstanbul, kart.ornek.test',
  );
});

test('örnek veride kart okunmuş gibi görünmez, elle giriş sürer', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await numara(page).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'kart.jpg',
    mimeType: 'image/jpeg',
    buffer: await konumluFotograf(page),
  });
  await expect(page.getByText('Örnek veride kart okunmaz. Bilgileri elle yazın.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('');
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Deniz Örnek');
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
});

test('masaüstünde akış yalnız klavyeyle biter', async ({ page, browserName }) => {
  // Safari düğmelere Tab ile gitmez. Alt (Option) ile Tab bütün öğeleri gezer.
  const ileri = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const git = async (ad: string | RegExp, oge = dugme(page, ad).first()) => {
    await oge.waitFor();
    for (let i = 0; i < 40; i += 1) {
      if (await oge.evaluate((o) => o === document.activeElement)) return;
      await page.keyboard.press(ileri);
    }
    throw new Error(`"${String(ad)}" düğmesine klavyeyle ulaşılamadı.`);
  };
  await ac(page, YOL, { rol: 'ortak', genislik: { width: 1440, height: 900 } });
  await expect(numara(page)).toBeFocused();
  await page.keyboard.type('5550102030');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toBeFocused();
  await page.keyboard.type('Deniz Örnek');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await soru(page, 'Ne konuştunuz?');
  await git('Fiyat sordu.', onay(page, 'Fiyat sordu.'));
  await page.keyboard.press('Space');
  await expect(onay(page, 'Fiyat sordu.')).toBeChecked();
  await git('Randevuya geçin');
  await page.keyboard.press('Enter');
  await git('Ziyaret', secenek(page, 'Ziyaret'));
  await page.keyboard.press('Enter');
  await git('Yarın', secenek(page, /^Yarın/));
  await page.keyboard.press('Enter');
  await git('10.30');
  await page.keyboard.press('Enter');
  await soru(page, 'Randevu doğru mu?');
  await yerlesimiDenetle(page);
  await axeDenetle(page);
  await git('Randevuyu kaydedin');
  await page.keyboard.press('Enter');
  await soru(page, 'Kayıt tamam');
});

for (const genislik of GENISLIKLER) {
  test(`${genislik.ad}: adımlar taşmaz ve ana düğme görünür`, async ({ page }) => {
    await ac(page, YOL, { rol: 'ortak', genislik });
    await expect(numara(page)).toBeVisible();
    await yerlesimiDenetle(page);
    await goruntude(page, 'Devam edin');
    await musteriyiKaydet(page);
    await onay(page, 'Fiyat sordu.').click();
    await yerlesimiDenetle(page);
    await dugme(page, 'Randevuya geçin').click();
    await secenek(page, 'Ziyaret').click();
    await yerlesimiDenetle(page);
    await dugme(page, 'Başka gün seçin').click();
    await yerlesimiDenetle(page);
    await secenek(page, /^Yarın/).click();
    await expect(dugme(page, '10.30')).toBeVisible();
    await yerlesimiDenetle(page);
    await dugme(page, '10.30').click();
    await goruntude(page, 'Randevuyu kaydedin');
  });
}
