import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { SemaForm, type FormVerisi, type JsonSema } from '@/katalog/semaForm';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { profilAi } from '../ai';
import stiller from '../profil.module.css';

export interface OrtakFormuOzellikleri {
  turAdi: string;
  sema: JsonSema;
  baslangic: FormVerisi | undefined;
  kaydet: (alanlar: FormVerisi) => void;
  kaydediliyor: boolean;
  kaydedildi: boolean;
  kayitHatasi: string | null;
}

/**
 * Türün alanlarını sunucunun şemasından çizer. Alan adları kodda yazılmaz.
 * Başlık satırının sağında bölümün AI düğmesi durur. Asistan alanları anlatır, formu doldurmaz.
 */
export function OrtakFormu({
  turAdi,
  sema,
  baslangic,
  kaydet,
  kaydediliyor,
  kaydedildi,
  kayitHatasi,
}: OrtakFormuOzellikleri) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="profil-form-basligi">
      <AiBaslikSatiri ai={profilAi(t('profil:form.baslik'))} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id="profil-form-basligi" className={stiller.baslik}>
          {t('profil:form.baslik')}
        </h2>
      </AiBaslikSatiri>
      <p className={stiller.metin}>{t('profil:cevap.tur', { tur: turAdi })}</p>
      <p className={stiller.metin}>{t('profil:form.aciklama')}</p>
      <SemaForm
        sema={sema}
        baslangic={baslangic}
        onGonder={kaydet}
        gonderEtiketi={t('profil:form.kaydedin')}
        devreDisi={kaydediliyor}
        formKimligi="profil-ortak"
      />
      <div aria-live="polite" className={stiller.durum}>
        {kaydediliyor ? <p className={stiller.metin}>{t('profil:form.kaydediliyor')}</p> : null}
        {!kaydediliyor && kaydedildi ? (
          <BilgiKutusu>{t('profil:form.kaydedildi')}</BilgiKutusu>
        ) : null}
        {!kaydediliyor && kayitHatasi ? <UyariKutusu>{kayitHatasi}</UyariKutusu> : null}
      </div>
    </section>
  );
}
