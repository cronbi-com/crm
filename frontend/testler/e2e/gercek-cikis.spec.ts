/**
 * Kabul cümlesi: Kişi "Çıkış yapın" düğmesine basar. Sonra "Giriş yapın" düğmesi parola sorar.
 *
 * Bu testler örnek veriyle çalışmaz. Gerçek bir Frappe sunucusu ve `VITE_ARKA_UC=sales-partner` ile
 * derlenmiş ekran ister. Ekran ile sunucu ayrı sitede olmalıdır (örneğin 127.0.0.1 ve localhost).
 * Yoksa çerez kuralı denenmiş olmaz. Kurulum `docs/SUNUCU.md` dosyasındaki "Çıkış" bölümündedir.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { kesilenYazilar, kucukMetinleriBul, yatayTasma, yaziyiIkiKatYap } from '../yardimci';

const EKRAN = process.env.SP_GERCEK_EKRAN ?? '';
const SUNUCU = process.env.SP_GERCEK_SUNUCU ?? '';
const PAROLA = process.env.SP_GERCEK_PAROLA ?? '';
const KISI = process.env.SP_GERCEK_KISI ?? '';
const BASKA_KISI = process.env.SP_GERCEK_BASKA_KISI ?? '';
const IZINSIZ_KISI = process.env.SP_GERCEK_IZINSIZ_KISI ?? '';

test.skip(!EKRAN || !SUNUCU || !PAROLA || !KISI, 'Gerçek sunucu bilgisi verilmedi.');
// Aynı kişinin oturumlarını kapatan testler birbirini bozmasın.
test.describe.configure({ mode: 'serial' });
test.beforeEach(({ page }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(30_000);
});

const bekle = { timeout: 30_000 };
const menu = (page: Page) => page.getByRole('navigation', { name: 'Ana menü' });
const cikis = (page: Page) => menu(page).getByRole('button', { name: 'Çıkış yapın' });

async function parolaYaz(page: Page, kisi: string) {
  await page.waitForURL(`${SUNUCU}/login**`);
  await page.locator('#login_email').fill(kisi);
  await page.locator('#login_password').fill(PAROLA);
  await page.locator('.form-login .btn-login').click();
}

async function gir(page: Page, kisi = KISI) {
  await page.goto(`${EKRAN}/giris`);
  await page.getByRole('button', { name: 'Giriş yapın' }).click();
  await parolaYaz(page, kisi);
  await expect(cikis(page)).toBeVisible(bekle);
}

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/**
 * Giriş ekranının bu durumu erişilebilir mi? İki temada kontrast ve yazı boyutu ölçülür.
 * Yazı iki kat büyüyünce 320 pikselde taşmamalı. Odak sonuçtadır ve çevresinde çerçeve yoktur.
 */
async function ekraniDenetle(page: Page) {
  const sonuc = page.getByRole('group', { name: /^(Bilgi|Uyarı)/ });
  await expect(sonuc).toBeFocused();
  expect(await sonuc.evaluate((o) => getComputedStyle(o).outlineStyle)).toBe('none');
  const once = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  for (const tema of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: tema });
    await hareketBitsin(page);
    const { violations } = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.map((v) => v.id),
      tema,
    ).toEqual([]);
    expect(await kucukMetinleriBul(page), tema).toEqual([]);
    expect(await yatayTasma(page), tema).toBeNull();
  }
  await page.emulateMedia({ colorScheme: null });
  const eskiHaline = await yaziyiIkiKatYap(page);
  expect(await yatayTasma(page), 'iki kat yazı').toBeNull();
  expect(await kesilenYazilar(page)).toEqual([]);
  await eskiHaline();
  if (once) await page.setViewportSize(once);
}

/** Tarayıcının sunucudaki oturumu kimin? Kapalıysa `null`. */
async function sunucudakiKisi(page: Page): Promise<string | null> {
  const yanit = await page
    .context()
    .request.get(`${SUNUCU}/api/method/frappe.auth.get_logged_user`);
  return yanit.ok() ? ((await yanit.json()) as { message: string }).message : null;
}

test('çıkıştan sonra "Giriş yapın" parola sorar', async ({ page }) => {
  await gir(page);
  await expect(cikis(page)).toBeInViewport({ ratio: 1 });
  expect(await sunucudakiKisi(page)).toBe(KISI);
  await cikis(page).click();
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible(bekle);
  expect(page.url()).toBe(`${EKRAN}/giris`);
  expect(await sunucudakiKisi(page)).toBeNull();
  await ekraniDenetle(page);

  await page.getByRole('button', { name: 'Giriş yapın' }).click();
  await page.waitForURL(`${SUNUCU}/login**`);
  await expect(page.locator('#login_password')).toBeVisible();
  await expect(page.locator('#login_password')).toHaveValue('');
});

test('aynı tarayıcıdaki öteki sekme de çıkar', async ({ page, context }) => {
  await gir(page);
  const ikinci = await context.newPage();
  await ikinci.goto(`${EKRAN}/giris`);
  await ikinci.getByRole('button', { name: 'Giriş yapın' }).click();
  await expect(cikis(ikinci)).toBeVisible(bekle);
  await cikis(page).click();
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible(bekle);
  await expect(ikinci.getByRole('button', { name: 'Giriş yapın' })).toBeVisible(bekle);
});

test('internet yoksa kişi çıkmış sayılmaz, bağlantı gelince çıkar', async ({ page, context }) => {
  await gir(page);
  await context.setOffline(true);
  await cikis(page).click();
  await expect(page.getByText(/Çıkış yapılamadı. Hesabınız hâlâ açık/)).toBeVisible(bekle);
  await expect(page.getByText('Çıkış yaptınız')).toHaveCount(0);
  await context.setOffline(false);
  expect(await sunucudakiKisi(page)).toBe(KISI);
  await cikis(page).click();
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible(bekle);
});

test('çıkış yarıda kalırsa ekran bunu söyler ve tamamlatır', async ({ page }) => {
  await gir(page);
  // Belirteç kapandı ama tarayıcı sunucunun çıkış adresine ulaşamadı.
  await page.route('**/sales_partner_core.cikis.tamamla**', (yol) => yol.abort());
  await cikis(page).click();
  await page.waitForTimeout(2_000);
  await page.unroute('**/sales_partner_core.cikis.tamamla**');
  await page.goto(`${EKRAN}/`);
  await expect(page.getByText('Çıkış tamamlanmadı')).toBeVisible(bekle);
  await expect(page.getByRole('button', { name: 'Giriş yapın' })).toHaveCount(0);
  expect(await sunucudakiKisi(page)).toBe(KISI);
  await ekraniDenetle(page);
  await page.getByRole('button', { name: 'Çıkışı tamamlayın' }).click();
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible(bekle);
  expect(await sunucudakiKisi(page)).toBeNull();
});

test('tarayıcıda başka hesap açıksa kişi onunla sessizce içeri girmez', async ({
  page,
  context,
}) => {
  test.skip(!BASKA_KISI, 'İkinci kişi verilmedi.');
  await gir(page);
  await context.request.post(`${SUNUCU}/api/method/login`, {
    form: { usr: BASKA_KISI, pwd: PAROLA },
  });
  expect(await sunucudakiKisi(page)).toBe(BASKA_KISI);
  await cikis(page).click();
  await expect(page.getByText('Tarayıcıda başka bir hesap açık')).toBeVisible(bekle);
  await expect(page.getByRole('button', { name: 'Giriş yapın' })).toHaveCount(0);
  // Kişi kendi hesabının kapandığını da bilir.
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible();
  expect(page.url()).toBe(`${EKRAN}/giris`);
  expect(await sunucudakiKisi(page)).toBe(BASKA_KISI);
  await ekraniDenetle(page);

  // Sayfa yenilense de başka sekmede açılsa da aynı soru durur. Hesap kendiliğinden kapanmaz.
  await page.reload();
  const ikinci = await context.newPage();
  await ikinci.goto(`${EKRAN}/giris`);
  for (const sekme of [page, ikinci]) {
    await expect(sekme.getByText('Tarayıcıda başka bir hesap açık')).toBeVisible(bekle);
    await expect(sekme.getByRole('button', { name: 'Çıkışı tamamlayın' })).toHaveCount(0);
    await expect(sekme.getByRole('button', { name: 'Giriş yapın' })).toHaveCount(0);
  }
  expect(await sunucudakiKisi(page)).toBe(BASKA_KISI);

  // İnternet yoksa kişi aynı ekranda kalır ve nedenini görür.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'O hesaptan çıkın' }).click();
  await expect(page.getByText(/Çıkış tamamlanamadı. İnternet bağlantınızı/)).toBeVisible(bekle);
  expect(page.url()).toBe(`${EKRAN}/giris`);
  await context.setOffline(false);
  await page.getByRole('button', { name: 'O hesaptan çıkın' }).click();
  await expect(page.getByText('Tarayıcıda başka bir hesap açık')).toHaveCount(0, bekle);
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible(bekle);
  expect(await sunucudakiKisi(page)).toBeNull();
});

test('izni olmayan hesap nedenini görür ve o hesaptan çıkar', async ({ page }) => {
  test.skip(!IZINSIZ_KISI, 'İzni olmayan kişi verilmedi.');
  await page.goto(`${EKRAN}/giris`);
  await page.getByRole('button', { name: 'Giriş yapın' }).click();
  await parolaYaz(page, IZINSIZ_KISI);
  await expect(page.getByText('Bu hesabın izni yok')).toBeVisible(bekle);
  expect(await sunucudakiKisi(page)).toBe(IZINSIZ_KISI);
  await ekraniDenetle(page);
  // Sayfa yenilense de neden ve çıkış yolu ekranda kalır. Çıkış tek basışta biter.
  await page.reload();
  await expect(page.getByText('Bu hesabın izni yok')).toBeVisible(bekle);
  await page.getByRole('button', { name: 'Bu hesaptan çıkın' }).click();
  await expect(page.getByText('Çıkış yaptınız')).toBeVisible(bekle);
  expect(await sunucudakiKisi(page)).toBeNull();
});

test('kişi onayladıktan sonra açık hesap değişirse yeniden sorulur', async ({ page, context }) => {
  test.skip(!BASKA_KISI, 'İkinci kişi verilmedi.');
  await gir(page);
  await page.route('**/sales_partner_core.cikis.tamamla**', (yol) => yol.abort());
  await cikis(page).click();
  await page.waitForTimeout(2_000);
  await page.unroute('**/sales_partner_core.cikis.tamamla**');
  // Kendi çıkışı yarım kaldı. O sırada aynı tarayıcıda başka hesap açıldı.
  await context.request.post(`${SUNUCU}/api/method/login`, {
    form: { usr: BASKA_KISI, pwd: PAROLA },
  });
  await page.goto(`${EKRAN}/giris`);
  await page.getByRole('button', { name: 'Çıkışı tamamlayın' }).click();
  await expect(page.getByText('Tarayıcıda başka bir hesap açık')).toBeVisible(bekle);
  expect(await sunucudakiKisi(page)).toBe(BASKA_KISI);
});

test('sunucuda çıkış ucu yoksa ekran parola sorulacağını söylemez', async ({ page }) => {
  await gir(page);
  await page.route(/oturum(%2F|\/)cikis/, (yol) =>
    yol.request().method() === 'OPTIONS'
      ? yol.continue()
      : yol.fulfill({
          status: 404,
          headers: { 'Access-Control-Allow-Origin': EKRAN },
          json: {},
        }),
  );
  await cikis(page).click();
  await expect(page.getByText('Bu ekrandan çıktınız')).toBeVisible(bekle);
  await expect(page.getByText(/parolanız sorulur/)).toHaveCount(0);
  expect(await sunucudakiKisi(page)).toBe(KISI);
  await page.reload();
  await expect(page.getByText('Bu ekrandan çıktınız')).toBeVisible(bekle);
  await ekraniDenetle(page);
});

test('sitenin ekranı olmayan adrese dönülmez ve kimse çıkmaz', async ({ page }) => {
  await gir(page);
  const sorgu = new URLSearchParams({
    istemci: process.env.SP_GERCEK_ISTEMCI ?? '',
    donus: 'https://baska.ornek.test/giris',
  });
  const yanit = await page.goto(
    `${SUNUCU}/api/method/sales_partner_core.cikis.tamamla?${sorgu.toString()}`,
  );
  expect(yanit?.status()).toBe(400);
  expect(await sunucudakiKisi(page)).toBe(KISI);
});

test('başka sitedeki bağlantı kimseyi çıkarmaz', async ({ page }) => {
  await gir(page);
  const istemci = process.env.SP_GERCEK_ISTEMCI ?? '';
  const sorgu = new URLSearchParams({ istemci, donus: `${EKRAN}/giris`, bilet: 'a'.repeat(43) });
  await page.goto(`${SUNUCU}/api/method/sales_partner_core.cikis.tamamla?${sorgu.toString()}`);
  expect(await sunucudakiKisi(page)).toBe(KISI);
});

test('kişi "Hesabım" sayfasında adını değiştirir ve diğer cihazlardan çıkar', async ({
  page,
  browser,
}) => {
  const digerBaglam = await browser.newContext();
  const diger = await digerBaglam.newPage();
  await gir(diger);
  await gir(page);
  await menu(page)
    .getByRole('link', { name: /^Hesabım/ })
    .click();
  const soyad = page.getByRole('textbox', { name: 'Soyadınız' });
  const eski = await soyad.inputValue();
  await soyad.fill('Deneme');
  await page.getByRole('button', { name: 'Adınızı ve telefonunuzu kaydedin' }).click();
  await expect(page.getByText('Adınız ve telefonunuz kaydedildi.')).toBeVisible(bekle);
  await expect(menu(page).getByRole('link', { name: /^Hesabım .*Deneme$/ })).toBeVisible(bekle);
  await soyad.fill(eski);
  await page.getByRole('button', { name: 'Adınızı ve telefonunuzu kaydedin' }).click();

  await page.getByRole('button', { name: 'Diğer cihazlardan çıkın' }).click();
  await expect(page.getByText(/^Diğer cihazlardaki oturumlarınız kapandı/)).toBeVisible(bekle);
  await diger.reload();
  await expect(diger.getByRole('button', { name: 'Giriş yapın' })).toBeVisible(bekle);
  await page.reload();
  await expect(soyad).toBeVisible(bekle);
  await digerBaglam.close();
});
