import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { odakDegerlendir } from '../../src/tasarim/odak/degerlendir';
import { GENISLIKLER } from '../genislikler';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Kabul cümlesi:
 * Kullanıcı kime soracağını, sık sorulan soruların numaralı cevaplarını
 * ve iletişim yollarını bir bakışta görür.
 *
 * Sorular her rol için aynıdır. İletişim kişileri backend'den gelir ve projeye özeldir.
 * Adresi girilmemiş kişide bağlantı yoktur. Ekran backend'in cümlesini gösterir.
 */

const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AGIR_ETKILER = new Set(['serious', 'critical']);
type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const UC_GENISLIK = GENISLIKLER.filter((g) => g.ad === '320' || g.ad === 'masaustu');
const DIGER_ROLLER = ['sahip', 'muhasebe', 'operasyon', 'ag-lideri'] as const;

// Geliştirme sunucusu sayfayı tembel yükler. Yüklü makinede açılış yavaş olabilir.
test.beforeEach(() => {
  test.slow();
});

async function yardimiAc(page: Page, rol: string, genislik: { width: number; height: number }) {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await page.goto('/yardim');
  // Sayfa tembel yüklenir. Soğuk açılışta biraz daha beklenir.
  await expect(page.locator('h1')).toHaveText('Yardım', { timeout: 30_000 });
}

for (const genislik of GENISLIKLER) {
  test(`ortak ${genislik.ad}: yardım ekranı bir bakışta okunur`, async ({ page }) => {
    await yardimiAc(page, 'ortak', genislik);
    await expect(page.locator('h1')).toHaveCount(1);

    const koyu = page.locator('[data-katalog="cevap-bolumu"]');
    await expect(koyu).toHaveCount(1);
    await expect(koyu).toContainText('Ödeme ve fatura sorularınızı muhasebe ekibine sorun.');
    await expect(koyu).toContainText('Diğer sorularınızı operasyon ekibine sorun.');

    await expect(
      page.getByRole('heading', { level: 2, name: 'Kime sorabilirsiniz' }),
    ).toBeVisible();
    // Kişileri backend verir. Ekran adreslerin örnek olduğunu ayrıca yazmaz.
    const kisiler = page.locator('[data-bolum="kisiler"] ul > li');
    await expect(kisiler).toHaveCount(3);
    await expect(kisiler.nth(0)).toContainText('Bu konuya Elif Aksoy bakar.');
    await expect(kisiler.nth(0)).toContainText('E-posta adresi: muhasebe@ornek.test');
    await expect(kisiler.nth(2)).toContainText('İşletme sahibine e-posta yazın');
    await expect(page.getByText('Bu iletişim adresleri örnektir.')).toHaveCount(0);

    await expect(
      page.getByRole('heading', { level: 2, name: 'Sık sorulan sorular' }),
    ).toBeVisible();
    const ogeler = page.locator('[data-bolum="sss"] ol > li');
    const sayi = await ogeler.count();
    expect(sayi).toBeGreaterThanOrEqual(5);
    for (let sira = 0; sira < sayi; sira += 1) {
      await expect(ogeler.nth(sira)).toContainText(`${sira + 1}.`);
    }

    const mailtolar = page.locator('a[href^="mailto:"]');
    await expect(mailtolar).toHaveCount(3);
    await expect(mailtolar.first()).toHaveAttribute('href', 'mailto:muhasebe@ornek.test');
    await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveCount(1);
    await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveText('Muhasebeye e-posta yazın');

    expect(await yatayTasma(page), 'yatay taşma olmamalı').toBeNull();
    expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
    expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
  });
}

for (const genislik of UC_GENISLIK) {
  test(`ortak ${genislik.ad}: axe ciddi ihlal bulmaz`, async ({ page }) => {
    await yardimiAc(page, 'ortak', genislik);
    await hareketBitsin(page);
    const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
      .withTags(ETIKETLER)
      .analyze();
    const agir = sonuc.violations
      .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
      .map((ihlal) => ({ kural: ihlal.id, ogeler: ihlal.nodes.map((n) => n.target.join(' ')) }));
    expect(agir).toEqual([]);
  });
}

/**
 * Segika projesinde işletme sahibinin adresi girilmemiştir. Proje alan adından gelir.
 * Geliştirme sunucusu `segika.localhost` adını da aynı porttan sunar.
 */
const SEGIKA = `http://segika.localhost:${process.env.E2E_PORT ?? 5601}`;

test('Segika ortağı 320: adresi girilmemiş kişide bağlantı yerine cümle görür', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'ortak'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(`${SEGIKA}/yardim`);
  await expect(page.locator('h1')).toHaveText('Yardım', { timeout: 30_000 });
  const kisiler = page.locator('[data-bolum="kisiler"] ul > li');
  await expect(kisiler).toHaveCount(3);
  // Segika'nın adresleri İstoç'un adreslerinden farklıdır.
  const mailtolar = page.locator('a[href^="mailto:"]');
  await expect(mailtolar).toHaveCount(2);
  await expect(mailtolar.nth(0)).toHaveAttribute('href', 'mailto:muhasebe@segika.ornek.test');
  await expect(mailtolar.nth(1)).toHaveAttribute('href', 'mailto:destek@segika.ornek.test');
  await expect(kisiler.nth(0)).toContainText('Bu konuya Segika muhasebe ekibi bakar.');
  await expect(kisiler.nth(1)).toContainText('Bu konuya operasyon ekibi bakar.');
  // İşletme sahibinin adresi girilmemiştir. Bağlantı ve boş adres satırı yoktur.
  const sahip = page.locator('[data-kisi="sahip"]');
  await expect(sahip).toHaveAttribute('data-ayarli', 'hayir');
  await expect(sahip).toContainText(
    'Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer.',
  );
  await expect(sahip.locator('a')).toHaveCount(0);
  await expect(sahip).not.toContainText('E-posta adresi:');
  await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveCount(1);
  await expect(page.locator('[data-katalog="ana-dugme"]')).toHaveText('Muhasebeye e-posta yazın');
  expect(await yatayTasma(page), 'yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
  await hareketBitsin(page);
  const sonuc = await new AxeBuilder({ page: page as unknown as AxeSayfasi })
    .withTags(ETIKETLER)
    .analyze();
  expect(
    sonuc.violations
      .filter((ihlal) => AGIR_ETKILER.has(ihlal.impact ?? ''))
      .map((ihlal) => ihlal.id),
  ).toEqual([]);
});

test('Segika işletme sahibi 320: girilmemiş adresi nerede gireceğini okur', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sp-ornek-rol', 'sahip'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(`${SEGIKA}/yardim`);
  await expect(page.locator('h1')).toHaveText('Yardım', { timeout: 30_000 });
  await expect(page.locator('[data-kisi="sahip"]')).toContainText(
    'Bu e-posta adresi henüz girilmedi. Adresi “Yardım ekranındaki kişiler” ekranında girin.',
  );
  expect(await yatayTasma(page)).toBeNull();
});

test('ortak 320: Ödemelerim bağlantısı açılır ve geri dönülür', async ({ page }) => {
  await yardimiAc(page, 'ortak', GENISLIKLER[0]);
  await page.getByRole('link', { name: 'Ödemelerim sayfasını açın' }).click();
  await expect(page).toHaveURL(/\/odemeler$/);
  await expect(page.locator('h1')).toHaveText('Ödemelerim', { timeout: 15_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/yardim$/);
  await expect(page.locator('h1')).toHaveText('Yardım');
});

for (const genislik of UC_GENISLIK) {
  test(`ortak ${genislik.ad}: Tab iletişim eylemine ulaşır ve alt çizgi görünür`, async ({
    page,
  }) => {
    await yardimiAc(page, 'ortak', genislik);
    let bulundu = false;
    for (let i = 0; i < 40 && !bulundu; i += 1) {
      await page.keyboard.press('Tab');
      bulundu = await page.evaluate(
        () => document.activeElement?.getAttribute('href') === 'mailto:muhasebe@ornek.test',
      );
    }
    expect(bulundu, 'Tab muhasebe eylemine ulaşmalı').toBe(true);
    const olcum = await page.evaluate(() => {
      const oge = document.activeElement as Element;
      const stil = getComputedStyle(oge);
      return {
        outlineStyle: stil.outlineStyle,
        outlineWidth: stil.outlineWidth,
        boxShadow: stil.boxShadow,
        klavyeModu: document.documentElement.getAttribute('data-klavye') === 'acik',
        forcedColors: matchMedia('(forced-colors: active)').matches,
      };
    });
    expect(olcum.klavyeModu).toBe(true);
    expect(odakDegerlendir(olcum).sorunlar).toEqual([]);
  });
}

for (const rol of DIGER_ROLLER) {
  for (const genislik of UC_GENISLIK) {
    test(`${rol} ${genislik.ad}: yardım ekranı açılır`, async ({ page }) => {
      await yardimiAc(page, rol, genislik);
      await expect(page.locator('[data-katalog="cevap-bolumu"]')).toContainText(
        'muhasebe ekibine sorun',
      );
      await expect(page.locator('[data-bolum="sss"] ol > li').first()).toBeVisible();
      await expect(page.locator('a[href^="mailto:"]')).toHaveCount(3);
      expect(await yatayTasma(page)).toBeNull();
    });
  }
}
