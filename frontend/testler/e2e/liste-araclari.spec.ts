/**
 * Kabul cümlesi: Kullanıcı bir CRM listesini sütun başlığından sıralar ve süzer, sütun ekler ya da
 * çıkarır, "Filtre" penceresinde birkaç koşulu birlikte kurar. Ekran etkin filtreyi açıkça söyler.
 */
import { expect, test, type Page } from '@playwright/test';
import { acilirdanSec, hareketBitsin } from '../hareketYardimci';
import { ac, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

const MASAUSTU = { width: 1440, height: 900 };
const TELEFON = { width: 320, height: 480 };

const LISTELER = [
  { yol: '/crm/adaylar', sutun: 'Aday' },
  { yol: '/crm/firsatlar?gorunum=tablo', sutun: 'Fırsat' },
  { yol: '/crm/kisiler', sutun: 'Kişi' },
  { yol: '/crm/kurumlar', sutun: 'Kurum' },
  { yol: '/crm/gorevler?gorunum=tablo', sutun: 'Görev' },
  { yol: '/crm/destek', sutun: 'Talep' },
];

const etkin = (page: Page) => page.getByRole('region', { name: 'Etkin filtre ve sıralama' });
const satirlar = (page: Page) => page.locator('tbody tr.ant-table-row');
/** Yeni liste gelene kadar eski satırlar soluk durur. Denetim yeni listeyi bekler. */
const listeGeldi = (page: Page) =>
  expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
const baslik = (page: Page, ad: string) => page.getByRole('columnheader', { name: ad });
const pencere = (page: Page, ad: string) => page.getByRole('dialog', { name: ad });

/** Markalı seçim kutusundan bir seçenek seçer. */
async function sec(
  page: Page,
  kap: ReturnType<Page['locator']>,
  etiket: string | RegExp,
  deger: string,
) {
  await kap.getByRole('combobox', { name: etiket, exact: true }).click();
  await acilirdanSec(
    page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .filter({ hasText: new RegExp(`^${deger}$`) }),
  );
}

/** Filtre penceresinde bir alanı açar. Alan ilk listede yoksa önce öteki alanları gösterir. */
async function alanAc(p: ReturnType<Page['locator']>, ad: string) {
  const dugme = p
    .locator('[data-parca="filtre-alani"]')
    .filter({ has: p.page().getByText(ad, { exact: true }) });
  await expect(p.locator('[data-parca="filtre-alani"]').first()).toBeVisible();
  if ((await dugme.count()) === 0) await p.getByRole('button', { name: /^\d+ alan daha$/ }).click();
  const acik = '[aria-current="true"],[aria-expanded="true"]';
  if (!(await dugme.evaluate((el, secici) => el.matches(secici), acik))) await dugme.click();
  await expect(p.getByRole('group', { name: ad, exact: true })).toBeVisible();
}
/** Alanın gerçek verisinden bir satır. Adı "Teklif 4 kayıt" gibidir. */
const secenek = (p: ReturnType<Page['locator']>, ad: string) =>
  p.getByRole('button', { name: new RegExp(`^${ad} [\\d.]+ kayıt$`) });
/** Düğmedeki sayıyı okur, uygular ve listenin aynı sayıyı yazdığını denetler. */
async function uygula(page: Page, p: ReturnType<Page['locator']>) {
  const dugme = p.locator('[data-parca="uygula"]');
  await expect(dugme).toHaveText(/^[\d.]+ kaydı gösterin$/, { timeout: 20_000 });
  await expect(dugme).toHaveAttribute('aria-busy', 'false');
  // Yazılan son söz de sayıya girmiş olmalı.
  await page.waitForTimeout(300);
  await expect(dugme).toHaveAttribute('aria-busy', 'false');
  const sayi = /^[\d.]+/.exec((await dugme.innerText()).trim())?.[0] ?? '';
  await dugme.click();
  // Pencere kapanırken liste de yeniden çizilir. Yavaş makinede bu iş 5 saniyeyi aşar.
  await expect(p).toBeHidden({ timeout: 15_000 });
  return sayi;
}

test.describe.configure({ timeout: 90_000 });

test.describe('Liste araçları: masaüstü', () => {
  for (const { yol, sutun } of LISTELER) {
    test(`${yol}: başlıktan sıralanır, süzülür ve filtre kalkar`, async ({ page }) => {
      await ac(page, yol, { genislik: MASAUSTU });
      await expect(satirlar(page).first()).toBeVisible({ timeout: 20_000 });
      const ilkSayi = await satirlar(page).count();

      const th = baslik(page, sutun).first();
      const dugme = th.getByRole('button').first();
      await dugme.click();
      await expect(th).toHaveAttribute('aria-sort', 'ascending');
      await expect(page).toHaveURL(/sirala=/);
      const adlar = async () =>
        // İlk sütun seçim kutusu olabilir. Kaydın adı ilk yazılı sütundadır.
        satirlar(page).evaluateAll((liste) =>
          liste.map(
            (tr) =>
              [...tr.querySelectorAll('td')]
                .find((td) => !td.querySelector('[data-coklu-secim]'))
                ?.innerText.trim() ?? '',
          ),
        );
      await expect
        .poll(async () => {
          const gelen = await adlar();
          return (
            JSON.stringify(gelen) ===
            JSON.stringify([...gelen].sort((x, y) => x.localeCompare(y, 'tr')))
          );
        })
        .toBe(true);
      // Liste yenilenirken başlık düğmesi yerinde kalır.
      if (test.info().project.name === 'chromium') await expect(dugme).toBeFocused();
      await dugme.click();
      await expect(th).toHaveAttribute('aria-sort', 'descending');
      await dugme.click();
      await expect(th).not.toHaveAttribute('aria-sort');

      const aranan = ((await adlar())[0] ?? '').split(' ')[0] ?? '';
      await page.getByRole('button', { name: `Filtreleyin: ${sutun}`, exact: true }).click();
      const form = pencere(page, `${sutun}`);
      await form.getByRole('searchbox', { name: `Arayın: ${sutun}` }).fill(aranan);
      const sayi = await uygula(page, form);
      await expect(etkin(page)).toContainText(`${sutun}: “${aranan}” içerir`);
      // Düğmenin söylediği sayı ile listenin sayısı aynıdır.
      await expect(etkin(page).getByRole('status')).toHaveText(new RegExp(`(^|\\D)${sayi} kayıt$`));
      await expect(page.getByRole('button', { name: 'Filtre, 1 koşul etkin' })).toBeVisible();
      await expect(page.getByRole('button', { name: `Filtre etkin: ${sutun}` })).toBeVisible();
      for (const ad of await adlar()) {
        expect(ad.toLocaleLowerCase('tr')).toContain(aranan.toLocaleLowerCase('tr'));
      }
      await yerlesimiDenetle(page);

      await etkin(page).getByRole('button', { name: 'Filtreyi temizleyin' }).click();
      await expect(etkin(page)).toBeHidden();
      await expect(page.getByRole('button', { name: 'Filtre', exact: true })).toBeFocused();
      await expect(satirlar(page)).toHaveCount(ilkSayi);
    });
  }

  test('sütun eklenir, yeri değişir, sayfa yenilenince kalır ve ilk hâline döner', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { genislik: MASAUSTU });
    await expect(baslik(page, 'Telefon')).toHaveCount(0);
    await page.getByRole('button', { name: 'Sütunlar' }).click();
    const p = pencere(page, 'Sütunlar');
    await p.getByRole('checkbox', { name: 'Telefon', exact: true }).check();
    await p.getByRole('checkbox', { name: 'Kurum' }).uncheck();
    await p.getByRole('button', { name: 'Yukarı taşıyın: Durum' }).click();
    await p.getByRole('button', { name: 'Uygulayın' }).click();
    await expect(p).toBeHidden();
    await expect(baslik(page, 'Telefon')).toBeVisible();
    await expect(baslik(page, 'Kurum')).toHaveCount(0);
    await page.reload();
    await expect(baslik(page, 'Telefon')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Sütunlar' }).click();
    await p.getByRole('button', { name: 'Sıfırlayın' }).click();
    await expect(baslik(page, 'Telefon')).toHaveCount(0);
    await expect(baslik(page, 'Kurum')).toBeVisible();
  });

  test('filtre gerçek veriden kurulur: seçenek, aralık ve dönem seçilir', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=tablo', { genislik: MASAUSTU });
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    await alanAc(p, 'Aşama');
    await secenek(p, 'Teklif').click();
    await secenek(p, 'Görüşme').click();
    await expect(secenek(p, 'Teklif')).toHaveAttribute('aria-pressed', 'true');
    await alanAc(p, 'Tutar');
    const satir = p.getByRole('button', { name: /^En az [\d.]+\s₺ \d+ kayıt$/ });
    await satir.click();
    await expect(p.getByRole('spinbutton', { name: 'En az' })).not.toHaveValue('');
    await alanAc(p, 'Beklenen kapanış');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    // Seçim ikinci basışta kalkar.
    await alanAc(p, 'Tutar');
    await satir.click();
    await expect(satir).toHaveAttribute('aria-pressed', 'false');
    const sayi = await uygula(page, p);
    await expect(etkin(page).getByRole('status')).toHaveText(new RegExp(`(^|\\D)${sayi} kayıt$`));
    await expect(etkin(page)).toContainText('Teklif, Görüşme');
    await listeGeldi(page);
    await expect(satirlar(page)).toHaveCount(Number(sayi));
  });

  test('koşullu filtre: grup kurulur, eksik değer söylenir, adres paylaşılınca aynı liste açılır', async ({
    page,
  }) => {
    await ac(page, '/crm/firsatlar?gorunum=tablo', { genislik: MASAUSTU });
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    const uygulayin = p.locator('[data-parca="uygula"]');
    await p.getByText('Koşullar', { exact: true }).click();
    await p.getByRole('button', { name: 'Koşul ekleyin', exact: true }).click();
    const bir = p.getByRole('group', { name: '1. koşul', exact: true });
    await sec(page, bir, 'Alan', 'Tutar');
    await uygulayin.click();
    await expect(p.getByRole('alert')).toHaveText('Bir sayı yazın.');
    await sec(page, bir, 'Koşul', 'Büyük');
    await bir.getByRole('spinbutton', { name: 'Değer' }).fill('1000');
    await p.getByRole('button', { name: 'Grup ekleyin' }).click();
    // Yalnız basılan koşul düzenlenir. Öteki koşul cümle olarak okunur.
    await expect(bir.getByRole('button', { name: /^Tutar.*1\.000/ })).toBeVisible();
    const grup = p.getByRole('group', { name: '2. koşul: grup' });
    const icBir = grup.getByRole('group', { name: '2. grubun 1. koşulu' });
    await sec(page, icBir, 'Alan', 'Aşama');
    await sec(page, icBir, 'Seçenekler', 'Teklif');
    await page.keyboard.press('Escape');
    await grup.getByRole('button', { name: 'Gruba koşul ekleyin' }).click();
    const icIki = grup.getByRole('group', { name: '2. grubun 2. koşulu' });
    await sec(page, icIki, 'Koşul', 'Farklı');
    await expect(icIki.getByRole('alert')).toHaveCount(0);
    await icIki.getByRole('textbox', { name: 'Değer' }).fill('zzzz');
    await expect(grup.getByRole('button', { name: /“(ve|ya da)” yapın$/ })).toBeVisible();
    await expect(uygulayin).toBeInViewport();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    const beklenen = await uygula(page, p);
    await expect(page.getByRole('button', { name: 'Filtre, 3 koşul etkin' })).toBeVisible();
    await expect(etkin(page)).toContainText('ya da');
    await expect(etkin(page).getByRole('status')).toHaveText(
      new RegExp(`(^|\\D)${beklenen} kayıt$`),
    );
    await listeGeldi(page);
    const metin = await etkin(page).innerText();
    const sayi = await satirlar(page).count();
    await axeDenetle(page);

    await page.reload();
    await expect(etkin(page)).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => etkin(page).innerText()).toBe(metin);
    await expect(satirlar(page)).toHaveCount(sayi);
    // Grupta kalan sütun başlıktan düzenlenmez. Düğme koşulları açar.
    await page.getByRole('button', { name: 'Filtre etkin: Aşama' }).click();
    await expect(p).toBeVisible();
    await expect(grup).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(p).toBeHidden();
  });

  const filtre = (alan: string) =>
    encodeURIComponent(
      JSON.stringify({ bag: 've', kurallar: [{ alan, islem: 'icerir', deger: 'zzzz' }] }),
    );

  test('filtreye uyan kayıt yoksa kullanıcıya bilgi verilir', async ({ page }) => {
    await ac(page, `/crm/kisiler?filtre=${filtre('ad')}`, { genislik: MASAUSTU });
    await expect(page.getByText('Filtreye uyan kayıt yok')).toBeVisible({ timeout: 20_000 });
  });

  for (const { yol } of LISTELER) {
    test(`${yol}: kullanıcı geçersiz filtreyi kaldırınca kayıtlar görünür`, async ({ page }) => {
      await ac(page, `${yol}${yol.includes('?') ? '&' : '?'}filtre=${filtre('olmayan')}`, {
        genislik: MASAUSTU,
      });
      await expect(page.getByText('Filtre uygulanamadı')).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Filtreyi ve sıralamayı kaldırın' }).click();
      await expect(satirlar(page).first()).toBeVisible({ timeout: 20_000 });
    });
  }

  test('sütun formunda Escape önce takvimi kapatır, sıfır sonuçta odak filtre düğmesine gelir', async ({
    page,
  }) => {
    await ac(page, '/crm/gorevler?gorunum=tablo', { genislik: MASAUSTU });
    await page.getByRole('button', { name: 'Filtreleyin: Görevin günü' }).click();
    const tarih = pencere(page, 'Görevin günü');
    await tarih.getByRole('textbox', { name: 'İlk gün' }).click();
    const takvim = page.locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)');
    await expect(takvim).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(takvim).toHaveCount(0);
    await expect(tarih).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tarih).toBeHidden();

    await page.getByRole('button', { name: 'Filtreleyin: Görev', exact: true }).click();
    const gorev = pencere(page, 'Görev');
    await gorev.getByRole('searchbox', { name: 'Arayın: Görev' }).fill('zzzz');
    expect(await uygula(page, gorev)).toBe('0');
    await expect(page.getByText('Filtreye uyan kayıt yok')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filtre, 1 koşul etkin' })).toBeFocused();
    // Filtre kalkınca eski boş liste "hiç kayıt yok" demez. Kayıtlar geri gelir.
    await page.locator('main').getByRole('button', { name: 'Filtreyi temizleyin' }).last().click();
    await expect(page.getByRole('button', { name: 'Filtre', exact: true })).toBeFocused();
    await expect(satirlar(page).first()).toBeVisible();
  });

  test('filtre görünüm değişince kalır, bütün kayıtları gösteren görünüm bunu söyler', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { genislik: MASAUSTU });
    await page.getByRole('button', { name: 'Filtreleyin: Durum' }).click();
    const form = pencere(page, 'Durum');
    await secenek(form, 'Arama').click();
    await uygula(page, form);
    await expect(etkin(page).getByRole('button', { name: /^Arama$/ })).toHaveAttribute(
      'title',
      'Durum: Arama',
    );
    const main = page.locator('main');
    await sec(page, main, /Adayları nasıl görmek istiyorsunuz/, 'Pano');
    await expect(etkin(page)).toContainText('Arama');
    await sec(page, main, /Adayları nasıl görmek istiyorsunuz/, 'Huni');
    await expect(etkin(page)).toContainText('Bu görünüm bütün kayıtları gösterir.');
    await page.goBack();
    await expect(etkin(page)).not.toContainText('Bu görünüm bütün kayıtları gösterir.');
  });
});

test.describe('Liste araçları: 320 piksel', () => {
  for (const { yol, sutun } of LISTELER) {
    test(`${yol}: 320 pikselde filtre kurulur, sayı listeyle aynıdır`, async ({ page }) => {
      await ac(page, yol, { genislik: TELEFON });
      await page.getByRole('button', { name: 'Filtre', exact: true }).click();
      const p = pencere(page, 'Filtre');
      // Pencere bölüm düğmeleri görünürken açılır.
      await expect(p.getByText('Koşullar', { exact: true })).toBeInViewport();
      await alanAc(p, sutun);
      await p.getByRole('searchbox', { name: `Arayın: ${sutun}` }).fill('a');
      await yerlesimiDenetle(page);
      const sayi = await uygula(page, p);
      await expect(etkin(page)).toContainText(`${sutun}: “a” içerir`);
      await expect(etkin(page).getByRole('status')).toHaveText(new RegExp(`(^|\\D)${sayi} kayıt$`));
      await listeGeldi(page);
      await yerlesimiDenetle(page);
      await axeDenetle(page);
    });
  }

  test('koşullarda eksik değere odak gider ve kutu hatayı söyler', async ({ page }) => {
    await ac(page, '/crm/firsatlar?gorunum=tablo', { genislik: TELEFON });
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    await p.getByText('Koşullar', { exact: true }).click();
    await p.getByRole('button', { name: 'Koşul ekleyin', exact: true }).click();
    await p.locator('[data-parca="uygula"]').click();
    const deger = p.getByRole('textbox', { name: 'Değer' });
    await expect(deger).toBeFocused();
    await expect(deger).toHaveAccessibleDescription('Bir söz yazın.');
    await yerlesimiDenetle(page);
    await axeDenetle(page);
  });

  test('filtre ve sıralama telefonda kurulur, çubuk taşmaz', async ({ page }) => {
    await ac(page, '/crm/adaylar', { genislik: TELEFON });
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    await alanAc(p, 'Durum');
    await secenek(p, 'Arama').click();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await uygula(page, p);
    await expect(etkin(page)).toContainText('Arama');
    await yerlesimiDenetle(page);

    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    await page.getByRole('button', { name: 'Sırala', exact: true }).click();
    const s = pencere(page, 'Sıralama');
    await s.getByText('Z-A').click();
    await yerlesimiDenetle(page);
    await s.getByRole('button', { name: 'Uygulayın' }).click();
    await expect(s).toBeHidden();
    await expect(etkin(page)).toContainText('Aday: Z-A');
    const adlar = await page.locator('main li h3').allInnerTexts();
    expect(adlar.length).toBeGreaterThan(1);
    expect(adlar).toEqual([...adlar].sort((x, y) => y.localeCompare(x, 'tr')));
    await axeDenetle(page);
  });

  test('ekran simetriktir: satırlar aynı hizada, düğmeler eşit ende, etkin filtre tek satır', async ({
    page,
  }) => {
    const filtre = encodeURIComponent(
      JSON.stringify({
        bag: 've',
        kurallar: [
          { alan: 'asama', islem: 'biri', deger: ['teklif', 'gorusme'] },
          { alan: 'tutar', islem: 'en-az', deger: 1000 },
        ],
      }),
    );
    for (const genislik of [320, 768, 1440]) {
      await ac(page, `/crm/firsatlar?gorunum=tablo&sirala=-tutar&filtre=${filtre}`, {
        genislik: { width: genislik, height: 900 },
      });
      await expect(etkin(page)).toBeVisible({ timeout: 20_000 });
      expect((await etkin(page).boundingBox())?.height).toBeLessThanOrEqual(56);
      await page.getByRole('button', { name: 'Filtre, 2 koşul etkin' }).click();
      const p = pencere(page, 'Filtre');
      await expect(secenek(p, 'Teklif')).toBeVisible({ timeout: 20_000 });
      // Pencere açılırken kayar. Ölçü hareket bitince alınır.
      await expect
        .poll(() =>
          p.evaluate((kap) => {
            const tekil = (degerler: number[]) => new Set(degerler.map(Math.round)).size;
            const satir = Array.from(kap.querySelectorAll('button[aria-pressed]')).filter(
              (d) => d.getBoundingClientRect().width > 0,
            );
            const kutu = (ad: string) => satir.map((d) => d.querySelector(ad));
            const al = (o: Element | null) => o?.getBoundingClientRect();
            const [sol, sag] = Array.from(kap.querySelectorAll('[data-katalog]'))
              .filter((d) => /Temizleyin|gösterin/.test(d.textContent))
              .map(al);
            return {
              satir: satir.length > 1,
              isaret: tekil(kutu('svg').map((x) => al(x)?.left ?? -1)),
              sayi: tekil(kutu(':scope > span:last-child').map((x) => al(x)?.right ?? -1)),
              en: Math.round((sol?.width ?? 0) - (sag?.width ?? 0)),
              hiza: Math.round((sol?.top ?? 0) - (sag?.top ?? 0)),
            };
          }),
        )
        .toEqual({ satir: true, isaret: 1, sayi: 1, en: 0, hiza: 0 });
      await yerlesimiDenetle(page);
    }
  });
});

for (const yol of ['/crm/adaylar', '/crm/kisiler']) {
  test(yol + ' dar ekranda telefon türüyle süzülür', async ({ page }) => {
    await ac(page, yol, { genislik: TELEFON });
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    const filtreler = p.locator('[data-parca="filtre-alani"]');
    await expect(filtreler).toHaveCount(9);
    for (const [sira, ad] of [
      'Alıcı ya da satıcı',
      'Sektör',
      'İşletme türü',
      'Telefon',
      'Şehir',
      'İlçe',
      'İş merkezi',
      'Durum',
      'Sorumlu',
    ].entries()) {
      await expect(filtreler.nth(sira)).toContainText(ad);
    }
    await alanAc(p, 'Telefon');
    const kutu = p.getByPlaceholder('Rakamları yazın');
    await expect(kutu).toBeVisible();
    expect(await kutu.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await secenek(p, 'GSM').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await uygula(page, p);
    await expect(etkin(page)).toContainText('GSM');
  });
}

test('ilçe araması, odak ve açık seçenekler ekran genişliği değişince korunur', async ({
  page,
}, testInfo) => {
  // Örnek listede üç ilçe var. Arama ve genişletme için yalnız bu testte on iki ilçe kullan.
  await page.addInitScript(() => {
    const asil = window.fetch;
    window.fetch = async (istek, ayar) => {
      const yanit = await asil(istek, ayar);
      const url = new URL(istek instanceof Request ? istek.url : istek.toString(), location.href);
      if (!url.pathname.endsWith('/crm/liste-alanlari') || !yanit.ok) return yanit;
      const veri = await yanit.json();
      const ilce = veri.alanlar.find((a: { alan: string }) => a.alan === 'ilce');
      ilce.secenekler = [
        'Bağcılar',
        'Şişli',
        'Yenimahalle',
        'Beykoz',
        'Adalar',
        'Avcılar',
        'Beşiktaş',
        'Beyoğlu',
        'Kadıköy',
        'Üsküdar',
        'Bakırköy',
        'Ataşehir',
      ].map((ad) => ({ ad, kod: ad }));
      return Response.json(veri);
    };
  });
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'İlçe');
  await hareketBitsin(page);
  const ilce = p.getByRole('group', { name: 'İlçe', exact: true });
  await ilce.getByRole('button', { name: 'Hepsini gösterin' }).click();
  const secenekler = ilce.locator('button[aria-pressed]');
  const adet = await secenekler.count();
  expect(adet).toBeGreaterThan(10);
  const arama = ilce.getByRole('searchbox', { name: 'Seçenek arayın' });
  await arama.fill('Bağcı');
  await expect(ilce.getByText('Bağcılar', { exact: true })).toBeVisible();
  await expect(arama).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('ilce-320.png') });
  for (const boyut of [{ width: 720, height: 450 }, TELEFON]) {
    await page.setViewportSize(boyut);
    await hareketBitsin(page);
    await expect(p.locator('[data-parca="alan-paneli"]')).toHaveCount(boyut.width === 720 ? 1 : 0);
    await page.screenshot({ path: testInfo.outputPath('ilce-gecis-' + boyut.width + '.png') });
    await expect(arama).toHaveValue('Bağcı');
    await expect(arama).toBeFocused();
    await expect(arama).toBeInViewport();
  }
  await arama.clear();
  await expect(secenekler).toHaveCount(adet);
});

for (const yol of ['/crm/adaylar', '/crm/kisiler']) {
  for (const [width, height] of [
    [320, 480],
    [720, 450],
    [1024, 900],
    [1440, 500],
    [1440, 900],
  ] as const) {
    test(`Her alanın seçenekleri görünür ${yol} (${width}x${height})`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(120_000);
      await ac(page, yol, { genislik: { width, height } });
      await page.getByRole('button', { name: 'Filtre', exact: true }).click();
      const p = pencere(page, 'Filtre');
      await p.getByRole('button', { name: /^\d+ alan daha$/ }).click();
      await hareketBitsin(page);
      const alanlar = p.locator('[data-parca="filtre-alani"]');
      const adet = await alanlar.count();
      expect(adet).toBeGreaterThan(9);
      for (let i = 0; i < adet; i++) {
        const dugme = alanlar.nth(i);
        const ad = await dugme.locator('span[id]').innerText();
        const nitelik = width === 320 ? 'aria-expanded' : 'aria-current';
        if ((await dugme.getAttribute(nitelik)) !== 'true') await dugme.click();
        // Zaten açık olan alana tıklanmaz. Kullanıcı ona kaydırarak ulaşır.
        else await dugme.scrollIntoViewIfNeeded();
        await hareketBitsin(page);
        await expect(dugme).toHaveAttribute(nitelik, 'true');
        const panel = p.getByRole('group', { name: ad, exact: true });
        await expect(panel, ad).toBeInViewport();
        const secim = panel
          .locator('button[aria-pressed]')
          .filter({ hasNotText: 'Bilgi girilmemiş' })
          .first();
        await expect(secim, ad).toBeInViewport();
        await expect(secim, ad).toHaveText(/\S/);
        if (width !== 320) {
          const sol = p.locator('[data-parca="alan-listesi"]');
          const sag = p.locator('[data-parca="alan-paneli"]');
          await expect(dugme).not.toHaveAttribute('aria-expanded');
          expect(await sol.evaluate((el) => el.clientHeight)).toBe(
            await sag.evaluate((el) => el.clientHeight),
          );
          for (const bolge of [sol, sag]) {
            await expect(bolge).toHaveCSS('overscroll-behavior-y', 'contain');
          }
          expect(
            await sag.evaluate((el) => {
              const govde = el.closest('.ant-modal-body, .ant-drawer-body');
              return govde && govde.scrollHeight <= govde.clientHeight + 1;
            }),
          ).toBe(true);
          await page.keyboard.press('Tab');
          const son = panel.locator('button:visible, input:visible').last();
          await son.focus();
          await expect(son).toBeFocused();
          await expect
            .poll(
              () =>
                son.evaluate((el) => {
                  const kap = el.closest('[data-parca="alan-paneli"]');
                  if (!kap) return false;
                  const sinir = kap.getBoundingClientRect();
                  // Tarih ve sayı bileşenleri çizgiyi girişin dış kutusunda gösterir.
                  let hedef: Element | null = el;
                  const desen = / 0px (-?[\d.]+)px 0px 0px$/;
                  while (hedef && hedef !== kap && !desen.test(getComputedStyle(hedef).boxShadow)) {
                    hedef = hedef.parentElement;
                  }
                  if (!hedef || hedef === kap) return false;
                  const kutu = hedef.getBoundingClientRect();
                  const cizgi = desen.exec(getComputedStyle(hedef).boxShadow);
                  const pay = Number(cizgi?.[1]);
                  return (
                    el.matches(':focus-visible') &&
                    Math.abs(pay) >= 3 &&
                    kutu.top + Math.min(0, pay) >= sinir.top - 0.5 &&
                    kutu.bottom + Math.max(0, pay) <= sinir.bottom + 0.5
                  );
                }),
              { message: ad },
            )
            .toBe(true);
        }
        if (ad === 'Telefon' || ad === 'E-posta') {
          await expect(
            panel.getByRole('heading', {
              name: ad === 'Telefon' ? 'Numara araması' : 'E-posta araması',
            }),
          ).toBeVisible();
          expect(
            await panel.getByText('Bilgi girilmemiş', { exact: true }).count(),
          ).toBeLessThanOrEqual(1);
        }
      }
      await alanlar.last().focus();
      // Safari motoru Tab ile düğmelere uğramaz. Mac'te bunun tuşu Option+Tab'dır.
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(p.locator(':focus')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    });
  }
}

test('320 pikselde sayı sütunu hizalanır ve arama kutusu geri dönülen seçeneği örtmez', async ({
  page,
  browserName,
}) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  const panel = p.getByRole('group', { name: 'Telefon', exact: true });
  const satirlar = panel.locator('button[aria-pressed]');
  await expect(satirlar.nth(1).locator(':scope > span:last-child')).toContainText('kayıt');
  const olculer = await satirlar.evaluateAll((dugmeler) =>
    dugmeler.slice(0, 2).map((dugme, i) => {
      const sayi = dugme.lastElementChild as HTMLElement;
      sayi.textContent = i ? '100.000' : '1.234';
      return [
        sayi.getBoundingClientRect().right,
        sayi.scrollWidth <= sayi.clientWidth,
        sayi.getBoundingClientRect().right <= dugme.getBoundingClientRect().right,
      ];
    }),
  );
  expect(olculer[0]).toEqual(olculer[1]);
  expect(olculer[0]?.slice(1)).toEqual([true, true]);
  const kutu = panel.getByPlaceholder('Rakamları yazın');
  const sonrakiler = panel
    .locator('[data-parca="kural-degeri"]')
    .last()
    .locator('button[aria-pressed]');
  await expect(sonrakiler.nth(1)).toBeVisible();
  await sonrakiler.nth(1).focus();
  await sonrakiler.nth(1).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await expect(sonrakiler.first()).toBeFocused();
  await expect
    .poll(
      async () =>
        (await sonrakiler.first().evaluate((el) => el.getBoundingClientRect().top)) -
        (await kutu.evaluate((el) => el.getBoundingClientRect().bottom)),
    )
    .toBeGreaterThanOrEqual(0);
});

test('320 pikselde kısa telefon araması ve eşleşmeyen arama açıklanır', async ({
  page,
}, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  const kutu = p.getByPlaceholder('Rakamları yazın');
  await kutu.fill('053');
  const uyari = p.getByText('Baştaki 0 veya +90 dışında en az 3 rakam yazın.');
  await expect(uyari).toBeVisible();
  await expect(p.locator('[data-parca="uygula"]')).toHaveAttribute('aria-busy', 'false');
  await hareketBitsin(page);
  await expect(uyari).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('telefon-320.png') });
  await kutu.fill('555000019999999');
  await expect(p.getByText('Bu aramayla eşleşen seçenek yok.')).toBeInViewport();
  await kutu.clear();
  await expect(p.locator('[data-parca="uygula"]')).toHaveAttribute('aria-busy', 'false');
  await expect(secenek(p, 'GSM')).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const ad = secenek(p, 'GSM').getByText('GSM', { exact: true });
  await expect(ad).toHaveCSS('font-size', '32px');
  await expect
    .poll(() => ad.evaluate((el) => el.clientWidth / parseFloat(getComputedStyle(el).fontSize)))
    .toBeGreaterThan(2.3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await ad.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('telefon-320-buyuk.png') });
});

for (const genislik of [TELEFON, MASAUSTU]) {
  test('şehir değişince kalkan seçim görünür ' + genislik.width, async ({ page }, testInfo) => {
    const filtre = encodeURIComponent(
      JSON.stringify({
        bag: 've',
        kurallar: [{ alan: 'is_merkezi', islem: 'biri', deger: ['İSTOÇ'] }],
      }),
    );
    await ac(page, '/crm/adaylar?filtre=' + filtre, { genislik });
    if (genislik === MASAUSTU)
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    await alanAc(p, 'Şehir');
    await hareketBitsin(page);
    const sehir = p.getByRole('group', { name: 'Şehir', exact: true });
    const ankara = sehir.getByRole('button', { name: /^Ankara/ });
    if (!(await ankara.count())) await sehir.getByText('Hepsini gösterin').click();
    await ankara.click();
    const bilgi = p.locator('[data-parca="kalkan-secim"]');
    await expect(bilgi).toContainText('İSTOÇ');
    const boyutlar =
      genislik === TELEFON
        ? ([
            [320, 480],
            [360, 640],
            [375, 667],
            [390, 844],
            [720, 450],
            [768, 1024],
            [1023, 900],
            [1024, 900],
            [1440, 900],
          ] as const)
        : ([
            [1440, 900],
            [1025, 900],
            [1024, 900],
            [1023, 900],
            [768, 1024],
          ] as const);
    for (const [width, height] of boyutlar) {
      await page.setViewportSize({ width, height });
      await hareketBitsin(page);
      await expect(bilgi).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      expect(
        await bilgi.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
      ).toBeGreaterThanOrEqual(14);
      await page.screenshot({ path: testInfo.outputPath('sehir-' + width + '.png') });
    }
  });
}

test('geniş listede son seçenek görünür ve ilk sayfaya dönülür', async ({ page }, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  // Yalnız yerel örnek veride 208 farklı telefon olsun.
  await page.evaluate(() => {
    const asil = window.fetch;
    window.fetch = async (istek, ayar) => {
      const yanit = await asil(istek, ayar);
      const url = new URL(istek instanceof Request ? istek.url : istek.toString(), location.href);
      if (!url.pathname.endsWith('/crm/liste-ozeti') || !yanit.ok) return yanit;
      const veri = await yanit.json();
      const baslangic = Number(url.searchParams.get('metin_baslangici') ?? 0);
      const adet = url.searchParams.get('metin_alani') === 'telefon' ? 200 : 6;
      const alan = veri.alanlar.find((a: { alan: string }) => a.alan === 'telefon');
      if (!alan)
        return new Response(JSON.stringify(veri), {
          headers: { 'Content-Type': 'application/json' },
        });
      alan.kayit = 208;
      alan.gizli = Math.max(0, 208 - baslangic - adet);
      alan.degerler = Array.from({ length: Math.min(adet, 208 - baslangic) }, (_, i) => ({
        kod: '05550000' + String(baslangic + i).padStart(3, '0'),
        sayi: 1,
      }));
      return new Response(JSON.stringify(veri), {
        headers: { 'Content-Type': 'application/json' },
      });
    };
  });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  await p.getByText('İlk 200 seçeneği gösterin').click();
  await p.getByText('Sonraki 8 seçeneği gösterin').click();
  await expect(secenek(p, '05550000200')).toBeFocused();
  const son = secenek(p, '05550000207');
  await son.scrollIntoViewIfNeeded();
  await expect(son).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('son-sayfa.png') });
  await p.getByText('Önceki seçenekleri gösterin').click();
  await expect(secenek(p, '05550000000')).toBeFocused();
});

test('filtre penceresi ve odak 1023 ve 1024 arasında korunur', async ({ page }, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: { width: 1023, height: 900 } });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  const kutu = p.getByPlaceholder('Rakamları yazın');
  await kutu.fill('0532');
  await expect(kutu).toBeFocused();
  for (const width of [1024, 1023, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await hareketBitsin(page);
    await expect(p).toBeVisible();
    await expect(kutu).toBeFocused();
    await expect(kutu).toHaveValue('0532');
    await page.screenshot({ path: testInfo.outputPath('odak-' + width + '.png') });
  }
  await page.keyboard.press('Escape');
  await expect(p).toBeHidden();
  await expect(page.locator('[data-denetci]')).toBeVisible();
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  await alanAc(p, 'Telefon');
  await expect(kutu).toHaveValue('');
});

test('kullanıcı yazıyı büyütünce seçenek adı aynı oranda büyür', async ({ page }, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  const metin = secenek(p, 'GSM').getByText('GSM', { exact: true });
  await expect(metin).toHaveCSS('font-size', '16px');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expect(metin).toHaveCSS('font-size', '32px');
  await expect(metin).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('yazi-200.png') });
});

/** Örnek sunucuda yalnız seçime bağlı yanıtı beklet. Diğer istekler normal çalışsın. */
async function secimYanitiniBeklet(page: Page) {
  await page.evaluate(() => {
    const asil = window.fetch;
    const izin = new Promise<void>((bitir) =>
      window.addEventListener('telefon-ozetini-getir', () => bitir(), { once: true }),
    );
    window.fetch = async (istek, ayar) => {
      const url = new URL(istek instanceof Request ? istek.url : istek.toString(), location.href);
      if (
        url.pathname.endsWith('/crm/liste-ozeti') &&
        url.searchParams.get('kosul')?.includes('telefon_turu')
      ) {
        await izin;
      }
      return asil(istek, ayar);
    };
  });
}

for (const boyut of [TELEFON, { width: 640, height: 320 }, { width: 1440, height: 500 }]) {
  const daralt = boyut === TELEFON;
  test('büyük yazıyla GSM seçimi ve uygulama ' + boyut.width, async ({ page }, testInfo) => {
    await ac(page, '/crm/adaylar', { genislik: daralt ? MASAUSTU : boyut });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await secimYanitiniBeklet(page);
    await page.getByRole('button', { name: 'Filtre', exact: true }).click();
    const p = pencere(page, 'Filtre');
    await hareketBitsin(page);
    await expect(p).toBeVisible();
    await alanAc(p, 'Telefon');
    const gsm = p.getByRole('button', { name: /^GSM\b/ });
    await expect(gsm).toHaveAccessibleName(/^GSM \d+ kayıt$/);
    await expect(gsm.getByText('GSM', { exact: true })).toHaveCSS('font-size', '32px');
    await gsm.click({ timeout: 8000 });
    await expect(gsm).toHaveAttribute('aria-pressed', 'true');
    if (daralt) {
      await page.setViewportSize(boyut);
      await hareketBitsin(page);
    }
    await expect(p).toBeVisible();
    await expect(gsm).toHaveAttribute('aria-pressed', 'true');
    await gsm.scrollIntoViewIfNeeded({ timeout: 6000 });
    await expect(gsm).toBeInViewport();
    const uygulaDugmesi = p.locator('[data-parca="uygula"]');
    await expect(uygulaDugmesi).toHaveText('Uygulayın');
    await expect(uygulaDugmesi).toBeEnabled();
    await expect(uygulaDugmesi).toBeInViewport({ ratio: 1 });
    expect(await p.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath('gsm-secili.png') });
    await uygulaDugmesi.click();
    await page.evaluate(() => window.dispatchEvent(new Event('telefon-ozetini-getir')));
    await expect(p).toBeHidden();
    await expect(etkin(page)).toContainText('GSM', { timeout: 15000 });
    await page.screenshot({ path: testInfo.outputPath('gsm-uygulandi.png') });
  });
}

test('telefon filtresinde yanıt beklerken eski satır sayısı görünmez', async ({
  page,
}, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await secimYanitiniBeklet(page);
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  const gsm = p.getByRole('button', { name: /^GSM\b/ });
  await expect(gsm).toHaveAccessibleName('GSM 9 kayıt');
  await gsm.click();
  const uygulaDugmesi = p.locator('[data-parca="uygula"]');
  await expect(uygulaDugmesi).toHaveAttribute('aria-busy', 'true');
  await expect(uygulaDugmesi).toHaveText('Uygulayın');
  await expect(gsm).toHaveAccessibleName('GSM');
  await expect(gsm).toHaveAttribute('aria-pressed', 'true');
  await expect(
    p
      .getByRole('group', { name: 'Telefon', exact: true })
      .getByRole('button', { name: /\d+ kayıt$/ }),
  ).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('telefon-bekleme.png') });
  await page.evaluate(() => window.dispatchEvent(new Event('telefon-ozetini-getir')));
  await expect(uygulaDugmesi).toHaveText('9 kaydı gösterin');
  await expect(gsm).toHaveAccessibleName('GSM 9 kayıt');
  await page.screenshot({ path: testInfo.outputPath('telefon-geldi.png') });
});

test('internet yokken filtre düğmesi eski sayıyı yazmaz', async ({ page, context }, testInfo) => {
  await ac(page, '/crm/adaylar', { genislik: TELEFON });
  await page.getByRole('button', { name: 'Filtre', exact: true }).click();
  const p = pencere(page, 'Filtre');
  await alanAc(p, 'Telefon');
  const gsm = p.getByRole('button', { name: /^GSM\b/ });
  await expect(gsm).toHaveAccessibleName('GSM 9 kayıt');
  const uygulaDugmesi = p.locator('[data-parca="uygula"]');
  await expect(uygulaDugmesi).toHaveText(/kaydı gösterin$/);
  await context.setOffline(true);
  await gsm.click();
  await expect(p.getByRole('alert')).toBeVisible();
  await expect(uygulaDugmesi).toHaveText('Uygulayın');
  await expect(uygulaDugmesi).toHaveAttribute('aria-busy', 'false');
  await expect(gsm).toHaveAccessibleName('GSM');
  await expect(gsm).toHaveAttribute('aria-pressed', 'true');
  // En küçük telefonda da yazı ve düğme kaydırmadan okunur.
  await page.setViewportSize({ width: 320, height: 480 });
  await expect(p.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await expect(p.getByRole('button', { name: 'Yeniden deneyin' })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('internet-yok.png') });
  await context.setOffline(false);
  await expect(uygulaDugmesi).toHaveText('9 kaydı gösterin');
  await expect(p.getByRole('alert')).toHaveCount(0);
});
