/**
 * Kabul cümlesi: Satış ekibi aday, kurum ve fırsat listesini il, ilçe ve iş merkezine göre süzer.
 * İSTOÇ'taki bütün kayıtlar tek listede görünür. Seçim adreste kalır.
 */
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { ac, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

const MASAUSTU = { width: 1280, height: 800 };
const TELEFON = { width: 320, height: 568 };
const YARIM_BAGLANTI = 'a[href$="bildirimler"]';
const KLASOR = 'test-results/bolge';

const pencere = (page: Page) => page.getByRole('dialog', { name: 'Bölge' });
const dugme = (page: Page) => page.locator('main').getByRole('button', { name: /^Bölge/ });
const etkin = (page: Page) => page.getByRole('region', { name: 'Etkin filtre ve sıralama' });
const uygula = (page: Page) => pencere(page).locator('[data-parca="uygula"]');

async function secenekSec(page: Page, etiket: string, ara: string, ad: string) {
  const kutu = pencere(page).getByRole('combobox', { name: etiket, exact: true });
  await kutu.click();
  await kutu.fill(ara);
  await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
    .filter({ hasText: ad })
    .click();
}
async function sayiyiBekle(page: Page, sayi: number) {
  await expect(uygula(page)).toHaveText(`${sayi} kaydı gösterin`, { timeout: 20_000 });
}

/** Pencere kapandı mı? Yavaş makinede kapanış hareketi uzun sürebilir. Bu yüzden önce hareket biter. */
async function kapansin(page: Page) {
  await hareketBitsin(page);
  await expect(pencere(page)).toBeHidden();
}

test.describe.configure({ timeout: 90_000 });

for (const { yol, sayi } of [
  { yol: '/crm/adaylar', sayi: 3 },
  { yol: '/crm/kurumlar', sayi: 2 },
  { yol: '/crm/firsatlar?gorunum=tablo', sayi: null },
]) {
  test(`${yol}: il, ilçe ve iş merkezi seçilir, yenilenince ve geri tuşunda kalır`, async ({
    page,
  }) => {
    await ac(page, yol, { genislik: MASAUSTU });
    await dugme(page).click();
    await secenekSec(page, 'Şehir', 'istanbul', 'İstanbul');
    await secenekSec(page, 'İlçe', 'bagcilar', 'Bağcılar');
    await page.keyboard.press('Escape');
    await expect(pencere(page)).toBeVisible();
    await pencere(page)
      .getByRole('button', { name: /^İSTOÇ/ })
      .click();
    if (sayi !== null) await sayiyiBekle(page, sayi);
    await expect(uygula(page)).toHaveText(/^[1-9]\d* kaydı gösterin$/, { timeout: 20_000 });
    await uygula(page).click();
    await expect(etkin(page)).toBeVisible();
    await kapansin(page);

    for (const cumle of ['Şehir: İstanbul', 'İlçe: Bağcılar', 'İş merkezi: İSTOÇ']) {
      await expect(
        etkin(page).getByRole('button', { name: `Koşulu kaldırın: ${cumle}` }),
      ).toBeVisible();
    }
    if (sayi !== null) await expect(etkin(page).getByRole('status')).toContainText(`${sayi} kayıt`);
    await expect(dugme(page)).toHaveAccessibleName('Bölge, 3 seçim etkin');
    const adres = page.url();
    expect(decodeURIComponent(adres)).toContain('İSTOÇ');

    await page.reload();
    await expect(etkin(page)).toBeVisible({ timeout: 20_000 });
    expect(page.url()).toBe(adres);

    await dugme(page).click();
    await pencere(page).getByRole('button', { name: 'Temizleyin' }).click();
    await uygula(page).click();
    await expect(etkin(page)).toBeHidden();
    await kapansin(page);
    await page.goBack();
    await expect(etkin(page).getByRole('button', { name: /İş merkezi: İSTOÇ$/ })).toBeVisible();
  });
}

test('kişi listesinde de vardır, görev listesinde yoktur', async ({ page }) => {
  await ac(page, '/crm/kisiler', { genislik: MASAUSTU });
  await expect(dugme(page)).toBeVisible();
  await ac(page, '/crm/gorevler', { genislik: MASAUSTU });
  await expect(page.locator('main').getByRole('button', { name: /^Filtre/ })).toBeVisible();
  await expect(dugme(page)).toHaveCount(0);
});

test('il değişince uymayan seçim kalkar ve ekran bunu yazar', async ({ page }) => {
  await ac(page, '/crm/adaylar', { genislik: MASAUSTU });
  await dugme(page).click();
  await pencere(page)
    .getByRole('button', { name: /^İSTOÇ/ })
    .click();
  await sayiyiBekle(page, 3);
  // Satırdaki sayı, şehir seçilince gelen sayıyla aynıdır.
  await pencere(page).getByRole('combobox', { name: 'Şehir' }).click();
  await expect(page.locator('.ant-select-item-option').filter({ hasText: 'Ankara' })).toHaveText(
    /^Ankara\s*1 kayıt$/,
  );
  await page.keyboard.press('Escape');
  await secenekSec(page, 'Şehir', 'ankara', 'Ankara');
  await expect(
    pencere(page).getByText('Ankara şehrinde olmayan seçimi kaldırdık: İSTOÇ.'),
  ).toBeVisible();
  await expect(pencere(page).getByRole('button', { name: /^OSTİM/ })).toBeVisible();
  await sayiyiBekle(page, 1);
});

const ISTOC = JSON.stringify({
  bag: 've',
  kurallar: [{ alan: 'is_merkezi', islem: 'biri', deger: ['İSTOÇ'] }],
});
// Yan menü ve kenarlar 328 pikseldir. Sınırlar içerik alanının genişliğine göre çizilir.
for (const { hal, yol, ekranlar, bolge, dosya } of [
  {
    hal: 'seçimsiz',
    yol: '/crm/adaylar',
    ekranlar: [1215, 1216, 1217, 1280, 1351, 1352, 1353, 1366, 1435, 1436, 1437],
    bolge: 1216,
    dosya: 1352,
  },
  {
    hal: 'bölge seçili',
    yol: `/crm/adaylar?filtre=${encodeURIComponent(ISTOC)}`,
    ekranlar: [1280, 1366],
    bolge: 1216,
    dosya: 1352,
  },
  {
    hal: 'bölge ve durum seçili',
    yol: `/crm/adaylar?adim=arama&filtre=${encodeURIComponent(ISTOC)}`,
    ekranlar: [1271, 1272, 1273, 1280, 1366, 1600],
    bolge: 1272,
    // Temizleme düğmesi de satırdadır. "Dosya aktarın" her genişlikte simgedir.
    dosya: Infinity,
  },
]) {
  for (const width of ekranlar) {
    test(`${width}, ${hal}: aday araçları tek satırdadır`, async ({ page }) => {
      await ac(page, yol, { genislik: { width, height: 800 } });
      const satir = page.locator('[data-parca="liste-araclari"] > div').first();
      const arac = (ad: string | RegExp) => satir.getByRole('button', { name: ad });
      const en = async (ad: string | RegExp) => (await arac(ad).boundingBox())?.width ?? 0;
      await expect(arac(/^Bölge/)).toHaveAccessibleName(
        hal === 'seçimsiz' ? 'Bölge' : 'Bölge, 1 seçim etkin',
      );
      expect((await satir.boundingBox())?.height).toBeLessThanOrEqual(48);
      // 1280 pikselde "Filtre" ve "Bölge" adını yazar. Yer dardaysa "Dosya aktarın" simgeye iner.
      expect(await en(/^Filtre/)).toBeGreaterThan(80);
      expect((await en(/^Bölge/)) > 80).toBe(width > bolge);
      expect((await en('Dosya aktarın')) > 100).toBe(width > dosya);
      await expect(arac(/^Bölge/)).toHaveAttribute('title', 'Bölge');
      await expect(arac('Dosya aktarın')).toHaveAttribute('title', 'Dosya aktarın');
    });
  }
}

// Yazı tipi her işletim sisteminde aynı eni vermez. Satırda pay yoksa bir araç alt satıra iner.
for (const yol of [
  '/crm/adaylar',
  '/crm/kurumlar',
  '/crm/firsatlar?gorunum=tablo',
  '/crm/kisiler',
]) {
  test(`${yol}: yazı yüzde 5 genişleyince de araçlar tek satırdadır`, async ({ page }) => {
    await ac(page, yol, { genislik: { width: 1024, height: 800 } });
    await expect(dugme(page)).toBeVisible();
    await page.addStyleTag({ content: '* { letter-spacing: 0.03em !important }' });
    const satir = page.locator('[data-parca="liste-araclari"] > div').first();
    const tasan: number[] = [];
    for (const width of [
      1024, 1031, 1032, 1033, 1127, 1128, 1129, 1215, 1216, 1217, 1223, 1224, 1225, 1280, 1351,
      1352, 1353, 1366, 1435, 1436, 1437,
    ]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      if (((await satir.boundingBox())?.height ?? 99) > 48) tasan.push(width);
    }
    expect(tasan).toEqual([]);
  });
}

test('etkin bölge koşuluna basınca “Bölge” penceresi açılır', async ({ page }) => {
  await ac(page, '/crm/adaylar', { genislik: MASAUSTU });
  await dugme(page).click();
  await pencere(page)
    .getByRole('button', { name: /^İSTOÇ/ })
    .click();
  await uygula(page).click();
  await expect(page.getByRole('button', { name: 'Filtre', exact: true })).toBeVisible();
  await expect(etkin(page)).toBeVisible();
  await kapansin(page);
  await etkin(page).getByRole('button', { name: 'İSTOÇ', exact: true }).click();
  await expect(pencere(page).getByRole('button', { name: /^İSTOÇ/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('320 piksel ve %200 metin: pencerede yazı kesilmez, seçim yapılır', async ({ page }) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await dugme(page).click();
  const istoc = pencere(page).getByRole('button', { name: /^İSTOÇ/ });
  await expect(istoc).toBeVisible();
  await sayiyiBekle(page, 12);
  // Projenin yazı ölçüleri pikseldir. Bu yüzden her yazının kendi boyu iki katına çıkar.
  await pencere(page).evaluate((p) => {
    const olculer = [p, ...p.querySelectorAll<HTMLElement>('*')].map((e) => {
      const { fontSize, lineHeight } = getComputedStyle(e);
      return {
        e: e as HTMLElement,
        yazi: parseFloat(fontSize) * 2,
        satir: parseFloat(lineHeight) * 2,
      };
    });
    for (const { e, yazi, satir } of olculer) {
      e.style.fontSize = `${yazi}px`;
      if (satir) e.style.lineHeight = `${satir}px`;
    }
  });
  await expect(istoc).toHaveCSS('font-size', '32px');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${KLASOR}/320x568-metin200-pencere.png` });
  const kesilen = await pencere(page).evaluate((p) =>
    [
      ...p.querySelectorAll<HTMLElement>(
        'button, label, h3, .ant-select-content, .ant-select-placeholder, .ant-select-content-value',
      ),
    ]
      .filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0)
      .map((e) => `${e.tagName} ${e.className} ${e.textContent}`),
  );
  expect(kesilen).toEqual([]);
  await istoc.scrollIntoViewIfNeeded();
  await istoc.click();
  await sayiyiBekle(page, 3);
  await uygula(page).click();
  await expect(etkin(page).getByRole('status')).toContainText('3 kayıt');
});

test('iki ilin koşulunda ayrıntılı filtre açılır', async ({ page }) => {
  const filtre = JSON.stringify({
    bag: 've',
    kurallar: [{ alan: 'sehir', islem: 'biri', deger: ['Ankara', 'İstanbul'] }],
  });
  await ac(page, `/crm/adaylar?filtre=${encodeURIComponent(filtre)}`, { genislik: MASAUSTU });
  await dugme(page).click();
  await pencere(page).getByRole('button', { name: 'Ayrıntılı filtreyi açın' }).click();
  await expect(page.getByRole('dialog', { name: 'Filtre' })).toBeVisible();
  await kapansin(page);
});

test('klavye: pencere açılır, iş merkezi seçilir ve odak düğmeye döner', async ({
  page,
  browserName,
}) => {
  await ac(page, '/crm/adaylar', { genislik: MASAUSTU });
  await expect(dugme(page)).toBeVisible();
  await dugme(page).focus();
  await page.keyboard.press('Enter');
  const istoc = pencere(page).getByRole('button', { name: /^İSTOÇ/ });
  await expect(istoc).toBeVisible();
  const ileri = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let i = 0; i < 12; i += 1) {
    if (await istoc.evaluate((e) => e === document.activeElement)) break;
    await page.keyboard.press(ileri);
  }
  await expect(istoc).toBeFocused();
  await page.keyboard.press('Space');
  await expect(istoc).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await kapansin(page);
  await expect(dugme(page)).toBeFocused();
});

for (const genislik of [TELEFON, MASAUSTU]) {
  const ad = `${genislik.width}x${genislik.height}`;
  test(`${ad}: üç dokunuşla İSTOÇ bulunur, ekran taşmaz`, async ({ page }) => {
    await ac(page, '/crm/adaylar', { genislik });
    await yerlesimiDenetle(page);
    await dugme(page).click();
    const istoc = pencere(page).getByRole('button', { name: /^İSTOÇ 3 kayıt/ });
    await expect(istoc).toBeInViewport();
    await sayiyiBekle(page, 12);
    await yerlesimiDenetle(page);
    // Yan menünün kaydırılan son bağlantısı yarım görünür. axe onu küçük hedef sayar.
    await axeDenetle(page, YARIM_BAGLANTI);
    await page.screenshot({ path: `${KLASOR}/${ad}-pencere.png` });
    await istoc.click();
    await sayiyiBekle(page, 3);
    await uygula(page).click();
    await expect(etkin(page)).toBeVisible();
    await kapansin(page);
    await expect(etkin(page).getByRole('status')).toContainText('3 kayıt');
    await yerlesimiDenetle(page);
    await axeDenetle(page, YARIM_BAGLANTI);
    await page.screenshot({ path: `${KLASOR}/${ad}-uygulandi.png` });
  });
}

test('telefonda fırsat listesinin bölgesi “Ayarlayın” bölümündedir', async ({ page }) => {
  await ac(page, '/crm/firsatlar', { genislik: TELEFON });
  await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
  await dugme(page).click();
  await expect(pencere(page).getByRole('button', { name: /^İSTOÇ/ })).toBeVisible();
  await yerlesimiDenetle(page);
});

test('aday formu ilçeyi ve iş merkezini şehre göre önerir', async ({ page }) => {
  await ac(page, '/crm/adaylar/yeni', { genislik: TELEFON });
  const kutu = (ad: string) => page.getByRole('combobox', { name: ad });
  const oneriler = page.locator(
    '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option',
  );
  await kutu('Şehir').fill('istan');
  await oneriler.filter({ hasText: 'İstanbul' }).click();
  await kutu('İlçe').fill('bagci');
  await expect(oneriler).toHaveText(['Bağcılar']);
  await oneriler.click();
  await kutu('İş merkezi').fill('o');
  await expect(oneriler.filter({ hasText: 'İSTOÇ' })).toBeVisible();
  await expect(oneriler.filter({ hasText: 'OSTİM' })).toHaveCount(0);
  await yerlesimiDenetle(page);
});

test('hızlı kayıt bölgeyi önerir, okla seçilen öneri Enter ile yazılır', async ({ page }) => {
  await ac(page, '/crm/hizli-kayit', { genislik: TELEFON });
  await page.getByRole('textbox', { name: /Telefon numarası/ }).fill('5550102030');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Diğer bilgileri yazın' }).click();
  for (const [ad, yazilan, secilen] of [
    ['Şehir', 'istan', 'İstanbul'],
    ['İlçe', 'bagci', 'Bağcılar'],
    ['İş merkezi', 'istoc', 'İSTOÇ'],
  ] as const) {
    const kutu = page.getByRole('combobox', { name: ad });
    await kutu.fill(yazilan);
    await expect(
      page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').getByTitle(secilen),
    ).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(kutu).toHaveAttribute('aria-activedescendant', /_0$/);
    await page.keyboard.press('Enter');
    await expect(kutu).toHaveValue(secilen);
    await expect(kutu).toBeFocused();
  }
  // Sözler arasındaki boşluk yazılır.
  await page.getByRole('combobox', { name: 'İş merkezi' }).fill('');
  await page.getByRole('combobox', { name: 'İş merkezi' }).pressSequentially('Yeni Han 2');
  await expect(page.getByRole('combobox', { name: 'İş merkezi' })).toHaveValue('Yeni Han 2');
  await page.getByRole('combobox', { name: 'Şehir' }).fill('Ankara');
  await expect(page.getByText(/^Ankara şehrinde olmayan seçimi kaldırdık/)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'İlçe' })).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${KLASOR}/320x568-hizli-kayit-bolge.png` });
  const en = async (ad: string, rol: 'textbox' | 'combobox') =>
    (await page.getByRole(rol, { name: ad }).boundingBox())?.width;
  expect(await en('Şehir', 'combobox')).toBe(await en('Ad ve soyad', 'textbox'));
  await yerlesimiDenetle(page);
});

test('aday ve kurum sayfasında ilçe ve iş merkezi yazar', async ({ page }) => {
  for (const yol of ['/crm/adaylar/ADY-0001', '/crm/kurumlar/KRM-0002']) {
    await ac(page, yol);
    for (const yer of ['Bağcılar', 'İSTOÇ']) {
      await expect(page.locator('dd').getByText(yer, { exact: true })).toBeVisible();
    }
    await yerlesimiDenetle(page);
  }
});

test('320 × 480: pencere ve açık şehir listesi kullanılır', async ({ page }) => {
  await ac(page, '/crm/adaylar', { genislik: { width: 320, height: 480 } });
  await dugme(page).click();
  await sayiyiBekle(page, 12);
  await expect(uygula(page)).toBeInViewport({ ratio: 1 });
  await pencere(page).getByRole('combobox', { name: 'Şehir' }).click();
  const liste = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
  await expect(liste.getByTitle('Ankara')).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${KLASOR}/320x480-sehir-listesi.png` });
  const [l, k] = await Promise.all([
    liste.boundingBox(),
    pencere(page).getByRole('combobox', { name: 'Şehir' }).boundingBox(),
  ]);
  if (!l || !k) throw new Error('Liste ya da kutu yok.');
  expect(l.y).toBeGreaterThanOrEqual(0);
  expect(l.y + l.height).toBeLessThanOrEqual(480);
  // Liste kendi kutusunu örtmez.
  expect(l.y >= k.y + k.height - 1 || l.y + l.height <= k.y + 1).toBe(true);
  await liste.getByTitle('İstanbul').click();
  await pencere(page)
    .getByRole('button', { name: /^İSTOÇ/ })
    .click();
  await sayiyiBekle(page, 3);
  await uygula(page).click();
  await expect(etkin(page).getByRole('status')).toContainText('3 kayıt');
});

for (const yol of ['/crm/adaylar/yeni', '/crm/kurumlar/yeni']) {
  test(`${yol}: formda şehir değişince uymayan yerler kalkar`, async ({ page }) => {
    await ac(page, yol, { genislik: MASAUSTU });
    const kutu = (ad: string) => page.getByRole('combobox', { name: new RegExp(`^${ad}`) });
    await kutu('Şehir').fill('İstanbul');
    await kutu('İlçe').fill('Bağcılar');
    await kutu('İş merkezi').fill('İSTOÇ');
    await kutu('Şehir').fill('ankar');
    await page.locator('.ant-select-item-option').getByText('Ankara', { exact: true }).click();
    await expect(kutu('İlçe')).toHaveValue('');
    await expect(kutu('İş merkezi')).toHaveValue('');
    const cumle = page.getByText('Ankara şehrinde olmayan seçimi kaldırdık: Bağcılar, İSTOÇ.');
    await expect(cumle).toHaveAttribute('role', 'status');
    // Boşalan kutuların listesi kendiliğinden açılmaz.
    await page.waitForTimeout(500);
    await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
      0,
    );
    await cumle.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    if (yol === '/crm/kurumlar/yeni') {
      await page.screenshot({ path: `${KLASOR}/1280x800-kurum-formu.png` });
    }
  });
}

for (const width of [320, 360, 390, 1280]) {
  test(`${width}: şehir ve ilçe kutusunun yazısı kesilmez`, async ({ page }) => {
    await ac(page, '/crm/adaylar', { genislik: { width, height: 800 } });
    await dugme(page).click();
    await sayiyiBekle(page, 12);
    for (const yazi of ['Bütün şehirler', 'Şehir seçin']) {
      const kesik = await pencere(page)
        .getByText(yazi, { exact: true })
        .first()
        .evaluate((e) => e.scrollWidth > e.clientWidth);
      expect(kesik, yazi).toBe(false);
    }
  });
}

test('bölge özeti gecikince yalnız bölge alanlarını ister ve eski toplamı göstermez', async ({
  page,
}, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: { width: 320, height: 480 } });
  type Istek = { alanlar: string; kosullu: boolean };
  const istekler: Istek[] = [];
  await page.exposeFunction('bolgeAlanlariniKaydet', (istek: Istek) => istekler.push(istek));
  await page.evaluate(() => {
    const asil = window.fetch;
    const deneme = window as Window & { bolgeAlanlariniKaydet?: (istek: Istek) => Promise<void> };
    const izin = new Promise<void>((bitir) =>
      window.addEventListener('ozeti-serbest-birak', () => bitir(), { once: true }),
    );
    window.fetch = async (istek, ayar) => {
      const url = new URL(istek instanceof Request ? istek.url : istek.toString(), location.href);
      if (url.pathname.endsWith('/crm/liste-ozeti')) {
        const kosullu = url.searchParams.has('kosul');
        await deneme.bolgeAlanlariniKaydet?.({
          alanlar: url.searchParams.get('alanlar') ?? '',
          kosullu,
        });
        if (kosullu) await izin;
      }
      return asil(istek, ayar);
    };
  });
  await dugme(page).click();
  await expect(uygula(page)).toHaveText(/^[0-9]+ kaydı gösterin$/);
  await pencere(page)
    .getByRole('button', { name: /^İSTOÇ/ })
    .click();
  await expect.poll(() => istekler.some((x) => x.kosullu)).toBe(true);
  expect(istekler.some((x) => !x.kosullu)).toBe(true);
  expect(istekler.every((x) => x.alanlar === 'sehir,ilce,is_merkezi')).toBe(true);
  await testInfo.attach('bolge-istekleri', {
    body: JSON.stringify(istekler),
    contentType: 'application/json',
  });
  await expect(uygula(page)).toHaveAttribute('aria-busy', 'true');
  await page.screenshot({ path: testInfo.outputPath('bolge-beklerken.png') });
  expect(await uygula(page).innerText()).toBe('Uygulayın');
  await expect(pencere(page).getByRole('button', { name: /^İSTOÇ/ })).toHaveAccessibleName('İSTOÇ');
  await page.evaluate(() => window.dispatchEvent(new Event('ozeti-serbest-birak')));
  await sayiyiBekle(page, 3);
  await expect(pencere(page).getByRole('button', { name: /^İSTOÇ/ })).toHaveAccessibleName(
    'İSTOÇ 3 kayıt',
  );
  await page.screenshot({ path: testInfo.outputPath('bolge-sonuc.png') });
});
