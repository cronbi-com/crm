import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { TalepIcerigi } from './TalepIcerigi';
import { useTalep } from './useTalep';

/** Kayda özel durum bu bileşende durur. Kod değişince bileşen yeniden kurulur. */
function TalepGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useTalep(kod);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/destek', metin: t('crm:geri.talepler') }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.talep ? <TalepIcerigi model={model} talep={model.talep} /> : null}
    </KayitSayfasi>
  );
}

/**
 * Bir destek talebinin sayfası. Gövde talep koduyla anahtarlanır.
 * Böylece bir talebe yazılan yanıt taslağı başka talebe taşınmaz.
 */
export default function TalepSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.talepKodu ?? '';
  return <TalepGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
