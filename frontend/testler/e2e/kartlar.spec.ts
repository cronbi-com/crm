/**
 * Kabul cümlesi: Kişi kartları arka arkaya çeker. Bir firma tek müşteri olur, her kart bir kişi olur.
 * Kart önce cihazda saklanır. İnternet yokken çekilen kart kaybolmaz ve ikinci kez gitmez.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  cek,
  dugme,
  KART,
  kartCevabi,
  kartFotografi,
  saklanan,
  saklananFotograflar,
  secenek,
  soru,
} from './kartYardimci';
import {
  ac,
  anaDugmeSayisi,
  axeDenetle,
  GENISLIKLER,
  IPHONE4,
  yerlesimiDenetle,
} from './yonetimYardimci';

const YOL = '/crm/hizli-kayit';
const ILK = 'Kartın ön yüzünü çekin';
const EKLE = 'Aynı firmadan kart ekleyin';
const KONTROL = 'Bilgileri kontrol edin';

const KISILER = [
  { ...KART, kurum: 'Örnek Mobilya', telefonlar: ['+90 555 010 20 31'], eposta: 'ege@ornek.test' },
  {
    ...KART,
    ad: 'Ece',
    soyad: 'Örnek',
    kurum: 'ÖRNEK MOBİLYA LTD. ŞTİ.',
    telefonlar: ['+90 555 010 20 32'],
    eposta: 'ece@ornek.test',
  },
  {
    ...KART,
    ad: 'Deniz',
    soyad: 'Örnek',
    kurum: 'Örnek Mobilya',
    telefonlar: ['+90 555 010 20 33'],
    eposta: 'deniz@ornek.test',
  },
];

/** Örnek veritabanındaki son adayın kişileri ve kart fotoğrafları. */
const sonAday = (page: Page) =>
  page.evaluate(async () => {
    const yol = '/src/baglanti/api/mock/crm.ts';
    const { crmDeposu } = (await import(yol)) as {
      crmDeposu: () => {
        adaylar: { kod: string; ad: string }[];
        ekler: { kayit_kodu: string }[];
      };
    };
    const { adaylar, ekler } = crmDeposu();
    const son = adaylar.at(-1);
    const yanit = await fetch(`/api/v1/crm/adaylar/${son?.kod}`);
    const { kisiler } = (await yanit.json()) as { kisiler?: { ad: string }[] };
    return {
      adaySayisi: adaylar.length,
      ad: son?.ad,
      kisiler: (kisiler ?? []).map((k) => k.ad).toSorted(),
      foto: ekler.filter((e) => e.kayit_kodu === son?.kod).length,
    };
  });

async function ucKartCek(page: Page) {
  for (const [sira, kisi] of KISILER.entries()) {
    await kartCevabi(page, kisi);
    await cek(page, sira === 0 ? ILK : EKLE, await kartFotografi(page, `${kisi.ad} ${kisi.soyad}`));
    await expect
      .poll(async () => (await saklanan(page)).taslak?.kisiler[sira]?.yuzler.on?.okuma)
      .toBe('okundu');
  }
}

/** Hiçbir düğmenin yazısı kesilmez. */
async function yaziKesilmez(page: Page) {
  const kesik = await page.locator('[data-sayfa="hizli-kayit"]').evaluate((kok) =>
    [...kok.querySelectorAll<HTMLElement>('button, label')]
      .filter((o) => o.offsetParent !== null)
      .filter((o) =>
        [o, ...o.querySelectorAll<HTMLElement>('span')].some(
          (p) =>
            getComputedStyle(p).overflow !== 'visible' &&
            (p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1) &&
            p.clientWidth > 1,
        ),
      )
      .map((o) => o.getAttribute('aria-label') ?? o.textContent),
  );
  expect(kesik).toEqual([]);
}

async function ekraniDenetle(page: Page, ana: string | null) {
  await yerlesimiDenetle(page);
  await yaziKesilmez(page);
  expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
  if (ana) await expect(dugme(page, ana)).toBeInViewport({ ratio: 1 });
}

test('tek kart en çok üç dokunuşla kayıt olur', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await kartCevabi(page, KART);
  let dokunus = 1;
  await cek(page, ILK, await kartFotografi(page));
  await soru(page, 'Kartın arkası dolu mu?');
  const dokun = async (hedef: Locator) => {
    await hedef.click();
    dokunus += 1;
  };
  await dokun(dugme(page, KONTROL));
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı');
  // Alanlar o anda dolduysa ilk dokunuş sayılmaz. Kişi önce okur.
  await page.waitForTimeout(800);
  await dokun(dugme(page, 'Müşteriyi kaydedin'));
  await soru(page, 'Ne konuştunuz?');
  expect(dokunus).toBeLessThanOrEqual(3);
  await expect.poll(() => sonAday(page)).toMatchObject({ ad: 'Ege Kartlı', foto: 1 });
});

test('320 × 480: üç kart yedi dokunuşla tek müşteri ve üç kişi olur', async ({ page }) => {
  // Her adımda axe çalışır.
  test.slow();
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await soru(page, 'Kartvizit var mı?');
  await ekraniDenetle(page, ILK);
  const once = (await sonAday(page)).adaySayisi;
  await ucKartCek(page);
  let dokunus = 3;
  await soru(page, '3 kart çektiniz');
  await ekraniDenetle(page, KONTROL);
  await axeDenetle(page);
  const dokun = async (hedef: Locator) => {
    await hedef.click();
    dokunus += 1;
  };
  await dokun(dugme(page, KONTROL));
  await soru(page, '3 kişinin bilgisi doğru mu?');
  await ekraniDenetle(page, 'Doğru, devam edin');
  await axeDenetle(page);
  await page.waitForTimeout(800);
  await dokun(dugme(page, 'Doğru, devam edin'));
  await soru(page, 'En çok kiminle konuştunuz?');
  await dokun(secenek(page, 'Ece Örnek'));
  await ekraniDenetle(page, '3 kişiyi kaydedin');
  await axeDenetle(page);
  // İki kez basmak ikinci kayıt açmaz.
  await dugme(page, '3 kişiyi kaydedin').dblclick();
  dokunus += 1;
  await soru(page, 'Ne konuştunuz?');
  expect(dokunus).toBeLessThanOrEqual(7);
  await expect
    .poll(async () => (await saklanan(page)).isler.every((i) => i.durum === 'bitti'))
    .toBe(true);
  expect(await sonAday(page)).toEqual({
    adaySayisi: once + 1,
    ad: 'Ece Örnek',
    kisiler: ['Deniz Örnek', 'Ece Örnek', 'Ege Kartlı'],
    foto: 3,
  });

  await dugme(page, 'Randevu yok, bitirin').click();
  await dugme(page, 'Kaydı açın').click();
  // İş bitince gönderilen fotoğraf cihazda kalmaz.
  await expect.poll(async () => (await saklananFotograflar(page)).length).toBe(0);
  const kisiler = page.getByRole('list', { name: 'Kişiler' });
  await expect(kisiler.getByRole('listitem')).toHaveCount(3);
  const acan = dugme(page, 'Kartviziti açın: Deniz Örnek');
  await acan.click();
  await expect(page.getByRole('img', { name: 'Deniz Örnek kartının ön yüzü' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(acan).toBeFocused();
  await yerlesimiDenetle(page);
  await axeDenetle(page);
});

test('internet yokken çekilen üç kart, sayfa yeniden açılınca bir kez gider', async ({ page }) => {
  // Geliştirme sunucusu sayfayı internetten verir. Bu yüzden yalnız tarayıcının bağlantı bilgisi kapatılır.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', {
      get: () => window.localStorage.getItem('sinama-internet') !== 'yok',
    });
  });
  const internet = (var_: boolean) =>
    page.evaluate((v) => {
      if (v) window.localStorage.removeItem('sinama-internet');
      else window.localStorage.setItem('sinama-internet', 'yok');
      window.dispatchEvent(new Event(v ? 'online' : 'offline'));
    }, var_);
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await soru(page, 'Kartvizit var mı?');
  await internet(false);
  for (const no of [1, 2, 3]) {
    await cek(page, no === 1 ? ILK : EKLE, await kartFotografi(page, `Kart ${no}`));
    await expect(dugme(page, `${no}. kartın ön yüzünü büyütün`)).toBeVisible();
  }
  await expect(page.getByText('İnternet yok. Kartlar bu telefonda saklandı.')).toBeVisible();
  await page.reload();
  await soru(page, '3 kart çektiniz');
  await dugme(page, KONTROL).click();
  await soru(page, 'En çok kiminle konuştunuz?');
  await secenek(page, '2. kart').click();
  await dugme(page, 'Devam edin').click();
  await page.getByRole('textbox', { name: 'Ad ve soyad' }).fill('Ece Örnek');
  await page.getByRole('textbox', { name: 'Telefon' }).pressSequentially('5550102032');
  await dugme(page, 'Devam edin').click();
  await soru(page, 'Ne konuştunuz?');
  await page.reload();
  await soru(page, 'Ne konuştunuz?');
  const once = (await sonAday(page)).adaySayisi;
  expect((await saklananFotograflar(page)).length).toBe(3);
  await internet(true);
  await expect
    .poll(async () => (await saklanan(page)).isler.every((i) => i.durum === 'bitti'), {
      timeout: 20_000,
    })
    .toBe(true);
  expect(await sonAday(page)).toMatchObject({ adaySayisi: once + 1, ad: 'Ece Örnek', foto: 3 });
});

test('büyük fotoğraf kapanınca odak döner, silinen son kart geri gelir', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await kartCevabi(page, KART);
  await cek(page, ILK, await kartFotografi(page));
  const kucuk = dugme(page, '1. kartın ön yüzünü büyütün');
  await kucuk.click();
  const pencere = page.getByRole('dialog');
  await expect(pencere).toBeVisible();
  await yerlesimiDenetle(page);
  await axeDenetle(page);
  await page.keyboard.press('Escape');
  await expect(pencere).toBeHidden();
  await expect(kucuk).toBeFocused();
  // Telefonun geri hareketi yalnız pencereyi kapatır.
  await kucuk.click();
  await expect(pencere).toBeVisible();
  await page.goBack();
  await expect(pencere).toBeHidden();
  await expect(kucuk).toBeFocused();

  await kucuk.click();
  await pencere.getByRole('button', { name: 'Fotoğrafı silin' }).click();
  await soru(page, 'Kartvizit var mı?');
  await expect(page.getByText('Fotoğraf silindi.')).toBeVisible();
  await dugme(page, 'Geri alın').click();
  await expect(kucuk).toBeVisible();
  await expect(kucuk.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
});

/** Panelin güvenlik kuralı. Kaynağı istoc panelindeki `frontend/nginx.conf.template` dosyasıdır. */
const PANEL_KURALI = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self'",
  "frame-ancestors 'none'",
].join('; ');

test('panelin güvenlik kuralı altında kart fotoğrafı gerçekten açılır', async ({ page }) => {
  await page.route(`**${YOL}`, async (yol) => {
    if (yol.request().resourceType() !== 'document') return yol.fallback();
    const yanit = await yol.fetch();
    return yol.fulfill({
      response: yanit,
      headers: { ...yanit.headers(), 'content-security-policy': PANEL_KURALI },
    });
  });
  await ac(page, YOL, { rol: 'ortak', genislik: { width: 360, height: 640 } });
  // Kural gerçekten yürürlükte mi? `blob:` resmi bu sayfada açılmaz.
  const blobAcildi = await page.evaluate(async () => {
    const tuval = document.createElement('canvas');
    const blob = await new Promise<Blob | null>((coz) => tuval.toBlob(coz));
    const resim = new Image();
    resim.src = URL.createObjectURL(blob as Blob);
    return resim.decode().then(
      () => true,
      () => false,
    );
  });
  expect(blobAcildi).toBe(false);

  await kartCevabi(page, KART);
  await cek(page, ILK, await kartFotografi(page));
  await cek(page, '1. kartın arka yüzünü çekin', await kartFotografi(page, 'Arka'));
  const genislik = (resim: Locator) =>
    resim.evaluate((oge) => (oge as HTMLImageElement).naturalWidth);
  const kucuk = dugme(page, '1. kartın ön yüzünü büyütün');
  for (const acan of [kucuk, dugme(page, '1. kartın arka yüzünü büyütün')])
    await expect.poll(() => genislik(acan.locator('img'))).toBeGreaterThan(0);
  await kucuk.click();
  const buyuk = page.getByRole('dialog').getByRole('img', { name: /kartının ön yüzü$/ });
  await expect.poll(() => genislik(buyuk)).toBeGreaterThan(0);
});

for (const genislik of [IPHONE4, ...GENISLIKLER]) {
  const hatayiKaydet = async (page: Page) => {
    const { width, height } = genislik;
    if (width === 1440 || height === 480) {
      await page.screenshot({ path: test.info().outputPath(`hata-${width}x${height}.png`) });
    }
  };

  test(`${genislik.ad}: kartın bir yüzü açılmazsa öteki yüz işaretlenir`, async ({ page }) => {
    await ac(page, YOL, { rol: 'ortak', genislik });
    await kartCevabi(page, KART);
    await cek(page, ILK, await kartFotografi(page));
    await cek(page, '1. kartın arka yüzünü çekin', await kartFotografi(page, 'Arka'));
    const on = page.locator('[data-yuz="on"]');
    const arka = page.locator('[data-yuz="arka"]');
    await expect(on.getByText('Çekildi')).toBeVisible();
    await expect(arka.getByText('Çekildi')).toBeVisible();
    // Yalnız sayfadaki küçük resmi bozun. Cihazdaki dosya değişmez.
    await on.locator('img').evaluate((resim) => {
      resim.setAttribute('src', 'data:image/jpeg;base64,YWJj');
    });
    await expect(on.getByText('Fotoğraf açılamadı.')).toBeVisible();
    await expect(on.getByText('Çekildi')).toHaveCount(0);
    await expect(arka.getByText('Çekildi')).toBeVisible();
    await yerlesimiDenetle(page);
    await hatayiKaydet(page);
  });

  test(`${genislik.ad}: sunucudaki kart açılamazsa sonuç görünür`, async ({ page }) => {
    await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik });
    await kartCevabi(page, KART);
    await dugme(page, 'Kişi ekleyin').click();
    await cek(page, ILK, await kartFotografi(page));
    await expect(
      page.getByRole('dialog').getByRole('textbox', { name: 'Ad ve soyad' }),
    ).toHaveValue('Ege Kartlı');
    // İlk 700 milisaniyede uygulama yeni dolan alanları kaydetmez.
    await page.waitForTimeout(800);
    await dugme(page, 'Kişiyi kaydedin').click();
    const acan = dugme(page, 'Kartviziti açın: Ege Kartlı');
    await expect(acan).toBeVisible();
    // Örnek sunucu dosyayı verir ama tarayıcı içeriği resim olarak açamaz.
    await page.evaluate(async () => {
      const yol = '/src/baglanti/api/mock/crm.ts';
      const { crmDeposu } = (await import(yol)) as {
        crmDeposu: () => { ekler: { kayit_kodu: string; icerik: Uint8Array }[] };
      };
      const ek = crmDeposu().ekler.findLast((e) => e.kayit_kodu === 'ADY-0001');
      if (!ek) throw new Error('Örnek kart fotoğrafı bulunamadı.');
      ek.icerik = new Uint8Array([1, 2, 3]);
    });
    await acan.click();
    await expect(page.getByText('Fotoğraf açılamadı.')).toBeVisible();
    const tekrar = dugme(page, 'Tekrar deneyin');
    await tekrar.click();
    const sonuc = page.getByText('Fotoğraf 2. denemede de açılamadı.');
    await expect(sonuc).toBeInViewport({ ratio: 1 });
    await tekrar.press('Enter');
    await expect(page.getByText('Fotoğraf 3. denemede de açılamadı.')).toBeInViewport({ ratio: 1 });
    await expect(tekrar).toBeFocused();
    await yerlesimiDenetle(page);
    await hatayiKaydet(page);
    await page.keyboard.press('Escape');
    await expect(acan).toBeFocused();
  });
}

test('kartın arkası aynı kişiye yazılır, yüzler şablonla ayrılır', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: IPHONE4 });
  await kartCevabi(page, KART);
  await cek(page, ILK, await kartFotografi(page));
  await soru(page, 'Kartın arkası dolu mu?');
  for (const ad of ['Ön yüz', 'Arka yüz'])
    await expect(page.getByText(ad, { exact: true }).first()).toBeVisible();
  await cek(page, '1. kartın arka yüzünü çekin', await kartFotografi(page, 'Arka'));
  await expect(dugme(page, '1. kartın arka yüzünü büyütün')).toBeVisible();
  await soru(page, '1 kart çektiniz');
  expect((await saklanan(page)).taslak?.kisiler).toHaveLength(1);
  await ekraniDenetle(page, KONTROL);
});

test('kayıt sayfasında kartla kişi eklenir ve ana kişi değişir', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: IPHONE4 });
  await kartCevabi(page, KART);
  await dugme(page, 'Kişi ekleyin').click();
  const pencere = page.getByRole('dialog');
  await cek(page, ILK, await kartFotografi(page));
  await expect(pencere.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı');
  await yerlesimiDenetle(page);
  // Pencerenin arkasındaki sayfa dokunulmaz. Yalnız pencere taranır.
  await axeDenetle(page, 'main');
  await page.waitForTimeout(800);
  await dugme(page, 'Kişiyi kaydedin').click();
  await expect(page.getByText('Ege Kartlı eklendi.')).toBeVisible();
  await expect(dugme(page, 'Kartviziti açın: Ege Kartlı')).toBeVisible();
  await dugme(page, 'Kişiyi değiştirin').click();
  await secenek(page, 'Ege Kartlı').click();
  await yerlesimiDenetle(page);
  await axeDenetle(page, 'main');
  await dugme(page, 'Bu kişiyle devam edin').click();
  await expect(page.getByText('Artık Ege Kartlı için yazıyorsunuz.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ege Kartlı' }).first()).toBeVisible();
});

test('yazı iki kat büyüyünce akış biter', async ({ page }) => {
  await ac(page, YOL, { rol: 'ortak', genislik: { width: 320, height: 640 } });
  await kartCevabi(page, KART);
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
  await cek(page, ILK, await kartFotografi(page));
  await yerlesimiDenetle(page);
  await dugme(page, KONTROL).click();
  await expect(page.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı');
  await yerlesimiDenetle(page);
  await page.waitForTimeout(800);
  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await yerlesimiDenetle(page);
  await dugme(page, 'Randevu verin').click();
  await secenek(page, 'Ziyaret').click();
  await secenek(page, /^Yarın/).click();
  await dugme(page, '10.30').click();
  await yerlesimiDenetle(page);
  await dugme(page, 'Randevuyu kaydedin').click();
  await soru(page, 'Kayıt tamam');
});

/**
 * Masaüstünde sayfa kayar, üst ve alt çubuk sabittir. Yarısı örtülü düğmeyi axe küçük hedef sayar.
 * Tarama için ekran uzar ve bütün düğmeler açıkta kalır.
 */
async function butunuTara(page: Page, { width, height }: { width: number; height: number }) {
  const kayar = width >= 1024;
  if (kayar) await page.setViewportSize({ width, height: 2000 });
  await axeDenetle(page);
  if (kayar) await page.setViewportSize({ width, height });
}

for (const tema of ['light', 'dark'] as const) {
  for (const genislik of GENISLIKLER.filter((g) => tema === 'light' || g.width === 320)) {
    test(`${genislik.ad} ${tema}: kart adımları sığar ve ana düğme görünür`, async ({ page }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: tema });
      await ac(page, YOL, { rol: 'ortak', genislik });
      await soru(page, 'Kartvizit var mı?');
      await ekraniDenetle(page, ILK);
      await butunuTara(page, genislik);
      await ucKartCek(page);
      await ekraniDenetle(page, KONTROL);
      await butunuTara(page, genislik);
      await dugme(page, KONTROL).click();
      await soru(page, '3 kişinin bilgisi doğru mu?');
      await ekraniDenetle(page, 'Doğru, devam edin');
      await butunuTara(page, genislik);
      await dugme(page, 'Ece Örnek bilgisini düzeltin').click();
      await ekraniDenetle(page, 'Tamam');
      await butunuTara(page, genislik);
    });
  }
}
