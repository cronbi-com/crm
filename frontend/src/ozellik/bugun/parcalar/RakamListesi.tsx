import { useId } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import type { RakamBolumu } from '../useBugun';
import { RakamKarti } from './RakamKarti';
import stiller from './RakamListesi.module.css';

/**
 * Bu ayın ana rakamları. Her rakam kendi kartındadır. Kartın altında düz bir cümle durur.
 * Her kartın sağ üstünde ayın AI düğmesi vardır.
 */
export function RakamListesi({ bolum, ai }: { bolum: RakamBolumu; ai?: AiBaglami }) {
  const baslikKimligi = useId();
  if (bolum.ogeler.length === 0) return null;
  return (
    <section className={stiller.kok} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {bolum.baslik}
      </h2>
      <ul className={stiller.liste} role="list" aria-labelledby={baslikKimligi}>
        {bolum.ogeler.map((rakam) => (
          <li
            key={rakam.anahtar}
            className={stiller.oge}
            // Rakam ayın kaydına aittir. Karta uzun basmak da aynı eylemleri açar.
            {...aiOznitelikleri('bugun-rakami', ai)}
          >
            <RakamKarti baslik={rakam.baslik} deger={rakam.deger} ai={ai}>
              <p>{rakam.cumle}</p>
              {rakam.aciklama ? <p className={stiller.aciklama}>{rakam.aciklama}</p> : null}
            </RakamKarti>
          </li>
        ))}
      </ul>
    </section>
  );
}
