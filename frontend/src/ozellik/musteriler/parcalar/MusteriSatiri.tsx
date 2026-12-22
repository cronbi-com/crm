import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import type { MusteriSatiri as MusteriSatiriVerisi } from '../useMusteriler';
import type { MusteriDurumu } from '../sorgular';
import stiller from './MusteriSatiri.module.css';

/** Müşteri durumu katalogdaki etiket görünümüne eşlenir. Söz her zaman yazılır. */
const ETIKETLER: Record<MusteriDurumu, EtiketDurumu> = {
  aktif: 'onayli',
  ayrildi: 'kapandi',
  iade: 'iptal',
};

export function MusteriSatiri({ satir }: { satir: MusteriSatiriVerisi }) {
  return (
    <li className={stiller.satir} data-kod={satir.kod}>
      <div className={stiller.ust}>
        <h2 className={stiller.ad} tabIndex={-1}>
          {satir.ad}
        </h2>
        <DurumEtiketi durum={ETIKETLER[satir.durum]} metin={satir.durumMetni} />
      </div>
      {satir.cumleler.map((cumle) => (
        <p key={cumle} className={stiller.cumle}>
          {cumle}
        </p>
      ))}
    </li>
  );
}
