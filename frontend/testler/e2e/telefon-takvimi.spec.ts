/**
 * Kabul cümlesi: Her kullanıcı telefon takvimini kendisi açar. Takvim uygulamasını seçer, adresi kopyalar,
 * yeni adres alır ve takvimi kapatır.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { GENISLIKLER } from '../genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
test.describe.configure({ timeout: 90_000 });

async function ac(page: Page, rol: string, boyut: { width: number; height: number }) {
  await page.setViewportSize(boyut);
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.goto('/crm/ayarlar/baglantilar', { timeout: 60_000 });
  await expect(page.locator('h1')).toHaveText('Hesap bağlantıları', { timeout: BASLIK_BEKLEME });
  const bolum = page.getByRole('region', { name: 'Telefon takvimi' });
  await expect(bolum.getByText('Telefon takviminiz henüz açık değil.')).toBeVisible();
  return bolum;
}

async function denetle(page: Page) {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
  await hareketBitsin(page);
  const { violations } = await new AxeBuilder({ page: page as unknown as AxeSayfasi }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
}

for (const genislik of GENISLIKLER) {
  test(`${genislik.width} piksel: ortak takvimini açar ve uygulamasını seçer`, async ({ page }) => {
    const bolum = await ac(page, 'ortak', { width: genislik.width, height: genislik.height });
    await denetle(page);
    await bolum.getByRole('button', { name: 'Telefon takvimini açın' }).click();
    await expect(bolum.getByText('Takvim adresiniz hazır. Şimdi takviminizi seçin.')).toBeVisible();
    await expect(bolum.getByRole('link', { name: "iPhone Takvimi'ne ekleyin" })).toHaveAttribute(
      'href',
      /^webcal:\/\/.+\.ics$/,
    );
    await expect(bolum.getByRole('link', { name: "Google Takvim'e ekleyin" })).toHaveAttribute(
      'href',
      /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal%3A%2F%2F/,
    );
    await expect(bolum.getByRole('link', { name: "Outlook'a ekleyin" })).toBeVisible();
    await denetle(page);
  });
}

test('klavyeyle yeni adres alınır ve takvim kapatılır', async ({ page }) => {
  const bolum = await ac(page, 'sahip', { width: 320, height: 480 });
  await bolum.getByRole('button', { name: 'Telefon takvimini açın' }).press('Enter');
  const adres = bolum.getByText(/ornek-adres-1\.ics$/);
  await expect(adres).toBeVisible();
  await bolum.getByRole('button', { name: 'Yeni adres alın' }).press('Enter');
  await bolum.getByRole('button', { name: 'Vazgeçin' }).press('Enter');
  await expect(adres).toBeVisible();
  await bolum.getByRole('button', { name: 'Yeni adres alın' }).press('Enter');
  await denetle(page);
  await bolum.getByRole('button', { name: 'Evet, yeni adres verin' }).press('Enter');
  await expect(bolum.getByText(/ornek-adres-2\.ics$/)).toBeVisible();
  await expect(adres).toHaveCount(0);
  await bolum.getByRole('button', { name: 'Telefon takvimini kapatın' }).press('Enter');
  await bolum.getByRole('button', { name: 'Evet, takvimi kapatın' }).press('Enter');
  await expect(bolum.getByText('Telefon takvimini kapattınız.')).toBeVisible();
  await expect(bolum.getByRole('button', { name: 'Telefon takvimini açın' })).toBeVisible();
});

test('adres internette değilse ekran nedenini söyler ve Google düğmesini çizmez', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const asil = Response.prototype.json;
    Response.prototype.json = async function json() {
      const veri: unknown = await asil.call(this);
      if (veri && typeof veri === 'object' && 'internetten_ulasilir' in veri)
        return { ...veri, internetten_ulasilir: false };
      return veri;
    };
    const metin = Response.prototype.text;
    Response.prototype.text = async function text() {
      return (await metin.call(this)).replace(
        '"internetten_ulasilir":true',
        '"internetten_ulasilir":false',
      );
    };
  });
  const bolum = await ac(page, 'ortak', { width: 320, height: 640 });
  await bolum.getByRole('button', { name: 'Telefon takvimini açın' }).click();
  await expect(bolum.getByText('Telefonunuz bu adrese şimdi ulaşamaz')).toBeVisible();
  await expect(bolum.getByRole('link', { name: "Google Takvim'e ekleyin" })).toHaveCount(0);
  await expect(bolum.getByRole('link', { name: "iPhone Takvimi'ne ekleyin" })).toBeVisible();
  await denetle(page);
});
