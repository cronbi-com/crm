/**
 * Görünen alan izleyicisi: ekran klavyesinin kapladığı yüksekliği alt sayfalara yazar.
 *
 * Telefonda klavye açılınca sayfanın yerleşim alanı küçülmez. Yalnız görünen alan küçülür
 * (`window.visualViewport`). Alta yapışık katman o zaman klavyenin altında kalır.
 * Bu izleyici aradaki farkı `--klavye-payi` değişkenine piksel olarak yazar.
 * Katman sözleşmesi (`katman.css`) alt sayfayı bu kadar yukarı taşır ve boyunu kısaltır.
 *
 * Kurallar:
 * - Klavyenin açık olduğuna büyütmeden bağımsız karar verilir: görünen alanın boyu büyütme
 *   oranıyla çarpılır ve yerleşim alanından çıkarılır. Parmakla büyütme tek başına klavye değildir.
 * - Pay görünen alanın alt kenarına göre hesaplanır. iOS görünen alanı kaydırınca pay sürekli
 *   azalır. Eşik kaymadan sonra uygulanmaz: uygulanırsa pay sıfıra atlar ve alt alan klavyenin
 *   altında kalır.
 * - Büyütme varken klavye açılırsa pay kaybolmaz. Büyütme kullanan kişi de ana düğmeye ulaşır.
 * - Değer yalnız alt sayfaya yazılır, belgenin köküne yazılmaz. Kökte miras alınan bir değişken
 *   her değiştiğinde bütün sayfanın stili yeniden hesaplanır.
 * - Değer yuvarlanır ve yalnız değişince yazılır.
 *
 * Klavyenin üstünde kalan alan kısaysa alt sayfa `data-gorunen-alan="kisa"` alır.
 * Katman sözleşmesi o zaman başlığı ve alt alanı gövdeyle birlikte kaydırır.
 *
 * Gerçek iOS ve Android klavyesiyle denenmedi. Hesap `visualViewport` tanımına göre yazıldı.
 */
export const KLAVYE_PAYI_DEGISKENI = '--klavye-payi';
export const KISA_ALAN_OZNITELIGI = 'data-gorunen-alan';

/** Bu değerin altındaki fark klavye sayılmaz. Örneğin adres çubuğunun küçülmesi böyledir. */
const EN_KUCUK_KLAVYE = 80;
/**
 * Klavyenin üstünde bundan az yer kalırsa alan kısadır, CSS piksel.
 * Başlık yaklaşık 60, alt alan yaklaşık 68 piksel tutar. Gövdeye en az bir alan ve etiketi sığmalı.
 */
const KISA_ALAN_SINIRI = 240;
/** Payın yazıldığı katmanlar: alttan açılan antd çekmeceleri. */
const ALT_SAYFA = '.ant-drawer.ant-drawer-bottom';

export interface GorunenAlanOlcusu {
  /** Yerleşim alanının yüksekliği. Sabit konumlu katman bu alana göre yerleşir. */
  yerlesimYuksekligi: number;
  /** Görünen alanın yüksekliği, yerleşim pikseli. */
  yukseklik: number;
  /** Görünen alanın yerleşim alanına göre üstten kayması. */
  ustKayma: number;
  /** Parmakla büyütme oranı. Büyütme yoksa 1 olur. */
  olcek: number;
}

export interface GorunenAlanSonucu {
  /** Yerleşim alanının altından kapanan yükseklik, tam piksel. Klavye yokken sıfırdır. */
  pay: number;
  /** Klavyenin üstünde kalan alan kısa mı? */
  kisa: boolean;
}

/** Klavyenin kapladığı payı ve kalan alanın kısa olup olmadığını hesaplar. Yan etkisi yoktur. */
export function gorunenAlan({
  yerlesimYuksekligi,
  yukseklik,
  ustKayma,
  olcek,
}: GorunenAlanOlcusu): GorunenAlanSonucu {
  // Klavyenin boyu büyütmesiz piksel olarak. Büyütme görünen alanı küçültür ama bu farkı doğurmaz.
  const klavye = yerlesimYuksekligi - yukseklik * olcek;
  if (klavye < EN_KUCUK_KLAVYE) return { pay: 0, kisa: false };
  const pay = Math.max(0, Math.round(yerlesimYuksekligi - yukseklik - ustKayma));
  return { pay, kisa: pay > 0 && yerlesimYuksekligi - pay < KISA_ALAN_SINIRI };
}

/**
 * İzlemeyi başlatır. Değer, verilen köklerin içindeki alt sayfalara yazılır.
 * Dönen işlev izlemeyi durdurur ve yazdıklarını siler.
 * Tarayıcı görünen alanı bildirmiyorsa hiçbir şey yapmaz.
 */
export function gorunenAlaniIzle(kokler: readonly Element[]): () => void {
  const pencere = typeof window === 'undefined' ? null : window;
  const alan = pencere?.visualViewport;
  if (!pencere || !alan) return () => undefined;
  const belge = pencere.document;
  /** Her alt sayfaya en son yazılan değer. Aynı değer yeniden yazılmaz. */
  const yazilan = new Map<HTMLElement, string>();

  const altSayfalar = (): HTMLElement[] =>
    kokler.flatMap((kok) => Array.from(kok.querySelectorAll<HTMLElement>(ALT_SAYFA)));

  const yaz = () => {
    const { pay, kisa } = gorunenAlan({
      yerlesimYuksekligi: belge.documentElement.clientHeight || pencere.innerHeight,
      yukseklik: alan.height,
      ustKayma: alan.offsetTop,
      olcek: alan.scale,
    });
    const imza = `${pay}|${kisa ? 'kisa' : ''}`;
    const sayfalar = altSayfalar();
    for (const sayfa of sayfalar) {
      if (yazilan.get(sayfa) === imza) continue;
      yazilan.set(sayfa, imza);
      sayfa.style.setProperty(KLAVYE_PAYI_DEGISKENI, `${pay}px`);
      if (kisa) sayfa.setAttribute(KISA_ALAN_OZNITELIGI, 'kisa');
      else sayfa.removeAttribute(KISA_ALAN_OZNITELIGI);
    }
    // Kapanan alt sayfa belgeden çıkar. Kaydı da silinir.
    for (const sayfa of yazilan.keys()) if (!sayfa.isConnected) yazilan.delete(sayfa);
  };

  yaz();
  alan.addEventListener('resize', yaz);
  alan.addEventListener('scroll', yaz);
  pencere.addEventListener('resize', yaz);
  // Klavye açıkken açılan alt sayfa odağı içine alır. Değer o anda yazılır.
  belge.addEventListener('focusin', yaz, true);
  return () => {
    alan.removeEventListener('resize', yaz);
    alan.removeEventListener('scroll', yaz);
    pencere.removeEventListener('resize', yaz);
    belge.removeEventListener('focusin', yaz, true);
    for (const sayfa of yazilan.keys()) {
      sayfa.style.removeProperty(KLAVYE_PAYI_DEGISKENI);
      sayfa.removeAttribute(KISA_ALAN_OZNITELIGI);
    }
    yazilan.clear();
  };
}
