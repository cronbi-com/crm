import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HataDurumu } from '@/katalog/HataDurumu';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useFormSemasiSorgusu, type FormAdi, type FormVerisi } from '../sorgular';
import stiller from './crm.module.css';
import { IzinBilgisi } from './IzinBilgisi';
import { hataMesaji } from './model';
import { GeriBaglantisi } from './parcalar';
import { useIzinler } from './useIzinler';

export interface FormSayfasiOzellikleri {
  baslik: string;
  soru: string;
  geri: { adres: string; metin: string };
  form: FormAdi;
  gonderEtiketi: string;
  /** Formu gönderir. Sayfa başarıdan sonra kendi yönlendirmesini yapar. */
  gonder: (alanlar: FormVerisi) => Promise<unknown>;
  /** Formun ilk değerleri. */
  baslangic?: FormVerisi;
  /** Her değişiklikte formun canlı değeri. Değer doğrulanmamıştır. */
  onDegis?: (alanlar: FormVerisi) => void;
  /** Formun üstünde duran bilgi. Örneğin kopyalanan teklifin numarası. */
  bilgi?: ReactNode;
  /** Formun altındaki ek içerik. Örneğin benzer kayıt uyarısı. */
  children?: ReactNode;
}

/**
 * Yeni kayıt sayfasının iskeleti. Form kendi adresinde açılır ve geri tuşu listeye döner.
 * Alanları sunucunun şeması belirler. Gönder düğmesi sayfanın tek ana düğmesidir.
 */
export function FormSayfasi({
  baslik,
  soru,
  geri,
  form,
  gonderEtiketi,
  gonder,
  baslangic,
  onDegis,
  bilgi,
  children,
}: FormSayfasiOzellikleri) {
  const { t } = useTranslation();
  const izin = useIzinler();
  // Yazamayan kullanıcı için şema istenmez. Form yerine tek cümle çizilir.
  const sorgu = useFormSemasiSorgusu(form, izin.yazabilir);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;

  async function kaydet(alanlar: FormVerisi) {
    if (bekliyor) return;
    setBekliyor(true);
    setHata(null);
    try {
      await gonder(alanlar);
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setBekliyor(false);
    }
  }

  let govde: ReactNode;
  if (izin.saltOkur || izin.okunamadi) govde = <IzinBilgisi izin={izin} tur="form" />;
  else if (sorgu.isPending) govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  else if (!sema) {
    govde = (
      <HataDurumu baslik={t('crm:islem.semaHatasi')} tekrarDene={() => void sorgu.refetch()} />
    );
  } else {
    govde = (
      <section className={stiller.yuzey} aria-label={baslik}>
        <SemaForm
          sema={sema}
          baslangic={baslangic}
          onDegis={onDegis}
          onGonder={(alanlar) => void kaydet(alanlar)}
          gonderEtiketi={gonderEtiketi}
          devreDisi={bekliyor}
          formKimligi={`crm-${form}`}
        />
      </section>
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={baslik}
        aciklama={soru}
        ust={<GeriBaglantisi adres={geri.adres} metin={geri.metin} />}
      />
      <div className={stiller.kayit}>
        {izin.yazabilir ? bilgi : null}
        {govde}
        {hata ? (
          <p className={stiller.hataSatiri} role="alert">
            {hata}
          </p>
        ) : null}
        {izin.yazabilir ? children : null}
      </div>
    </div>
  );
}
