/**
 * Odak görünümünü değerlendiren saf işlev.
 * Bu dosya DOM ve React içe aktarmaz. Playwright testi de bu dosyayı kullanır.
 */

export interface OdakGirdisi {
  outlineStyle: string;
  outlineWidth: string;
  boxShadow: string;
  forcedColors: boolean;
  klavyeModu: boolean;
}

export interface OdakSonucu {
  gecti: boolean;
  sorunlar: string[];
}

/** Klavye modunda görünür gösterge bulunmadığında yazılan sorun metni. */
export const GOSTERGE_YOK_SORUNU = 'Klavye modunda görünür odak göstergesi yok.';

export interface GolgeKatmani {
  x: number;
  y: number;
  bulanik: number;
  yayilma: number;
  ic: boolean;
  renk: string;
}

/** Virgülleri yalnız parantez dışında böler. `rgb(1, 2, 3)` bölünmez. */
function ustDuzeydeBol(metin: string, ayirici: string): string[] {
  const parcalar: string[] = [];
  let derinlik = 0;
  let parca = '';
  for (const karakter of metin) {
    if (karakter === '(') derinlik += 1;
    if (karakter === ')') derinlik -= 1;
    if (derinlik === 0 && karakter === ayirici) {
      parcalar.push(parca);
      parca = '';
    } else {
      parca += karakter;
    }
  }
  parcalar.push(parca);
  return parcalar.map((p) => p.trim()).filter((p) => p.length > 0);
}

const UZUNLUK = /^(-?\d*\.?\d+)(px)?$/;

/** Hesaplanmış ya da yazılmış box-shadow değerini katmanlara ayırır. */
export function golgeKatmanlariniAyristir(deger: string): GolgeKatmani[] {
  const temiz = deger.trim();
  if (temiz === '' || temiz === 'none') return [];
  return ustDuzeydeBol(temiz, ',').map((katman) => {
    const sayilar: number[] = [];
    const renkParcalari: string[] = [];
    let ic = false;
    for (const parca of ustDuzeydeBol(katman, ' ')) {
      const eslesme = UZUNLUK.exec(parca);
      if (parca === 'inset') {
        ic = true;
      } else if (eslesme?.[1] !== undefined) {
        sayilar.push(Number(eslesme[1]));
      } else {
        renkParcalari.push(parca);
      }
    }
    return {
      x: sayilar[0] ?? 0,
      y: sayilar[1] ?? 0,
      bulanik: sayilar[2] ?? 0,
      yayilma: sayilar[3] ?? 0,
      ic,
      renk: renkParcalari.join(' ') || 'currentcolor',
    };
  });
}

/** Renk tamamen saydam mı? */
function saydamMi(renk: string): boolean {
  const kucuk = renk.toLowerCase().replace(/\s+/g, '');
  if (kucuk === 'transparent') return true;
  const alfa = /^(?:rgba|hsla)\(.*,([\d.]+%?)\)$/.exec(kucuk) ?? /\/([\d.]+%?)\)$/.exec(kucuk);
  if (alfa?.[1] !== undefined) return Number.parseFloat(alfa[1]) === 0;
  return /^#(?:[0-9a-f]{3}0|[0-9a-f]{6}00)$/.test(kucuk);
}

/** Katman ekranda hiçbir şey çizmiyor mu? */
function gorunmezMi(k: GolgeKatmani): boolean {
  if (saydamMi(k.renk)) return true;
  return k.x === 0 && k.y === 0 && k.bulanik === 0 && k.yayilma <= 0;
}

/** Katman öğeyi çevreliyor mu? */
function cevreliyorMu(k: GolgeKatmani): boolean {
  if (k.yayilma > 0) return true;
  if (k.bulanik > 0 && Math.abs(k.x) < k.bulanik && Math.abs(k.y) < k.bulanik) return true;
  return false;
}

/** Katman öğenin altında düz bir çizgi mi? */
function altCizgiMi(k: GolgeKatmani): boolean {
  return !k.ic && k.x === 0 && k.y >= 2 && k.bulanik === 0 && k.yayilma === 0;
}

function piksel(deger: string): number {
  const sayi = Number.parseFloat(deger);
  return Number.isFinite(sayi) ? sayi : 0;
}

/**
 * Odaklı bir öğenin hesaplanmış stilini kurala göre değerlendirir.
 * Çevreleyen halka, görünür outline ve klavye modunda görünmez odak başarısızdır.
 */
export function odakDegerlendir(girdi: OdakGirdisi): OdakSonucu {
  const sorunlar: string[] = [];
  const outlineGorunur = girdi.outlineStyle !== 'none' && piksel(girdi.outlineWidth) > 0;
  const zorunluRenkOutline =
    girdi.forcedColors &&
    girdi.klavyeModu &&
    girdi.outlineStyle === 'solid' &&
    piksel(girdi.outlineWidth) === 2;

  if (outlineGorunur && !zorunluRenkOutline) {
    sorunlar.push(
      `Çevreleyen outline var: ${girdi.outlineStyle} ${girdi.outlineWidth}. Outline yasaktır.`,
    );
  }

  const katmanlar = golgeKatmanlariniAyristir(girdi.boxShadow).filter((k) => !gorunmezMi(k));
  for (const katman of katmanlar) {
    if (cevreliyorMu(katman)) {
      sorunlar.push(`Çevreleyen gölge halkası var: ${girdi.boxShadow}.`);
      break;
    }
  }

  if (girdi.klavyeModu && !zorunluRenkOutline && !katmanlar.some(altCizgiMi)) {
    sorunlar.push(GOSTERGE_YOK_SORUNU);
  }

  return { gecti: sorunlar.length === 0, sorunlar };
}
