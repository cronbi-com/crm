import type { AiBaglami } from '@/katalog/ai';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { Cumle } from '../useBugun';

/**
 * Her cümleyi ayrı bir öğe yapar. Tutarı TutarCumlesi yazar.
 * Bağlantı içinde `div` kullanılır. Böylece bağlantıda paragraf olmaz.
 */
export function Cumleler({
  cumleler,
  className,
  oge: Oge = 'p',
  ai,
}: {
  cumleler: readonly Cumle[];
  className?: string;
  oge?: 'p' | 'div';
  /** Tutarlı cümlelerin AI bağlamı. Eylemleri cümlenin durduğu alanın AI düğmesi sunar. */
  ai?: AiBaglami;
}) {
  return cumleler.map((cumle, sira) => (
    <Oge key={sira} className={className}>
      {cumle.tur === 'tutar' ? (
        <TutarCumlesi deger={cumle.deger} kalip={cumle.kalip} ai={ai} />
      ) : (
        cumle.metin
      )}
    </Oge>
  ));
}
