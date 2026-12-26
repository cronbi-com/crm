import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { kayitAdresi } from '../ortak/GorevListesi';
import type { BenzerOnayi } from './useBenzerOnayi';

/** Forma benzeyen kayıtlar ve "yine de kaydedin" düğmesi. Benzer kayıt yoksa hiçbir şey çizmez. */
export function BenzerKayitlar({
  onay,
  aciklama,
  eylem,
}: {
  onay: BenzerOnayi;
  /** Kayıtların neden listelendiğini söyleyen cümle. */
  aciklama: string;
  /** Yine de kaydeden düğmenin metni. */
  eylem: string;
}) {
  const { t } = useTranslation();
  if (onay.benzerler.length === 0) return null;
  return (
    <>
      <UyariKutusu
        baslik={t('crm:yeniKayit.benzerBaslik')}
        eylem={
          <IkincilDugme onClick={onay.yineDeKaydet} loading={onay.bekliyor}>
            {eylem}
          </IkincilDugme>
        }
      >
        <p className={stiller.cumle}>{aciklama}</p>
        <ul className={stiller.gorevler} aria-label={t('crm:yeniKayit.benzerBaslik')}>
          {onay.benzerler.map((kayit) => (
            <li key={`${kayit.kayit_turu}:${kayit.kayit_kodu}`} className={stiller.gorev}>
              <span className={stiller.gorevBasligi}>{kayit.ad}</span>
              <span className={stiller.cumle}>{kayit.aciklama}</span>
              <Link
                to={kayitAdresi(kayit.kayit_turu, kayit.kayit_kodu)}
                className={stiller.kayitBaglantisi}
              >
                {t('crm:yeniKayit.kaydiAcin', { ad: kayit.ad })}
              </Link>
            </li>
          ))}
        </ul>
      </UyariKutusu>
      {onay.hata ? (
        <p className={stiller.hataSatiri} role="alert">
          {onay.hata}
        </p>
      ) : null}
    </>
  );
}
