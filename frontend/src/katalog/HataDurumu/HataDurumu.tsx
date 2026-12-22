import { ExclamationCircleOutlined } from '@ant-design/icons';
import { Result } from 'antd';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from './HataDurumu.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export interface HataDurumuOzellikleri {
  baslik?: string;
  aciklama?: string;
  /** Verilirse "Tekrar deneyin" düğmesi çizilir. */
  tekrarDene?: () => void;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /** "yok" (varsayılan) ya da "kart". Varsayılan çerçevesizdir, çünkü alan çoğu zaman bir kartın içindedir. Kutu içinde kutu olmaz. */
  yuzey?: 'kart' | 'yok';
}

/** antd Result parçası. Renk ve boyutlar hata durum tokenlarından gelir. */
export function HataDurumu({
  baslik,
  aciklama,
  tekrarDene,
  ai,
  yuzey = 'yok',
}: HataDurumuOzellikleri) {
  const { t } = useTranslation();
  const kartli = yuzey === 'kart';
  return (
    <Result
      status="error"
      role="alert"
      {...aiOznitelikleri('hata-durumu', ai, tanim.ai.eylemler)}
      className={stiller.kok}
      data-yuzey={yuzey}
      icon={
        <span className={stiller.ikon} aria-hidden="true">
          <ExclamationCircleOutlined />
        </span>
      }
      title={<h2 className={stiller.baslik}>{baslik ?? t('katalog:hata.baslik')}</h2>}
      subTitle={<p className={stiller.aciklama}>{aciklama ?? t('katalog:hata.aciklama')}</p>}
      extra={
        tekrarDene ? (
          <IkincilDugme onClick={tekrarDene}>{t('katalog:hata.tekrarDene')}</IkincilDugme>
        ) : undefined
      }
      styles={{
        root: {
          paddingBlock: 'var(--sp-bosluk-b6)',
          paddingInline: kartli ? 'var(--sp-bosluk-b5)' : 0,
          background: kartli ? 'var(--sp-durum-hata-zemin)' : 'none',
          borderRadius: kartli ? 'var(--sp-yaricap-buyuk)' : 0,
        },
        icon: { marginBlockEnd: 'var(--sp-bosluk-b4)' },
        title: { marginBlock: 0 },
        subTitle: { marginBlockStart: 'var(--sp-bosluk-b2)' },
        extra: { marginBlockStart: 'var(--sp-bosluk-b5)' },
      }}
    />
  );
}
