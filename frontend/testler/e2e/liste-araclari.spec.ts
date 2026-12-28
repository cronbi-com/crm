/**
 * Kabul cümlesi: Kullanıcı bir CRM listesini sütun başlığından sıralar ve süzer, sütun ekler ya da
 * çıkarır, "Filtre" penceresinde birkaç koşulu birlikte kurar. Ekran etkin filtreyi açıkça söyler.
 */
import { expect, test, type Page } from '@playwright/test';
import { acilirdanSec } from '../hareketYardimci';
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
    .locator('button[aria-expanded]')
    .filter({ has: p.page().getByText(ad, { exact: true }) });
  await expect(p.locator('button[aria-expanded]').first()).toBeVisible();
  if ((await dugme.count()) === 0) await p.getByRole('button', { name: /^\d+ alan daha$/ }).click();
  if ((await dugme.getAttribute('aria-expanded')) !== 'true') await dugme.click();
  await expect(dugme).toHaveAttribute('aria-expanded', 'true');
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
    await p.getByRole('checkbox', { name: 'Telefon' }).check();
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

  test('uyan kayıt yoksa ve filtre geçersizse çıkış yolu görünür', async ({ page }) => {
    const filtre = (alan: string) =>
      encodeURIComponent(
        JSON.stringify({ bag: 've', kurallar: [{ alan, islem: 'icerir', deger: 'zzzz' }] }),
      );
    await ac(page, `/crm/kisiler?filtre=${filtre('ad')}`, { genislik: MASAUSTU });
    await expect(page.getByText('Filtreye uyan kayıt yok')).toBeVisible({ timeout: 20_000 });
    for (const { yol } of LISTELER) {
      await page.goto(`${yol}${yol.includes('?') ? '&' : '?'}filtre=${filtre('olmayan')}`);
      await expect(page.getByText('Filtre uygulanamadı')).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Filtreyi ve sıralamayı kaldırın' }).click();
      await expect(satirlar(page).first()).toBeVisible({ timeout: 20_000 });
    }
  });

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
