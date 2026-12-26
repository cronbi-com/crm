/**
 * Kabul cümlesi: Kullanıcı telefonda alt menünün 2. ve 3. yerini kendisi seçer.
 * "Bugün" ve "Daha fazla" yerinde kalır. Masaüstünde bu ayar görünmez.
 */
import { expect, test, type Page } from '@playwright/test';
import { ac, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

test.describe.configure({ timeout: 90_000 });

/** Ortadaki artı düğmesi sekme değildir. Görünen adı yoktur, bu yüzden sayılmaz. */
const sekmeler = (page: Page) =>
  page
    .locator('[data-kabuk-cubugu="alt"] li > *:not([href$="/crm/hizli-kayit"])')
    .locator('> span:last-child');

async function sec(page: Page, yer: string, ekran: string): Promise<void> {
  await page.getByRole('combobox', { name: yer }).click();
  const secenek = page.locator(`.ant-select-item-option[title="${ekran}"]:visible`);
  // Uzun liste kendi içinde kayar. Görünmeyen seçenek kaydırınca çizilir.
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(1);
  await expect(async () => {
    await page.locator('.ant-select-dropdown:visible').hover();
    if ((await secenek.count()) === 0) await page.mouse.wheel(0, 120);
    await expect(secenek).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 15_000 });
  await secenek.click();
}

for (const boyut of [
  { width: 320, height: 480 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`${boyut.width} × ${boyut.height}: kullanıcı alt menüyü değiştirir`, async ({ page }) => {
    await ac(page, '/', { rol: 'ortak', genislik: boyut });
    await expect(sekmeler(page)).toHaveText(['Bugün', 'Adaylar', 'Fırsatlar', 'Daha fazla']);
    await page.getByRole('button', { name: /^Daha fazla/ }).click();
    await page.getByRole('button', { name: 'Alt menüyü değiştirin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Alt menünüz' });
    await expect(pencere).toBeVisible();
    // Ana düğme kısa ekranda da kaydırmadan görünür.
    await expect(pencere.getByRole('button', { name: 'Alt menüyü kaydedin' })).toBeInViewport({
      ratio: 1,
    });
    await sec(page, '2. yer', 'Görevler');
    await sec(page, '3. yer', 'Destek talepleri');
    // Tekerlek arkadaki sayfayı da kaydırır. Sayfa başa alınır, düğmesi yapışkan başlığın altında kalmaz.
    await page.evaluate(() => window.scrollTo(0, 0));
    await axeDenetle(page);
    await pencere.getByRole('button', { name: 'Alt menüyü kaydedin' }).click();
    await expect(pencere.getByText('Alt menünüz değişti.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pencere).toBeHidden();
    await expect(sekmeler(page)).toHaveText([
      'Bugün',
      'Görevler',
      'Destek talepleri',
      'Daha fazla',
    ]);
    await yerlesimiDenetle(page);
    // Uzun ad sekmesinden taşmaz.
    const tasan = await sekmeler(page).evaluateAll(
      (adlar) =>
        adlar.filter((ad) => {
          const kap = ad.parentElement?.getBoundingClientRect();
          const kutu = ad.getBoundingClientRect();
          return (
            !kap ||
            kutu.left < kap.left - 1 ||
            kutu.right > kap.right + 1 ||
            kutu.bottom > kap.bottom + 1
          );
        }).length,
    );
    expect(tasan).toBe(0);
    await page.getByRole('link', { name: 'Görevler', exact: true }).click();
    await expect(page).toHaveURL(/\/crm\/gorevler/);
    await expect(page.getByRole('link', { name: 'Görevler', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
}

test('masaüstünde alt menü ve ayarı yoktur', async ({ page }) => {
  await ac(page, '/', { rol: 'ortak', genislik: { width: 1280, height: 800 } });
  await expect(page.locator('[data-kabuk-cubugu="alt"]')).toHaveCount(0);
  await expect(page.getByText('Alt menüyü değiştirin')).toHaveCount(0);
});
