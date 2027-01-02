import { expect, test, type Page } from '@playwright/test';
import { adimaGit, kaynagiAc } from './e2e/akisYardimci';
import { BASLIK_BEKLEME, yatayTasma } from './yardimci';

/**
 * Kabul cümlesi: Yönetici telefonda fırsatı başka temsilciye devreder. Kişi, kurum ve görev tablosunda toplu iş yapar.
 * Ctrl+K penceresi son açılan kayıtları gösterir ve kayıt türü seçtirir. Uzun geçmiş düğmeyle açılır.
 */
async function ac(page: Page, yol: string, genislik = 320, yukseklik = 640) {
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'sahip'));
  await page.setViewportSize({ width: genislik, height: yukseklik });
  await page.goto(yol);
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
}
const resim = (ad: string, genislik = 320) => `test-results/gemini-${ad}-${String(genislik)}.png`;

test('320 genişlikte fırsat sayfasından fırsat devredilir', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0002');
  // Fırsat sayfası adımlıdır. Satış temsilcisi "Aşama" adımının yanında durur.
  await adimaGit(page, 'asama');
  const secim = page.getByRole('combobox', { name: 'Satış temsilcisini seçin' });
  await secim.scrollIntoViewIfNeeded();
  await secim.click();
  await page
    .locator('.ant-select-item-option:not(.ant-select-item-option-selected)')
    .first()
    .click();
  await expect(page.getByText('Satış temsilcisini değiştirdiniz.')).toBeVisible();
  await secim.scrollIntoViewIfNeeded();
  await page.screenshot({ path: resim('firsat-devir') });
  expect(await yatayTasma(page)).toBeNull();
});

for (const [yol, islem, baslik, dugme] of [
  ['firsatlar', 'Devredin', 'Fırsatları devredin', '1 fırsatı devredin'],
  ['kisiler', 'Devredin', 'Kişileri devredin', '1 kişiyi devredin'],
  ['kurumlar', 'Devredin', 'Kurumları devredin', '1 kurumu devredin'],
  ['gorevler', 'Devredin', 'Görevleri devredin', '1 görevi devredin'],
  ['gorevler', 'Günü değiştirin', 'Görevlerin gününü değiştirin', '1 görevin gününü değiştirin'],
  ['gorevler', 'Tamamlayın', 'Görevleri tamamlayın', '1 görevi tamamlayın'],
] as const) {
  test(`320 genişlikte ${yol} tablosunda toplu iş: ${islem}`, async ({ page }) => {
    await ac(page, `/crm/${yol}?gorunum=tablo`);
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await page.getByRole('button', { name: 'Kayıt seçin' }).click();
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await page
      .getByRole('checkbox', { name: /^Seçin: / })
      .first()
      .check();
    const dugmeler = page.getByRole('button', { name: islem, exact: true });
    expect((await dugmeler.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(await yatayTasma(page), 'seçimde yatay taşma olmamalı').toBeNull();
    await dugmeler.click();
    const pencere = page.getByRole('dialog', { name: baslik });
    await expect(pencere).toBeVisible();
    if (islem === 'Devredin') {
      await pencere.getByRole('combobox', { name: 'Yeni temsilci' }).click();
      await page.locator('.ant-select-item-option').nth(1).click();
    } else if (islem === 'Günü değiştirin') {
      const kutu = pencere.getByLabel('Yeni gün');
      await kutu.click();
      await page.locator('.ant-picker-now-btn').click();
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: resim(`${yol}-${islem.split(' ')[0] ?? ''}`) });
    expect(await yatayTasma(page), 'pencerede yatay taşma olmamalı').toBeNull();
    await pencere.getByRole('button', { name: dugme }).click();
    await expect(page.getByRole('region', { name: 'Toplu işlemin sonucu' })).toBeVisible();
    expect(await yatayTasma(page), 'sonuçta yatay taşma olmamalı').toBeNull();
  });
}

for (const [genislik, yukseklik] of [
  [320, 640],
  [1280, 800],
] as const) {
  test(`${String(genislik)} genişlikte Ctrl+K son kayıtları ve türü gösterir`, async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002', genislik, yukseklik);
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await page.keyboard.press('Control+K');
    const pencere = page.getByRole('dialog');
    // Pencerenin kodu ilk açılışta iner. Sayım içerik gelince başlar.
    await expect(pencere.getByText('Ara', { exact: true })).toBeVisible({
      timeout: BASLIK_BEKLEME,
    });
    const son = pencere.getByRole('region', { name: 'Son açtığınız kayıtlar' });
    await expect(son.getByRole('link').first()).toBeVisible();
    await pencere.getByText('Ara', { exact: true }).click();
    const turler = pencere.getByRole('group', { name: 'Hangi kaydı aradığınızı seçin' });
    await expect(turler.getByRole('radio')).toHaveCount(6);
    await page.screenshot({ path: resim('ctrl-k', genislik) });
    expect(await yatayTasma(page)).toBeNull();
    // Ok tuşu türü değiştirir. Aramada yalnız o tür çıkar.
    await turler.getByRole('radio', { name: 'Hepsi' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(turler.getByRole('radio', { name: 'Aday' })).toBeChecked();
    await turler.getByRole('radio', { name: 'Kurum' }).check({ force: true });
    const kutu = pencere.getByRole('combobox').or(pencere.getByRole('textbox')).first();
    await kutu.fill('akın');
    await expect(page.locator('.ant-cascader-menu-item').first()).toContainText('Kurum');
    await page.screenshot({ path: resim('ctrl-k-tur', genislik) });
    await kutu.press('Enter');
    await expect(page).toHaveURL(/\/crm\/kurumlar\//);
  });
}

test('320 genişlikte uzun geçmiş düğmeyle açılır, yer ve odak korunur', async ({ page }) => {
  await ac(page, '/crm/kurumlar');
  let bulundu = false;
  for (const kod of ['KRM-0001', 'KRM-0002', 'KRM-0003', 'KRM-0004']) {
    await page.goto(`/crm/kurumlar/${kod}`);
    const bolum = page.getByRole('region', { name: 'Geçmiş' });
    await expect(bolum).toBeVisible({ timeout: BASLIK_BEKLEME });
    const dugme = bolum.getByRole('button', { name: 'Daha fazla gösterin' });
    if ((await dugme.count()) === 0) continue;
    bulundu = true;
    await expect(bolum.locator('[data-kod]')).toHaveCount(5);
    await dugme.scrollIntoViewIfNeeded();
    await page.screenshot({ path: resim('gecmis') });
    const once = await page.evaluate(() => window.scrollY);
    await dugme.click();
    await expect(bolum.locator('[data-kod]').nth(5)).toBeFocused();
    await expect(bolum.locator('[data-kod]').nth(5)).toBeInViewport();
    const sonra = await page.evaluate(() => window.scrollY);
    expect(Math.abs(sonra - once), 'sayfa sıçramamalı').toBeLessThan(400);
    await page.screenshot({ path: resim('gecmis-acik') });
    break;
  }
  expect(bulundu, 'örnek veride uzun geçmişli kurum olmalı').toBe(true);
});

test('adayın e-postası tablodan ve bilgi kartından izlenen ekrana gider', async ({ page }) => {
  await ac(page, '/crm/adaylar?gorunum=tablo', 1440, 900);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await page.goto('/crm/adaylar/ADY-0001');
  // Aday bilgileri "Gerekirse bakın" altında kapalı başlar.
  await expect(page.locator('[data-kaynak="bilgiler"]')).toBeVisible({ timeout: BASLIK_BEKLEME });
  await kaynagiAc(page, 'bilgiler');
  const baglanti = page.locator('dl a[href$="/crm/adaylar/ADY-0001/eposta"]');
  await expect(baglanti).toBeVisible({ timeout: BASLIK_BEKLEME });
  await baglanti.click();
  await expect(page).toHaveURL(/\/crm\/adaylar\/ADY-0001\/eposta$/);
});
