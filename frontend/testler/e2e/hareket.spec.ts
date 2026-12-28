/**
 * Kabul cümlesi: Kullanıcı bir öğeye tıklar. Ekran hemen yeni içeriği gösterir ve hiçbir şey bozulmaz.
 *
 * Sınananlar (`docs/tasarim/HAREKET.md` kuralları):
 * - Ayrıntı bölgesinde hiçbir karede birden çok başlık ya da birden çok ana düğme görünmez.
 * - Hareket eden bir üst öğe hiçbir karede yazıyı kırpmaz. Yalnız opacity ve transform hareket eder.
 * - Eylem satırı ve bölge yerinden oynamaz.
 * - Adres, seçim ve odak tıklamadan sonraki ilk karede yenidir. Hareketi beklemez.
 * - İlk çizimde hareket yoktur. Az hareket tercihinde hiçbir hareket oynamaz.
 * - Açılan bölüm ve pencere de aynı kurallara uyar.
 *
 * Kareler sayfada `requestAnimationFrame` ile ölçülür. Ölçer `hareketOlcer.ts` dosyasındadır.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  durulmayiBekle,
  kareBekle,
  olcumuBaslat,
  olcumuBitir,
  ozetle,
  tiklamaNoktasi,
  tikSonrasiIlkKareler,
  type Kare,
  type OlcerAyari,
} from './hareketOlcer';
import { ac, GENISLIKLER, IPHONE4, type Genislik, type OrnekRol } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

/**
 * İçerik değişirken hareket edebilen özellikler. Başka bir özellik hareket ederse test durur.
 * Boya özellikleri (renk, zemin, gölge) yalnız geri bildirimdir ve yer değiştirmez.
 */
const IZINLI_OZELLIKLER = [
  'opacity',
  'transform',
  'translate',
  'color',
  'backgroundColor',
  'borderColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'boxShadow',
  'fill',
  'stroke',
  'visibility',
  'display',
];
/** Kutu ölçümünde yuvarlama payı, piksel. */
const PAY = 1;

interface BolunmusEkran {
  ad: string;
  yol: string;
  rol: OrnekRol;
  /** Liste öğelerinin seçicisi. */
  oge: string;
  /** Adresteki seçim anahtarı. */
  anahtar: string;
  olcer: OlcerAyari;
}

const KARARLAR: BolunmusEkran = {
  ad: 'kararlar',
  yol: '/yonetim/kararlar',
  rol: 'sahip',
  oge: 'main nav li > button:first-child',
  anahtar: 'karar',
  olcer: {
    bolge: 'main nav + *',
    baslik: 'h2',
    anaDugme: '[data-katalog="ana-dugme"]',
    eylem: '[data-katalog="ana-dugme"], a[aria-describedby]',
    secili: 'main nav [aria-current]',
  },
};

const FIRSATLAR: BolunmusEkran = {
  ad: 'CRM fırsatlar',
  yol: '/crm/firsatlar?gorunum=bolunmus',
  rol: 'ortak',
  oge: 'main nav a[data-kod]',
  anahtar: 'secili',
  olcer: {
    bolge: 'main nav + section',
    // Kaydın adı. Bölüm başlıkları da h2'dir, onlar sayılmaz.
    baslik: 'h2[class*="kayitAdi"]',
    anaDugme: '[data-katalog="ana-dugme"]',
    eylem: '[data-katalog="ana-dugme"]',
    secili: 'main nav [aria-current]',
  },
};

/** Ekranı açar, listeyi ekranın ortasına getirir ve ilk çizimin durulmasını bekler. */
async function bolunmusuAc(page: Page, ekran: BolunmusEkran): Promise<void> {
  await ac(page, ekran.yol, { rol: ekran.rol, genislik: MASAUSTU });
  await expect(page.locator(ekran.oge).nth(2)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(ekran.olcer.bolge).locator(ekran.olcer.baslik)).toHaveCount(1, {
    timeout: 15_000,
  });
  // Yapışan üst çubuk öğeleri örtmesin diye ikinci öğe ekranın ortasına getirilir.
  await page
    .locator(ekran.oge)
    .nth(1)
    .evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
  await durulmayiBekle(page);
}

/** Tıklamadan sonra ölçülecek en az kare sayısı. */
const EN_AZ_KARE = 21;

/**
 * Liste öğelerine hızlıca tıklar ve kareleri döndürür. Tıklamalar arası 70 milisaniyedir.
 * Yavaş makinede her tıklamanın en az bir karesi beklenir.
 */
async function hizliTikla(
  page: Page,
  ekran: BolunmusEkran,
  sira: readonly number[],
): Promise<Kare[]> {
  const noktalar = [
    await tiklamaNoktasi(page, ekran.oge, 0),
    await tiklamaNoktasi(page, ekran.oge, 1),
    await tiklamaNoktasi(page, ekran.oge, 2),
  ];
  await olcumuBaslat(page, ekran.olcer);
  await page.waitForTimeout(80);
  for (const [i, no] of sira.entries()) {
    await page.mouse.click(noktalar[no].x, noktalar[no].y);
    await page.waitForTimeout(70);
    await kareBekle(page, i + 1);
  }
  await page.waitForTimeout(900);
  await kareBekle(page, sira.length, EN_AZ_KARE);
  return olcumuBitir(page);
}

/** Her kare için ortak kurallar. */
function kareleriDenetle(kareler: readonly Kare[]): void {
  const ozet = ozetle(kareler);
  expect(ozet.tikSonrasiKare, 'tıklamadan sonra kare ölçülmeli').toBeGreaterThan(20);
  expect(ozet.enCokBaslik, 'aynı anda en çok bir başlık görünür').toBeLessThanOrEqual(1);
  expect(ozet.enCokAnaDugme, 'aynı anda en çok bir ana düğme görünür').toBeLessThanOrEqual(1);
  expect(ozet.kirpilanKare, `yazı kırpılmaz. Örnek: ${ozet.kirpilanOrnek}`).toBe(0);
  expect(
    ozet.ozellikler.filter((ad) => !IZINLI_OZELLIKLER.includes(ad)),
    'yalnız opacity ve transform hareket eder',
  ).toEqual([]);
  expect(ozet.eylemSapmasi, 'eylem satırı yerinden oynamaz').toBeLessThanOrEqual(PAY);
  expect(ozet.bolgeKaymasi, 'bölge ve sayfa kaymaz').toBeLessThanOrEqual(PAY);
  // İskelet 300 milisaniye bekler. Cevap hızlıysa hiç görünmez, yavaşsa bekleyişten sonra görünür.
  expect(ozet.erkenIskeletKaresi, 'iskelet bekleyişten önce parlamaz').toBe(0);
}

for (const ekran of [KARARLAR, FIRSATLAR]) {
  test.describe(`Hareket, masaüstü: ${ekran.ad}`, () => {
    test('ilk çizimde bölgede hareket yoktur', async ({ page }) => {
      await ac(page, ekran.yol, { rol: ekran.rol, genislik: MASAUSTU });
      await expect(page.locator(ekran.olcer.bolge).locator(ekran.olcer.baslik)).toHaveCount(1, {
        timeout: 15_000,
      });
      const hareketli = await page.evaluate((bolge) => {
        const kok = document.querySelector(bolge);
        return document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .filter((a) => {
            const hedef = (a.effect as KeyframeEffect | null)?.target;
            return Boolean(hedef && kok?.contains(hedef) && !hedef.closest('[aria-busy="true"]'));
          })
          .map((a) => (a as CSSAnimation).animationName ?? 'geçiş');
      }, ekran.olcer.bolge);
      expect(hareketli).toEqual([]);
      await expect(page.locator(`${ekran.olcer.bolge} [data-gecis="belir"]`)).toHaveCount(0);
    });

    test('hızlı tıklamada tek içerik görünür, yazı kırpılmaz ve kutu oynamaz', async ({ page }) => {
      await bolunmusuAc(page, ekran);
      const kareler = await hizliTikla(page, ekran, [2, 0, 1, 2]);
      kareleriDenetle(kareler);

      // Son tıklama kazanır. Sırada bekleyen hareket kalmaz.
      const ozet = ozetle(kareler);
      if (ekran === KARARLAR) {
        // Karar verisi hazırdır. Yeni içerik ilk karede okunur, boş kare olmaz.
        expect(ozet.bosKare, 'yeni içerik ilk karede görünür').toBe(0);
      }
      expect(ozet.durulmaSuresi, 'hareket kısa sürer').toBeLessThanOrEqual(400);
      const son = kareler.at(-1) as Kare;
      const sonOge = await page.locator(ekran.oge).nth(2).innerText();
      expect(son.secili.replace(/\s+/g, '')).toContain(sonOge.replace(/\s+/g, '').slice(0, 20));
      expect(son.animasyon).toBe(0);
    });

    test('adres ve seçim tıklamadan sonraki ilk karede yenidir', async ({ page }) => {
      await bolunmusuAc(page, ekran);
      const kareler = await hizliTikla(page, ekran, [2, 0, 1]);
      const ilkler = tikSonrasiIlkKareler(kareler);
      expect(ilkler).toHaveLength(3);
      const adresler = new Set<string>();
      for (const [sira, kare] of ilkler.entries()) {
        const beklenen = [2, 0, 1][sira];
        const oge = await page.locator(ekran.oge).nth(beklenen).innerText();
        expect(kare.adres, 'adres ilk karede yenidir').toContain(`${ekran.anahtar}=`);
        expect(kare.secili.replace(/\s+/g, ''), 'seçim ilk karede yenidir').toContain(
          oge.replace(/\s+/g, '').slice(0, 20),
        );
        adresler.add(kare.adres);
      }
      expect(adresler.size, 'her tıklama kendi adresini yazar').toBe(3);
    });

    test('klavyeyle seçimde odak seçilen öğede kalır ve içerik hemen değişir', async ({ page }) => {
      await bolunmusuAc(page, ekran);
      const hedef = page.locator(ekran.oge).nth(2);
      const ad = (await hedef.innerText()).replace(/\s+/g, '').slice(0, 20);
      await olcumuBaslat(page, ekran.olcer);
      await hedef.focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(600);
      await kareBekle(page, 1, EN_AZ_KARE);
      const kareler = await olcumuBitir(page);
      const ilk = tikSonrasiIlkKareler(kareler)[0];
      expect(ilk, 'Enter bir seçim yapar').toBeTruthy();
      expect(ilk.odak.replace(/\s+/g, ''), 'odak seçilen öğededir').toContain(ad);
      expect(ilk.secili.replace(/\s+/g, '')).toContain(ad);
      expect(ilk.adres).toContain(`${ekran.anahtar}=`);
      const sonOdak = (kareler.at(-1) as Kare).odak.replace(/\s+/g, '');
      expect(sonOdak, 'odak hareket bitince de aynı öğededir').toContain(ad);
      kareleriDenetle(kareler);
    });

    test('az hareket tercihinde hiçbir hareket oynamaz ve içerik yine hemen değişir', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await bolunmusuAc(page, ekran);
      const kareler = await hizliTikla(page, ekran, [2, 0, 1, 2]);
      kareleriDenetle(kareler);
      const ozet = ozetle(kareler);
      expect(ozet.enCokAnimasyon, 'az hareket tercihinde animasyon yoktur').toBe(0);
      expect(tikSonrasiIlkKareler(kareler)).toHaveLength(4);
    });
  });
}

test.describe('Hareket, masaüstü: katman ve açılan bölüm', () => {
  test('onay penceresi yalnız opacity ve transform ile açılır ve durum hemen güncellenir', async ({
    page,
  }) => {
    await bolunmusuAc(page, KARARLAR);
    // Onay düğmesi olan karar seçilir.
    await page.locator(KARARLAR.oge).nth(1).click();
    const onayla = page.locator('main [data-katalog="ana-dugme"]');
    await expect(onayla).toBeVisible();
    await durulmayiBekle(page);
    // Yalnız pencerenin kendi katmanı ölçülür. AI karakterinin süs hareketi pencereye ait değildir.
    await olcumuBaslat(page, {
      ...KARARLAR.olcer,
      bolge: '.ant-modal-root',
      baslik: '[role="dialog"]',
    });
    await onayla.click();
    // Pencere hareket bitmeden erişilebilirlik ağacındadır.
    await expect(page.getByRole('dialog')).toBeAttached({ timeout: 1000 });
    await page.waitForTimeout(700);
    await kareBekle(page, 1, EN_AZ_KARE);
    const kareler = await olcumuBitir(page);
    const ozet = ozetle(kareler);
    expect(ozet.kirpilanKare, 'pencere açılırken yazı kırpılmaz').toBe(0);
    expect(ozet.ozellikler.filter((ad) => !IZINLI_OZELLIKLER.includes(ad))).toEqual([]);
    expect(ozet.durulmaSuresi, 'pencere kısa sürede yerine oturur').toBeLessThanOrEqual(400);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('AI çubuğu hızlı aç, kapat, aç sırasında kaldığı yerden döner ve sıçramaz', async ({
    page,
  }) => {
    // İnceleme bulgusu: çubuk çıkarken yeniden açılınca saydamlık sıfıra sıçrıyordu.
    await bolunmusuAc(page, KARARLAR);
    const dugme = page.locator('main nav [data-katalog="ai-dugmesi"]').nth(1);
    await expect(dugme).toBeVisible();

    /*
     * Çubuğun saydamlığı her karede ölçülür. Tıklamalar sayfanın içinden, ölçülen duruma göre gelir:
     * açılış yarıdayken kapatılır, kapanış sürerken yeniden açılır. Böylece test zamana bağlı kalmaz.
     */
    const kareler = await dugme.evaluate(async (oge) => {
      const olcumler: { t: number; acik: boolean; saydamlik: number; ayni: boolean }[] = [];
      let ilk: Element | null = null;
      const bas = performance.now();
      const cubukBul = () =>
        document.querySelector('[data-katalog="ai-eylem-cubugu"][data-bicim="yuzen"]');
      const kare = () => new Promise((bitti) => requestAnimationFrame(bitti));
      const olc = () => {
        const cubuk = cubukBul();
        if (!cubuk) return null;
        ilk ??= cubuk;
        const olcum = {
          t: Math.round(performance.now() - bas),
          acik: cubuk.hasAttribute('data-acik'),
          saydamlik: parseFloat(getComputedStyle(cubuk).opacity),
          ayni: cubuk === ilk,
        };
        olcumler.push(olcum);
        return olcum;
      };
      /** Koşul sağlanana kadar her kareyi ölçer. En çok 120 kare bekler. */
      const bekle = async (kosul: (o: { acik: boolean; saydamlik: number } | null) => boolean) => {
        for (let i = 0; i < 120; i += 1) {
          await kare();
          if (kosul(olc())) return;
        }
      };
      const dugmeOgesi = oge as HTMLElement;
      dugmeOgesi.click();
      await bekle((o) => o !== null && o.acik && o.saydamlik > 0.4 && o.saydamlik < 0.95);
      dugmeOgesi.click();
      await bekle((o) => o !== null && !o.acik && o.saydamlik < 0.9);
      dugmeOgesi.click();
      await bekle((o) => o !== null && o.acik && o.saydamlik === 1);
      for (let i = 0; i < 10; i += 1) {
        await kare();
        olc();
      }
      return olcumler;
    });
    expect(kareler.length, 'çubuk ölçülmeli').toBeGreaterThan(20);
    // Üç yön de ölçülmüş olmalı: açılış, kapanış ve yeniden açılış.
    const yonler = kareler
      .map((k) => k.acik)
      .filter((acik, i, dizi) => i === 0 || dizi[i - 1] !== acik);
    expect(yonler, 'aç, kapat, aç').toEqual([true, false, true]);
    expect(
      kareler.every((k) => k.ayni),
      'çubuk yeniden kurulmaz',
    ).toBe(true);
    for (let i = 1; i < kareler.length; i += 1) {
      const once = kareler[i - 1];
      const simdi = kareler[i];
      const fark = simdi.saydamlik - once.saydamlik;
      if (simdi.acik === once.acik) {
        // Aynı yönde saydamlık tek yöne gider.
        if (simdi.acik)
          expect(fark, `kare ${simdi.t} ms açılırken azalmaz`).toBeGreaterThanOrEqual(-0.02);
        else expect(fark, `kare ${simdi.t} ms kapanırken artmaz`).toBeLessThanOrEqual(0.02);
      }
      // Yön değişince hareket kaldığı yerden döner. İki kare arasında sıçrama olmaz.
      const sure = Math.max(16, simdi.t - once.t);
      expect(Math.abs(fark), `kare ${simdi.t} ms sıçramaz`).toBeLessThanOrEqual(0.02 + sure / 60);
    }
    // Yeniden açılış kapanışın bıraktığı yerden başlar: sıfıra dönmez.
    const yenidenAcilis = kareler.findIndex((k, i) => i > 0 && k.acik && !kareler[i - 1].acik);
    expect(kareler[yenidenAcilis].saydamlik, 'yeniden açılış sıfırdan başlamaz').toBeGreaterThan(
      0.1,
    );
    expect(kareler.at(-1)?.saydamlik).toBe(1);
    await expect(
      page.locator('[data-katalog="ai-eylem-cubugu"][data-bicim="yuzen"]'),
    ).toBeVisible();

    // Kapanınca çubuk gerçek bitiş olayıyla ağaçtan kalkar.
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-katalog="ai-eylem-cubugu"][data-bicim="yuzen"]')).toHaveCount(
      0,
      {
        timeout: 2000,
      },
    );
  });

  test('sekme başparmağı orta sürede ve token eğrisiyle kayar', async ({ page }) => {
    // Ekran ölçümünün bulgusu (R11): başparmak 220 milisaniyede kayıyordu. antd'nin kendi süresi kazanıyordu.
    await ac(page, '/yonetim/ortaklar/istoc-cozum-01', { rol: 'sahip', genislik: MASAUSTU });
    const basparmak = page.locator('main .ant-tabs-ink-bar').first();
    await expect(basparmak).toBeAttached({ timeout: 15_000 });
    const gecis = await basparmak.evaluate((oge) => {
      const stil = getComputedStyle(oge);
      return {
        sureler: [...new Set(stil.transitionDuration.split(',').map((s) => s.trim()))],
        egriler: [
          ...new Set(stil.transitionTimingFunction.split(/,(?![^(]*\))/).map((s) => s.trim())),
        ],
      };
    });
    expect(gecis.sureler).toEqual(['0.16s']);
    expect(gecis.egriler).toEqual(['cubic-bezier(0.65, 0, 0.35, 1)']);
  });

  test('ağaçta alt liste açılınca yer hemen açılır ve yazı kırpılmaz', async ({ page }) => {
    await ac(page, '/ag', { rol: 'ag-lideri', genislik: MASAUSTU });
    const tutamak = page.locator('main button[aria-expanded="false"][aria-controls]').first();
    await expect(tutamak).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    const kimlik = await tutamak.getAttribute('aria-controls');
    expect(kimlik).toBeTruthy();
    const liste = page.locator(`[id="${kimlik}"]`);
    await tutamak.scrollIntoViewIfNeeded();
    // Düğme açılınca seçiciye uymaz. Bu yüzden öğenin kendisi tutulur.
    const dugme = await tutamak.elementHandle();
    const once = await dugme?.boundingBox();

    const boylar = await page.evaluate(
      async ([dugmeSecici, listeKimligi]) => {
        const dugme = document.querySelector<HTMLElement>(dugmeSecici);
        const kap = document.getElementById(listeKimligi)?.parentElement;
        if (!dugme || !kap) return null;
        dugme.click();
        const olcumler: { boy: number; ozellikler: string[] }[] = [];
        for (let i = 0; i < 30; i += 1) {
          await new Promise((bitti) => requestAnimationFrame(bitti));
          const ozellikler = new Set<string>();
          for (const a of kap.getAnimations({ subtree: true })) {
            for (const kare of (a.effect as KeyframeEffect).getKeyframes()) {
              for (const ad of Object.keys(kare)) {
                if (!['offset', 'easing', 'composite', 'computedOffset'].includes(ad)) {
                  ozellikler.add(ad);
                }
              }
            }
          }
          olcumler.push({ boy: kap.getBoundingClientRect().height, ozellikler: [...ozellikler] });
        }
        return { olcumler, acik: dugme.getAttribute('aria-expanded') };
      },
      ['main button[aria-expanded="false"][aria-controls]', kimlik as string] as const,
    );
    expect(boylar).not.toBeNull();
    const olcumler = boylar?.olcumler ?? [];
    // Durum hemen güncellenir.
    expect(boylar?.acik).toBe('true');
    // Yer ilk karede açılır ve sonra değişmez. Yükseklik hareket etmez.
    const sonBoy = olcumler.at(-1)?.boy ?? 0;
    expect(sonBoy).toBeGreaterThan(0);
    for (const olcum of olcumler) expect(Math.abs(olcum.boy - sonBoy)).toBeLessThanOrEqual(PAY);
    const hareketEden = new Set(olcumler.flatMap((o) => o.ozellikler));
    expect([...hareketEden].filter((ad) => !['opacity', 'display'].includes(ad))).toEqual([]);
    await expect(liste).toBeVisible();
    // Tıklanan düğme yerinden oynamaz.
    const sonra = await dugme?.boundingBox();
    expect(Math.abs((sonra?.y ?? 0) - (once?.y ?? 0))).toBeLessThanOrEqual(PAY);
  });
});

/** antd açılır panelinin başlığına basar ve 40 kare boyunca içeriği ölçer. */
async function paneliOlc(page: Page): Promise<{
  genisleme: string | null;
  kareler: {
    boy: number;
    tasma: string;
    saydamlik: number;
    gizli: boolean;
    t: number;
    /** antd'nin hareket sınıfı ve satır içi yüksekliği duruyor mu? Hareket bitince ikisi de kalkar. */
    hareketBoyu: number;
    hareketSuruyor: boolean;
  }[];
}> {
  return page.evaluate(async () => {
    const baslik = document.querySelector<HTMLElement>('main .ant-collapse-header');
    const oge = baslik?.closest('.ant-collapse-item');
    if (!baslik || !oge) throw new Error('Açılır panel bulunamadı.');
    const bas = performance.now();
    baslik.click();
    const kareler = [];
    for (let i = 0; i < 40; i += 1) {
      await new Promise((bitti) => requestAnimationFrame(bitti));
      // antd 6 içerik kutusuna "panel", antd 5 "content" der.
      const icerik = oge.querySelector<HTMLElement>('.ant-collapse-panel, .ant-collapse-content');
      const stil = icerik ? getComputedStyle(icerik) : null;
      kareler.push({
        boy: icerik?.getBoundingClientRect().height ?? 0,
        tasma: stil?.overflowY ?? '',
        saydamlik: stil ? parseFloat(stil.opacity) : 0,
        gizli: !icerik || stil?.display === 'none',
        t: Math.round(performance.now() - bas),
        hareketBoyu: Math.max(
          0,
          ...(icerik?.getAnimations({ subtree: true }) ?? [])
            .filter((a) => a.playState === 'running')
            .map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0))
            .filter(Number.isFinite),
        ),
        hareketSuruyor:
          Boolean(icerik?.className.includes('motion-collapse')) ||
          Boolean(icerik?.style.height) ||
          Boolean(icerik?.style.opacity),
      });
    }
    const dugme = oge.querySelector('[aria-expanded]');
    return { genisleme: dugme?.getAttribute('aria-expanded') ?? null, kareler };
  });
}

/** Boşta geçen bir karenin süreye eklediği en çok pay, milisaniye. Saniyede 60 kare hızında 17'dir. */
const BOS_KARE_PAYI = 20;

/**
 * Tıklamadan verilen kareye kadar geçen süre: hareketin kendi boyu ile hareketsiz bekleyişin toplamı.
 * Yavaş makinede kareler uzar. Uzayan kare hareketin süresi değildir, bu yüzden sayılmaz.
 * Hareket bitince antd'nin süre sınırını bekleyen panel yine yakalanır: o bekleyiş karelerle sayılır.
 */
function kareyeKadar(
  kareler: readonly { t: number; hareketBoyu: number }[],
  kare: { t: number } | undefined,
): number {
  if (!kare) return Infinity;
  const yol = kareler.filter((k) => k.t <= kare.t);
  const bekleyis = yol.reduce((toplam, k, i) => {
    if (k.hareketBoyu > 0) return toplam;
    return toplam + Math.min(k.t - (yol[i - 1]?.t ?? 0), BOS_KARE_PAYI);
  }, 0);
  return Math.round(bekleyis + Math.max(...yol.map((k) => k.hareketBoyu)));
}

test.describe('Hareket, 320 piksel', () => {
  test('antd açılır paneli: yer hemen açılır, yazı kırpılmaz ve panel kapanınca yer hemen kapanır', async ({
    page,
  }) => {
    // Karlılık ekranında "Ayların rakamlarını görün" düğmesi antd açılır panelidir.
    await ac(page, '/yonetim/karlilik', { rol: 'sahip', genislik: IPHONE4 });
    await expect(page.locator('main .ant-collapse-header').first()).toBeVisible({
      timeout: 15_000,
    });
    await durulmayiBekle(page);

    const acilis = await paneliOlc(page);
    expect(acilis.genisleme, 'durum hemen güncellenir').toBe('true');
    // Panelin 1 piksellik kenar çizgisi boy sayılmaz.
    const gorunen = acilis.kareler.filter((k) => !k.gizli && k.boy > PAY);
    const sonBoy = acilis.kareler.at(-1)?.boy ?? 0;
    expect(sonBoy).toBeGreaterThan(0);
    // Yükseklik hareket etmez: içerik göründüğü ilk karede son boyundadır ve hiç kırpılmaz.
    for (const kare of gorunen) {
      expect(Math.abs(kare.boy - sonBoy), `kare ${kare.t} ms`).toBeLessThanOrEqual(PAY);
      expect(kare.tasma, 'içerik kırpılmaz').toBe('visible');
    }
    expect(acilis.kareler.at(-1)?.saydamlik).toBe(1);
    // İnceleme bulgusu: açılış antd'nin 500 milisaniyelik süre sınırında bitiyordu.
    // Hareket token süresinde biter: sınıf ve satır içi yükseklik o zaman kalkar.
    const acilisBitisi = acilis.kareler.find((k) => !k.gizli && !k.hareketSuruyor);
    expect(acilisBitisi, 'açılış biter').toBeTruthy();
    expect(
      kareyeKadar(acilis.kareler, acilisBitisi),
      'açılış token süresinde biter',
    ).toBeLessThanOrEqual(320);

    const kapanis = await paneliOlc(page);
    expect(kapanis.genisleme).toBe('false');
    // İçerik önce silikleşir, yer sonra tek karede kapanır. Yarım boyda kare yoktur.
    for (const kare of kapanis.kareler.filter((k) => !k.gizli)) {
      const tam = Math.abs(kare.boy - sonBoy) <= PAY;
      const kapali = kare.boy <= PAY;
      expect(tam || kapali, `kare ${kare.t} ms boy ${kare.boy}`).toBe(true);
      if (kapali) expect(kare.saydamlik).toBeLessThanOrEqual(0.05);
    }
    const gizlenme = kapanis.kareler.find((k) => k.gizli || k.boy <= PAY);
    expect(gizlenme, 'panel kapanır').toBeTruthy();
    expect(kareyeKadar(kapanis.kareler, gizlenme), 'yer kısa sürede kapanır').toBeLessThanOrEqual(
      350,
    );
  });

  /*
   * Telefon kabuğu ekran adını kendi üst satırında yazar. Sayfanın `h1` başlığı aynı adı ikinci kez
   * çizmez: 1 × 1 piksele kırpılır ve yalnız ekran okuyucu okur (docs/tasarim/KABUK-320.md).
   * Görünen `h1` sayısı bu yüzden hep sıfırdır ve iki başlığın üst üste binmesini göstermez.
   * Telefonda sayılan ve yerinde kalması beklenen parça sayfa başlığının bloğudur:
   * soru cümlesi ve kapsam satırı. Eski ve yeni sayfanın bloğu aynı anda görünmemelidir.
   */
  const TELEFON_OLCER: OlcerAyari = {
    bolge: 'main',
    baslik: '[data-katalog="sayfa-basligi"]',
    anaDugme: '[data-katalog="ana-dugme"]',
    eylem: '[data-katalog="sayfa-basligi"]',
    secili: '[aria-selected="true"], [aria-checked="true"]',
  };

  test('seçim listesi ölçeksiz açılır ve kapanır: iki yönde de kısa bir yol alır', async ({
    page,
  }) => {
    await ac(page, '/crm/adaylar', { rol: 'ortak', genislik: IPHONE4 });
    // Telefonda seçimler "Listeyi ayarlayın" bölümündedir.
    await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    const kutu = page.getByRole('combobox', {
      name: 'Adayın durumu',
    });
    await expect(kutu).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);

    /** Listeyi 40 kare boyunca ölçer: seçeneğin boyu, listenin kayması, ölçeği ve saydamlığı. */
    const olc = () =>
      page.evaluate(async () => {
        const olcumler: {
          ekran: number;
          yerlesim: number;
          kayma: number;
          olcek: [number, number];
          saydamlik: number;
          ad: string[];
        }[] = [];
        for (let i = 0; i < 40; i += 1) {
          await new Promise((bitti) => requestAnimationFrame(bitti));
          const liste = document.querySelector<HTMLElement>('.ant-select-dropdown');
          const secenek = liste?.querySelector<HTMLElement>('.ant-select-item-option');
          if (!liste || !secenek) continue;
          const stil = getComputedStyle(liste);
          if (stil.display === 'none') continue;
          const matris = new DOMMatrixReadOnly(stil.transform === 'none' ? '' : stil.transform);
          olcumler.push({
            ekran: secenek.getBoundingClientRect().height,
            yerlesim: secenek.offsetHeight,
            kayma: matris.f,
            olcek: [matris.a, matris.d],
            saydamlik: parseFloat(stil.opacity),
            ad: liste.getAnimations().map((a) => (a as CSSAnimation).animationName ?? ''),
          });
        }
        return olcumler;
      });

    const kareleriDenetle = (kareler: Awaited<ReturnType<typeof olc>>) => {
      for (const kare of kareler.filter((k) => k.saydamlik > 0)) {
        // Kayan katmanda tarayıcı boyu yarım pikselin çok altında yuvarlar (43,99998 gibi).
        expect(kare.ekran, 'seçenek hareket ederken de en az 44 pikseldir').toBeGreaterThanOrEqual(
          43.99,
        );
        expect(Math.abs(kare.ekran - kare.yerlesim), 'ölçek yoktur').toBeLessThanOrEqual(0.5);
        expect(kare.olcek, 'dönüşüm yalnız kaymadır').toEqual([1, 1]);
        expect(Math.abs(kare.kayma), 'yol en çok 8 pikseldir').toBeLessThanOrEqual(8.5);
      }
      expect(
        [...new Set(kareler.flatMap((k) => k.ad))].filter((ad) => ad.startsWith('ant')),
      ).toEqual([]);
    };

    await kutu.click();
    const acilis = await olc();
    expect(acilis.length, 'liste açılırken kare ölçülmeli').toBeGreaterThan(10);
    kareleriDenetle(acilis);
    expect(
      acilis.some((k) => k.ad.includes('spKatmanGir')),
      'ortak katman kalıbı',
    ).toBe(true);
    // Giriş de yol alır. İnceleme bulgusu: giriş yalnız saydamlıktı, çıkış ise kayıyordu.
    const girisYolu = Math.max(...acilis.map((k) => Math.abs(k.kayma)));
    expect(girisYolu, 'liste açılırken kısa bir yol alır').toBeGreaterThan(1);
    expect(acilis.at(-1)?.kayma, 'liste yerine oturur').toBe(0);
    expect(acilis.at(-1)?.saydamlik).toBe(1);

    await page.keyboard.press('Escape');
    const kapanis = await olc();
    kareleriDenetle(kapanis);
    expect(
      kapanis.some((k) => k.ad.includes('spKatmanCik')),
      'ortak katman kalıbı',
    ).toBe(true);
    const cikisYolu = Math.max(...kapanis.map((k) => Math.abs(k.kayma)));
    expect(cikisYolu, 'liste kapanırken de aynı yolu alır').toBeGreaterThan(1);
    // Giriş ve çıkış aynı yöndedir: liste geldiği yere döner.
    const yon = (kareler: typeof acilis) =>
      Math.sign(
        kareler.reduce(
          (enBuyuk, k) => (Math.abs(k.kayma) > Math.abs(enBuyuk) ? k.kayma : enBuyuk),
          0,
        ),
      );
    expect(yon(kapanis)).toBe(yon(acilis));
  });

  test('kararlar: sekmeler hızlı değişince yazı kırpılmaz ve başlık oynamaz', async ({ page }) => {
    await ac(page, KARARLAR.yol, { rol: 'sahip', genislik: IPHONE4 });
    const sekmeler = page.locator('main .ant-segmented-item');
    await expect(sekmeler.first()).toBeVisible({ timeout: 15_000 });
    // 480 piksel yükseklikte sekmeler alt çubuğun arkasında kalabilir. Önce ekranın ortasına getirilir.
    await sekmeler.first().evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    await durulmayiBekle(page);
    const sayi = await sekmeler.count();
    expect(sayi).toBeGreaterThanOrEqual(2);
    await olcumuBaslat(page, TELEFON_OLCER);
    await page.waitForTimeout(80);
    for (const sira of [1, 0, 1, 0]) {
      await sekmeler.nth(sira % sayi).click({ force: true });
      await page.waitForTimeout(70);
    }
    await page.waitForTimeout(900);
    const kareler = await olcumuBitir(page);
    const ozet = ozetle(kareler);
    // Tam bir: blok ölçülmüştür (sıfır değil) ve iki blok üst üste binmemiştir (iki değil).
    expect(ozet.enCokBaslik, 'aynı anda tam bir sayfa başlığı bloğu görünür').toBe(1);
    expect(ozet.kirpilanKare, `yazı kırpılmaz. Örnek: ${ozet.kirpilanOrnek}`).toBe(0);
    expect(ozet.eylemSapmasi, 'sayfa başlığı yerinden oynamaz').toBeLessThanOrEqual(PAY);
    // Seçim grubunun kayan dolgusu yalnız yer değiştirir. Genişliği hareketle değişmez.
    expect(
      ozet.ozellikler.filter((ad) => !IZINLI_OZELLIKLER.includes(ad)),
      'yalnız opacity ve transform hareket eder',
    ).toEqual([]);
    expect(ozet.durulmaSuresi).toBeLessThanOrEqual(400);
  });

  test('CRM: kayıt sayfası açılırken iki başlık üst üste görünmez ve yazı kırpılmaz', async ({
    page,
  }) => {
    await ac(page, '/crm/firsatlar?gorunum=bolunmus', { rol: 'ortak', genislik: IPHONE4 });
    const ilk = page.locator('main ul[aria-label] > li a').first();
    await expect(ilk).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    await olcumuBaslat(page, TELEFON_OLCER);
    await ilk.click();
    await expect(page).toHaveURL(/\/crm\/firsatlar\/[A-Z]+-\d+/);
    await page.waitForTimeout(900);
    const kareler = await olcumuBitir(page);
    const ozet = ozetle(kareler);
    // Tam bir: blok ölçülmüştür (sıfır değil) ve iki blok üst üste binmemiştir (iki değil).
    expect(ozet.enCokBaslik, 'aynı anda tam bir sayfa başlığı bloğu görünür').toBe(1);
    expect(ozet.kirpilanKare, `yazı kırpılmaz. Örnek: ${ozet.kirpilanOrnek}`).toBe(0);
    expect(ozet.ozellikler.filter((ad) => !IZINLI_OZELLIKLER.includes(ad))).toEqual([]);
  });

  test('az hareket tercihinde 320 pikselde de hareket yoktur', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await ac(page, KARARLAR.yol, { rol: 'sahip', genislik: IPHONE4 });
    const sekmeler = page.locator('main .ant-segmented-item');
    await expect(sekmeler.first()).toBeVisible({ timeout: 15_000 });
    await sekmeler.first().evaluate((oge) => oge.scrollIntoView({ block: 'center' }));
    await olcumuBaslat(page, TELEFON_OLCER);
    await sekmeler.nth(1).click({ force: true });
    await page.waitForTimeout(500);
    const ozet = ozetle(await olcumuBitir(page));
    expect(ozet.enCokAnimasyon).toBe(0);
    expect(ozet.kirpilanKare).toBe(0);
  });
});
