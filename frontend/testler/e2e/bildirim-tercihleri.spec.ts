/**
 * Kabul cümlesi: Kullanıcı bildirimlerinin e-postayla ve anlık bildirimle de gelmesini kendisi seçer.
 * İki kutu her türde yan yanadır ve boş başlar. Kutular klavyeyle de işaretlenir.
 */
import { expect, test } from '@playwright/test';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`bildirim yolları ayrı seçilir ve kaydedilir: ${genislik.ad}`, async ({
    page,
    browserName,
  }, bilgi) => {
    await ac(page, '/crm/bildirimler', { rol: 'ortak', genislik });
    const liste = page.getByRole('list', { name: 'Bildirim türleri' });
    await expect(liste.getByRole('group')).toHaveCount(6);
    await expect(liste.getByRole('checkbox', { checked: true })).toHaveCount(0);
    const kaydet = page.getByRole('button', { name: 'Tercihleri kaydedin' });
    await expect(kaydet).toBeDisabled();

    const atama = liste.getByRole('group', { name: 'Atama' });
    const eposta = atama.getByRole('checkbox', { name: 'E-posta' });
    const anlik = atama.getByRole('checkbox', { name: 'Anlık bildirim' });
    // İki kutu aynı satırdadır.
    const [sol, sag] = [await eposta.boundingBox(), await anlik.boundingBox()];
    expect(Math.abs((sol?.y ?? 0) - (sag?.y ?? 99))).toBeLessThan(2);
    expect(sag?.x ?? 0).toBeGreaterThan(sol?.x ?? 0);

    await atama.getByText('E-posta').click();
    await expect(eposta).toBeChecked();
    // Safari tıklanan kutuya odak vermez ve kutulara Alt+Tab ile gider.
    await eposta.focus();
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(anlik).toBeFocused();
    await page.keyboard.press('Space');
    await expect(anlik).toBeChecked();
    // Bu örnekte hiçbir cihaz açık değildir. Ekran sıradaki adımı söyler.
    await expect(page.getByText('Anlık bildirim hiçbir cihazınızda açık değil.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Anlık bildirim' })).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`sayfa-${genislik.ad}.png`), fullPage: true });
    await liste.screenshot({ path: bilgi.outputPath(`tercih-${genislik.ad}.png`) });

    await kaydet.click();
    await expect(page.getByText('Bildirim tercihlerinizi kaydettiniz.')).toBeVisible();
    await expect(eposta).toBeChecked();
    await expect(anlik).toBeChecked();
    await expect(kaydet).toBeDisabled();
  });
}
