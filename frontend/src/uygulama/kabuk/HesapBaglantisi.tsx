import { UserOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi } from '@/baglanti/kip';
import { useOturum } from '@/baglanti/oturum';
import { adresBul } from '@/uygulama/adresler';
import stiller from './HesapBaglantisi.module.css';

/** Menüdeki "Hesabım" girişi. Hangi hesabın açık olduğu da burada, kişinin adıyla görünür. */
export function HesapBaglantisi({ tikla }: { tikla?: () => void }) {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const adres = adresBul('profil');
  if (!oturum || !adres || !adresEtkinMi(adres.kimlik)) return null;
  return (
    <Link to={adres.yol} className={stiller.kok} onClick={tikla}>
      <span className={stiller.simge}>
        <UserOutlined aria-hidden />
      </span>
      <span className={stiller.metin}>
        <span className={stiller.etiket}>{t('ortak:gezinme.profil')}</span>{' '}
        <span className={stiller.kisi}>{oturum.kullanici.ad}</span>
      </span>
    </Link>
  );
}
