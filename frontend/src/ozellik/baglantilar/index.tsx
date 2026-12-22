import { useTranslation } from 'react-i18next';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { Baglantilar } from './Baglantilar';
import { useBaglantilar } from './useBaglantilar';

/** Ortağın paylaşacağı takip bağlantıları. Personel projenin bütün bağlantılarını görür. */
export default function BaglantilarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const v = useBaglantilar();
  return (
    <>
      <SayfaBasligi
        baslik={t(`baglantilar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`baglantilar:rotalar.${adresKimligi}.soru`)}
      />
      <Baglantilar v={v} />
    </>
  );
}
