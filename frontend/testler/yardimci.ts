import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import {
  ADRESLER,
  BULUNAMADI_KIMLIGI,
  BULUNAMADI_ORNEK_YOLU,
  type OzellikAdi,
} from '../src/uygulama/adresler';

/**
 * Sayfa başlığını bekleme süresi, milisaniye.
 * Sayfalar tembel yüklenir. Makine yüklüyken ilk çizim 5 saniyeyi aşabilir.
 * Bu süre yalnız beklemeyi uzatır. Denetimin kendisi değişmez.
 */
export const BASLIK_BEKLEME = 15_000;

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface SinanacakAdres {
  kimlik: string;
  ozellik: OzellikAdi;
  ornekYol: string;
}

/** Her adres ve 404 örneği. Testler bu listeyi dolaşır. */
export const SINANACAK_ADRESLER: readonly SinanacakAdres[] = [
  ...ADRESLER.map(({ kimlik, ozellik, ornekYol }) => ({ kimlik, ozellik, ornekYol })),
  { kimlik: BULUNAMADI_KIMLIGI, ozellik: 'hata', ornekYol: BULUNAMADI_ORNEK_YOLU },
];

type CeviriAgaci = { [anahtar: string]: string | CeviriAgaci };
const ceviriOnbellegi = new Map<string, CeviriAgaci>();

function ceviriOku(ozellik: string): CeviriAgaci {
  let agac = ceviriOnbellegi.get(ozellik);
  if (!agac) {
    const dosya = path.join(KOK, 'src/ceviri/tr', `${ozellik}.json`);
    agac = JSON.parse(readFileSync(dosya, 'utf8')) as CeviriAgaci;
    ceviriOnbellegi.set(ozellik, agac);
  }
  return agac;
}

/** `src/ceviri/tr/<ozellik>.json` içindeki `rotalar.<kimlik>.<alan>` metnini okur. */
export function adresMetni(adres: SinanacakAdres, alan: 'baslik' | 'soru'): string {
  const rotalar = ceviriOku(adres.ozellik).rotalar;
  const kayit = typeof rotalar === 'object' ? rotalar[adres.kimlik] : undefined;
  const metin = typeof kayit === 'object' ? kayit[alan] : undefined;
  if (typeof metin !== 'string') {
    throw new Error(`${adres.ozellik}:rotalar.${adres.kimlik}.${alan} çeviri metni yok.`);
  }
  return metin;
}

/** Sayfada yatay taşma var mı? Taşma varsa iki genişliği döndürür. */
export async function yatayTasma(
  page: Page,
): Promise<{ kaydirmaGenisligi: number; pencereGenisligi: number } | null> {
  const olcu = await page.evaluate(() => ({
    kaydirmaGenisligi: document.documentElement.scrollWidth,
    pencereGenisligi: window.innerWidth,
  }));
  return olcu.kaydirmaGenisligi > olcu.pencereGenisligi ? olcu : null;
}

/**
 * Yazıyı gerçekten iki katına çıkarır ve büyüyen değişkenlerin sayısını döndürür.
 * Yazı tokenları pikseldir. Kök yazı boyutunu değiştirmek bu yüzden hiçbir yazıyı büyütmez.
 */
export async function yaziyiIkiKatinaCikar(page: Page): Promise<number> {
  return page.evaluate(() => {
    const aranan = /^--(sp-yazi-|ant-.*font-size)/;
    const adlar = new Set([...document.documentElement.style].filter((ad) => aranan.test(ad)));
    const gez = (kurallar: CSSRuleList) => {
      for (const kural of kurallar) {
        if (kural instanceof CSSStyleRule) {
          for (const ad of kural.style) if (aranan.test(ad)) adlar.add(ad);
        }
        if ('cssRules' in kural) gez(kural.cssRules as CSSRuleList);
      }
    };
    for (const stil of document.styleSheets) gez(stil.cssRules);
    const kaynaklar = [
      document.documentElement,
      ...document.querySelectorAll('[class*="css-var"]'),
    ].map((oge) => getComputedStyle(oge));
    const satirlar = [...adlar].flatMap((ad) => {
      const boyut = kaynaklar
        .map((stil) => /^([\d.]+)(px|rem)$/.exec(stil.getPropertyValue(ad).trim()))
        .find((x) => x !== null);
      return boyut ? [`${ad}: ${Number(boyut[1]) * 2}${boyut[2]} !important`] : [];
    });
    const etiket = document.createElement('style');
    etiket.textContent = `* { ${satirlar.join('; ')} }`;
    document.head.append(etiket);
    return satirlar.length;
  });
}

export interface KucukMetin {
  etiket: string;
  metin: string;
  boyut: number;
}

/**
 * Görünen her metnin hesaplanmış yazı boyutunu ölçer.
 * 14 CSS pikselden küçük olanları döndürür.
 * `aria-hidden="true"` içindeki ve görsel olarak gizli öğeler sayılmaz.
 */
export async function kucukMetinleriBul(page: Page, enAz = 14): Promise<KucukMetin[]> {
  return page.evaluate((sinir) => {
    const ATLANAN = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE']);

    function gorselOlarakGizli(oge: Element): boolean {
      for (let o: Element | null = oge; o; o = o.parentElement) {
        if (o.getAttribute('aria-hidden') === 'true') return true;
        const stil = getComputedStyle(o);
        if (stil.display === 'none' || stil.visibility === 'hidden') return true;
        if (Number(stil.opacity) === 0) return true;
        const kirpik = stil.clip === 'rect(0px, 0px, 0px, 0px)' || stil.clipPath === 'inset(50%)';
        const kutu = o.getBoundingClientRect();
        if (kirpik || (kutu.width <= 1 && kutu.height <= 1 && stil.overflow === 'hidden')) {
          return true;
        }
      }
      return false;
    }

    const sonuc: { etiket: string; metin: string; boyut: number }[] = [];
    for (const oge of Array.from(document.body.querySelectorAll('*'))) {
      if (ATLANAN.has(oge.tagName)) continue;
      const dogrudanMetin = Array.from(oge.childNodes)
        .filter((d) => d.nodeType === Node.TEXT_NODE)
        .map((d) => d.textContent ?? '')
        .join('')
        .trim();
      if (!dogrudanMetin) continue;
      const kutu = oge.getBoundingClientRect();
      if (kutu.width === 0 || kutu.height === 0) continue;
      if (gorselOlarakGizli(oge)) continue;
      const boyut = parseFloat(getComputedStyle(oge).fontSize);
      if (boyut < sinir) {
        sonuc.push({ etiket: oge.tagName.toLowerCase(), metin: dogrudanMetin.slice(0, 60), boyut });
      }
    }
    return sonuc;
  }, enAz);
}

export interface YaziBilgisi {
  govdeBoyutu: string;
  govdeAilesi: string;
  yaziTipiHazir: boolean;
  yaziTipiYuklendi: boolean;
}

/** Gövde yazı boyutunu, ailesini ve Roboto yazı tipinin yüklenip yüklenmediğini okur. */
export async function yaziBilgisi(page: Page): Promise<YaziBilgisi> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const stil = getComputedStyle(document.body);
    const yaziTipiYuzleri = Array.from(document.fonts).filter(
      (yuz) => yuz.family.replace(/["']/g, '').trim() === 'Roboto',
    );
    return {
      govdeBoyutu: stil.fontSize,
      govdeAilesi: stil.fontFamily,
      yaziTipiHazir: document.fonts.check('16px Roboto'),
      yaziTipiYuklendi: yaziTipiYuzleri.some((yuz) => yuz.status === 'loaded'),
    };
  });
}

export interface KucukHedef {
  etiket: string;
  ad: string;
  genislik: number;
  yukseklik: number;
}

/**
 * Görünen her etkileşimli öğenin dokunma alanını ölçer.
 * 44 × 44 CSS pikselden küçük olanları döndürür.
 * Paragraf içindeki satır içi bağlantı sayılmaz (WCAG 2.5.8 satır içi istisnası).
 * Gizli yerel giriş alanında, onu saran görünür kutunun alanı ölçülür.
 * Öğenin `::before` ya da `::after` sözde öğesi de dokunma alanına sayılır.
 * Örneğin antd Switch görünür boyu 48 × 24 olsa da `::after` ile 44 × 44 alan alır.
 * Sözde öğe tıklanamıyorsa (`pointer-events: none`) alanı sayılmaz.
 *
 * Açılan seçim listesinin seçenekleri de ölçülür (`.ant-select-item-option`). antd görünen
 * seçeneğe rol koymaz. Rol taşıyan kopya sıfır boyutlu gizli bir kutudadır ve sayılmaz.
 * Liste açılırken kısa süre küçültülerek çizilir (`transform: scale`). Bu ölçek geçicidir.
 * Bu yüzden seçenekte ekrandaki kutu değil, yerleşim kutusu ölçülür (`offsetHeight`).
 * Aksi halde 44 piksellik seçenek açılış sırasında 35 piksel görünür.
 */
export async function kucukHedefleriBul(page: Page, enAz = 44): Promise<KucukHedef[]> {
  return page.evaluate((sinir) => {
    const SECICI = [
      'button',
      'a[href]',
      'input:not([type="hidden"])',
      'select',
      'textarea',
      '[role="button"]',
      '[role="link"]',
      '[role="tab"]',
      '[role="checkbox"]',
      '[role="radio"]',
      '[role="switch"]',
      '[role="menuitem"]',
      '[role="combobox"]',
      '[role="option"]',
      '.ant-select-item-option',
    ].join(',');
    const SARMALAYICI = [
      'label',
      '.ant-select',
      '.ant-checkbox-wrapper',
      '.ant-radio-wrapper',
      '.ant-input-affix-wrapper',
      '.ant-input-number',
      '.ant-picker',
    ].join(',');

    function gorunurMu(oge: Element): boolean {
      for (let o: Element | null = oge; o; o = o.parentElement) {
        if (o.getAttribute('aria-hidden') === 'true') return false;
        const stil = getComputedStyle(o);
        if (stil.display === 'none' || stil.visibility === 'hidden') return false;
        if (stil.clip === 'rect(0px, 0px, 0px, 0px)' || stil.clipPath === 'inset(50%)') {
          return false;
        }
        // Sıfır boyutlu ve taşanı kesen kutunun içindeki öğe görünmez.
        // antd seçim listesinin ekran okuyucu kopyası böyle bir kutudadır.
        if (o !== oge && stil.overflow === 'hidden') {
          const ust = o.getBoundingClientRect();
          if (ust.width === 0 || ust.height === 0) return false;
        }
      }
      const kutu = oge.getBoundingClientRect();
      return kutu.width > 0 && kutu.height > 0;
    }

    function satirIciBaglanti(oge: Element): boolean {
      if (oge.tagName !== 'A') return false;
      const ust = oge.parentElement;
      if (!ust) return false;
      const ustMetin = (ust.textContent ?? '').trim();
      const kendiMetni = (oge.textContent ?? '').trim();
      return getComputedStyle(oge).display === 'inline' && ustMetin.length > kendiMetni.length;
    }

    /** Tıklanabilir sözde öğelerin en büyük genişliğini ve yüksekliğini verir. */
    function sozdeAlan(oge: Element): { genislik: number; yukseklik: number } {
      let genislik = 0;
      let yukseklik = 0;
      for (const sozde of ['::before', '::after']) {
        const stil = getComputedStyle(oge, sozde);
        if (stil.content === 'none' || stil.content === 'normal') continue;
        if (stil.display === 'none' || stil.visibility === 'hidden') continue;
        if (stil.pointerEvents === 'none') continue;
        genislik = Math.max(genislik, parseFloat(stil.width) || 0);
        yukseklik = Math.max(yukseklik, parseFloat(stil.height) || 0);
      }
      return { genislik, yukseklik };
    }

    const sonuc: { etiket: string; ad: string; genislik: number; yukseklik: number }[] = [];
    for (const oge of Array.from(document.querySelectorAll(SECICI))) {
      if ((oge as HTMLElement).closest('[disabled], [aria-disabled="true"]')) continue;
      const sarmalayici = oge.parentElement?.closest(SARMALAYICI) ?? null;
      const olculen = sarmalayici && gorunurMu(sarmalayici) ? sarmalayici : oge;
      if (!gorunurMu(olculen)) continue;
      if (satirIciBaglanti(oge)) continue;
      const kutu = olculen.getBoundingClientRect();
      const kendiKutusu = oge.getBoundingClientRect();
      const sozde = sozdeAlan(oge);
      // Açılan listenin seçeneğinde yerleşim kutusu ölçülür. Açılış ölçeği ölçümü bozmaz.
      const acilanSecenek =
        oge instanceof HTMLElement && oge.matches('.ant-select-dropdown .ant-select-item-option');
      const yerlesim = acilanSecenek
        ? { genislik: oge.offsetWidth, yukseklik: oge.offsetHeight }
        : { genislik: 0, yukseklik: 0 };
      const genislik = Math.max(kutu.width, kendiKutusu.width, sozde.genislik, yerlesim.genislik);
      const yukseklik = Math.max(
        kutu.height,
        kendiKutusu.height,
        sozde.yukseklik,
        yerlesim.yukseklik,
      );
      if (genislik + 0.5 < sinir || yukseklik + 0.5 < sinir) {
        const ad =
          oge.getAttribute('aria-label') ??
          (oge.textContent ?? '').trim().slice(0, 40) ??
          oge.getAttribute('name') ??
          '';
        sonuc.push({
          etiket: oge.tagName.toLowerCase(),
          ad,
          genislik: Math.round(genislik),
          yukseklik: Math.round(yukseklik),
        });
      }
    }
    return sonuc;
  }, enAz);
}

/**
 * Sayfadaki bütün yazıyı iki kat büyütür.
 * Yazı ölçüleri piksel tokenlarıdır. Kökün yazı boyutunu değiştirmek onları büyütmez, boş bir deneme olur.
 * Dönen işlev yazıyı eski boyutuna getirir.
 */
export async function yaziyiIkiKatYap(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(() => {
    const ogeler = Array.from(document.body.querySelectorAll<HTMLElement>('*'));
    const olculer = ogeler.map((oge) => {
      const s = getComputedStyle(oge);
      return [parseFloat(s.fontSize), parseFloat(s.lineHeight)] as const;
    });
    ogeler.forEach((oge, i) => {
      const [yazi, satir] = olculer[i] ?? [0, 0];
      oge.style.setProperty('font-size', `${yazi * 2}px`, 'important');
      if (satir) oge.style.setProperty('line-height', `${satir * 2}px`, 'important');
    });
  });
  return () =>
    page.evaluate(() => {
      for (const oge of document.body.querySelectorAll<HTMLElement>('*')) {
        oge.style.removeProperty('font-size');
        oge.style.removeProperty('line-height');
      }
    });
}

/** Yazısı kendi kutusuna ya da ekrana sığmayan öğeler. */
export async function kesilenYazilar(page: Page, kap = 'body'): Promise<string[]> {
  return page.evaluate((secici) => {
    const sonuc: string[] = [];
    for (const oge of document.querySelectorAll<HTMLElement>(
      `${secici} :is(button, a, p, h1, h2, li, dt, dd, label, strong)`,
    )) {
      const kutu = oge.getBoundingClientRect();
      if (kutu.width <= 2 || kutu.height <= 2) continue;
      const tasar =
        oge.scrollWidth > oge.clientWidth + 1 && getComputedStyle(oge).display !== 'inline';
      if (tasar || kutu.right > window.innerWidth + 1) {
        sonuc.push(`${oge.tagName} ${oge.innerText.slice(0, 40)}`);
      }
    }
    return sonuc;
  }, kap);
}
