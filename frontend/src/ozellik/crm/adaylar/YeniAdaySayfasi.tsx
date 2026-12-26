import { useTranslation } from 'react-i18next';
import { YeniKayitSayfasi } from '../ortak/YeniKayitSayfasi';
import { useAdayEkle } from '../sorgular';

/** Yeni aday sayfası. Kayıttan önce sistem benzer aday ve kişi arar. */
export default function YeniAdaySayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const ekleme = useAdayEkle();
  return (
    <YeniKayitSayfasi
      tur="aday"
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/adaylar', metin: t('crm:geri.adaylar') }}
      gonderEtiketi={t('crm:yeniAday.kaydet')}
      benzerAciklama={t('crm:yeniAday.benzerAciklama')}
      yineDeEkle={t('crm:yeniAday.yineDeEkle')}
      ekle={async (istek) => `/crm/adaylar/${(await ekleme.mutateAsync(istek)).aday.kod}`}
    />
  );
}
