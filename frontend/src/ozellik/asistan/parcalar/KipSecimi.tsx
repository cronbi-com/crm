import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { NiyetKipi } from '../model/konusmaDeposu';
import type { KipSecenegi } from '../model/useNiyetYuzeyi';
import stiller from './parcalar.module.css';

/**
 * Dört kip: Ara, Sor, Taslak hazırla, İşlem yap.
 * Yerel radyo düğmeleri kullanılır. Ok tuşları kipler arasında gezer.
 */
export function KipSecimi({
  kip,
  kipler,
  kipSec,
}: {
  kip: NiyetKipi;
  kipler: KipSecenegi[];
  kipSec: (kip: NiyetKipi) => void;
}) {
  const { t } = useTranslation();
  const ad = useId();
  return (
    <fieldset className={stiller.kipler}>
      <legend className={stiller.gizli}>{t('asistan:niyet.kipEtiketi')}</legend>
      {kipler.map((secenek) => (
        <label key={secenek.deger} className={stiller.kip}>
          <input
            type="radio"
            name={ad}
            value={secenek.deger}
            checked={kip === secenek.deger}
            onChange={() => kipSec(secenek.deger)}
            className={stiller.gizliGirdi}
          />
          <span>{secenek.etiket}</span>
        </label>
      ))}
    </fieldset>
  );
}
