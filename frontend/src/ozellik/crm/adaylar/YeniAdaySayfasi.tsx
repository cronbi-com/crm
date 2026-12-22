import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { FormSayfasi } from '../ortak/FormSayfasi';
import { kayitAdresi } from '../ortak/GorevListesi';
import { hataMesaji } from '../ortak/model';
import { useAdayEkle, useMukerrerDenetimi, type FormVerisi, type MukerrerKaydi } from '../sorgular';

/**
 * Yeni aday sayfası. Form sunucunun şemasından çizilir. Şirketin kendi alanları da formdadır.
 * Kayıttan önce sistem benzer kayıt arar. Benzer kayıt varsa aday eklenmez ve kayıtlar listelenir.
 * Kullanıcı kayıtlara bakar. İsterse aynı bilgilerle yine de ekler. Yazdıkları kaybolmaz.
 */
export default function YeniAdaySayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const denetim = useMukerrerDenetimi();
  const ekleme = useAdayEkle();
  const [benzerler, setBenzerler] = useState<MukerrerKaydi[]>([]);
  const [bekleyen, setBekleyen] = useState<FormVerisi | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  async function ekle(alanlar: FormVerisi, onay: boolean) {
    const yeni = await ekleme.mutateAsync({ alanlar, mukerrer_onayi: onay });
    await gezin({ to: `/crm/adaylar/${yeni.aday.kod}` });
  }

  async function kaydet(alanlar: FormVerisi) {
    setHata(null);
    const eslesmeler = await denetim.mutateAsync(alanlar);
    if (eslesmeler.length > 0) {
      setBenzerler(eslesmeler);
      setBekleyen(alanlar);
      return;
    }
    setBenzerler([]);
    await ekle(alanlar, false);
  }

  function yineDeEkle() {
    if (!bekleyen || ekleme.isPending) return;
    setHata(null);
    ekle(bekleyen, true).catch((h: unknown) =>
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
    );
  }

  return (
    <FormSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/adaylar', metin: t('crm:geri.adaylar') }}
      form="aday"
      gonderEtiketi={t('crm:yeniAday.kaydet')}
      gonder={kaydet}
    >
      {benzerler.length > 0 ? (
        <UyariKutusu
          baslik={t('crm:yeniAday.benzerBaslik')}
          eylem={
            <IkincilDugme onClick={yineDeEkle} loading={ekleme.isPending}>
              {t('crm:yeniAday.yineDeEkle')}
            </IkincilDugme>
          }
        >
          <p className={stiller.cumle}>{t('crm:yeniAday.benzerAciklama')}</p>
          <ul className={stiller.gorevler} aria-label={t('crm:yeniAday.benzerBaslik')}>
            {benzerler.map((kayit) => (
              <li key={`${kayit.kayit_turu}:${kayit.kayit_kodu}`} className={stiller.gorev}>
                <span className={stiller.gorevBasligi}>{kayit.ad}</span>
                <span className={stiller.cumle}>{kayit.aciklama}</span>
                <Link
                  to={kayitAdresi(kayit.kayit_turu, kayit.kayit_kodu)}
                  className={stiller.kayitBaglantisi}
                >
                  {t('crm:yeniAday.kaydiAcin', { ad: kayit.ad })}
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
