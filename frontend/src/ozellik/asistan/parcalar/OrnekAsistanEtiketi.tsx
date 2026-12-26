import { ExperimentOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import stiller from './parcalar.module.css';

/**
 * "Örnek asistan" satırı. Örnek veri açıkken her asistan yüzeyinde görünür.
 * Asistanın canlı yapay zekâ olmadığını kullanıcı sormadan önce söyler.
 */
export function OrnekAsistanEtiketi() {
  const { t } = useTranslation();
  return (
    <p className={stiller.etiket}>
      <ExperimentOutlined aria-hidden />
      <span className={stiller.etiketAdi}>{t('asistan:etiket.ornek')}</span>
      <span>{t('asistan:etiket.kisa')}</span>
    </p>
  );
}
