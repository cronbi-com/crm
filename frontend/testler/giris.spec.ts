import { expect as temelExpect, test, type Page } from '@playwright/test';
import { GENISLIKLER } from './genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from './yardimci';

/**
 * Sayfa ilk açılışta örnek API'yi (MSW) başlatır. Yüklü makinede bu birkaç saniye sürer.
 * Bu yüzden bekleme süresi 15 saniyedir. Denetimlerin kendisi değişmez.
 */
const expect = temelExpect.configure({ timeout: 15_000 });

/**
 * Giriş, çıkış ve oturum kapanınca dönüş (P7).
 *
 * Kabul cümlesi: Kullanıcı e-posta ve parolasını yazar. "Giriş yapın" düğmesine basar.
 * Oturumu kapandığı sayfaya geri döner. Bilgiler yanlışsa ne yapacağını söyleyen bir uyarı görür.
 *
 * Bütün kişiler örnektir. Gerçek bir parola kullanılmaz.
 */

const ORNEK_PAROLA = 'ornek-parola';
const KAPALI_ANAHTARI = 'sp-ornek-oturum-kapali';

/** Örnek oturumu kapatır. Sonraki sayfa açılışında oturum kapalı başlar. */
async function oturumuKapat(page: Page): Promise<void> {
  await page.goto('/yardim');
  await expect(page.locator('h1')).toBeVisible();
  await page.evaluate((anahtar) => window.sessionStorage.setItem(anahtar, '1'), KAPALI_ANAHTARI);
}

async function formuDoldur(page: Page, eposta: string, parola: string): Promise<void> {
  await page.getByLabel('E-posta').fill(eposta);
  await page.getByLabel('Parola', { exact: true }).fill(parola);
  await page.getByRole('button', { name: 'Giriş yapın' }).click();
}

test.describe('giriş akışı (320 piksel)', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('oturum kapanınca girişten sonra aynı adrese döner', async ({ page }) => {
    await oturumuKapat(page);
    await page.goto('/hakedis/2026-11?tur=cozum-ortagi');
    await expect(page).toHaveURL(/\/giris$/);
    await expect(page.getByText('Oturumunuz kapandı')).toBeVisible();

    await formuDoldur(page, 'murat@ornek.test', ORNEK_PAROLA);
    await expect(page).toHaveURL(/\/hakedis\/2026-11\?tur=cozum-ortagi$/);
    await expect(page.locator('h1')).toBeVisible();
  });

  test('yanlış bilgide ne yapılacağını söyler ve sayfada kalır', async ({ page }) => {
    await oturumuKapat(page);
    await page.goto('/giris');
    await formuDoldur(page, 'kimse@ornek.test', 'yanlis-parola');
    const uyari = page.locator('[data-tur="uyari"]');
    await expect(uyari).toContainText('Giriş yapılamadı');
    await expect(uyari).toContainText('E-posta ya da parola yanlış. İkisini kontrol edin.');
    await expect(page).toHaveURL(/\/giris$/);
  });

  test('boş formda her alan için ne yazılacağını söyler', async ({ page }) => {
    await oturumuKapat(page);
    await page.goto('/giris');
    await page.getByRole('button', { name: 'Giriş yapın' }).click();
    await expect(page.getByText('E-posta adresinizi yazın.')).toBeVisible();
    await expect(page.getByText('Parolanızı yazın.')).toBeVisible();
  });

  test('çok denemede beklemeyi söyler', async ({ page }) => {
    await oturumuKapat(page);
    await page.goto('/giris');
    await formuDoldur(page, 'cok-deneme@ornek.test', ORNEK_PAROLA);
    await expect(page.locator('[data-tur="uyari"]')).toContainText('Biraz bekleyin');
  });

  test('çıkış yapınca oturum kapanır ve yenilemede kapalı kalır', async ({ page }) => {
    await page.goto('/giris');
    await expect(page.getByText('Oturumunuz açık')).toBeVisible();
    await page.getByRole('button', { name: 'Çıkış yapın' }).click();
    await expect(page.getByText('Çıkış yaptınız')).toBeVisible();
    await expect(page.getByLabel('E-posta')).toBeVisible();

    await page.goto('/odemeler');
    await expect(page).toHaveURL(/\/giris$/);
  });

  test('açık oturumda "Devam edin" ?donus= adresini açar', async ({ page }) => {
    await page.goto('/giris?donus=%2Fyardim');
    await page.getByRole('button', { name: 'Devam edin' }).click();
    await expect(page).toHaveURL(/\/yardim$/);
  });

  test('başka siteye giden ?donus= adresi yok sayılır', async ({ page }) => {
    await page.goto(`/giris?donus=${encodeURIComponent('https://kotu.ornek.test/')}`);
    await page.getByRole('button', { name: 'Devam edin' }).click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/dashboard$/);
  });
});

test.describe('örnek kişiyle giriş (geliştirme)', () => {
  const KISILER = [
    { dugme: 'Sahip olarak girin', rol: 'Sahip' },
    { dugme: 'Muhasebe olarak girin', rol: 'Muhasebe' },
    { dugme: 'Operasyon olarak girin', rol: 'Operasyon' },
    { dugme: 'Müşteri desteği olarak girin', rol: 'Müşteri desteği' },
    { dugme: 'Ağ lideri olarak girin', rol: 'Ağ lideri' },
    { dugme: 'Çözüm ortağı olarak girin', rol: 'Ortak' },
    { dugme: 'Kadrolu uzman olarak girin', rol: 'Ortak' },
    { dugme: 'Mevcut müşteri olarak girin', rol: 'Ortak' },
    { dugme: 'Marka elçisi olarak girin', rol: 'Ortak' },
  ];

  for (const kisi of KISILER) {
    test(`320 pikselde ${kisi.dugme}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await oturumuKapat(page);
      await page.goto('/giris');
      await page.getByRole('button', { name: kisi.dugme }).click();
      await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/dashboard$/);
      const ust = page.locator('header').first();
      await expect(ust).toContainText(kisi.rol);
    });
  }

  test('ortak türü seçimi sunucu verisini değiştirir', async ({ page }) => {
    await oturumuKapat(page);
    await page.goto('/giris');
    await page.getByRole('button', { name: 'Marka elçisi olarak girin' }).click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/dashboard$/);
    const oturum = await page.evaluate(async () => {
      const yanit = await fetch('/api/v1/oturum');
      return (await yanit.json()) as { aktif_rol: string; ortak_kodu: string };
    });
    expect(oturum.aktif_rol).toBe('ortak');
    expect(oturum.ortak_kodu).toMatch(/-elci-/);
  });
});

/**
 * Oturum kapalıyken giriş sayfası her genişlikte okunur kalır.
 * Kabul sırası 320 pikselden başlar.
 */
for (const genislik of GENISLIKLER) {
  test(`giriş formu ${genislik.ad} genişlikte okunur ve dokunulur`, async ({ page }) => {
    await page.setViewportSize({ width: genislik.width, height: genislik.height });
    await oturumuKapat(page);
    await page.goto('/giris');
    await expect(page.locator('h1')).toHaveText('Giriş');
    await expect(page.getByRole('button', { name: 'Giriş yapın' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Örnek kişiyle girin' })).toBeVisible();
    await formuDoldur(page, 'kimse@ornek.test', 'yanlis-parola');
    await expect(page.locator('[data-tur="uyari"]')).toBeVisible();

    expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
    expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
    expect(await kucukHedefleriBul(page), '44 × 44 pikselden küçük hedef olmamalı').toEqual([]);
  });
}
