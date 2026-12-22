import { useRef } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { useDikkatHareketi } from './dikkat';
import { tanim } from './tanim';
import stiller from './AiKarakteri.module.css';

/** Dairenin boyutu. "kucuk" AI düğmesinde, "orta" asistan çubuğunda ve karşılamada kullanılır. */
export type AiKarakteriBoyutu = 'kucuk' | 'orta';

/** Karakterin "bakma" anında gözlerini çevirdiği yön. Örneğin soru kutusu bu yöndedir. */
export type AiKarakteriBakisi = 'sag' | 'asagi';

export interface AiKarakteriOzellikleri {
  /** Dairenin boyutu. Varsayılan "orta". */
  boyut?: AiKarakteriBoyutu;
  /** Bakış yönü. Varsayılan "sag". */
  bakis?: AiKarakteriBakisi;
  /** Doğruysa gözler sürekli bakış yönüne bakar. Örneğin asistan düşünürken. */
  bakiyor?: boolean;
  /**
   * Doğruysa orta boy karakter dikkat hareketi yapar: yakınlaşma, dalga, kalp atışı, titreme.
   * Sayfa açıldıktan sonraki 5 saniyede en çok üç kez kendiliğinden hareket eder. Sonra dinlenir.
   * Üzerine gelince ya da klavye odağı gelince bir kez yeniden hareket eder.
   * Küçük karakter hiç kendiliğinden hareket etmez. Yalnız düğmesinin üzerine gelince
   * ya da düğme klavyeyle odaktayken canlanır.
   * Varsayılan doğru. Az hareket tercihinde hiç hareket olmaz.
   */
  dikkat?: boolean;
  /** Dışarıdan eklenen sınıf. Örneğin AI düğmesinin üzerine gelme gölgesi. */
  className?: string;
  /** Parçanın AI bağlamı. Karakter süstür. Genelde boş kalır. */
  ai?: AiBaglami;
}

/**
 * Ana AI karakteri: sarı dairenin içinde küçük robot yüzü.
 * Asistan çubuğu, asistan karşılaması ve AI düğmesi bu tek parçayı kullanır.
 * Bu parça değişince karakter her yerde değişir.
 *
 * Süs amaçlıdır, ekran okuyucu görmez. Gözler ara sıra sağa sola bakar ve kırpışır.
 * Baş hafifçe eğilir. Düğmenin üzerine gelince gözler bakış yönüne bakar.
 * Hareket kendiliğinden sürekli sürmez (WCAG 2.2.2). Orta boy karakter yalnız sayfa açıldıktan
 * sonraki 5 saniyede kendiliğinden hareket eder. Sonra dinlenir ve sürekli küçük hareketler de durur.
 * Üzerine gelmek ya da klavye odağı onu yeniden canlandırır.
 * Az hareket tercihinde yüz durağandır.
 */
export function AiKarakteri({
  boyut = 'orta',
  bakis = 'sag',
  bakiyor = false,
  dikkat = true,
  className,
  ai,
}: AiKarakteriOzellikleri) {
  const kok = useRef<HTMLSpanElement>(null);
  const { hareket, dinlenik } = useDikkatHareketi(
    kok,
    dikkat,
    boyut === 'orta' ? 'kendiliginden' : 'etkilesimle',
  );
  return (
    <span
      ref={kok}
      className={className ? `${stiller.daire} ${className}` : stiller.daire}
      data-boyut={boyut}
      data-hareket={hareket ?? undefined}
      data-dinlenik={dinlenik ? '' : undefined}
      aria-hidden="true"
      {...aiOznitelikleri('ai-karakteri', ai, tanim.ai.eylemler)}
    >
      <svg
        className={stiller.yuz}
        data-bakis={bakis}
        data-bakiyor={bakiyor ? '' : undefined}
        viewBox="0 0 24 24"
        focusable="false"
      >
        <g className={stiller.kafa}>
          <line className={stiller.cizgi} x1="12" y1="2.6" x2="12" y2="5" />
          <circle className={stiller.dolgu} cx="12" cy="2.2" r="1.3" />
          <rect className={stiller.dolgu} x="1.4" y="10" width="2" height="4.4" rx="1" />
          <rect className={stiller.dolgu} x="20.6" y="10" width="2" height="4.4" rx="1" />
          <rect className={stiller.cizgi} x="3.6" y="5" width="16.8" height="14.4" rx="4.6" />
          <g className={stiller.bakis}>
            <g className={stiller.gozler}>
              <circle className={`${stiller.dolgu} ${stiller.goz}`} cx="9" cy="11.4" r="1.7" />
              <circle className={`${stiller.dolgu} ${stiller.goz}`} cx="15" cy="11.4" r="1.7" />
            </g>
          </g>
          <path className={stiller.cizgi} d="M9.6 15.4q2.4 1.5 4.8 0" />
        </g>
      </svg>
    </span>
  );
}
