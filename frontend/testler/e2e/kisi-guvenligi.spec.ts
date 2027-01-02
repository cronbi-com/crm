import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from '../yardimci';
import { kaynagiAc } from './akisYardimci';
import { cek, dugme, kartFotografi, saklananFotograflar } from './kartYardimci';

/**
 * Kabul cümlesi: Yazılan kişi ve çekilen kart kaybolmaz, iki kez kaydolmaz ve başka kişiye görünmez.
 * İki sekme aynı tarayıcıda iki sayfadır. Kişiler uydurmadır.
 */
const ADAY = '/crm/adaylar/ADY-0001';
const AD = 'Ege Kartlı';
const EKLE = 'Kişi ekleyin';
const KAYDET = 'Kişiyi kaydedin';

interface Pencere extends Window {
  __tut?: string;
  __birak?: () => void;
  __kimlikler?: (string | null)[];
  __kucultmeyiTut?: boolean;
  __kucult?: () => void;
}

/** Sayfa bir isteği ya da fotoğrafın küçülmesini test bırakana kadar tutabilir. */
async function hazirla(context: BrowserContext) {
  await context.addInitScript(() => {
    if (!localStorage.getItem('sp-ornek-rol')) localStorage.setItem('sp-ornek-rol', 'ortak');
    const w = window as Pencere;
    w.__kimlikler = [];
    const asil = window.fetch;
    window.fetch = async (girdi, ayar) => {
      const istek = girdi instanceof Request ? girdi : new Request(girdi, ayar);
      if (istek.method === 'POST' && istek.url.includes('/crm/kayit-kisileri'))
        w.__kimlikler?.push(istek.headers.get('Idempotency-Key'));
      if (w.__tut && istek.method === 'POST' && istek.url.includes(w.__tut))
        await new Promise<void>((coz) => {
          w.__birak = coz;
        });
      return asil(istek);
    };
    const yaz = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...girdiler) {
      if (!w.__kucultmeyiTut) return yaz.apply(this, girdiler);
      w.__kucult = () => yaz.apply(this, girdiler);
    };
  });
}
const tut = (page: Page, yol: string) =>
  page.evaluate((y) => {
    (window as Pencere).__tut = y;
  }, yol);
const birak = (page: Page) =>
  page.evaluate(() => {
    const w = window as Pencere;
    delete w.__tut;
    w.__birak?.();
  });
const adKutusu = (page: Page) => page.getByRole('textbox', { name: 'Ad ve soyad' });
const cihazda = (page: Page, metin: string) =>
  page.evaluate((m) => JSON.stringify({ ...localStorage }).includes(m), metin);

async function adayiAc(page: Page) {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(ADAY);
  await expect(page.locator('[data-kaynak="kisiler"]')).toBeVisible({ timeout: BASLIK_BEKLEME });
  await kaynagiAc(page, 'kisiler');
  await expect(dugme(page, EKLE)).toBeVisible();
}
async function kisiAc(page: Page) {
  await dugme(page, EKLE).click();
  await expect(adKutusu(page)).toBeVisible();
}

test.beforeEach(({ context }) => hazirla(context));

test('fotoğraf hazırlanırken kayıt bekler, kayıt sürerken kart değişmez', async ({ page }) => {
  await adayiAc(page);
  await kisiAc(page);
  await adKutusu(page).fill(AD);
  const fotograf = await kartFotografi(page);
  await page.evaluate(() => {
    (window as Pencere).__kucultmeyiTut = true;
  });
  await cek(page, 'Kartın ön yüzünü çekin', fotograf);
  await expect(page.getByText('Fotoğraf hazırlanıyor. Biraz bekleyin.')).toBeVisible();
  await expect(dugme(page, KAYDET)).toBeDisabled();
  await page.evaluate(() => {
    const w = window as Pencere;
    w.__kucultmeyiTut = false;
    w.__kucult?.();
  });
  await expect(dugme(page, 'Kartı açın')).toBeVisible();
  await expect(dugme(page, KAYDET)).toBeEnabled();

  await tut(page, '/crm/kayit-kisileri');
  await page.waitForTimeout(800);
  await dugme(page, KAYDET).click();
  await expect(dugme(page, 'Pencereyi kapatın')).toBeDisabled();
  await dugme(page, 'Kartı açın').click();
  const kart = page.getByRole('dialog', { name: /Kart fotoğrafı/ });
  await expect(kart).toBeVisible();
  await expect(kart.getByRole('button', { name: /silin|çekin/i })).toHaveCount(0);
  await kart.getByRole('button', { name: 'Kayda dönün' }).click();
  expect(await yatayTasma(page)).toBeNull();
  await birak(page);
  await expect(page.getByText(`${AD} eklendi.`)).toBeVisible();
  await expect(page.getByRole('button', { name: `Kartviziti açın: ${AD}` })).toBeVisible();
  await expect.poll(async () => (await saklananFotograflar(page)).length).toBe(0);
});

test('iki sekme aynı taslağı gösterir, biri bitirince öteki kapanır', async ({ context }) => {
  const bir = await context.newPage();
  const iki = await context.newPage();
  await adayiAc(bir);
  await kisiAc(bir);
  await adKutusu(bir).fill(AD);
  await adayiAc(iki);
  await kisiAc(iki);
  await expect(adKutusu(iki)).toHaveValue(AD);
  // Yazı iki yönde de geçer, biri ötekini ezmez.
  await iki.getByRole('textbox', { name: 'Görevi' }).fill('Satın alma');
  await expect(bir.getByRole('textbox', { name: 'Görevi' })).toHaveValue('Satın alma');

  await tut(bir, '/crm/kayit-kisileri');
  await tut(iki, '/crm/kayit-kisileri');
  await dugme(bir, KAYDET).click();
  await dugme(iki, KAYDET).click();
  const kimlikler = (s: Page) => s.evaluate(() => (window as Pencere).__kimlikler ?? []);
  await expect.poll(async () => (await kimlikler(iki)).length).toBe(1);
  // İki istek aynı kimliği taşır. Sunucu ikisine de aynı kişiyi döner.
  expect(await kimlikler(iki)).toEqual(await kimlikler(bir));
  await birak(bir);
  await expect(bir.getByText(`${AD} eklendi.`)).toBeVisible();
  await expect(iki.getByText('Bu kişi öteki sekmede kaydedildi ya da silindi.')).toBeVisible();
  await expect(iki.getByRole('dialog', { name: EKLE })).toBeHidden();
  await birak(iki);
  await iki.waitForTimeout(500);
  expect(await cihazda(iki, AD)).toBe(false);
});

test('öteki sekmede silinen kişi geri yazılmaz', async ({ context }) => {
  const bir = await context.newPage();
  const iki = await context.newPage();
  await adayiAc(bir);
  await kisiAc(bir);
  await adKutusu(bir).fill(AD);
  await adayiAc(iki);
  await kisiAc(iki);
  await expect(adKutusu(iki)).toHaveValue(AD);
  await dugme(bir, 'Yazdıklarınızı silin').click();
  await dugme(bir, 'Evet, silin').click();
  await expect(iki.getByRole('dialog', { name: EKLE })).toBeHidden();
  expect(await cihazda(iki, AD)).toBe(false);
  await kisiAc(iki);
  await expect(adKutusu(iki)).toHaveValue('');
});

test('öteki sekmede hesap değişince eski kişinin verisi kalkar ve diske dönmez', async ({
  context,
}) => {
  const bir = await context.newPage();
  const iki = await context.newPage();
  await adayiAc(iki);
  await kisiAc(iki);
  await adKutusu(iki).fill(AD);
  await bir.goto('/giris');
  await dugme(bir, 'Çıkış yapın').click();
  await dugme(bir, 'Silin ve çıkış yapın').click();
  await expect(bir.getByText('Çıkış yaptınız')).toBeVisible();
  await expect(iki.getByRole('dialog', { name: EKLE })).toBeHidden();
  await dugme(bir, 'Sahip olarak girin').click();
  await expect(bir).not.toHaveURL(/giris/);
  // İkinci sekme oturumu yeniden okur ve artık yeni kişiyi gösterir.
  await expect
    .poll(() =>
      iki.evaluate(async () => {
        const yol = '/src/baglanti/saha/depo.ts';
        const { sahaAnahtari } = (await import(yol)) as { sahaAnahtari: () => string | null };
        return sahaAnahtari() === localStorage.getItem('sp:saha-sahibi');
      }),
    )
    .toBe(true);
  expect(await iki.evaluate(() => localStorage.getItem('sp:saha-sahibi'))).toContain('murat@');
  expect(await cihazda(iki, AD)).toBe(false);
});

test('giriş sayfasındaki çıkış yarım kaydı silmeden önce sorar', async ({ page }) => {
  await adayiAc(page);
  await kisiAc(page);
  await adKutusu(page).fill(AD);
  await page.goto('/giris');
  await dugme(page, 'Çıkış yapın').click();
  await expect(page.getByText('Yarım kalan 1 kaydınız var.')).toBeVisible();
  await expect(page.getByText('Çıkış yaptınız')).toHaveCount(0);
  await dugme(page, 'Çıkış yapmayın').click();
  expect(await cihazda(page, AD)).toBe(true);
  await dugme(page, 'Çıkış yapın').click();
  await dugme(page, 'Silin ve çıkış yapın').click();
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible();
  expect(await cihazda(page, AD)).toBe(false);
  expect(await yatayTasma(page)).toBeNull();
});
