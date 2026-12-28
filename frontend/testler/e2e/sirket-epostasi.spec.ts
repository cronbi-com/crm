/**
 * Kabul cümlesi: Çalışan şirket e-postasını telefonda adresi ve parolasıyla bağlar, denetler ve kaldırır.
 * Yönetici ortak kutuyu aynı yerde bağlar ve izin verilen posta sunucularını ayarlarda yazar.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
test.describe.configure({ timeout: 90_000 });

const KUCUK_TELEFON = { width: 320, height: 480 };
/** Örnek API bu parolayı geri çevirir, öteki her parolayı kabul eder. Gerçek bir parola değildir. */
const YANLIS_PAROLA = 'yanlis-parola';
const PAROLA = 'ornek-parola-1';

async function ac(page: Page, yol: string, baslik: string, rol: string, boyut = KUCUK_TELEFON) {
  await page.setViewportSize(boyut);
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.goto(yol, { timeout: 60_000 });
  await expect(page.locator('h1')).toHaveText(baslik, { timeout: BASLIK_BEKLEME });
}

const baglantilariAc = (page: Page, rol: string, boyut = KUCUK_TELEFON) =>
  ac(page, '/crm/ayarlar/baglantilar', 'Hesap bağlantıları', rol, boyut);

async function denetle(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
  await hareketBitsin(page);
  const { violations } = await new AxeBuilder({ page: page as unknown as AxeSayfasi }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
}

test('320 piksel: çalışan kutusunu bağlar, denetler ve kaldırır', async ({ page }) => {
  await baglantilariAc(page, 'muhasebe');
  const bolum = page.getByRole('region', { name: 'Şirket e-postanız' });
  await expect(bolum.getByLabel('E-posta adresi')).toHaveValue('muhasebe@ornek.test');
  // Bölüm sayfada ilk sıradadır. Ortak kutuyu çalışan görmez.
  await expect(page.locator('main h2').first()).toHaveText('Şirket e-postanız');
  await expect(page.getByRole('region', { name: 'Ortak e-posta' })).toHaveCount(0);
  await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveCount(1);
  await denetle(page);

  const parola = bolum.getByLabel('E-posta parolası');
  await expect(parola).toHaveAttribute('type', 'password');
  await parola.fill(YANLIS_PAROLA);
  await bolum.getByRole('button', { name: 'E-postanızı bağlayın' }).click();
  await expect(bolum.getByRole('alert')).toHaveText(
    'Adres ya da parola yanlış. İkisini denetleyin ve yeniden deneyin. Parolayı yeniden yazın.',
  );
  await expect(parola).toHaveValue('');
  await denetle(page);

  await parola.fill(PAROLA);
  await parola.press('Enter');
  const kutu = bolum.locator('[data-kutu="kisisel"]');
  await expect(kutu).toHaveAttribute('data-durum', 'bagli');
  await expect(bolum.getByText('muhasebe@ornek.test', { exact: true })).toBeVisible();
  await expect(bolum.getByText('Müşteri yanıtları kaydın geçmişine yazılır.')).toBeVisible();
  await expect(bolum.locator('input')).toHaveCount(0);
  // Form gidince odak kaybolmaz.
  const denetleDugmesi = bolum.getByRole('button', { name: 'Şimdi denetleyin' });
  await expect(denetleDugmesi).toBeFocused();
  await denetle(page);

  await denetleDugmesi.press('Enter');
  await expect(bolum.getByText('Posta kutusu denetlendi.')).toBeVisible({ timeout: 15_000 });

  await bolum.getByRole('button', { name: 'Bağlantıyı kaldırın', exact: true }).click();
  await expect(bolum.getByText('Bağlantıyı kaldırmak istiyor musunuz?')).toBeVisible();
  await denetle(page);
  await bolum.getByRole('button', { name: 'Vazgeçin' }).press('Enter');
  await expect(kutu).toHaveAttribute('data-durum', 'bagli');
  await bolum.getByRole('button', { name: 'Bağlantıyı kaldırın', exact: true }).press('Enter');
  await bolum.getByRole('button', { name: 'Evet, bağlantıyı kaldırın' }).press('Enter');
  await expect(bolum.getByText('Bağlantıyı kaldırdınız. Parola silindi.')).toBeVisible();
  await expect(kutu).toHaveAttribute('data-durum', 'bagli-degil');
});

test('320 piksel: yönetici ortak kutuyu bağlar', async ({ page }) => {
  await baglantilariAc(page, 'sahip');
  const bolum = page.getByRole('region', { name: 'Ortak e-posta' });
  await bolum.getByLabel('E-posta adresi').fill('destek@baska.test');
  await bolum.getByLabel('E-posta parolası').fill(PAROLA);
  await bolum.getByRole('button', { name: 'Ortak e-postayı bağlayın' }).click();
  await expect(bolum.getByRole('alert')).toHaveText(
    '“baska.test” adresleri bağlanamaz. Yöneticiniz bu alan adına izin vermedi. Parolayı yeniden yazın.',
  );
  await bolum.getByLabel('E-posta adresi').fill('destek@ornek.test');
  await bolum.getByLabel('E-posta parolası').fill(PAROLA);
  await bolum.getByRole('button', { name: 'Ortak e-postayı bağlayın' }).click();
  await expect(bolum.getByText('destek@ornek.test', { exact: true })).toBeVisible();
  // Kişisel kutu bundan etkilenmez.
  await expect(page.locator('[data-kutu="kisisel"]')).toHaveAttribute('data-durum', 'bagli-degil');
  await denetle(page);
});

test('320 piksel: yönetici izin verilen posta sunucusunu ayarlarda yazar', async ({ page }) => {
  await ac(page, '/crm/ayarlar/eposta', 'E-posta ayarları', 'sahip');
  const alan = page.getByRole('textbox', { name: 'Şirket posta sunucuları' });
  await expect(alan).toHaveValue('ornek.test = mail.ornek.test');
  await alan.fill('ornek.com = 127.0.0.1');
  await page.getByRole('button', { name: 'Ayarları kaydedin' }).click();
  await expect(
    page.getByText(
      'Şirket posta sunucuları, 1. satır: Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com',
    ),
  ).toBeVisible();
  await expect(alan).toHaveValue('ornek.com = 127.0.0.1');
  await denetle(page);
});

for (const genislik of GENISLIKLER.slice(1)) {
  test(`${genislik.ad} genişlikte iki form da taşmaz`, async ({ page }) => {
    await baglantilariAc(page, 'sahip', { width: genislik.width, height: genislik.height });
    await expect(page.getByRole('region', { name: 'Ortak e-posta' })).toBeVisible();
    expect(await yatayTasma(page)).toBeNull();
    expect(await kucukHedefleriBul(page)).toEqual([]);
  });
}
