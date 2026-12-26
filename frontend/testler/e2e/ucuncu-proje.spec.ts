import { expect as temelExpect, test, type Page } from '@playwright/test';
import { yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi: Proje kodunu ve projenin adını backend verir. Frontend iki örnek projeyle sınırlı
 * değildir. Üçüncü bir projenin kullanıcısı giriş yapar ve kabukta projenin adını görür.
 *
 * Örnek sunucuda proje alan adından gelir. Adında `canli` geçen alan adı üçüncü örnek projedir.
 * Geliştirme sunucusu `canli.localhost` adını da aynı porttan sunar. Bütün kişiler örnektir.
 */
const expect = temelExpect.configure({ timeout: 15_000 });

const CANLI = `http://canli.localhost:${process.env.E2E_PORT ?? 5601}`;
const ORNEK_PAROLA = 'ornek-parola';
const KAPALI_ANAHTARI = 'sp-ornek-oturum-kapali';

/** Örnek oturumu kapatır ve giriş sayfasını açar. */
async function girisSayfasiniAc(page: Page): Promise<void> {
  await page.goto(`${CANLI}/yardim`);
  await expect(page.locator('h1')).toBeVisible({ timeout: 30_000 });
  await page.evaluate((anahtar) => window.sessionStorage.setItem(anahtar, '1'), KAPALI_ANAHTARI);
  await page.goto(`${CANLI}/giris`);
  await expect(page.getByLabel('E-posta')).toBeVisible();
}

async function girisYap(page: Page): Promise<void> {
  await page.getByLabel('E-posta').fill('murat@ornek.test');
  await page.getByLabel('Parola', { exact: true }).fill(ORNEK_PAROLA);
  await page.getByRole('button', { name: 'Giriş yapın' }).click();
}

test('üçüncü proje masaüstü: kullanıcı giriş yapar ve kabuk projenin adını yazar', async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await girisSayfasiniAc(page);
  await girisYap(page);
  // Giriş reddedilmez. Eskiden frontend yalnız iki proje kodunu kabul ediyordu.
  await expect(page).not.toHaveURL(/\/giris/);
  await expect(page.getByText('Giriş yapılamadı')).toHaveCount(0);
  await expect(page.locator('h1')).toBeVisible();
  // Projenin adını backend verir. Kabuk adı çalışma alanında yazar, marka adını yazmaz.
  const kimlik = page.locator('header dl');
  await expect(kimlik).toContainText('Çalışma alanı');
  await expect(kimlik).toContainText('Canlı Deneme');
  await expect(kimlik).not.toContainText('iStoc');
  await expect(kimlik).not.toContainText('Segika');
  expect(await yatayTasma(page)).toBeNull();
});

test('üçüncü proje 320: kullanıcı giriş yapar ve yardım ekranı girilmemiş adresleri söyler', async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 320, height: 640 });
  await girisSayfasiniAc(page);
  await girisYap(page);
  await expect(page).not.toHaveURL(/\/giris/);
  await expect(page.getByText('Giriş yapılamadı')).toHaveCount(0);
  await expect(page.locator('h1')).toBeVisible();
  // Yeni kurulan projede yardım adresleri girilmemiştir. Ekran sahte adres göstermez.
  await page.goto(`${CANLI}/yardim`);
  const kisiler = page.locator('[data-bolum="kisiler"] ul > li');
  await expect(kisiler).toHaveCount(3);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await expect(kisiler.first()).toContainText(
    'Bu e-posta adresi henüz girilmedi. Adresi “Yardım ekranındaki kişiler” ekranında girin.',
  );
  expect(await yatayTasma(page)).toBeNull();
});
