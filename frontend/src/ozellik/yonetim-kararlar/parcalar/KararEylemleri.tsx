import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { KararSecimi } from '../model';
import type { KararKartVerisi } from '../useKararlar';
import stiller from './KararEylemleri.module.css';

export interface KararEylemleriOzellikleri {
  karar: KararKartVerisi;
  /** Seçim penceresini açar. */
  secimiAc: (karar: KararKartVerisi, secim: KararSecimi) => void;
  /** Kartın başlık kimliği. Düğmeler hangi karta ait olduğunu bununla söyler. */
  baslikKimligi: string;
}

/** Kartın alt bölümü: durum notu ve eylemler. Neden cümlesini kart gösterir. */
export function KararEylemleri({ karar, secimiAc, baslikKimligi }: KararEylemleriOzellikleri) {
  const { t } = useTranslation();
  const kapanis = karar.eylem === 'kapanis';
  let not: string | null = null;
  switch (karar.eylem) {
    case 'kapanis':
      not = t('yonetim-kararlar:kart.kapanisNotu');
      break;
    case 'sahipVerir':
      not = t('yonetim-kararlar:kart.sahipVerir');
      break;
    case 'onaylandi':
      not = t('yonetim-kararlar:kart.onaylandi');
      break;
    case 'reddedildi':
      not = t('yonetim-kararlar:kart.reddedildi');
      break;
    case 'sec':
      not = null;
      break;
  }
  return (
    <div className={stiller.alan}>
      {not ? <p className={stiller.not}>{not}</p> : null}
      <div className={stiller.eylemler}>
        {karar.eylem === 'sec' ? (
          <>
            <IkincilDugme
              aria-describedby={baslikKimligi}
              onClick={() => secimiAc(karar, 'onayla')}
            >
              {t('yonetim-kararlar:kart.onayla')}
            </IkincilDugme>
            <IkincilDugme
              aria-describedby={baslikKimligi}
              onClick={() => secimiAc(karar, 'reddet')}
            >
              {t('yonetim-kararlar:kart.reddet')}
            </IkincilDugme>
          </>
        ) : null}
        <Link
          to={karar.baglanti.to}
          search={karar.baglanti.search}
          className={stiller.baglanti}
          aria-describedby={baslikKimligi}
        >
          {kapanis ? t('yonetim-kararlar:kart.kapanisiAc') : t('yonetim-kararlar:kart.incele')}
        </Link>
      </div>
    </div>
  );
}
