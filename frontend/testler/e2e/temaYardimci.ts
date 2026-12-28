import type { Page } from '@playwright/test';

/**
 * Tema testlerinin yardımcıları: yüzey renklerini örnekler ve parlaklığı hesaplar.
 * "Yüzey" geniş bir alanı boyayan öğedir. Düğme ve rozet gibi küçük dolgular yüzey değildir.
 */
export interface YuzeyOrnegi {
  /** Öğeyi tanıtan kısa ad: etiket ve sınıf. */
  oge: string;
  renk: string;
  /** WCAG göreli parlaklık. 0 siyah, 1 beyazdır. */
  parlaklik: number;
  alan: number;
}

/** Yüzey sayılan en küçük alan, CSS piksel kare. Tam genişlikte bir düğme bundan küçüktür. */
export const YUZEY_ALANI = 20_000;

/**
 * Kökün içindeki bütün yüzeyleri örnekler. `haric` seçicisinin içindekiler atlanır.
 * Belge önizlemeleri böyle atlanır. Onlar kâğıttır ve her temada beyazdır.
 */
export async function yuzeyleriOrnekle(
  page: Page,
  kok: string,
  haric: string,
  enKucukAlan: number = YUZEY_ALANI,
): Promise<YuzeyOrnegi[]> {
  return page.evaluate(
    ([kokSecici, haricSecici, esik]) => {
      const kanal = (deger: number) => {
        const oran = deger / 255;
        return oran <= 0.04045 ? oran / 12.92 : ((oran + 0.055) / 1.055) ** 2.4;
      };
      const ornekler: YuzeyOrnegi[] = [];
      for (const kokOge of document.querySelectorAll(kokSecici as string)) {
        for (const oge of [kokOge, ...kokOge.querySelectorAll('*')]) {
          if (oge.closest(haricSecici as string)) continue;
          const kutu = oge.getBoundingClientRect();
          const alan = kutu.width * kutu.height;
          if (alan < (esik as number)) continue;
          const stil = getComputedStyle(oge);
          if (stil.visibility !== 'visible' || stil.display === 'none') continue;
          const eslesme = /rgba?\(([^)]+)\)/.exec(stil.backgroundColor);
          if (!eslesme) continue;
          const [r, g, b, a = 1] = eslesme[1]
            .split(/[,\s/]+/)
            .filter(Boolean)
            .map(Number);
          // Saydam ve yarı saydam dolgu alttaki yüzeyi gösterir. Kendisi yüzey değildir.
          if (a < 0.9) continue;
          ornekler.push({
            oge: `${oge.tagName.toLowerCase()}.${String(oge.getAttribute('class') ?? '').slice(0, 60)}`,
            renk: stil.backgroundColor,
            parlaklik: 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b),
            alan: Math.round(alan),
          });
        }
      }
      return ornekler;
    },
    [kok, haric, enKucukAlan] as const,
  );
}

/** Belge önizlemeleri. Teklif belgesi ve e-posta önizlemesi kâğıttır, her temada açık kalır. */
export const BELGE_ONIZLEMELERI =
  '[class*="kagit"], [class*="epostaKutusu"], [class*="belgeKutusu"]';

/** Karanlık temada bir yüzeyin en büyük parlaklığı. Karanlık temanın en açık yüzeyi bunun altındadır. */
export const KARANLIK_YUZEY_SINIRI = 0.12;

/** "rgb(r, g, b)" yazımının WCAG göreli parlaklığı. Renk okunamazsa null döner. */
export function renkParlakligi(renk: string): number | null {
  const eslesme = /rgba?\(([^)]+)\)/.exec(renk);
  if (!eslesme) return null;
  const [r, g, b] = eslesme[1]
    .split(/[,\s/]+/)
    .filter(Boolean)
    .map(Number);
  const kanal = (deger: number) => {
    const oran = deger / 255;
    return oran <= 0.04045 ? oran / 12.92 : ((oran + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

/** İki rengin WCAG kontrast oranı. Renk okunamazsa 0 döner. */
export function kontrast(on: string, arka: string): number {
  const a = renkParlakligi(on);
  const b = renkParlakligi(arka);
  if (a === null || b === null) return 0;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Köke bağlı grafiklerin çizgi ve dolgu renkleri, küçük harfle. Grafik SVG olarak çizilir. */
export async function grafikRenkleri(page: Page, kok: string): Promise<string[]> {
  return page.evaluate((secici) => {
    const renkler = new Set<string>();
    for (const oge of document.querySelectorAll(`${secici} [data-katalog="grafik"] svg *`)) {
      for (const ad of ['stroke', 'fill']) {
        const deger = oge.getAttribute(ad);
        if (deger && deger !== 'none' && deger !== 'transparent') renkler.add(deger.toLowerCase());
      }
    }
    return [...renkler];
  }, kok);
}

/** Grafikteki bir yazının rengi ve durduğu yüzeyin rengi. */
export interface GrafikYazisi {
  metin: string;
  renk: string;
  yuzey: string;
}

/**
 * Köke bağlı grafiklerin çizdiği yazıları verir: eksen yazısı, dönem yazısı ve gösterge.
 * Yüzey, grafiğin arkasındaki ilk opak zemindir. Kontrast bu iki renkten hesaplanır.
 */
export async function grafikYazilari(page: Page, kok: string): Promise<GrafikYazisi[]> {
  return page.evaluate((secici) => {
    const sonuc: GrafikYazisi[] = [];
    for (const yazi of document.querySelectorAll<SVGTextElement>(
      `${secici} [data-katalog="grafik"] svg text`,
    )) {
      const metin = (yazi.textContent ?? '').trim();
      if (!metin) continue;
      let yuzey = 'rgb(255, 255, 255)';
      for (
        let oge: Element | null = yazi.closest('[data-katalog="grafik"]');
        oge;
        oge = oge.parentElement
      ) {
        const zemin = getComputedStyle(oge).backgroundColor;
        const eslesme = /rgba?\(([^)]+)\)/.exec(zemin);
        const alfa = eslesme ? Number(eslesme[1].split(/[,\s/]+/).filter(Boolean)[3] ?? 1) : 0;
        if (alfa >= 0.9) {
          yuzey = zemin;
          break;
        }
      }
      sonuc.push({ metin: metin.slice(0, 30), renk: getComputedStyle(yazi).fill, yuzey });
    }
    return sonuc;
  }, kok);
}

/** Bir yazının rengi, arkasındaki zemin ve kontrast oranı. */
export interface MetinKontrasti {
  metin: string;
  renk: string;
  zemin: string;
  oran: number;
}

/**
 * Kökün içindeki görünen her yazının kontrastını ölçer.
 * Zemin, yazının arkasındaki ilk opak dolgudur (üst öğelere doğru aranır).
 * Dolguyu kardeş bir öğe boyuyorsa (örneğin sekme başparmağı) bu ölçüm onu göremez.
 */
export async function metinKontrastlari(page: Page, kok: string): Promise<MetinKontrasti[]> {
  return page.evaluate((secici) => {
    const kanal = (deger: number) => {
      const oran = deger / 255;
      return oran <= 0.04045 ? oran / 12.92 : ((oran + 0.055) / 1.055) ** 2.4;
    };
    const coz = (renk: string) => {
      const eslesme = /rgba?\(([^)]+)\)/.exec(renk);
      if (!eslesme) return null;
      const [r, g, b, a = 1] = eslesme[1]
        .split(/[,\s/]+/)
        .filter(Boolean)
        .map(Number);
      return { r, g, b, a };
    };
    const parlaklik = (c: { r: number; g: number; b: number }) =>
      0.2126 * kanal(c.r) + 0.7152 * kanal(c.g) + 0.0722 * kanal(c.b);
    const sonuc: MetinKontrasti[] = [];
    for (const kokOge of document.querySelectorAll(secici)) {
      const gezgin = document.createTreeWalker(kokOge, NodeFilter.SHOW_TEXT);
      const gorulen = new Set<Element>();
      for (let dugum = gezgin.nextNode(); dugum; dugum = gezgin.nextNode()) {
        const ust = dugum.parentElement;
        const metin = (dugum.textContent ?? '').trim();
        if (!ust || !metin || gorulen.has(ust)) continue;
        gorulen.add(ust);
        const kutu = ust.getBoundingClientRect();
        if (kutu.width < 2 || kutu.height < 2 || ust.closest('[aria-hidden="true"]')) continue;
        const stil = getComputedStyle(ust);
        if (stil.visibility !== 'visible' || stil.clipPath === 'inset(50%)') continue;
        const renk = coz(stil.color);
        if (!renk) continue;
        let zemin = { r: 255, g: 255, b: 255, a: 1 };
        let zeminMetni = 'rgb(255, 255, 255)';
        for (let oge: Element | null = ust; oge; oge = oge.parentElement) {
          const dolgu = coz(getComputedStyle(oge).backgroundColor);
          if (dolgu && dolgu.a >= 0.9) {
            zemin = dolgu;
            zeminMetni = getComputedStyle(oge).backgroundColor;
            break;
          }
        }
        const a = parlaklik(renk);
        const b = parlaklik(zemin);
        const oran = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        sonuc.push({
          metin: metin.slice(0, 40),
          renk: stil.color,
          zemin: zeminMetni,
          oran: Math.round(oran * 100) / 100,
        });
      }
    }
    return sonuc;
  }, kok);
}

/**
 * Ekranın bir şeridinde verilen renge boyanmış piksellerin payını ölçer (0 ile 1 arası).
 * Hesaplanan stil çizginin gerçekten göründüğünü söylemez: içerik ya da başka bir öğe onu örtebilir.
 * Bu yüzden ekran görüntüsünün pikselleri sayılır.
 */
export async function serittekiRenkPayi(
  page: Page,
  serit: { x: number; y: number; width: number; height: number },
  renk: string,
): Promise<number> {
  const goruntu = await page.screenshot({ clip: serit, animations: 'disabled', caret: 'hide' });
  return page.evaluate(
    async ({ veri, hedef }) => {
      const resim = new Image();
      resim.src = `data:image/png;base64,${veri}`;
      await resim.decode();
      const tuval = document.createElement('canvas');
      tuval.width = resim.naturalWidth;
      tuval.height = resim.naturalHeight;
      const cizim = tuval.getContext('2d');
      if (!cizim) return 0;
      cizim.drawImage(resim, 0, 0);
      const [r, g, b] = (/rgba?\(([^)]+)\)/.exec(hedef)?.[1] ?? '').split(/[,\s]+/).map(Number);
      const { data } = cizim.getImageData(0, 0, tuval.width, tuval.height);
      let uyan = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (
          Math.abs(data[i] - r) < 12 &&
          Math.abs(data[i + 1] - g) < 12 &&
          Math.abs(data[i + 2] - b) < 12
        ) {
          uyan += 1;
        }
      }
      return uyan / (data.length / 4);
    },
    { veri: goruntu.toString('base64'), hedef: renk },
  );
}

/**
 * Kutuda yazı olarak görünen piksellerin payını ölçer (0 ile 1 arası).
 * Harflerin kenarı dolguyla karışır. Karışımın yarısından çoğu yazı rengiyse piksel yazıdır.
 * Linux harfin kenarını mavi ve turuncu alt piksellerle yumuşatır, macOS gri tonlarla yumuşatır.
 * Bu yüzden kanallara tek tek bakılmaz, üç kanalın ortak payına bakılır.
 * Kutu yalnız yazıyı içermelidir. Yoksa yuvarlak köşenin ardındaki açık zemin de yazı sayılır.
 */
export async function yaziPikselPayi(
  page: Page,
  kutu: { x: number; y: number; width: number; height: number },
  yazi: string,
  dolgu: string,
): Promise<number> {
  const goruntu = await page.screenshot({ clip: kutu, animations: 'disabled', caret: 'hide' });
  return page.evaluate(
    async ({ veri, on, arka }) => {
      const resim = new Image();
      resim.src = `data:image/png;base64,${veri}`;
      await resim.decode();
      const tuval = document.createElement('canvas');
      tuval.width = resim.naturalWidth;
      tuval.height = resim.naturalHeight;
      const cizim = tuval.getContext('2d');
      if (!cizim) return 0;
      cizim.drawImage(resim, 0, 0);
      const coz = (renk: string) =>
        (/rgba?\(([^)]+)\)/.exec(renk)?.[1] ?? '')
          .split(/[,\s]+/)
          .slice(0, 3)
          .map(Number);
      const zemin = coz(arka);
      const fark = coz(on).map((kanal, i) => kanal - zemin[i]);
      const boy = fark.reduce((toplam, f) => toplam + f * f, 0);
      if (!boy) return 0;
      const { data } = cizim.getImageData(0, 0, tuval.width, tuval.height);
      let uyan = 0;
      for (let i = 0; i < data.length; i += 4) {
        const piksel = [0, 1, 2].map((k) => data[i + k] - zemin[k]);
        // 0 dolgunun, 1 yazının rengidir.
        const oran = piksel.reduce((toplam, p, k) => toplam + p * fark[k], 0) / boy;
        if (oran >= 0.5) uyan += 1;
      }
      return uyan / (data.length / 4);
    },
    { veri: goruntu.toString('base64'), on: yazi, arka: dolgu },
  );
}
