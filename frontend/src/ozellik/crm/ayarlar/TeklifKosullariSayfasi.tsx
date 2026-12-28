import { useTranslation } from 'react-i18next';
import { AyarBolumuSayfasi } from './AyarBolumuSayfasi';

/** "Teklif koşulları" ayar sayfası. Yalnız işletme sahibi görür. */
export default function TeklifKosullariSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  return (
    <AyarBolumuSayfasi
      bolum="teklif-kosullari"
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      aciklama={t('crm:ayarBolumu.teklifAciklama')}
    />
  );
}
