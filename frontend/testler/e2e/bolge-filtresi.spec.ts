/**
 * Kabul cümlesi: Satış ekibi aday, kurum ve fırsat listesini il, ilçe ve iş merkezine göre süzer.
 * İSTOÇ'taki bütün kayıtlar tek listede görünür. Seçim adreste kalır.
 */
import { expect, test, type Page } from '@playwright/test';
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
    await expect(pencere(page)).toBeHidden();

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

// Sınırlar: içerik alanı 976 ve 1108 piksel. Yan menüyle birlikte ekran 328 piksel daha geniştir.
for (const width of [1280, 1303, 1304, 1305, 1366, 1435, 1436, 1437]) {
  test(`${width}: aday araçları tek satırdadır, “Bölge” adını korur`, async ({ page }) => {
    await ac(page, '/crm/adaylar', { genislik: { width, height: 800 } });
    await expect(dugme(page)).toHaveAccessibleName('Bölge');
    await expect(dugme(page)).toHaveAttribute('title', 'Bölge');
    await expect(page.getByRole('button', { name: 'Dosya aktarın' })).toBeVisible();
    const satir = page.locator('[data-parca="liste-araclari"] > div').first();
    expect((await satir.boundingBox())?.height).toBeLessThanOrEqual(48);
    const yazili = (await dugme(page).boundingBox())?.width ?? 0;
    if (width <= 1304) expect(yazili).toBeLessThanOrEqual(48);
    else expect(yazili).toBeGreaterThan(80);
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
  await expect(pencere(page)).toBeHidden();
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
  await expect(pencere(page)).toBeHidden();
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
    await expect(pencere(page)).toBeHidden();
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
