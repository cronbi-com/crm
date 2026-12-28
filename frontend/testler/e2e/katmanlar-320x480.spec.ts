/**
 * Kabul cümlesi: Kullanıcı 320 × 480 piksellik telefonda (iPhone 4) her katmanı kullanır.
 * Katman ekrana sığar ya da kendi içinde kayar. Düğmeler parmakla basılır, yazı okunur.
 *
 * Her katman iki temada ölçülür. Ölçülenler:
 * - katmanın ekran kenarlarına uzaklığı ve ekrana sığıp sığmadığı,
 * - içerik sığmıyorsa katmanın kendi içinde kayıp kaymadığı,
 * - yapışan ve sabit çubukların katmanı örtüp örtmediği,
 * - en küçük dokunma hedefi (en az 44 piksel) ve en küçük yazı (en az 14 piksel),
 * - sayfanın yana kayıp kaymadığı.
 *
 * `KATMAN_OLCUM_KLASORU` verilirse test ölçümleri ve ekran görüntülerini o klasöre yazar.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';
import { erkenEscapeDene } from './cekmeceYardimci';
import { durulmayiBekle, katmaniBekle } from './hareketOlcer';
import { ac, IPHONE4, type OrnekRol } from './yonetimYardimci';

const KLASOR = process.env.KATMAN_OLCUM_KLASORU;

interface KatmanOlcumu {
  /** Katmanın kutusu ve ekran kenarlarına uzaklığı, CSS piksel. */
  sol: number;
  ust: number;
  sag: number;
  alt: number;
  genislik: number;
  yukseklik: number;
  /** Katman ekranın içinde mi? */
  ekranaSigar: boolean;
  /** "sigiyor": içerik sığar. "kayar": içerik katmanın içinde kayar. "kesiliyor": içerik kesilir. */
  icerik: 'sigiyor' | 'kayar' | 'kesiliyor';
  /** Katmanın üstünde başka bir öğenin durduğu örnek nokta sayısı. Sıfır olmalıdır. */
  ortulenNokta: number;
  ortenOge: string | null;
  /** Katmandaki en küçük düğmenin kısa kenarı, CSS piksel. */
  enKucukHedef: number;
  /** Katmandaki en küçük yazı, CSS piksel. */
  enKucukYazi: number;
  /** Sayfanın yana taşması, CSS piksel. Sıfır olmalıdır. */
  yatayTasma: number;
}

/** Katmanı sayfada ölçer. `secici` katmanın görünen kutusudur. */
async function katmaniOlc(page: Page, secici: string): Promise<KatmanOlcumu> {
  return page.evaluate((s) => {
    const adaylar = Array.from(document.querySelectorAll<HTMLElement>(s)).filter((oge) => {
      const k = oge.getBoundingClientRect();
      return k.width > 0 && k.height > 0 && getComputedStyle(oge).visibility === 'visible';
    });
    const katman = adaylar.at(-1);
    if (!katman) throw new Error(`Katman bulunamadı: ${s}`);
    const kutu = katman.getBoundingClientRect();
    const en = window.innerWidth;
    const boy = window.innerHeight;

    // İçerik sığıyor mu? Sığmıyorsa katmanın içinde kayan bir kutu olmalıdır.
    let icerik: 'sigiyor' | 'kayar' | 'kesiliyor' = 'sigiyor';
    for (const oge of [katman, ...katman.querySelectorAll<HTMLElement>('*')]) {
      // Sıfır boyutlu kutu ekran okuyucu kopyasıdır, görünen içerik değildir.
      if (oge.clientHeight === 0 || oge.scrollHeight <= oge.clientHeight + 1) continue;
      const tasma = getComputedStyle(oge).overflowY;
      // antd seçim listesi uzun listeyi kendi kaydırıcısıyla kaydırır (rc-virtual-list).
      if (tasma === 'auto' || tasma === 'scroll' || oge.closest('.rc-virtual-list')) {
        icerik = 'kayar';
      } else if (tasma === 'hidden' || tasma === 'clip') {
        // Kesen kutunun içinde okunur içerik taşıyorsa içerik kesilir.
        const tasan = Array.from(oge.children).some(
          (cocuk) => cocuk.getBoundingClientRect().bottom > oge.getBoundingClientRect().bottom + 1,
        );
        if (tasan && icerik !== 'kayar') icerik = 'kesiliyor';
      }
    }

    // Katmanın üstünde başka öğe var mı? Yapışan çubuk katmanı örtmemelidir.
    let ortulenNokta = 0;
    let ortenOge: string | null = null;
    // Örnek noktalar köşeden içeridedir. Yuvarlak köşenin dışı katman değildir.
    const solSinir = Math.max(0, kutu.left) + 16;
    const sagSinir = Math.min(en, kutu.right) - 16;
    const ustSinir = Math.max(0, kutu.top) + 16;
    const altSinir = Math.min(boy, kutu.bottom) - 16;
    for (let i = 0; i < 5; i += 1) {
      for (let j = 0; j < 5; j += 1) {
        const x = solSinir + ((sagSinir - solSinir) * i) / 4;
        const y = ustSinir + ((altSinir - ustSinir) * j) / 4;
        const ustteki = document.elementFromPoint(x, y);
        if (ustteki && !katman.contains(ustteki) && !ustteki.contains(katman)) {
          // Katmanın kendi içinden açılan liste katmanın parçası sayılır.
          if (ustteki.closest('.ant-select-dropdown, .ant-picker-dropdown')) continue;
          ortulenNokta += 1;
          ortenOge ??= `${ustteki.tagName.toLowerCase()}.${String(ustteki.className).slice(0, 50)}`;
        }
      }
    }

    let enKucukHedef = Infinity;
    for (const oge of katman.querySelectorAll<HTMLElement>(
      'button, a[href], [role="button"], [role="tab"], .ant-select-item-option, .ant-select-selector, .ant-input, .ant-picker',
    )) {
      const k = oge.getBoundingClientRect();
      if (k.width === 0 || k.height === 0) continue;
      if (getComputedStyle(oge).visibility !== 'visible' || oge.closest('[aria-hidden="true"]'))
        continue;
      // Sözde öğeyle büyüyen dokunma alanı da sayılır.
      let kisa = Math.min(k.width, k.height);
      for (const sozde of ['::before', '::after']) {
        const stil = getComputedStyle(oge, sozde);
        if (stil.content === 'none' || stil.position !== 'absolute') continue;
        const genislik = parseFloat(stil.width);
        const yukseklik = parseFloat(stil.height);
        if (genislik > 0 && yukseklik > 0) kisa = Math.max(kisa, Math.min(genislik, yukseklik));
      }
      enKucukHedef = Math.min(enKucukHedef, kisa);
    }

    let enKucukYazi = Infinity;
    const gezgin = document.createTreeWalker(katman, NodeFilter.SHOW_TEXT);
    for (let dugum = gezgin.nextNode(); dugum; dugum = gezgin.nextNode()) {
      const ust = dugum.parentElement;
      if (!ust || !(dugum.textContent ?? '').trim()) continue;
      const k = ust.getBoundingClientRect();
      if (k.width === 0 || k.height === 0 || ust.closest('[aria-hidden="true"]')) continue;
      const stil = getComputedStyle(ust);
      if (stil.visibility !== 'visible' || stil.clipPath === 'inset(50%)') continue;
      if (stil.clip === 'rect(0px, 0px, 0px, 0px)' || (k.width <= 1 && k.height <= 1)) continue;
      enKucukYazi = Math.min(enKucukYazi, parseFloat(stil.fontSize));
    }

    const yuvarla = (n: number) => Math.round(n * 10) / 10;
    return {
      sol: yuvarla(kutu.left),
      ust: yuvarla(kutu.top),
      sag: yuvarla(en - kutu.right),
      alt: yuvarla(boy - kutu.bottom),
      genislik: yuvarla(kutu.width),
      yukseklik: yuvarla(kutu.height),
      ekranaSigar:
        kutu.left >= -1 && kutu.top >= -1 && kutu.right <= en + 1 && kutu.bottom <= boy + 1,
      icerik,
      ortulenNokta,
      ortenOge,
      enKucukHedef: Number.isFinite(enKucukHedef) ? yuvarla(enKucukHedef) : 0,
      enKucukYazi: Number.isFinite(enKucukYazi) ? yuvarla(enKucukYazi) : 0,
      yatayTasma: document.documentElement.scrollWidth - en,
    };
  }, secici);
}

interface Katman {
  ad: string;
  yol: string;
  rol: OrnekRol;
  /** Katmanın görünen kutusunun seçicisi. */
  secici: string;
  /** Katmanı açar. */
  ac: (page: Page) => Promise<void>;
  /** Katmanda dokunma hedefi beklenir mi? İpucu gibi salt yazı katmanında beklenmez. */
  hedefli?: boolean;
}

const KATMANLAR: readonly Katman[] = [
  {
    ad: 'ai-alt-sayfasi',
    yol: '/yonetim/kararlar',
    rol: 'sahip',
    secici: '.ant-drawer-content-wrapper',
    ac: async (page) => {
      const dugme = page.getByRole('button', { name: /^Yapay zekâ eylemleri/ }).first();
      await expect(dugme).toBeVisible({ timeout: 15_000 });
      await dugme.click();
      await expect(
        page.getByRole('dialog').getByRole('button', { name: /Açıklayın/ }),
      ).toBeVisible();
    },
  },
  {
    ad: 'form-cekmecesi',
    yol: '/crm/ayarlar/kullanicilar',
    rol: 'sahip',
    secici: '.ant-drawer-content-wrapper',
    ac: async (page) => {
      await page.getByRole('button', { name: 'Kullanıcı davet edin' }).click();
      const cekmece = page.getByRole('dialog', { name: 'Kullanıcı davet edin' });
      await expect(cekmece.getByRole('textbox', { name: /Adı ve soyadı/ })).toBeVisible();
    },
  },
  {
    ad: 'cekmecedeki-secim-listesi',
    yol: '/crm/ayarlar/kullanicilar',
    rol: 'sahip',
    secici: '.ant-select-dropdown',
    ac: async (page) => {
      await page.getByRole('button', { name: 'Kullanıcı davet edin' }).click();
      const cekmece = page.getByRole('dialog', { name: 'Kullanıcı davet edin' });
      await expect(cekmece.getByRole('textbox', { name: /Adı ve soyadı/ })).toBeVisible();
      // Çekmece açılınca odağı ilk alana verir. Liste ondan sonra açılır.
      await durulmayiBekle(page);
      await cekmece.getByRole('combobox', { name: /Rolü/ }).click();
      await expect(page.locator('.ant-select-item-option').first()).toBeVisible();
    },
  },
  {
    ad: 'sayfadaki-secim-listesi',
    yol: '/crm/adaylar',
    rol: 'ortak',
    secici: '.ant-select-dropdown',
    ac: async (page) => {
      await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
      await page.getByRole('combobox', { name: 'Adayın durumu' }).click();
      await expect(page.locator('.ant-select-item-option').first()).toBeVisible();
      await durulmayiBekle(page);
      // Liste ekrana sığmayan seçenekleri kendi içinde kaydırır. Son seçeneğe de ulaşılır.
      const liste = await page.locator('.ant-select-dropdown').last().boundingBox();
      if (!liste) throw new Error('Seçim listesi bulunamadı.');
      await page.mouse.move(liste.x + liste.width / 2, liste.y + liste.height / 2);
      await page.mouse.wheel(0, 400);
      const son = page.locator('.ant-select-item-option').filter({ hasText: 'Kapalı' });
      await expect(son).toBeInViewport();
    },
  },
  {
    ad: 'onay-penceresi',
    yol: '/yonetim/ay-kapanisi/2026-10',
    rol: 'sahip',
    secici: '.ant-modal',
    ac: async (page) => {
      const dugme = page.locator('main [data-katalog="ana-dugme"]').first();
      await expect(dugme).toBeVisible({ timeout: 15_000 });
      await dugme.click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    ad: 'karar-alt-sayfasi',
    yol: '/yonetim/kararlar',
    rol: 'sahip',
    secici: '.ant-drawer-content-wrapper',
    ac: async (page) => {
      const dugme = page.getByRole('button', { name: 'Karar verin' }).first();
      await expect(dugme).toBeVisible({ timeout: 15_000 });
      await dugme.click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
];

const olcumler: Record<string, KatmanOlcumu & { yapisanCubuk?: number }> = {};

test.afterAll(() => {
  if (!KLASOR || Object.keys(olcumler).length === 0) return;
  mkdirSync(KLASOR, { recursive: true });
  // Her işçi kendi dosyasını yazar. Dosyalar rapor için birleştirilir.
  const dosya = path.join(KLASOR, `olcumler-${process.pid}.json`);
  writeFileSync(dosya, `${JSON.stringify(olcumler, null, 2)}\n`);
});

// Bütün CRM formları aynı çekmeceyi (`FormCekmecesi`) kullanır.
test('320 × 480: form çekmecesi açılırken Escape basılırsa odak açan düğmeye döner', async ({
  page,
}) => {
  await ac(page, '/crm/ayarlar/kullanicilar', { rol: 'sahip', genislik: IPHONE4 });
  const acan = page.getByRole('button', { name: 'Kullanıcı davet edin' });
  await expect(acan).toBeVisible({ timeout: 15_000 });
  await erkenEscapeDene(page, acan, 'bottom');
});

for (const tema of ['aydinlik', 'karanlik'] as const) {
  test.describe(`320 × 480, ${tema} tema: katmanlar`, () => {
    for (const katman of KATMANLAR) {
      test(`${katman.ad}: ekrana sığar, örtülmez, düğmeleri ve yazısı yeterince büyüktür`, async ({
        page,
      }, bilgi) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: tema === 'karanlik' ? 'dark' : 'light' });
        await ac(page, katman.yol, { rol: katman.rol, genislik: IPHONE4 });
        await katman.ac(page);
        await katmaniBekle(page, katman.secici);

        const olcum = await katmaniOlc(page, katman.secici);
        olcumler[`${bilgi.project.name}/${tema}/${katman.ad}`] = olcum;
        if (KLASOR && bilgi.project.name === 'chromium') {
          mkdirSync(KLASOR, { recursive: true });
          await page.screenshot({
            path: path.join(KLASOR, `${katman.ad}-${tema}-320x480.jpg`),
            type: 'jpeg',
            quality: 72,
          });
        }
        const ozet = JSON.stringify(olcum);

        expect(olcum.ekranaSigar, `katman ekrana sığar: ${ozet}`).toBe(true);
        expect(olcum.icerik, `içerik kesilmez: ${ozet}`).not.toBe('kesiliyor');
        expect(olcum.ortulenNokta, `katmanı başka öğe örtmez: ${ozet}`).toBe(0);
        if (katman.hedefli !== false) {
          expect(
            olcum.enKucukHedef,
            `dokunma hedefi en az 44 piksel: ${ozet}`,
          ).toBeGreaterThanOrEqual(44);
        }
        expect(olcum.enKucukYazi, `yazı en az 14 piksel: ${ozet}`).toBeGreaterThanOrEqual(14);
        expect(olcum.yatayTasma, `sayfa yana kaymaz: ${ozet}`).toBeLessThanOrEqual(0);
        // Deponun ortak denetimleri de aynı sonucu vermelidir.
        expect(await yatayTasma(page)).toBeNull();
        expect(await kucukMetinleriBul(page)).toEqual([]);
        expect(await kucukHedefleriBul(page)).toEqual([]);
        // axe yalnız katmanı tarar. Arkadaki sayfanın denetimi kendi testindedir.
        const sonuc = await new AxeBuilder({ page: page as never })
          .include(katman.secici.split(',')[0])
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const agir = sonuc.violations
          .filter((i) => i.impact === 'serious' || i.impact === 'critical')
          .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
        expect(agir, 'katmanda ciddi axe ihlali olmamalı').toEqual([]);
      });
    }

    test('yapışan çubuklar ekranın yarısından azını kaplar ve içerik okunur kalır', async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: tema === 'karanlik' ? 'dark' : 'light' });
      await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: IPHONE4 });
      await expect(page.getByText('6 açık adayınız var.')).toBeVisible({ timeout: 15_000 });
      await durulmayiBekle(page);
      // Sayfa kaydırılır. Yapışan çubuklar yerinde kalır, öteki her şey kayar.
      await page.evaluate(() => window.scrollTo(0, 600));
      await page.waitForTimeout(200);
      const cubuklar = await page.evaluate(() => {
        const boy = window.innerHeight;
        const kaplanan = new Array<boolean>(boy).fill(false);
        const liste: { oge: string; ust: number; alt: number }[] = [];
        for (const oge of document.body.querySelectorAll<HTMLElement>('*')) {
          const stil = getComputedStyle(oge);
          if (stil.position !== 'fixed' && stil.position !== 'sticky') continue;
          const k = oge.getBoundingClientRect();
          if (k.width < window.innerWidth * 0.6 || k.height < 8) continue;
          if (k.bottom <= 0 || k.top >= boy || stil.visibility !== 'visible') continue;
          // Yapışan öğe yalnız ekranın kenarına yapışmışken sayılır.
          const yapisik = stil.position === 'fixed' || k.top <= 1 || k.bottom >= boy - 1;
          if (!yapisik) continue;
          liste.push({
            oge: `${oge.tagName.toLowerCase()}.${String(oge.className).slice(0, 40)}`,
            ust: Math.round(k.top),
            alt: Math.round(k.bottom),
          });
          for (
            let y = Math.max(0, Math.floor(k.top));
            y < Math.min(boy, Math.ceil(k.bottom));
            y += 1
          ) {
            kaplanan[y] = true;
          }
        }
        return { toplam: kaplanan.filter(Boolean).length, boy, liste };
      });
      const kalan = cubuklar.boy - cubuklar.toplam;
      olcumler[`${tema}/yapisan-cubuklar`] = {
        yapisanCubuk: cubuklar.toplam,
      } as (typeof olcumler)[string];
      // İçeriğe en az ekranın yarısı kalır: 480 pikselde en az 240 piksel.
      expect(kalan, JSON.stringify(cubuklar)).toBeGreaterThanOrEqual(cubuklar.boy / 2);
    });
  });
}
