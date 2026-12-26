import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import stiller from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { useKurumMusterileriSorgusu } from '../sorgular';
import yerel from './KurumunMusterileri.module.css';

/**
 * "Kurumlar" ile "Müşteriler" ekranının farkı. Hazır Frappe CRM sitesinde müşteri ekranı yoktur.
 * Orada bu cümle de yazılmaz.
 */
export function MusteriFarki() {
  const { t } = useTranslation();
  if (CRM_KIPI) return null;
  return (
    <p className={stiller.ikincilCumle}>
      {t('crm:kurum.musteri.fark')}{' '}
      <Link to="/musteriler" className={yerel.satirIci}>
        {t('crm:kurum.musteri.musterilereGidin')}
      </Link>
    </p>
  );
}

/**
 * Kurumla eşleşen müşteri kayıtları. Eşleşmeyi sunucu bulur, izni de sunucu denetler.
 * Eşleşme yoksa ya da yanıt gelmediyse bölüm çizilmez. Ekran bağlantı uydurmaz.
 */
export function KurumunMusterileri({ kod }: { kod: string }) {
  const { t } = useTranslation();
  const sorgu = useKurumMusterileriSorgusu(kod, !CRM_KIPI);
  const musteriler = sorgu.data ?? [];
  if (musteriler.length === 0) return null;
  return (
    <Bolum baslik={t('crm:kurum.musteri.baslik')}>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>{t('crm:kurum.musteri.eslesme')}</p>
        {musteriler.map((musteri) => (
          <Link
            key={musteri.kod}
            to={`/musteriler/${musteri.kod}`}
            className={stiller.kayitBaglantisi}
          >
            {t('crm:kurum.musteri.acin', { ad: musteri.ad, kod: musteri.kod })}
          </Link>
        ))}
      </div>
    </Bolum>
  );
}
