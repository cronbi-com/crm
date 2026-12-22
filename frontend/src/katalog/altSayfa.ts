import type { CSSProperties } from 'react';

/**
 * Telefondaki alt sayfanın yüzeyi. Alt sayfa alttan açılan çekmecedir.
 * Katalogdaki bütün alt sayfalar bu tek kaynağı kullanır. Kaynak değişince hepsi değişir.
 *
 * antd 6 çekmecesinde görünen yüzey "section" öğesidir. Zemini bu öğe çizer.
 * Bu yüzden üst köşelerin yarıçapı bu öğeye verilir. Dış sarmala verilen yarıçap görünmez.
 * Yükseklik de bu öğede sınırlanır. Sarmalın boyu içeriğe göreyse section ondan taşar.
 * O zaman içeriğin alt kısmı ekranın dışında kalır ve kaydırılamaz.
 * Sınır bu öğede olunca gövde kendi içinde kayar. Başlık ve alt alan yerinde kalır.
 */

/** İçeriğe göre boylanan alt sayfanın en büyük yüksekliği. Üstte sayfanın bir kısmı görünür kalır. */
export const ALT_SAYFA_EN_BUYUK_YUKSEKLIK = '88dvh';

const YUVARLAK_UST: CSSProperties = {
  borderStartStartRadius: 'var(--sp-yaricap-buyuk)',
  borderStartEndRadius: 'var(--sp-yaricap-buyuk)',
};

/**
 * Alt sayfanın antd çekmece stilleri. Çekmecenin `styles` özelliğine verilir.
 * - "icerik": sayfa içeriği kadar uzar. En çok ekranın yüzde 88'ini kaplar.
 * - "tam": sayfa ekranın tamamını kaplar. Çekmecenin boyu "100%" verilir.
 * İki boyda da üst köşeler yuvarlaktır.
 */
export function altSayfaStilleri(boy: 'icerik' | 'tam'): {
  wrapper: CSSProperties;
  section: CSSProperties;
} {
  return {
    // Gölgeyi dış sarmal çizer. Gölgenin köşeleri de yuvarlak olur.
    wrapper: YUVARLAK_UST,
    section:
      boy === 'tam'
        ? YUVARLAK_UST
        : { ...YUVARLAK_UST, maxBlockSize: ALT_SAYFA_EN_BUYUK_YUKSEKLIK },
  };
}
