import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { useMukerrerDenetimi, type FormVerisi, type MukerrerKaydi } from '../sorgular';
import stiller from './crm.module.css';
import { FormSayfasi, type FormSayfasiOzellikleri } from './FormSayfasi';
import { kayitAdresi } from './GorevListesi';
import { hataMesaji } from './model';

export interface YeniKayitSayfasiOzellikleri extends Pick<
  FormSayfasiOzellikleri,
  'baslik' | 'soru' | 'geri' | 'gonderEtiketi'
> {
  /** Eklenen kaydın türü. Formun adı da budur. */
  tur: 'aday' | 'kisi' | 'kurum';
  /** Benzer kayıt uyarısının açıklaması. */
  benzerAciklama: string;
  /** Benzer kayıt varken yine de ekleyen düğmenin adı. */
  yineDeEkle: string;
  /** Kaydı ekler ve yeni kaydın adresini döner. */
  ekle: (istek: { alanlar: FormVerisi; mukerrer_onayi: boolean }) => Promise<string>;
}

/**
 * Benzer kayıt soran yeni kayıt sayfası. Form sunucunun şemasından çizilir.
 * Benzer kayıt varsa kayıt eklenmez ve benzerleri listelenir.
 * Kullanıcı kayıtlara bakar. İsterse aynı bilgilerle yine de ekler. Yazdıkları kaybolmaz.
 */
export function YeniKayitSayfasi({
  tur,
  benzerAciklama,
  yineDeEkle,
  ekle,
  ...form
}: YeniKayitSayfasiOzellikleri) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const denetim = useMukerrerDenetimi();
  const [benzerler, setBenzerler] = useState<MukerrerKaydi[]>([]);
  const [bekleyen, setBekleyen] = useState<FormVerisi | null>(null);
  const [ekleniyor, setEkleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  async function kaydiEkle(alanlar: FormVerisi, onay: boolean) {
    await gezin({ to: await ekle({ alanlar, mukerrer_onayi: onay }) });
  }

  async function kaydet(alanlar: FormVerisi) {
    setHata(null);
    const eslesmeler = await denetim.mutateAsync({ kayit_turu: tur, alanlar });
    if (eslesmeler.length > 0) {
      setBenzerler(eslesmeler);
      setBekleyen(alanlar);
      return;
    }
    setBenzerler([]);
    await kaydiEkle(alanlar, false);
  }

  function onayla() {
    if (!bekleyen || ekleniyor) return;
    setHata(null);
    setEkleniyor(true);
    kaydiEkle(bekleyen, true)
      .catch((h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')))
      .finally(() => setEkleniyor(false));
  }

  return (
    <FormSayfasi {...form} form={tur} gonder={kaydet}>
      {benzerler.length > 0 ? (
        <UyariKutusu
          baslik={t('crm:yeniKayit.benzerBaslik')}
          eylem={
            <IkincilDugme onClick={onayla} loading={ekleniyor}>
              {yineDeEkle}
            </IkincilDugme>
          }
        >
          <p className={stiller.cumle}>{benzerAciklama}</p>
          <ul className={stiller.gorevler} aria-label={t('crm:yeniKayit.benzerBaslik')}>
            {benzerler.map((kayit) => (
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
      ) : null}
      {hata ? (
        <p className={stiller.hataSatiri} role="alert">
          {hata}
        </p>
      ) : null}
    </FormSayfasi>
  );
}
