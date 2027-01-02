/**
 * Kabul cümlesi: Aday sayfası panelin içindeyken de yarım not sorulmadan silinmez.
 * Modül iki türlü bağlanır: kendi tarayıcı geçmişiyle ve panelin gezinme köprüsüyle. İkisi de sınanır.
 */
import { expect, test, type Page } from '@playwright/test';
import { adimaGit } from './akisYardimci';
import { evSahibiniBaslat, type EvSahibi } from '../ev-sahibi/sunucu';

let evSahibi: EvSahibi;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  evSahibi = await evSahibiniBaslat();
});
test.afterAll(async () => {
  await evSahibi?.kapat();
});

/** Modülü panelin yaptığı gibi köprüyle yeniden bağlar. Adresin sahibi artık sayfadır. */
const kopruyleBagla = (page: Page) =>
  page.evaluate(async () => {
    const pencere = window as unknown as { modul: { kaldir(): void; hazir: Promise<void> } };
    pencere.modul.kaldir();
    const yol = '/modul/crm-modulu.js';
    const { crmModulunuBagla } = (await import(yol)) as {
      crmModulunuBagla: (oge: HTMLElement | null, secenek: object) => typeof pencere.modul;
    };
    const dinleyiciler = new Set<() => void>();
    const haberVer = () => dinleyiciler.forEach((dinleyici) => dinleyici());
    window.addEventListener('popstate', haberVer);
    pencere.modul = crmModulunuBagla(document.getElementById('kok'), {
      tabanYol: '/crm',
      ortaklikYolu: '/ortaklik',
      ornekVeri: true,
      gezinme: {
        adres: () => `${location.pathname}${location.search}${location.hash}`,
        git: (adres: string, { degistir }: { degistir: boolean }) => {
          history[degistir ? 'replaceState' : 'pushState'](null, '', adres);
          queueMicrotask(haberVer);
        },
        adimAt: (adim: number) => history.go(adim),
        dinle: (dinleyici: () => void) => {
          dinleyiciler.add(dinleyici);
          return () => dinleyiciler.delete(dinleyici);
        },
      },
    });
    await pencere.modul.hazir;
  });

for (const koprulu of [false, true]) {
  test(`${koprulu ? 'köprülü' : 'kendi geçmişiyle'} modülde yarım not korunur`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'operasyon'));
    await page.goto(`${evSahibi.adres}/crm/adaylar/ADY-0002`);
    if (koprulu) await kopruyleBagla(page);
    const not = page.getByRole('textbox', { name: 'Not', exact: true });
    const baslik = page.locator('[data-parca="adim"] h2').first();
    await expect(baslik).toHaveText('Adayı arayın', { timeout: 30_000 });
    // Geri düğmesi önce önceki adıma döner. Aday değişmez.
    await adimaGit(page, 'sonuc');
    await adimaGit(page, 'not');
    await page.evaluate(() => history.back());
    await expect(baslik).toHaveText('Sonucu seçin');
    await page.evaluate(() => history.back());
    await expect(baslik).toHaveText('Adayı arayın');
    await expect(page).toHaveURL(/ADY-0002$/);
    await page.getByRole('link', { name: /^Sıradaki aday/ }).click();
    await expect(page).not.toHaveURL(/ADY-0002/);
    await expect(baslik).toHaveText('Adayı arayın');
    await adimaGit(page, 'not');
    await not.fill('Yarım kalan not');
    // Adım değişimi soru açmaz. Kişi ilk adıma geri döner, yazı kalır.
    await page.evaluate(() => history.back());
    await expect(baslik).toHaveText('Adayı arayın');
    const adres = page.url();

    const pencere = page.getByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' });
    const kal = pencere.getByRole('button', { name: 'Sayfada kalın' });
    // Kişi önce sayfadaki bağlantıya, sonra tarayıcının geri düğmesine basar.
    await page.getByRole('link', { name: /^Sıradaki aday/ }).click();
    await kal.click();
    await expect(pencere).toBeHidden();
    await expect(page).toHaveURL(adres);
    await page.evaluate(() => history.back());
    await kal.click();
    await expect(pencere).toBeHidden();
    await expect(page).toHaveURL(adres);
    await adimaGit(page, 'not');
    await expect(not).toHaveValue('Yarım kalan not');
    await page.evaluate(() => history.back());
    await expect(baslik).toHaveText('Adayı arayın');

    await page.evaluate(() => history.back());
    await pencere.getByRole('button', { name: 'Kaydetmeden çıkın' }).click();
    await expect(page).toHaveURL(/ADY-0002/);
    await adimaGit(page, 'not');
    await expect(not).toHaveValue('');

    // Kaydedip geçen kişiye soru sorulmaz.
    await not.fill('Arandı.');
    await page.getByRole('button', { name: 'Kaydedin ve sıradaki adaya geçin' }).click();
    await expect(page.locator('[data-parca="gecis-sonucu"]')).toBeVisible();
    await expect(pencere).toBeHidden();
    await expect(page).not.toHaveURL(/ADY-0002/);
  });
}
