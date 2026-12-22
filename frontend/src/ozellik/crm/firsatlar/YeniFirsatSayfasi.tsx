import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { FormSayfasi } from '../ortak/FormSayfasi';
import { useFirsatEkle, type FormVerisi } from '../sorgular';

/**
 * Yeni fırsat sayfası. Form sunucunun şemasından çizilir.
 * Kurum ve kişi listesi yalnız kullanıcının görebildiği kayıtlardan gelir.
 * Fırsat ilk aşamada açılır ve kullanıcı fırsatın sayfasına gider.
 */
export default function YeniFirsatSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const ekleme = useFirsatEkle();

  async function kaydet(alanlar: FormVerisi) {
    const yeni = await ekleme.mutateAsync(alanlar);
    await gezin({ to: `/crm/firsatlar/${yeni.firsat.kod}` });
  }

  return (
    <FormSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/firsatlar', metin: t('crm:geri.firsatlar') }}
      form="firsat"
      gonderEtiketi={t('crm:yeniFirsat.kaydet')}
      gonder={kaydet}
    />
  );
}
