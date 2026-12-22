import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { soruAi } from '../ai';
import type { YardimSorusu } from '../useYardim';
import stiller from './SoruListesi.module.css';

export interface SoruListesiOzellikleri {
  baslik: string;
  sorular: readonly YardimSorusu[];
}

/**
 * Sık sorulan soruları görünür numaralı liste olarak gösterir.
 * Her sorunun AI düğmesi sorunun sağında durur.
 */
export function SoruListesi({ baslik, sorular }: SoruListesiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.kok} aria-labelledby={baslikKimligi} data-bolum="sss">
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {baslik}
      </h2>
      {/* Numara görünür metindir. CSS sayacı kullanılmaz. */}
      <ol className={stiller.liste}>
        {sorular.map((soru) => (
          <li key={soru.kimlik} className={stiller.soru}>
            <span className={stiller.numara}>{soru.numara}</span>
            <div className={stiller.govde}>
              <div className={stiller.ust}>
                <AiBaslikSatiri
                  ai={soruAi(t, soru.kimlik, soru.soru)}
                  varsayilanEylemler={UCLU_EYLEMLER}
                >
                  <h3 className={stiller.soruMetni}>{soru.soru}</h3>
                </AiBaslikSatiri>
              </div>
              <p className={stiller.cevap}>{soru.cevap}</p>
              {soru.baglanti ? (
                <Link to={soru.baglanti.yol} className={stiller.baglanti}>
                  {soru.baglanti.etiket}
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
