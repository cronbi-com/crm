import { useId, type ReactNode } from 'react';
import { KoyuBolum } from '@/tasarim';
import stiller from './CevapBolumu.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { aiAlani, kapSinifi } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export interface CevapBolumuOzellikleri {
  /** Ana cevap. İlk paragraf büyük yazıyla çizilir. */
  children: ReactNode;
  /** Bölümün başlığı. Verilirse bölüm bu başlıkla adlandırılır. */
  baslik?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa bölüm AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
  /**
   * Kısa biçim. Cevap tek şerittir: ana cümle solda, öteki cümleler yanında durur.
   * Asıl işin liste olduğu sayfalarda kullanılır. Böylece liste ilk ekranda başlar.
   */
  yogun?: boolean;
}

/**
 * Ekranın ana cevabını koyu bölümde gösterir.
 * Bir ekranda en çok bir tane kullanılır.
 * Kayıt verilirse AI düğmesi başlık satırının sağında durur.
 * Başlık yoksa düğme cevabın üstünde, kendi satırında sağda durur. Büyük cevap cümlesi daralmaz.
 */
export function CevapBolumu({
  children,
  baslik,
  ai,
  aiDugmesi = true,
  yogun = false,
}: CevapBolumuOzellikleri) {
  const baslikKimligi = useId();
  const aiAlan = aiAlani(ai, tanim.ai.eylemler, aiDugmesi);
  return (
    <section
      className={stiller.kok}
      data-yogun={yogun || undefined}
      {...aiOznitelikleri('cevap-bolumu', ai, tanim.ai.eylemler)}
      aria-labelledby={baslik ? baslikKimligi : undefined}
    >
      <KoyuBolum as="div">
        <div className={kapSinifi(stiller.ic, aiAlan)}>
          {baslik ? (
            <h2 id={baslikKimligi} className={stiller.baslik}>
              {baslik}
            </h2>
          ) : null}
          {aiAlan.dugme}
          <div className={stiller.cevap}>{children}</div>
        </div>
      </KoyuBolum>
    </section>
  );
}
