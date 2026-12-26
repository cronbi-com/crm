import { useTranslation } from 'react-i18next';
import { YeniKayitSayfasi } from '../ortak/YeniKayitSayfasi';
import { useKisiEkle } from '../sorgular';

/** Yeni kişi sayfası. Kişinin kurumu listeden seçilir. Sistem önce benzer kişi arar. */
export default function YeniKisiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const ekleme = useKisiEkle();
  return (
    <YeniKayitSayfasi
      tur="kisi"
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/kisiler', metin: t('crm:geri.kisiler') }}
      gonderEtiketi={t('crm:yeniKisi.kaydet')}
      benzerAciklama={t('crm:yeniKisi.benzerAciklama')}
      yineDeEkle={t('crm:yeniKisi.yineDeEkle')}
      ekle={async (istek) => `/crm/kisiler/${(await ekleme.mutateAsync(istek)).kisi.kod}`}
    />
  );
}
