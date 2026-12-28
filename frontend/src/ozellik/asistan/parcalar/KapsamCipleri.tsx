import { CheckOutlined, MinusOutlined } from '@ant-design/icons';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { KapsamTuru } from '../model/kapsam';
import type { CipGorunumu } from '../model/useNiyetYuzeyi';
import stiller from './parcalar.module.css';

/** Kapsam düğmeleri. Her düğme açılıp kapanır. Durum hem ikonla hem renkle görünür. */
export function KapsamCipleri({
  cipler,
  cipDegistir,
}: {
  cipler: CipGorunumu[];
  cipDegistir: (tur: KapsamTuru) => void;
}) {
  const { t } = useTranslation();
  const aciklama = useId();
  return (
    <div
      className={stiller.kapsam}
      role="group"
      aria-label={t('asistan:niyet.kapsamBasligi')}
      aria-describedby={aciklama}
    >
      <p id={aciklama} className={stiller.kucukMetin}>
        {t('asistan:niyet.kapsamAciklamasi')}
      </p>
      <ul className={stiller.cipListesi}>
        {cipler.map((cip) => (
          <li key={cip.tur}>
            <button
              type="button"
              className={stiller.cip}
              aria-pressed={cip.acik}
              onClick={() => cipDegistir(cip.tur)}
            >
              {cip.acik ? <CheckOutlined aria-hidden /> : <MinusOutlined aria-hidden />}
              <span>{cip.etiket}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Dar panelde kutunun altındaki satıra sığmayan cümle burada yazar. */}
      <p className={`${stiller.kucukMetin} ${stiller.kapsamSiniri}`}>
        {t('asistan:etiket.yasakIsler')}
      </p>
    </div>
  );
}
