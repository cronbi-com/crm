import { expect, test, type Page } from '@playwright/test';
import { adimaGit, isAlani, type AkisAdimi } from './akisYardimci';
import { ac } from './yonetimYardimci';

/**
 * Kabul cümlesi: Yazı iki katına çıkınca aday ve fırsat sayfası yana kaymaz, hiçbir yazı kesilmez.
 * Masaüstünde iş kartının genişliği adımdan adıma değişmez.
 */
const SAYFALAR: { ad: string; yol: string; adimlar: readonly AkisAdimi[] }[] = [
  { ad: 'aday', yol: '/crm/adaylar/ADY-0001', adimlar: ['arama', 'sonuc', 'not', 'sonrasi'] },
  { ad: 'fırsat', yol: '/crm/firsatlar/FRS-0001', adimlar: ['gorusme', 'not', 'teklif', 'asama'] },
];

/** Yazı belirteçleri pikseldir. Bu yüzden her öğenin kendi yazı boyu iki katına çıkar. */
const yaziyiBuyut = (page: Page) =>
  page.evaluate(() => {
    const ogeler = [...document.querySelectorAll<HTMLElement>('body *')].filter(
      (oge) => !oge.dataset.buyudu,
    );
    const boylar = ogeler.map((oge) => parseFloat(getComputedStyle(oge).fontSize));
    ogeler.forEach((oge, i) => {
      oge.dataset.buyudu = 'evet';
      oge.style.setProperty('font-size', `${String((boylar[i] ?? 16) * 2)}px`, 'important');
    });
  });

/** Akış sayfasında kutusuna sığmayan yazılar ve sayfanın yana taşması. */
const sorunlar = (page: Page) =>
  page.evaluate(() => {
    const kok = document.querySelector('[data-iki-sutun]');
    const bulunan: string[] = [];
    const sayfa = document.documentElement;
    if (sayfa.scrollWidth > sayfa.clientWidth) bulunan.push(`sayfa ${String(sayfa.scrollWidth)}`);
    for (const oge of kok?.querySelectorAll<HTMLElement>('*') ?? []) {
      const yazi = [...oge.childNodes].some(
        (d) => d.nodeType === Node.TEXT_NODE && (d.textContent ?? '').trim() !== '',
      );
      const kutu = oge.getBoundingClientRect();
      if (!yazi || kutu.width <= 1 || kutu.height <= 1) continue;
      const bicim = getComputedStyle(oge);
      const kesik = bicim.overflowX !== 'visible' && oge.scrollWidth > oge.clientWidth + 1;
      // Yazı, içinde durduğu düğmeden dışarı çıkmaz ve yandaki düğmenin üstüne binmez.
      const dugme = oge.closest('button, a')?.getBoundingClientRect();
      const aralik = document.createRange();
      aralik.selectNodeContents(oge);
      const satirlar = aralik.getBoundingClientRect();
      const tasan = dugme && (satirlar.right > dugme.right + 1 || satirlar.left < dugme.left - 1);
      const disarida = kutu.right > sayfa.clientWidth + 1 || kutu.left < -1;
      if (kesik || disarida || tasan)
        bulunan.push(`${oge.tagName}: ${(oge.textContent ?? '').slice(0, 40)}`);
    }
    // Tek kelime harf harf bölünmez. Üst kartta telefon adın üstüne binmez.
    for (const oge of kok?.querySelectorAll<HTMLElement>('*') ?? []) {
      const kelime = oge.childNodes.length === 1 && oge.firstChild?.nodeType === Node.TEXT_NODE;
      if (!kelime || !/^[\p{L}]+$/u.test((oge.textContent ?? '').trim())) continue;
      const aralik = document.createRange();
      aralik.selectNodeContents(oge);
      const satir = new Set([...aralik.getClientRects()].map((k) => Math.round(k.top)));
      if (satir.size > 1) bulunan.push(`bölünen kelime: ${oge.textContent ?? ''}`);
    }
    const ad = kok?.querySelector('h2')?.getBoundingClientRect();
    const telefon = kok?.querySelector('a[href^="tel:"]')?.getBoundingClientRect();
    if (
      ad &&
      telefon &&
      telefon.left < ad.right &&
      telefon.right > ad.left &&
      telefon.top < ad.bottom - 1 &&
      telefon.bottom > ad.top + 1
    ) {
      bulunan.push('telefon adın üstünde');
    }
    return bulunan;
  });

for (const sayfa of SAYFALAR) {
  for (const ekran of [
    { width: 320, height: 640 },
    { width: 1280, height: 900 },
  ]) {
    test(`${sayfa.ad}, ${ekran.width} piksel: yazı iki katken taşma ve kesilme yoktur`, async ({
      page,
    }) => {
      await ac(page, sayfa.yol, { rol: 'ortak', genislik: ekran });
      await expect(isAlani(page)).toBeVisible();
      for (const adim of sayfa.adimlar) {
        await adimaGit(page, adim);
        await yaziyiBuyut(page);
        expect(await sorunlar(page), adim).toEqual([]);
      }
    });
  }

  test(`${sayfa.ad}: kartın genişliği adımlar arasında değişmez`, async ({ page }) => {
    await ac(page, sayfa.yol, { rol: 'ortak', genislik: { width: 1280, height: 900 } });
    await expect(isAlani(page)).toBeVisible();
    const genislikler = new Set<number>();
    for (const adim of sayfa.adimlar) {
      await adimaGit(page, adim);
      await expect(page.getByRole('complementary').last()).toBeVisible();
      genislikler.add(Math.round((await isAlani(page).boundingBox())?.width ?? 0));
    }
    expect([...genislikler]).toHaveLength(1);
  });
}
