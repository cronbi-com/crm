import { useTranslation } from 'react-i18next';
import stiller from './IcerigeGecis.module.css';

/** Klavyeyle gezen kişi için "Ana içeriğe geçin" bağlantısı. Odaklanınca görünür. */
export function IcerigeGecis() {
  const { t } = useTranslation();
  return (
    <a href="#ana-icerik" className={stiller.kok}>
      {t('ortak:kabuk.icerigeGecin')}
    </a>
  );
}
