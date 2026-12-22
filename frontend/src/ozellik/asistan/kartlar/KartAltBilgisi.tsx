import { useTranslation } from 'react-i18next';
import { tarihGunu } from '@/uygulama/bicim';
import { IcBaglanti } from '../parcalar/IcBaglanti';
import type { KartOrtakAlanlari } from './katalog';
import stiller from './kartlar.module.css';

/** Her kartın altındaki kaynak ve zaman bilgisi. */
export function KartAltBilgisi({ kart }: { kart: KartOrtakAlanlari }) {
  const { t } = useTranslation();
  return (
    <dl className={stiller.altBilgi}>
      <div>
        <dt>{t('asistan:kart.kaynak')}</dt>
        <dd>
          <IcBaglanti adres={kart.kaynak.adres} className={stiller.baglanti}>
            {kart.kaynak.baslik}
          </IcBaglanti>
        </dd>
      </div>
      <div>
        <dt>{t('asistan:kart.zaman')}</dt>
        <dd>
          <time dateTime={kart.zaman}>{tarihGunu(kart.zaman)}</time>
        </dd>
      </div>
    </dl>
  );
}
