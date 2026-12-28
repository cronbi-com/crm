import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { YazilmayanBilgi } from '@/baglanti/saha';
import { kayitAdresi } from '../GorevListesi';
import crm from '../crm.module.css';
import stiller from './kisiler.module.css';

/** Kayıtlı kişiye yazılmayan bilgi. Adı ve değeri yazar, düzeltilecek sayfaya götürür. */
export function YazilmayanBilgiCumlesi({ kayit, alanlar }: YazilmayanBilgi) {
  const { t } = useTranslation();
  const satirlar = [
    { ad: t('saha:kart.ad'), deger: alanlar.ad },
    { ad: t('saha:kart.telefon'), deger: alanlar.telefon },
    { ad: t('saha:kart.unvan'), deger: alanlar.unvan },
    { ad: t('saha:kart.eposta'), deger: alanlar.eposta },
  ].filter(({ deger }) => deger);
  return (
    <div className={stiller.yazilmayan}>
      <p>{t('kayitkisileri:yazilmayan.cumle')}</p>
      <ul>
        {satirlar.map(({ ad, deger }) => (
          <li key={ad}>{t('kayitkisileri:yazilmayan.bilgi', { ad, deger })}</li>
        ))}
      </ul>
      {kayit ? (
        <Link to={kayitAdresi(kayit.tur, kayit.kod)} className={crm.kayitBaglantisi}>
          {t('kayitkisileri:yazilmayan.ac')}
        </Link>
      ) : null}
    </div>
  );
}
