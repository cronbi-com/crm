import { expect, test, type Page } from '@playwright/test';
import { BASLIK_BEKLEME, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi: Müşteri desteği telefonda güne taleplerle başlar. Talebi üstlenir ve yanıtlar.
 * Fırsatı yalnız okur. Satış toplamını, hakedişi ve göremediği ekranı menüde görmez.
 */
test.use({ viewport: { width: 320, height: 640 } });

async function ac(page: Page, yol: string): Promise<void> {
  await page.goto(yol);
  await expect(page.locator('h1')).toBeVisible({ timeout: BASLIK_BEKLEME });
}

const resim = (page: Page, ad: string) =>
  page.screenshot({
    path: `test-results/destek-rolu-${ad}-${test.info().project.name}.png`,
    fullPage: true,
  });

test.describe('müşteri desteği rolü, 320 piksel', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'destek'));
  });

  test('gün talepler bölümüyle başlar, satış ve para bölümü yoktur', async ({ page }) => {
    await ac(page, '/');
    const sekmeler = page.getByRole('navigation', { name: 'Ana sekmeler' });
    await expect(sekmeler).toContainText('Destek talepleri');
    await expect(sekmeler).toContainText('Görevler');
    await expect(page.getByRole('heading', { name: 'Bugün para' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Yeni gelenler' })).toHaveCount(0);
    expect(await yatayTasma(page)).toBeNull();
    await resim(page, 'bugun');
  });

  test('genel özet destek rakamlarını gösterir, tutar göstermez', async ({ page }) => {
    await ac(page, '/dashboard');
    await expect(page.getByText('Üzerinizdeki talepler')).toBeVisible({ timeout: BASLIK_BEKLEME });
    await expect(page.getByText('Günü gelen görevleriniz')).toBeVisible();
    await expect(page.locator('main')).not.toContainText('₺');
    expect(await yatayTasma(page)).toBeNull();
    await resim(page, 'ozet');
  });

  test('menüde destek ekranları önce gelir, göremediği ekran yer almaz', async ({ page }) => {
    await ac(page, '/crm/destek');
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const menu = page.getByRole('navigation', { name: 'Diğer sayfalar' });
    await expect(menu.getByRole('link', { name: 'Destek raporu' })).toBeVisible();
    const adlar = await menu.getByRole('link').allTextContents();
    expect(adlar.findIndex((a) => a.includes('Destek raporu'))).toBeLessThan(
      adlar.findIndex((a) => a.includes('Fırsatlar')),
    );
    for (const ad of ['Hakediş', 'Satış raporu', 'Kullanıcılar', 'Denetim kaydı', 'Ödemeler']) {
      await expect(menu.getByRole('link', { name: ad, exact: true })).toHaveCount(0);
    }
    expect(await yatayTasma(page)).toBeNull();
    await resim(page, 'menu');
    // Bu rolün tek ayarı hazır yanıtlardır.
    await menu.getByRole('link', { name: 'Ayarlar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Ayarlar');
    const ayarlar = page.locator('main li').getByRole('link');
    await expect(ayarlar).toHaveCount(1);
    await expect(ayarlar).toContainText('Hazır yanıtlar');
    expect(await yatayTasma(page)).toBeNull();
  });

  test('sorumlusu olmayan talebi üstlenir', async ({ page }) => {
    await ac(page, '/crm/destek/TLP-0003');
    await page.getByRole('button', { name: 'Üzerime alın' }).click();
    await expect(page.getByRole('button', { name: 'Üzerime alın' })).toHaveCount(0);
    await expect(page.locator('main')).toContainText('Derya Acar');
    expect(await yatayTasma(page)).toBeNull();
    await resim(page, 'talep');
  });

  test('fırsatı okur, aşamayı değiştiremez ve toplam tutar görmez', async ({ page }) => {
    await ac(page, '/crm/firsatlar/FRS-0002');
    await expect(
      page.getByText('Fırsatı değiştiremezsiniz. Not, görev ve dosya ekleyebilirsiniz.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kaybedildi yapın' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bilgileri düzenleyin' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Görev ekleyin' }).first()).toBeVisible();
    expect(await yatayTasma(page)).toBeNull();
    await resim(page, 'firsat');

    await ac(page, '/crm/firsatlar');
    // Önce kartlar gelir. Boş panoda toplam aramak hiçbir şeyi kanıtlamaz.
    await expect(
      page.getByRole('link', { name: 'Demirtaş Lojistik başlangıç paketi', exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/toplam/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Yeni fırsat ekleyin' })).toHaveCount(0);
    expect(await yatayTasma(page)).toBeNull();
    await resim(page, 'firsatlar');
  });

  test('adresi yazarsa göremediği ekranda izin cümlesini okur', async ({ page }) => {
    await ac(page, '/crm/raporlar');
    await expect(page.locator('main')).toContainText(/izniniz yok|göremezsiniz/);
    await expect(page.locator('main')).not.toContainText('₺');
    await resim(page, 'rapor');
    await ac(page, '/hakedis');
    await expect(page.locator('main')).toContainText('Bu sayfayı görme izniniz yok.');
    await expect(page.locator('main')).not.toContainText('₺');
    await resim(page, 'hakedis');
    await ac(page, '/crm/adaylar/ice-aktar');
    await expect(page.getByText('Dosyadan kayıt ekleyemezsiniz.')).toBeVisible();
    expect(await yatayTasma(page)).toBeNull();
  });
});
