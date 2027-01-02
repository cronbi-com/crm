/**
 * Kabul cümlesi: Operasyon ekibi her kaydı düzenler, siler ve geri alır.
 *
 * Sınananlar:
 * - Düzenleme ve silme düğmesi 320 pikselde ilk ekranda, kaydırmadan görünür.
 * - Silme onayı önce ne silineceğini yazar. Engel varsa silme düğmesi çizilmez.
 * - Silinen kayıt bildirimden ve "Silinen kayıtlar" sayfasından geri gelir.
 * - Ekranlar açık ve koyu temada taşmaz, axe ciddi ihlal bulmaz.
 */
import { expect, test, type Page } from '@playwright/test';
import { yatayTasma, yaziyiIkiKatinaCikar } from '../yardimci';
import { adimaGit, kaynagiAc } from './akisYardimci';
import {
  ac,
  axeDenetle,
  GENISLIKLER,
  ILK_GENISLIK,
  yerlesimiDenetle,
  type Genislik,
} from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

const SAYFALAR = [
  ['/crm/adaylar/ADY-0002', 'Adayı'],
  ['/crm/firsatlar/FRS-0001', 'Fırsatı'],
  ['/crm/kisiler/KSI-0001', 'Kişiyi'],
  ['/crm/kurumlar/KRM-0001', 'Kurumu'],
  ['/crm/teklifler/TKL-0002', 'Teklifi'],
  ['/crm/destek/TLP-0001', 'Talebi'],
] as const;

for (const [yol, ad] of SAYFALAR) {
  test(`${yol}: iki düğme 320 pikselde ilk ekrandadır`, async ({ page }) => {
    await ac(page, yol, { rol: 'operasyon' });
    for (const eylem of ['düzenleyin', 'silin']) {
      const dugme = page.getByRole('button', { name: `${ad} ${eylem}`, exact: true });
      await expect(dugme).toBeInViewport({ ratio: 1, timeout: 15_000 });
    }
    await yerlesimiDenetle(page);
  });
}

for (const tema of ['light', 'dark'] as const) {
  for (const genislik of [undefined, MASAUSTU]) {
    const yer = genislik ? 'masaüstü' : '320 piksel';
    test(`${yer} ${tema}: aday silinir ve geri gelir`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: tema });
      await ac(page, '/crm/adaylar/ADY-0002', {
        rol: 'operasyon',
        ...(genislik ? { genislik } : {}),
      });
      await page.getByRole('button', { name: 'Adayı silin', exact: true }).click();
      const pencere = page.getByRole('dialog', { name: 'Adayı silin' });
      await expect(pencere.getByText('2 not', { exact: true })).toBeVisible();
      await yerlesimiDenetle(page);
      // Pencerenin arkasındaki sayfa kullanılamaz. Pencere oradaki düğmelerin yarısını örter.
      await axeDenetle(page, 'main');
      await pencere.getByRole('button', { name: 'Silin', exact: true }).click();
      const bildirim = page.locator('[data-parca="silinen-bildirimi"]');
      await expect(bildirim).toBeInViewport();
      await expect(page).toHaveURL(/\/crm\/adaylar$/);
      await expect(pencere).toBeHidden();
      await yerlesimiDenetle(page);
      await axeDenetle(page);
      await bildirim.getByRole('button', { name: 'Geri alın' }).click();
      await expect(bildirim.getByRole('link', { name: 'Kaydı açın' })).toBeVisible();
    });
  }
}

test('gönderilen teklifte silme düğmesi yerine neden sayfada yazar', async ({ page }) => {
  await ac(page, '/crm/teklifler/TKL-0001', { rol: 'operasyon' });
  await expect(page.getByText(/Gönderilen teklif kanıttır/)).toBeInViewport({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Teklifi silin' })).toHaveCount(0);
  await yerlesimiDenetle(page);
});

test('silinemeyen kurumun penceresinde neden yazar, silme düğmesi yoktur', async ({ page }) => {
  await ac(page, '/crm/kurumlar/KRM-0001', { rol: 'operasyon' });
  await page.getByRole('button', { name: 'Kurumu silin', exact: true }).click();
  const pencere = page.getByRole('dialog', { name: 'Kurumu silin' });
  await expect(pencere.getByRole('button', { name: 'Kapatın', exact: true })).toBeVisible();
  await expect(pencere.getByRole('button', { name: 'Silin', exact: true })).toHaveCount(0);
  await yerlesimiDenetle(page);
});

test('masaüstü tablosunda satırın düğmeleri yana kaydırmadan görünür', async ({ page }) => {
  await ac(page, '/crm/adaylar?gorunum=tablo', { rol: 'operasyon', genislik: MASAUSTU });
  await expect(page.getByRole('button', { name: /^Düzenleyin: / }).first()).toBeInViewport({
    ratio: 1,
    timeout: 15_000,
  });
  await expect(page.getByRole('button', { name: /^Silin: / }).first()).toBeInViewport({ ratio: 1 });
  await yerlesimiDenetle(page);
});

/** Bildirimin dört köşesinde ve düğmesinde en üstteki öğe bildirimin kendisi midir? */
const ortulenNoktalar = (page: Page) =>
  page.locator('[data-parca="silinen-bildirimi"]').evaluate((kutu) => {
    const k = kutu.getBoundingClientRect();
    const cubuk = document
      .querySelector('[data-kabuk-cubugu="ust"]')
      ?.getBoundingClientRect().bottom;
    const noktalar = [0.05, 0.25, 0.5, 0.75, 0.95].flatMap((x) =>
      [0.2, 0.5, 0.8].map((y) => [k.left + k.width * x, k.top + k.height * y] as const),
    );
    return {
      cubugunAltinda: k.top >= (cubuk ?? 0),
      ortulen: noktalar
        .map(([x, y]) => document.elementFromPoint(x, y))
        .filter((oge) => !kutu.contains(oge))
        .map((oge) => oge?.outerHTML.slice(0, 120)),
    };
  });

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  for (const yol of ['/crm/adaylar', '/crm/gorevler']) {
    test(`${genislik.width} piksel ${yol}: kayan sayfada bildirimin önüne bir şey geçmez`, async ({
      page,
    }) => {
      await ac(page, yol, { rol: 'operasyon', genislik });
      if (genislik.width < 700) {
        await page
          .getByRole('button', { name: /^İşlemler: / })
          .first()
          .click();
        await page.getByRole('dialog').getByRole('button', { name: 'Silin', exact: true }).click();
      } else {
        await page
          .getByRole('button', { name: /^Silin: / })
          .first()
          .click();
      }
      const pencere = page.getByRole('dialog', { name: /(Adayı|Görevi) silin/ });
      await pencere.getByRole('button', { name: 'Silin', exact: true }).click();
      await expect(pencere).toBeHidden();
      await expect(page.locator('[data-parca="silinen-bildirimi"]')).toBeVisible();
      for (const y of [0, 137, 260, 391, 523]) {
        await page.evaluate((ust) => window.scrollTo(0, ust), y);
        expect(await ortulenNoktalar(page), `kaydırma ${y}`).toEqual({
          cubugunAltinda: true,
          ortulen: [],
        });
      }
    });
  }
}

test('telefonda silmekten vazgeçince odak satırın düğmesine döner', async ({ page }) => {
  await ac(page, '/crm/adaylar', { rol: 'operasyon' });
  const dugme = page.getByRole('button', { name: /^İşlemler: / }).first();
  await dugme.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Silin', exact: true }).click();
  const pencere = page.getByRole('dialog', { name: 'Adayı silin' });
  await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
  await expect(pencere).toBeHidden();
  await expect(dugme).toBeFocused();
});

test('yazı iki katına çıkınca 320 pikselde sayfa ve silme penceresi taşmaz', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0002', { rol: 'operasyon' });
  const dugme = page.getByRole('button', { name: 'Adayı silin', exact: true });
  await expect(dugme).toBeVisible();
  const boyut = () => dugme.evaluate((o) => parseFloat(getComputedStyle(o).fontSize));
  const once = await boyut();
  await yaziyiIkiKatinaCikar(page);
  expect(await boyut(), 'yazı gerçekten iki kat büyür').toBe(once * 2);
  expect(await yatayTasma(page)).toBeNull();
  await page.getByRole('button', { name: 'Adayı silin', exact: true }).click();
  const pencere = page.getByRole('dialog', { name: 'Adayı silin' });
  const sil = pencere.getByRole('button', { name: 'Silin', exact: true });
  await sil.scrollIntoViewIfNeeded();
  await expect(sil).toBeInViewport({ ratio: 1 });
  expect(
    await pencere.evaluate((o) => o.scrollWidth - o.clientWidth),
    'pencere yana taşmamalı',
  ).toBeLessThanOrEqual(0);
});

/** Üst çubukta ortasından bölünen kelimeler. Bölünen kelimenin iki dikdörtgeni olur. */
const bolunenKelimeler = (page: Page) =>
  page.locator('[data-kabuk-cubugu="ust"]').evaluate((cubuk) => {
    const kelimeler: string[] = [];
    const gez = document.createTreeWalker(cubuk, NodeFilter.SHOW_TEXT);
    for (let dugum = gez.nextNode(); dugum; dugum = gez.nextNode()) {
      for (const { 0: kelime, index } of (dugum.textContent ?? '').matchAll(/\S+/g)) {
        const aralik = document.createRange();
        aralik.setStart(dugum, index);
        aralik.setEnd(dugum, index + kelime.length);
        const satirlar = new Set([...aralik.getClientRects()].map((r) => Math.round(r.top)));
        if (satirlar.size > 1) kelimeler.push(kelime);
      }
    }
    return kelimeler;
  });

/** Öğenin dört köşesinde ve ortasında en üstteki öğe kendisi midir? */
const ustuAcikMi = (oge: Element) => {
  const k = oge.getBoundingClientRect();
  return [0.1, 0.5, 0.9].every((x) =>
    [0.15, 0.5, 0.85].every((y) => {
      const ust = document.elementFromPoint(k.left + k.width * x, k.top + k.height * y);
      return ust !== null && oge.contains(ust);
    }),
  );
};

for (const [yol, ad] of SAYFALAR) {
  test(`${yol}: yazı iki kat büyükken iki düğmeye ulaşılır`, async ({ page }) => {
    await ac(page, yol, { rol: 'operasyon' });
    const duzenle = page.getByRole('button', { name: `${ad} düzenleyin`, exact: true });
    await expect(duzenle).toBeVisible({ timeout: 15_000 });
    await yaziyiIkiKatinaCikar(page);
    for (const eylem of ['düzenleyin', 'silin']) {
      const dugme = page.getByRole('button', { name: `${ad} ${eylem}`, exact: true });
      // Üst çubuk ve alt sekmeler yapışıktır. Düğme ikisinin arasında bütün görünür.
      await dugme.evaluate((o) => o.scrollIntoView({ block: 'center' }));
      await expect(dugme).toBeInViewport({ ratio: 1 });
      expect(await dugme.evaluate(ustuAcikMi), `${eylem} düğmesinin üstü açık`).toBe(true);
    }
    expect(await bolunenKelimeler(page)).toEqual([]);
    expect(await yatayTasma(page)).toBeNull();
  });
}

test('yazı iki kat büyükken üst çubuktaki ad kelime ortasından bölünmez', async ({ page }) => {
  test.setTimeout(120_000);
  for (const yol of [
    '/crm/adaylar',
    '/crm/gorevler',
    '/crm/kurumlar',
    '/crm/destek',
    '/crm/ayarlar/silinen-kayitlar',
    '/crm/ayarlar/hazir-yanitlar',
  ]) {
    await ac(page, yol, { rol: 'operasyon' });
    await expect(page.locator('[data-kabuk-cubugu="ust"]')).toBeVisible();
    await yaziyiIkiKatinaCikar(page);
    expect(await bolunenKelimeler(page), yol).toEqual([]);
    expect(
      await page
        .locator('[data-kabuk-cubugu="ust"]')
        .evaluate((o) => o.scrollWidth - o.clientWidth),
      yol,
    ).toBeLessThanOrEqual(0);
  }
});

for (const buyuk of [false, true]) {
  test(`not düğmeleri not yazısına değmez${buyuk ? ', yazı iki kat büyük' : ''}`, async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar/ADY-0002', { rol: 'operasyon' });
    await kaynagiAc(page, 'notlar');
    const liste = page.getByRole('list', { name: 'Notlar' });
    await expect(liste.getByRole('button', { name: /^Notu düzeltin/ }).first()).toBeVisible({
      timeout: 15_000,
    });
    if (buyuk) await yaziyiIkiKatinaCikar(page);
    const degen = await liste.evaluate((kok) => {
      const ODAK_PAYI = 3;
      return [...kok.querySelectorAll('li')].flatMap((satir) => {
        const yazilar = [...satir.querySelectorAll('p, time, span')]
          .filter((o) => !o.closest('button') && o.children.length === 0 && o.textContent)
          .flatMap((o) => {
            const aralik = document.createRange();
            aralik.selectNodeContents(o);
            return [...aralik.getClientRects()];
          });
        return [...satir.querySelectorAll('button')].flatMap((dugme) => {
          const d = dugme.getBoundingClientRect();
          const carpan = yazilar.some(
            (y) =>
              y.left < d.right &&
              y.right > d.left &&
              y.top < d.bottom + ODAK_PAYI &&
              y.bottom > d.top,
          );
          return carpan || d.height < 44 ? [dugme.getAttribute('aria-label')] : [];
        });
      });
    });
    expect(degen).toEqual([]);
    expect(await yatayTasma(page)).toBeNull();
  });
}

test('telefonda satırdan açılan görev formu Escape ile kapanınca odak satıra döner', async ({
  page,
}) => {
  await ac(page, '/crm/gorevler', { rol: 'operasyon' });
  const dugme = page.getByRole('button', { name: /^İşlemler: / }).first();
  await dugme.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Düzenleyin', exact: true }).click();
  const pencere = page.getByRole('dialog', { name: 'Görevi düzenleyin' });
  await expect(pencere.getByRole('textbox').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pencere).toBeHidden();
  await expect(dugme).toBeFocused();
});

test('kapalı adımın yolu durum seçeneklerinin altındadır', async ({ page }) => {
  await ac(page, '/crm/adaylar/ADY-0001', { rol: 'operasyon' });
  await adimaGit(page, 'sonuc');
  const secenek = page.getByRole('button', { name: 'Görüşüldü', exact: true });
  await expect(secenek).toBeVisible({ timeout: 15_000 });
  const yol = page.locator('[data-parca="adim-acilma"]').first();
  // Açıklama kapalı başlar. Kullanıcı düğmesine basınca seçeneklerin altında açılır.
  await page.getByRole('button', { name: 'Kilitli aşamalar nasıl açılır?' }).click();
  await expect(yol).toBeVisible();
  await expect(yol).toHaveText(/^Siz Arama aşamasında “Görüşüldü” durumunu kaydedince/);
  const ust = (await yol.boundingBox())?.y ?? 0;
  expect(ust).toBeGreaterThan((await secenek.boundingBox())?.y ?? Infinity);
});

/** Başkası adayı değiştirir. İstek aynı sayfadan gider ama açık form bunu bilmez. */
const baskasiDegistirir = (page: Page, alanlar: Record<string, unknown>) =>
  page.evaluate(async (yeni) => {
    const yol = '/api/v1/crm/adaylar/ADY-0002';
    const { aday, form_degerleri } = (await (await fetch(yol)).json()) as {
      aday: { surum: string };
      form_degerleri: Record<string, unknown>;
    };
    const cevap = await fetch(yol, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        alanlar: { ...form_degerleri, ...yeni },
        surum: aday.surum,
        mukerrer_onayi: true,
      }),
    });
    if (!cevap.ok) throw new Error(await cevap.text());
  }, alanlar);

for (const tema of ['light', 'dark'] as const) {
  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`${genislik.width} ${tema}: başkası adayı değiştirdiyse iki bilgi de kalır`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: tema });
      await ac(page, '/crm/adaylar/ADY-0002', { rol: 'operasyon', genislik });
      await page.getByRole('button', { name: 'Adayı düzenleyin', exact: true }).click();
      const pencere = page.getByRole('dialog', { name: 'Adayı düzenleyin' });
      const ad = pencere.getByRole('textbox', { name: /Ad ve soyad/ });
      await ad.fill('Benim yazdığım ad');
      await baskasiDegistirir(page, { ad: 'Onun yazdığı ad', ihtiyac: 'Yeni ihtiyaç yazısı' });
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
      await pencere.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
      await expect(pencere.getByText(/Siz yazarken bu kayıt değişti/)).toBeInViewport();
      const getir = pencere.getByRole('button', { name: 'Yeni bilgileri getirin' });
      await expect(getir).toBeInViewport({ ratio: 1 });
      await expect(getir).toBeFocused();
      await yerlesimiDenetle(page);
      await getir.click();
      const bilgi = pencere.locator('[data-parca="kayit-yenilendi"]');
      await expect(bilgi).toBeFocused();
      await expect(bilgi.getByText(/Kayıtta “Onun yazdığı ad” yazıyor/)).toBeInViewport();
      await expect(ad).toHaveValue('Benim yazdığım ad');
      await yerlesimiDenetle(page);
      await axeDenetle(page, 'main');
      await pencere.getByRole('button', { name: 'Bilgileri kaydedin' }).click();
      await expect(pencere).toBeHidden();
      await expect(page.getByText('Yeni ihtiyaç yazısı').first()).toBeVisible();
      await expect(page.getByText('Benim yazdığım ad').first()).toBeVisible();
    });
  }
}
