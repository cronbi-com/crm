import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useSaha } from '@/baglanti/saha';
import { adresBul } from '@/uygulama/adresler';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import stiller from './SahaSeridi.module.css';

const HIZLI_KAYIT = 'crm-hizli-kayit';

/**
 * Hızlı kayıtta yazılan bir bilgi sunucuya gidemediyse her ekranda bunu söyler.
 * Kişi hızlı kayıttan çıkmış olabilir. Sorun yoksa hiçbir şey çizmez.
 */
export function SahaSeridi() {
  const { t } = useTranslation();
  const { kimlik } = useAktifAdres();
  const sorunlu = useSaha().isler.some((i) => i.durum === 'hata');
  if (!sorunlu || kimlik === HIZLI_KAYIT) return null;
  return (
    <p role="status" className={stiller.serit} data-parca="saha-seridi">
      <strong>{t('saha:bekleyen.serit')}</strong>{' '}
      <Link to={adresBul(HIZLI_KAYIT)?.yol ?? '/crm/hizli-kayit'} className={stiller.baglanti}>
        {t('saha:bekleyen.bakin')}
      </Link>
    </p>
  );
}
