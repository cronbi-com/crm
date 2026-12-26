import { useTranslation } from 'react-i18next';
import { YeniKayitSayfasi } from '../ortak/YeniKayitSayfasi';
import { useKurumEkle } from '../sorgular';

/** Yeni kurum sayfası. Aynı adlı kurum varsa sistem önce onu gösterir. */
export default function YeniKurumSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const ekleme = useKurumEkle();
  return (
    <YeniKayitSayfasi
      tur="kurum"
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/kurumlar', metin: t('crm:geri.kurumlar') }}
      gonderEtiketi={t('crm:yeniKurum.kaydet')}
      benzerAciklama={t('crm:yeniKurum.benzerAciklama')}
      yineDeEkle={t('crm:yeniKurum.yineDeEkle')}
      ekle={async (istek) => `/crm/kurumlar/${(await ekleme.mutateAsync(istek)).kurum.kod}`}
    />
  );
}
