import { useId } from 'react';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { yalnizBaglam } from '../ai';
import { Cumleler } from '../parcalar/Cumleler';
import type { IkinciBolum } from '../useBugun';
import stiller from './masaustu.module.css';

/** Seviye, kota ya da tavsiye bölümü. Beyaz yüzeyde durur. AI düğmesi başlığın sağındadır. */
export function SeviyeBolumu({ bolum, ai }: { bolum: IkinciBolum; ai?: AiBaglami }) {
  const baslikKimligi = useId();
  const kayit = bolum.ai ?? ai;
  return (
    <section className={stiller.kart} data-bolum="ikinci" aria-labelledby={baslikKimligi}>
      <AiBaslikSatiri ai={kayit} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id={baslikKimligi} className={stiller.kartBasligi}>
          {bolum.baslik}
        </h2>
      </AiBaslikSatiri>
      <div className={stiller.buyukCumleler}>
        <Cumleler cumleler={bolum.cumleler} className={stiller.cumle} ai={yalnizBaglam(kayit)} />
      </div>
      {bolum.aciklama.length > 0 ? (
        <div className={stiller.aciklama}>
          {bolum.aciklama.map((m) => (
            <p key={m} className={stiller.cumle}>
              {m}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
