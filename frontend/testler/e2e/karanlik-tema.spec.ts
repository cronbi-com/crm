/**
 * Kabul cümlesi: Kullanıcının sistemi karanlık temadaysa bütün ekran karanlık açılır.
 * Yazılar okunur, hiçbir yüzey açık renkte kalmaz. Belge önizlemeleri bilerek kâğıt rengindedir.
 *
 * Sınananlar:
 * - Tek başına çalışan uygulama sistemin tercihini izler ve tercih değişince hemen değişir.
 * - Beş ekran iki temada, 320 pikselde ve masaüstünde açılır: karar ekranı, aday listesi,
 *   aday formu, içinde seçim listesi açık çekmece ve raporlar.
 * - axe iki temada da ciddi ihlal bulmaz. Kontrast buna dahildir.
 * - Karanlık temada hiçbir yüzey açık renkte kalmaz. Açık temada sayfa açıktır.
 *
 * `TEMA_GORUNTU_KLASORU` verilirse test her ekranın görüntüsünü o klasöre yazar.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { durulmayiBekle, katmaniBekle } from './hareketOlcer';
import {
  BELGE_ONIZLEMELERI,
  grafikRenkleri,
  grafikYazilari,
  KARANLIK_YUZEY_SINIRI,
  kontrast,
  metinKontrastlari,
  serittekiRenkPayi,
  yaziPikselPayi,
  yuzeyleriOrnekle,
} from './temaYardimci';
import {
  ac,
  axeDenetle,
  GENISLIKLER,
  IPHONE4,
  type Genislik,
  type OrnekRol,
} from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

/** Test ekranı. İlk kabul ekranı 320 × 480 pikseldir (iPhone 4). */
type Boyut = { ad: string; width: number; height: number };
const GORUNTU_KLASORU = process.env.TEMA_GORUNTU_KLASORU;

/** Yazının kutudaki en küçük payı. Yazı çizilmezse pay sıfırdır. */
const YAZI_PAYI = 0.1;

type Tema = 'aydinlik' | 'karanlik';

interface Ekran {
  ad: string;
  yol: string;
  rol: OrnekRol;
  /** Ekran hazır olunca görünen öğeyi bekler ve gerekiyorsa katmanı açar. */
  hazirla: (page: Page) => Promise<void>;
}

const EKRANLAR: readonly Ekran[] = [
  {
    ad: 'kararlar',
    yol: '/yonetim/kararlar',
    rol: 'sahip',
    hazirla: async (page) => {
      await expect(page.getByText(/karar sizi bekliyor/).first()).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    ad: 'aday-listesi',
    yol: '/crm/adaylar',
    rol: 'ortak',
    hazirla: async (page) => {
      await expect(page.getByText('6 açık adayınız var.')).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    ad: 'aday-formu',
    yol: '/crm/adaylar/yeni',
    rol: 'ortak',
    hazirla: async (page) => {
      await expect(page.getByRole('combobox', { name: /Aday nereden geldi/ })).toBeVisible({
        timeout: 15_000,
      });
    },
  },
  {
    ad: 'cekmece-ve-secim',
    yol: '/crm/ayarlar/kullanicilar',
    rol: 'sahip',
    hazirla: async (page) => {
      await page.getByRole('button', { name: 'Kullanıcı davet edin' }).click();
      const cekmece = page.getByRole('dialog', { name: 'Kullanıcı davet edin' });
      await expect(cekmece.getByRole('textbox', { name: /Adı ve soyadı/ })).toBeVisible();
      // Çekmece açılışı bitince odağı kendine alır. Liste ondan önce açılırsa kapanır.
      await durulmayiBekle(page);
      await cekmece.getByRole('combobox', { name: /Rolü/ }).click();
      await expect(page.locator('.ant-select-item-option').first()).toBeVisible();
      await katmaniBekle(page, '.ant-select-dropdown');
    },
  },
  {
    ad: 'raporlar',
    yol: '/crm/raporlar',
    rol: 'sahip',
    hazirla: async (page) => {
      await expect(page.locator('main [data-katalog="grafik"]').first()).toBeVisible({
        timeout: 15_000,
      });
    },
  },
];

async function ekraniAc(page: Page, ekran: Ekran, tema: Tema, genislik: Boyut): Promise<void> {
  await page.emulateMedia({ colorScheme: tema === 'karanlik' ? 'dark' : 'light' });
  await ac(page, ekran.yol, { rol: ekran.rol, genislik });
  await ekran.hazirla(page);
  await durulmayiBekle(page);
}

async function goruntuAl(page: Page, ekran: Ekran, tema: Tema, genislik: Boyut, motor: string) {
  if (!GORUNTU_KLASORU || motor !== 'chromium') return;
  mkdirSync(GORUNTU_KLASORU, { recursive: true });
  await page.screenshot({
    path: path.join(GORUNTU_KLASORU, `${ekran.ad}-${tema}-${genislik.ad}.jpg`),
    type: 'jpeg',
    quality: 72,
  });
}

for (const genislik of [IPHONE4, MASAUSTU]) {
  for (const tema of ['karanlik', 'aydinlik'] as const) {
    test.describe(`Tema ${tema}, ${genislik.ad}`, () => {
      for (const ekran of EKRANLAR) {
        test(`${ekran.ad}: renkler temaya uyar ve yazılar okunur`, async ({ page }, bilgi) => {
          test.setTimeout(90_000);
          await ekraniAc(page, ekran, tema, genislik);

          await expect(page.locator('html')).toHaveAttribute('data-sp-tema', tema);
          const duzen = await page.evaluate(
            () => getComputedStyle(document.documentElement).colorScheme,
          );
          expect(duzen).toBe(tema === 'karanlik' ? 'dark' : 'light');

          const yuzeyler = await yuzeyleriOrnekle(page, 'body', BELGE_ONIZLEMELERI);
          expect(yuzeyler.length, 'ekranda yüzey ölçülmeli').toBeGreaterThan(0);
          if (tema === 'karanlik') {
            const acikKalan = yuzeyler.filter((y) => y.parlaklik > KARANLIK_YUZEY_SINIRI);
            expect(acikKalan, 'karanlık temada açık renkli yüzey kalmaz').toEqual([]);
          } else {
            const sayfa = await page.evaluate(
              () => getComputedStyle(document.body).backgroundColor,
            );
            expect(sayfa).toBe('rgb(244, 242, 236)');
          }
          await goruntuAl(page, ekran, tema, genislik, bilgi.project.name);
          await axeDenetle(page);
        });
      }
    });
  }
}

/**
 * Ana yüzeyin üstündeki işaretler. Karanlık sayfada ana yüzey kâğıt rengidir.
 * Beyaz onay işareti ve marka sarısı simge orada görünmez. Bu testler gerçek renkleri ölçer.
 */
/** Menüde seçili "Adaylar" öğesinin simgesi ve varsa noktası zemininde en az 3:1 kontrast verir. */
async function seciliSimgeyiDenetle(page: Page, menu: Locator): Promise<void> {
  const secili = menu.locator('a[aria-current="page"]:visible').filter({ hasText: 'Adaylar' });
  await expect(secili).toHaveCount(1);
  await durulmayiBekle(page);
  const renkler = await secili.evaluate((oge) => {
    // Simgenin kabı: masaüstü menüsü, "Daha fazla" listesi ya da alt sekme.
    const simge = oge.querySelector('.anticon, svg')?.closest('span[class]:not(.anticon)');
    const nokta = getComputedStyle(oge, '::after');
    return {
      zemin: getComputedStyle(oge).backgroundColor,
      simge: simge ? getComputedStyle(simge).color : '',
      simgeZemini: simge ? getComputedStyle(simge).backgroundColor : '',
      nokta: nokta.content !== 'none' ? nokta.backgroundColor : '',
    };
  });
  expect(renkler.simge, 'seçili öğenin simgesi bulunur').not.toBe('');
  // Simgenin kendi dolgusu varsa simge o dolgunun üstündedir.
  const arka = /rgba?\(0, 0, 0, 0\)/.test(renkler.simgeZemini)
    ? renkler.zemin
    : renkler.simgeZemini;
  // Saydam zemin ölçülemez: kontrast siyaha göre hesaplanır ve yanlış geçer.
  expect(arka, 'simge kendi dolgusunun üstündedir').not.toMatch(/rgba?\(0, 0, 0, 0\)/);
  expect(kontrast(renkler.simge, arka), JSON.stringify(renkler)).toBeGreaterThanOrEqual(3);
  if (renkler.nokta) {
    expect(kontrast(renkler.nokta, renkler.zemin), JSON.stringify(renkler)).toBeGreaterThanOrEqual(
      3,
    );
  }
}

test.describe('Karanlık tema: ana yüzeydeki işaretler okunur', () => {
  test('onay kutusunun işareti ve ipucu balonunun zemini bölgenin rengindedir', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await ac(page, '/crm/gorevler', { rol: 'ortak', genislik: MASAUSTU });
    const kutu = page.locator('main .ant-checkbox').first();
    await expect(kutu).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    // Kutu seçili duruma getirilir. Görev tamamlanmasın diye yalnız görünüm sınıfı eklenir.
    const renkler = await kutu.evaluate(async (oge) => {
      oge.classList.add('ant-checkbox-checked');
      await new Promise((bitti) => requestAnimationFrame(() => requestAnimationFrame(bitti)));
      await Promise.all(oge.getAnimations().map((a) => a.finished.catch(() => null)));
      const stil = getComputedStyle(oge);
      return {
        zemin: stil.backgroundColor,
        isaret: getComputedStyle(oge, '::after').borderBottomColor,
        ipucu: stil.getPropertyValue('--ant-color-bg-spotlight').trim().toLowerCase(),
      };
    });
    expect(kontrast(renkler.isaret, renkler.zemin), JSON.stringify(renkler)).toBeGreaterThanOrEqual(
      3,
    );
    // İpucu balonu sayfanın tersi tondadır: kâğıt zemin, mürekkep yazı.
    expect(renkler.ipucu).toBe('#f1eee6');
  });

  test('AI çubuğunun simgeleri çubuğun zemininde en az 3:1 kontrast verir', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await ac(page, '/yonetim/kararlar', { rol: 'sahip', genislik: MASAUSTU });
    const dugme = page.locator('main nav [data-katalog="ai-dugmesi"]').first();
    await expect(dugme).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    await dugme.click();
    const cubuk = page.locator('[data-katalog="ai-eylem-cubugu"][data-bicim="yuzen"]');
    await expect(cubuk).toBeVisible();
    await durulmayiBekle(page);
    const renkler = await cubuk.evaluate((oge) => {
      const simge = oge.querySelector('.anticon');
      return {
        zemin: getComputedStyle(oge).backgroundColor,
        simge: simge ? getComputedStyle(simge).color : '',
        odak: getComputedStyle(oge).getPropertyValue('--sp-odak-renk').trim(),
        isaret: getComputedStyle(oge).getPropertyValue('--sp-renk-birincil-ustu-isaret').trim(),
      };
    });
    expect(kontrast(renkler.simge, renkler.zemin), JSON.stringify(renkler)).toBeGreaterThanOrEqual(
      3,
    );
    // Odak çizgisi de aynı işaret rengindedir.
    expect(renkler.odak).toBe(renkler.isaret);
  });

  for (const genislik of [IPHONE4, MASAUSTU]) {
    test(`${genislik.ad}: seçili menü öğesinin simgesi zemininde en az 3:1 kontrast verir`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await ac(page, '/crm/adaylar', { rol: 'ortak', genislik });
      await expect(page.getByText('6 açık adayınız var.')).toBeVisible({ timeout: 15_000 });
      // Telefonda "Adaylar" hem alt sekmede hem "Daha fazla" listesindedir. İkisi de ölçülür.
      const menuler = [page.locator('body')];
      if (genislik === IPHONE4) {
        menuler[0] = page.getByRole('navigation', { name: 'Ana sekmeler' });
        menuler.push(page.getByRole('dialog', { name: 'Diğer sayfalar' }));
      }
      for (const [sira, menu] of menuler.entries()) {
        if (sira === 1) {
          await page.getByRole('button', { name: 'Daha fazla' }).click();
          await katmaniBekle(page, '.ant-drawer-content-wrapper');
        }
        await seciliSimgeyiDenetle(page, menu);
      }
    });
  }
});
/** Yarı saydam bir rengi opak zeminle karıştırır. Dönüş `rgb(r, g, b)` biçimindedir. */
function karistir(renk: string, zemin: string): string {
  const coz = (deger: string) =>
    (/rgba?\(([^)]+)\)/.exec(deger)?.[1] ?? '255, 255, 255')
      .split(/[,\s/]+/)
      .filter(Boolean)
      .map(Number);
  const [r, g, b, a = 1] = coz(renk);
  const [zr, zg, zb] = coz(zemin);
  const kat = (on: number, arka: number) => Math.round(on * a + arka * (1 - a));
  return `rgb(${kat(r, zr)}, ${kat(g, zg)}, ${kat(b, zb)})`;
}

/** Açık seçim listesinin durum renkleri ve seçim kutusunun okunun kontrastı. */
async function secimDurumlari(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const liste = Array.from(document.querySelectorAll('.ant-select-dropdown'))
      .filter((oge) => getComputedStyle(oge).display !== 'none')
      .at(-1);
    const durum = (secici: string) => {
      const secenek = liste?.querySelector(secici);
      if (!secenek) return null;
      const icerik = secenek.querySelector('.ant-select-item-option-content') ?? secenek;
      return {
        zemin: getComputedStyle(secenek).backgroundColor,
        yazi: getComputedStyle(icerik).color,
      };
    };
    const ok = document.querySelector(
      '.ant-select-open .ant-select-suffix, .ant-select-open .ant-select-arrow',
    );
    const kutu = document.querySelector('.ant-select-open');
    return {
      uzerinde: durum('.ant-select-item-option-active:not(.ant-select-item-option-selected)'),
      secili: durum('.ant-select-item-option-selected'),
      liste: liste ? getComputedStyle(liste).backgroundColor : null,
      ok: ok ? getComputedStyle(ok).color : null,
      kutu: kutu ? getComputedStyle(kutu).backgroundColor : null,
    };
  });
}

for (const tema of ['aydinlik', 'karanlik'] as const) {
  test.describe(`Seçim kutuları, ${tema} tema`, () => {
    test('şema formunun ve kataloğun seçim listesi aynı durumları gösterir ve okunur', async ({
      page,
    }) => {
      // Ekran ölçümünün bulguları (R4 ve R8): şema formunda üzerinde durulan seçenek
      // açık temada 2,11:1, karanlıkta 3,92:1 kontrast veriyordu. Seçim kutusunun oku 1,83:1 idi.
      await page.emulateMedia({ colorScheme: tema === 'karanlik' ? 'dark' : 'light' });
      const olc = async (yol: string, kok: string) => {
        await ac(page, yol, { rol: 'ortak', genislik: MASAUSTU });
        const kutu = page.locator(`${kok} .ant-select`).first();
        await expect(kutu).toBeVisible({ timeout: 15_000 });
        await durulmayiBekle(page);
        await kutu.scrollIntoViewIfNeeded();
        await kutu.click();
        await katmaniBekle(page, '.ant-select-dropdown');
        // Üzerinde durulan seçenek seçili olandan farklı olsun diye ok tuşuyla bir aşağı inilir.
        await page.keyboard.press('ArrowDown');
        await durulmayiBekle(page);
        return secimDurumlari(page);
      };
      const sema = await olc('/profil', 'main form');
      const katalog = await olc('/crm/adaylar', 'main');
      for (const [ad, olcum] of [
        ['şema formu', sema],
        ['katalog', katalog],
      ] as const) {
        expect(olcum.uzerinde, `${ad}: üzerinde durulan seçenek ölçülmeli`).not.toBeNull();
        expect(olcum.ok && olcum.kutu, `${ad}: ok ölçülmeli`).toBeTruthy();
        // Yarı saydam dolgu listenin zeminiyle karışır. Kontrast karışmış renkten hesaplanır.
        const zemin = (renk: string) => karistir(renk, olcum.liste ?? 'rgb(255, 255, 255)');
        for (const durum of [olcum.uzerinde, olcum.secili]) {
          if (!durum) continue;
          expect(
            kontrast(durum.yazi, zemin(durum.zemin)),
            `${ad}: ${durum.yazi} / ${durum.zemin}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        expect(
          kontrast(olcum.ok ?? '', zemin(olcum.kutu ?? '')),
          `${ad}: ok ${olcum.ok} / ${olcum.kutu}`,
        ).toBeGreaterThanOrEqual(3);
      }
      // İki seçim kutusu aynı durum renklerini gösterir.
      expect(sema.uzerinde).toEqual(katalog.uzerinde);
      if (sema.secili && katalog.secili) expect(sema.secili).toEqual(katalog.secili);
    });
  });
}

for (const tema of ['aydinlik', 'karanlik'] as const) {
  test(`sarılı seçim grubu, ${tema} tema: seçili seçenek kendi dolgusunda okunur`, async ({
    page,
  }) => {
    // Dar ekranda seçenekler alt satıra geçer. Kayan dolgu o zaman görünmez.
    // Seçili seçenek kendi zeminini boyar ve yazısı o zeminde okunur.
    await page.emulateMedia({ colorScheme: tema === 'karanlik' ? 'dark' : 'light' });
    await ac(page, '/yonetim/ay-kapanisi/2026-11', { rol: 'sahip', genislik: IPHONE4 });
    const grup = page.getByRole('radiogroup', { name: /Takvimde gösterilecek olaylar/ });
    await expect(grup).toBeVisible({ timeout: 15_000 });
    await grup.evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    await durulmayiBekle(page);

    const olc = async () => {
      const olcum = await grup.evaluate((oge) => {
        const secili = oge.querySelector('.ant-segmented-item:has(input:checked)');
        const etiket = secili?.querySelector('.ant-segmented-item-label');
        const basparmak = oge.querySelector('.ant-segmented-thumb');
        const kutu = secili?.getBoundingClientRect();
        const aralik = document.createRange();
        if (etiket) aralik.selectNodeContents(etiket);
        const yaziKutusu = aralik.getBoundingClientRect();
        return {
          yaziKutusu: {
            x: yaziKutusu.x,
            y: yaziKutusu.y,
            width: yaziKutusu.width,
            height: yaziKutusu.height,
          },
          satir: new Set(
            Array.from(oge.querySelectorAll('.ant-segmented-item')).map((s) =>
              Math.round(s.getBoundingClientRect().top),
            ),
          ).size,
          dolgu: secili ? getComputedStyle(secili).backgroundColor : '',
          yazi: etiket ? getComputedStyle(etiket).color : '',
          basparmak: basparmak ? getComputedStyle(basparmak).opacity : '0',
          kutu: kutu ? { x: kutu.x, y: kutu.y, width: kutu.width, height: kutu.height } : null,
        };
      });
      expect(olcum.satir, 'seçenekler alt satıra geçmiştir').toBeGreaterThan(1);
      expect(olcum.basparmak, 'kayan dolgu görünmez').toBe('0');
      expect(olcum.kutu).not.toBeNull();
      expect(
        kontrast(olcum.yazi, olcum.dolgu),
        `yazı ${olcum.yazi}, dolgu ${olcum.dolgu}`,
      ).toBeGreaterThanOrEqual(7);
      // Piksellerle: seçeneğin çoğu dolgu rengindedir, yazının pikselleri de yazı rengindedir.
      const kutu = olcum.kutu as { x: number; y: number; width: number; height: number };
      const dolguPayi = await serittekiRenkPayi(page, kutu, olcum.dolgu);
      const yaziPayi = await yaziPikselPayi(page, olcum.yaziKutusu, olcum.yazi, olcum.dolgu);
      expect(dolguPayi, 'dolgunun boyanan payı').toBeGreaterThan(0.6);
      // Harfin kenarı yumuşatılır. Tam yazı rengindeki piksel sayısı işletim sistemine göre değişir.
      // Bu yüzden dolgudan çok yazıya yakın olan pikseller sayılır.
      expect(yaziPayi, 'yazının boyanan payı').toBeGreaterThan(YAZI_PAYI);
    };

    await olc();
    // Başka bir seçenek seçilince dolgu ve yazı onunla birlikte gider.
    const oteki = grup.locator('.ant-segmented-item:not(:has(input:checked))').last();
    await oteki.click();
    await durulmayiBekle(page);
    await olc();
  });
}

test.describe('Karanlık tema: yapay zekâ açıklaması', () => {
  for (const genislik of [IPHONE4, MASAUSTU]) {
    test(`${genislik.ad}: açıklamanın sonuç cümlesi okunur`, async ({ page }) => {
      // Ekran ölçümünün bulgusu (R2): sonuç cümlesi karanlık temada 1,04:1 kontrastla görünmüyordu.
      // Kartın sarı dolgusu kaldırılmış ama sarı üstü yazı rengi kalmıştı.
      await page.emulateMedia({ colorScheme: 'dark' });
      await ac(page, '/hakedis/2026-11', { rol: 'ortak', genislik });
      const dugme = page.getByRole('button', { name: /^Yapay zekâ eylemleri/ }).first();
      await expect(dugme).toBeVisible({ timeout: 15_000 });
      await durulmayiBekle(page);
      await dugme.click();
      await page
        .getByRole('button', { name: /^Açıklayın/ })
        .first()
        .click();
      const panel = page.locator('[data-katalog="aciklama-paneli"]');
      await expect(panel.locator('[data-katalog="iz-adimlari"]')).toBeVisible({ timeout: 15_000 });
      await katmaniBekle(page, '.ant-drawer-content-wrapper');
      const yazilar = await metinKontrastlari(page, '[data-katalog="aciklama-paneli"]');
      expect(yazilar.length, 'açıklamada yazı ölçülmeli').toBeGreaterThan(3);
      expect(
        yazilar.filter((y) => y.oran < 4.5),
        'açıklamadaki her yazı en az 4,5:1 kontrast verir',
      ).toEqual([]);
    });
  }
});

test.describe('Tema: canlı değişim', () => {
  test('sistem tercihi değişince ekran yeniden yüklenmeden ve hareketsiz değişir', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: MASAUSTU });
    await expect(page.getByText('6 açık adayınız var.')).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    // Sayfa yenilenirse bu işaret kaybolur.
    await page.evaluate(() => {
      (window as unknown as { temaIsareti?: string }).temaIsareti = 'duruyor';
    });
    await expect(page.locator('html')).toHaveAttribute('data-sp-tema', 'aydinlik');

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-sp-tema', 'karanlik');
    const karanlik = await page.evaluate(() => ({
      zemin: getComputedStyle(document.body).backgroundColor,
      isaret: (window as unknown as { temaIsareti?: string }).temaIsareti,
      // Tema değişimi çapraz solma yapmaz: hiçbir renk geçişle değişmez.
      // `[data-sp-tema-degisiyor]` kuralı kalkarsa antd'nin renk geçişleri burada yakalanır.
      gecis: document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)))
        .filter((ad) => /color|shadow|opacity|background|fill|stroke/i.test(ad)),
    }));
    expect(karanlik.zemin).toBe('rgb(18, 17, 16)');
    expect(karanlik.isaret).toBe('duruyor');
    expect(karanlik.gecis).toEqual([]);
    const yuzeyler = await yuzeyleriOrnekle(page, 'body', BELGE_ONIZLEMELERI);
    expect(yuzeyler.filter((y) => y.parlaklik > KARANLIK_YUZEY_SINIRI)).toEqual([]);

    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-sp-tema', 'aydinlik');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(244, 242, 236)',
    );
  });

  test('grafik tema değişince renklerini yeniler', async ({ page }) => {
    // İnceleme bulgusu: grafik rengi html öğesinden bir kez okunuyordu ve tema değişince eski kalıyordu.
    await page.emulateMedia({ colorScheme: 'light' });
    await ac(page, '/yonetim/karlilik', { rol: 'sahip', genislik: MASAUSTU });
    const cizim = page.locator('main [data-katalog="grafik"] svg').first();
    await expect(cizim).toBeVisible({ timeout: 20_000 });
    // İkinci çizgi bilgi rengindedir. Açık temada koyu mavi, karanlık temada açık mavidir.
    await expect.poll(() => grafikRenkleri(page, 'main')).toContain('#0a4a8f');

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-sp-tema', 'karanlik');
    await expect.poll(() => grafikRenkleri(page, 'main')).toContain('#9cc8ff');
    const karanlik = await grafikRenkleri(page, 'main');
    expect(karanlik, 'açık temanın rengi kalmaz').not.toContain('#0a4a8f');
    // Birinci çizgi ana renktedir. Karanlık temada mürekkep değil, kâğıt rengidir.
    expect(karanlik).toContain('#f1eee6');
    expect(karanlik).not.toContain('#14171c');

    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => grafikRenkleri(page, 'main')).toContain('#0a4a8f');
  });

  for (const [ad, yol, rol, genislik] of [
    ['yatay çubuk grafiği', '/crm/raporlar', 'sahip', MASAUSTU],
    ['çizgi grafiği', '/yonetim/karlilik', 'sahip', MASAUSTU],
    // Sahibin bulguyu gördüğü sayfa: yatay çubuklar ve dönem çizgisi buradadır.
    ['Dashboard, ortak, masaüstü', '/dashboard', 'ortak', MASAUSTU],
    ['Dashboard, sahip, masaüstü', '/dashboard', 'sahip', MASAUSTU],
    ['Dashboard, ortak, 320 × 480', '/dashboard', 'ortak', IPHONE4],
  ] as const) {
    test(`karanlık temada ${ad}: eksen ve gösterge yazısı okunur`, async ({ page }) => {
      // Sahibin bulgusu: eksen yazıları karanlık yüzeyde çok silikti.
      // Yatay çubukta eksen türü değişir. Grafik o eksende tema rengini kaybediyordu.
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: 'dark' });
      await ac(page, yol, { rol, genislik });
      await expect(page.locator('main [data-katalog="grafik"]').first()).toBeAttached({
        timeout: 20_000,
      });
      // Grafik ekrana gelince çizilir. Her grafik sırayla ekrana getirilir.
      const grafikler = page.locator('main [data-katalog="grafik"]');
      const adet = await grafikler.count();
      for (let i = 0; i < adet; i += 1) {
        await grafikler.nth(i).evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
        // Kartın simgesi de svg'dir. Bu yüzden grafiğin kendi yazısı beklenir.
        await expect(grafikler.nth(i).locator('svg text').first()).toBeAttached({
          timeout: 20_000,
        });
      }
      await durulmayiBekle(page);
      expect(await page.evaluate(() => document.fonts.check('16px Roboto')), 'Roboto yüklü').toBe(
        true,
      );
      const yazilar = await grafikYazilari(page, 'main');
      expect(yazilar.length, 'grafikte yazı ölçülmeli').toBeGreaterThan(3);
      const silik = yazilar
        .map((y) => ({ ...y, oran: Math.round(kontrast(y.renk, y.yuzey) * 100) / 100 }))
        .filter((y) => y.oran < 4.5);
      expect(silik, 'grafikteki her yazı en az 4,5:1 kontrast verir').toEqual([]);
      // ECharts dilim kenarını ve gösterge simgesini varsayılan olarak beyaz çizer.
      // Karanlık yüzeyde beyaz çizgi token dışı bir renktir. Grafik onu yüzey rengiyle çizer.
      const beyazCizgi = await page.evaluate(
        () =>
          Array.from(document.querySelectorAll('main [data-katalog="grafik"] svg path')).filter(
            (yol) =>
              /^(#fff|#ffffff|white|rgb\(255, ?255, ?255\))$/i.test(
                yol.getAttribute('stroke') ?? '',
              ),
          ).length,
      );
      expect(beyazCizgi, 'grafikte beyaz çizgi olmamalı').toBe(0);
    });
  }

  test('e-posta önizlemesi karanlık temada da kâğıt rengindedir ve çerçevelidir', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await ac(page, '/crm/adaylar/ADY-0001/eposta', { rol: 'ortak', genislik: MASAUSTU });
    const kutu = page.locator('[class*="kagit"]').first();
    await expect(kutu).toBeVisible({ timeout: 15_000 });
    const stil = await kutu.evaluate((oge) => {
      const s = getComputedStyle(oge);
      return { zemin: s.backgroundColor, duzen: s.colorScheme, golge: s.boxShadow };
    });
    expect(stil.zemin).toBe('rgb(255, 255, 255)');
    expect(stil.duzen).toBe('light');
    // Karanlık sayfada kâğıdı ince açık bir çizgi çerçeveler.
    expect(stil.golge).toContain('rgba(255, 255, 255');
    // Önizleme çerçevesinde betik çalışmaz. axe çerçevenin içine giremez.
    await axeDenetle(page, 'iframe');
  });
});
