import { useTranslation } from 'react-i18next';
import { AyarBolumuSayfasi } from './AyarBolumuSayfasi';

/** "Yardım ekranındaki kişiler" ayar sayfası. Yalnız işletme sahibi görür. */
export default function YardimKisileriSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  return (
    <AyarBolumuSayfasi
      bolum="yardim-kisileri"
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      aciklama={t('crm:ayarBolumu.yardimAciklama')}
    />
  );
}
