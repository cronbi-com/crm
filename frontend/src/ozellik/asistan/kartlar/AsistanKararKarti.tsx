import { useId } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { tarihGunu } from '@/uygulama/bicim';
import { IcBaglanti } from '../parcalar/IcBaglanti';
import type { DogrulanmisKart } from './katalog';
import { KartAltBilgisi } from './KartAltBilgisi';
import stiller from './kartlar.module.css';

type Kart = Extract<DogrulanmisKart, { kimlik: 'karar' }>;

/**
 * Karar kartı. Taslak ya da bekleyen bir kararı gösterir.
 * Kart onay vermez. Yalnız kararın inceleneceği ekrana bağlantı verir.
 */
export function AsistanKararKarti({ kart }: { kart: Kart }) {
  const { t } = useTranslation();
  const baslik = useId();
  const a = kart.alanlar;
  return (
    <article aria-labelledby={baslik} className={stiller.kart} data-kart={kart.kimlik}>
      <div className={stiller.ust}>
        <h3 id={baslik} className={stiller.baslik}>
          {kart.baslik}
        </h3>
        {a.durum === 'taslak' ? (
          <DurumEtiketi durum="taslak" metin={t('asistan:kart.karar.taslak')} />
        ) : (
          <DurumEtiketi durum="bekliyor" />
        )}
      </div>
      <p className={stiller.metin}>{a.aciklama}</p>
      {a.tutar_cumlesi ? <p className={stiller.metin}>{a.tutar_cumlesi}</p> : null}
      {a.son_tarih ? (
        <p className={stiller.metin}>
          <Trans
            i18nKey="liste:karar.sonTarih"
            values={{ tarih: tarihGunu(a.son_tarih) }}
            components={{ tarih: <time dateTime={a.son_tarih} /> }}
          />
        </p>
      ) : null}
      {a.durum === 'taslak' ? (
        <p className={stiller.not}>{t('asistan:kart.karar.taslakNotu')}</p>
      ) : null}
      <IcBaglanti adres={a.adres} className={stiller.eylem}>
        {a.eylem_metni}
      </IcBaglanti>
      <KartAltBilgisi kart={kart} />
    </article>
  );
}
