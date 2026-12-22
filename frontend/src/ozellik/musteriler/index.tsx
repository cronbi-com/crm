import { useTranslation } from 'react-i18next';
import { Musteriler } from './Musteriler';
import { useMusteriler } from './useMusteriler';

/** "Müşterilerim" sayfası. Görünüm modelini görünüme bağlar. */
export default function MusterilerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const gorunum = useMusteriler();
  return (
    <Musteriler
      baslik={t(`musteriler:rotalar.${adresKimligi}.baslik`)}
      soru={t(`musteriler:rotalar.${adresKimligi}.soru`)}
      gorunum={gorunum}
    />
  );
}
