import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { SemaForm, type FormVerisi, type JsonSema } from '@/katalog/semaForm';
import { profilAi } from '../ai';
import stiller from '../profil.module.css';
import { IsSonucu } from './Bolum';

export interface OrtakFormuOzellikleri {
  turAdi: string;
  sema: JsonSema;
  baslangic: FormVerisi | undefined;
  kaydet: (alanlar: FormVerisi) => void;
  kaydediliyor: boolean;
  sonucuSil: () => void;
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
  sonucuSil,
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
      <div className={stiller.semaForm}>
        <SemaForm
          sema={sema}
          baslangic={baslangic}
          onGonder={kaydet}
          onDegis={() => {
            if (kaydedildi) sonucuSil();
          }}
          gonderEtiketi={t('profil:form.kaydedin')}
          gonderiliyor={kaydediliyor}
          formKimligi="profil-ortak"
          sonuc={
            <IsSonucu
              hata={kaydediliyor ? null : kayitHatasi}
              basari={kaydedildi ? t('profil:form.kaydedildi') : null}
            />
          }
        />
      </div>
    </section>
  );
}
