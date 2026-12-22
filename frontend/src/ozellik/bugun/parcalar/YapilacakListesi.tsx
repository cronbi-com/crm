import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import type { YapilacakBolumu } from '../useBugun';
import stiller from './YapilacakListesi.module.css';

/**
 * Ortağın işleri. Sıra sunucudan geldiği gibidir. Adresi olan iş bağlantıdır.
 * İşin asıl kaydı varsa satır AI bağlamı taşır. AI düğmesi satırın sonunda durur.
 */
export function YapilacakListesi({ bolum }: { bolum: YapilacakBolumu }) {
  const baslikKimligi = useId();
  return (
    <section className={stiller.kok} data-bolum="yapilacaklar" aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {bolum.baslik}
      </h2>
      {bolum.isler.length === 0 ? (
        <p className={stiller.bos}>{bolum.bos}</p>
      ) : (
        <ol className={stiller.liste} role="list" aria-labelledby={baslikKimligi}>
          {bolum.isler.map((is) => (
            <li key={is.no} className={stiller.is} {...aiOznitelikleri('yapilacak', is.ai)}>
              <span className={stiller.numara}>{is.no}.</span>
              {is.adres ? (
                <Link to={is.adres} className={stiller.baglanti}>
                  {is.metin}
                </Link>
              ) : (
                <span className={stiller.metin}>{is.metin}</span>
              )}
              {is.ai ? <AiDugmesi ai={is.ai} yer="satir" /> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
