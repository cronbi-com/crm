import { ExperimentOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import stiller from './parcalar.module.css';

/**
 * "Örnek asistan" etiketi. Örnek veri açıkken her asistan yüzeyinde görünür.
 * Asistanın canlı yapay zekâ olmadığını söyler.
 */
export function OrnekAsistanEtiketi({ ornekVeri }: { ornekVeri: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.etiketKutusu}>
      {ornekVeri ? (
        <>
          <p className={stiller.etiket}>
            <ExperimentOutlined aria-hidden />
            <span>{t('asistan:etiket.ornek')}</span>
          </p>
          <p className={stiller.etiketAciklama}>{t('asistan:etiket.ornekAciklama')}</p>
        </>
      ) : null}
      <p className={stiller.etiketAciklama}>{t('asistan:etiket.yalnizTaslak')}</p>
    </div>
  );
}
