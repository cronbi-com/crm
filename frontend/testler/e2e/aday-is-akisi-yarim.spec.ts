import { expect, test, type Page } from '@playwright/test';
import { adimaGit, isAlani } from './akisYardimci';
import { ac, anaDugmeSayisi, axeDenetle, IPHONE4, yerlesimiDenetle } from './yonetimYardimci';

/**
 * Kabul cümlesi: Kaydedilmemiş yazı ya da seçim sessizce kaybolmaz.
 * Yazı ekranda kalıyorsa soru çıkmaz. Yazı gidecekse önce sorulur.
 */
const MASAUSTU = { width: 1280, height: 900 };
const TELEFON = { width: 320, height: 640 };

const notAlani = (page: Page) => page.getByRole('textbox', { name: 'Not', exact: true });
const soru = (page: Page) => page.getByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' });
const kartAdi = (page: Page) => page.locator('[data-parca="kayit-basi"] h2');

test('liste ve ayrıntı: süzgeç ve arama yarım notu silmez, gidecekse sorulur', async ({ page }) => {
  await ac(page, '/crm/adaylar?gorunum=bolunmus', { rol: 'ortak', genislik: MASAUSTU });
  await adimaGit(page, 'not');
  await notAlani(page).fill('Yarım kalan not');
  const ad = (await kartAdi(page).textContent()) ?? '';
  // Aranacak kişi açık aday değildir.
  expect(ad).not.toContain('Emre');
  const liste = page.getByRole('navigation', { name: 'Aday listesi' });

  const kutu = page.getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' });
  await kutu.pressSequentially('Emre');
  await expect(soru(page)).toBeHidden();
  await kutu.press('Enter');
  await expect(liste.getByRole('link').first()).toContainText('Emre');
  await expect(soru(page)).toBeHidden();
  await expect(kartAdi(page)).toHaveText(ad);
  await expect(notAlani(page)).toHaveValue('Yarım kalan not');
  await yerlesimiDenetle(page);

  // Geri tuşu da yalnız listeyi değiştirir.
  await page.goBack();
  await expect(page).not.toHaveURL(/ara=/);
  await expect(notAlani(page)).toHaveValue('Yarım kalan not');

  // Açık adaya basmak soru açmaz. Başka aday yazıyı siler, o yüzden sorar.
  await liste.getByRole('link', { name: ad }).first().click();
  await expect(page).toHaveURL(/secili=/);
  await expect(soru(page)).toBeHidden();
  await liste.getByRole('link').nth(1).click();
  await soru(page).getByRole('button', { name: 'Sayfada kalın' }).click();
  await expect(notAlani(page)).toHaveValue('Yarım kalan not');

  // Ekran daralınca sayfa değişmez. Yazı durur.
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(notAlani(page)).toHaveValue('Yarım kalan not');
});

test('durum penceresi: her kapatma yolu sorar, kaydetme düğmesi görünür kalır', async ({
  page,
}) => {
  await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: TELEFON });
  await page.getByRole('button', { name: 'Durum seçin: Ayşe Korkmaz' }).click();
  const pencere = page.getByRole('dialog', { name: /Ayşe Korkmaz/ });
  const acmadi = pencere.getByRole('button', { name: 'Açmadı', exact: true });
  await acmadi.click();
  const kaydet = pencere.getByRole('button', { name: 'Sonucu kaydedin' });
  await expect(kaydet).toBeInViewport({ ratio: 1 });
  await expect(kaydet).toHaveAttribute('data-katalog', 'ana-dugme');
  await expect(pencere.locator('[data-katalog="ana-dugme"]')).toHaveCount(1);
  await yerlesimiDenetle(page);
  await axeDenetle(page);

  const yollar = [
    () => pencere.getByRole('button', { name: 'Kartlara dönün' }).click(),
    () => pencere.getByRole('button', { name: 'Pencereyi kapatın' }).click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(160, 4),
  ];
  for (const kapat of yollar) {
    await kapat();
    await expect(soru(page)).toBeVisible();
    await soru(page).getByRole('button', { name: 'Pencerede kalın' }).click();
    await expect(soru(page)).toBeHidden();
    await expect(acmadi).toHaveAttribute('aria-pressed', 'true');
  }

  await kaydet.click();
  const don = pencere.getByRole('button', { name: 'Kartlara dönün' });
  await expect(don).toHaveAttribute('data-katalog', 'ana-dugme');
  await don.click();
  await expect(pencere).toBeHidden();
  await expect(soru(page)).toBeHidden();
});

test('satış ortağı 320x480 ekranda adı, numarayı ve işi kaydırmadan okur', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0002', { rol: 'ortak', genislik: IPHONE4 });
  const kart = page.locator('[data-parca="kayit-basi"]');
  for (const parca of [
    kart.getByRole('heading', { name: 'Mehmet Öztürk' }),
    kart.getByRole('link', { name: '+90 555 000 01 02' }),
    isAlani(page).getByText('Fiyat listesini gönderin.'),
    isAlani(page).getByText(/^Bu iş gecikti/),
    page.getByRole('link', { name: 'Adayı telefonla arayın' }),
  ]) {
    await expect(parca).toBeInViewport({ ratio: 1 });
  }
  // Silemeyen kişi nedenini aynı adımda okur.
  await expect(isAlani(page).getByText(/^Bu kaydı yalnız yönetim siler\./)).toBeVisible();
  await yerlesimiDenetle(page);
  await axeDenetle(page);
});

test('yatay telefonda sonuç seçilince kaydetme düğmesi görünür', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'ortak', genislik: { width: 844, height: 390 } });
  await adimaGit(page, 'sonuc');
  await isAlani(page).getByRole('button', { name: 'Açmadı', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Kaydedin ve sıradaki adaya geçin' }),
  ).toBeInViewport({ ratio: 1 });
  expect(await anaDugmeSayisi(page)).toBe(1);
});
