import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from './parcalar.module.css';

/** Oturum zaten açıksa görünür. Kullanıcı devam eder ya da çıkış yapar. */
export function AcikOturum({
  ad,
  rolAdi,
  devamEt,
  cikisYap,
  cikiliyor,
  cikisHatasi,
}: {
  ad: string;
  rolAdi: string;
  devamEt: () => void;
  cikisYap: () => void;
  cikiliyor: boolean;
  cikisHatasi: string | null;
}) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-label={t('giris:acikOturum.baslik')}>
      <BilgiKutusu baslik={t('giris:acikOturum.baslik')}>
        <p className={stiller.paragraf}>{t('giris:acikOturum.kisi', { ad })}</p>
        <p className={stiller.paragraf}>{t('giris:acikOturum.rol', { rol: rolAdi })}</p>
      </BilgiKutusu>
      {cikisHatasi ? <UyariKutusu>{cikisHatasi}</UyariKutusu> : null}
      <div className={stiller.dugmeler}>
        <AnaDugme block onClick={devamEt}>
          {t('giris:acikOturum.devamEdin')}
        </AnaDugme>
        <IkincilDugme block onClick={cikisYap} loading={cikiliyor}>
          {t('giris:acikOturum.cikisYapin')}
        </IkincilDugme>
      </div>
    </section>
  );
}
