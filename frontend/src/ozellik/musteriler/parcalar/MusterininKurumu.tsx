import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useMusteriKurumuSorgusu } from '../sorgular';
import stiller from './MusterininKurumu.module.css';

/** "Müşteriler" ile "Kurumlar" ekranının farkı. Listenin başlığının altında yazar. */
export function KurumFarki() {
  const { t } = useTranslation();
  return (
    <p className={stiller.cumle}>
      {t('musteriler:kurum.fark')}{' '}
      <Link to="/crm/kurumlar" className={stiller.satirIci}>
        {t('musteriler:kurum.kurumlaraGidin')}
      </Link>
    </p>
  );
}

/**
 * Müşterinin CRM kurumu. Eşleşmeyi sunucu bulur, izni de sunucu denetler.
 * Eşleşme yoksa ya da yanıt gelmediyse bölüm çizilmez. Ekran bağlantı uydurmaz.
 */
export function MusterininKurumu({ kod }: { kod: string }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const { data: kurum } = useMusteriKurumuSorgusu(kod);
  if (!kurum) return null;
  return (
    <section className={stiller.kok} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {t('musteriler:kurum.baslik')}
      </h2>
      <p className={stiller.cumle}>{t('musteriler:kurum.eslesme', { ad: kurum.ad })}</p>
      <Link to={`/crm/kurumlar/${kurum.kod}`} className={stiller.baglanti}>
        {t('musteriler:kurum.acin')}
      </Link>
    </section>
  );
}
