import { useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useSonBakilan } from '../arama/useSonBakilan';
import { AnaEylemYeri } from '../ortak/altCubuk/AnaEylemYeri';
import { KayitGecisi } from '../ortak/KayitGecisi';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { FirsatIcerigi } from './FirsatIcerigi';
import { useFirsat } from './useFirsat';
import { useFirsatGecisi } from './useFirsatGecisi';

/** Kayda özel durum bu bileşende durur. Kod değişince bileşen yeniden kurulur. */
function FirsatGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const model = useFirsat(kod);
  const gecis = useFirsatGecisi(kod, model.firsat !== null);
  const bitis = gecis.sonrakineGec
    ? { ad: t('crm:firsatAkisi.siradakiFirsata'), git: gecis.sonrakineGec }
    : { ad: t('crm:geri.firsatlar'), git: () => void gezin({ to: gecis.listeAdresi }) };
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: gecis.listeAdresi, metin: t('crm:geri.firsatlar') }}
      gezinti={<KayitGecisi gecis={gecis} />}
      adimli
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      <AnaEylemYeri>
        {model.firsat ? (
          <FirsatIcerigi
            model={model}
            firsat={model.firsat}
            bitis={bitis}
            siradakineGec={gecis.kaydedinceSonrakineGec}
          />
        ) : null}
      </AnaEylemYeri>
    </KayitSayfasi>
  );
}

/**
 * Bir fırsatın sayfası. İş dört adımdır: görüşün, notu yazın, teklifi hazırlayın, aşamayı seçin.
 * Gövde kayıt koduyla anahtarlanır. Böylece bir fırsatın taslağı başka fırsata taşınmaz.
 */
export default function FirsatSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.firsatKodu ?? '';
  useSonBakilan('firsat', kod);
  return <FirsatGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
