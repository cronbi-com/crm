import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { Bolunmus } from '../../ortak/Bolunmus';
import stiller from '../../ortak/crm.module.css';
import { KayitSayfasiGovdesi } from '../../ortak/KayitSayfasi';
import { FirsatKartiGorunumu } from '../FirsatPanosu';
import { FirsatIcerigi } from '../FirsatSayfasi';
import { useFirsat } from '../useFirsat';
import type { FirsatKarti } from '../useFirsatPanosu';

function Ayrinti({ kod }: { kod: string }) {
  const model = useFirsat(kod);
  return (
    <KayitSayfasiGovdesi
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.firsat ? <FirsatIcerigi model={model} firsat={model.firsat} /> : null}
    </KayitSayfasiGovdesi>
  );
}

/** Fırsatların "Liste ve ayrıntı" görünümü. Ortak bölünmüş görünüm parçası çizer. */
export default function BolunmusGorunum({ kartlar }: { kartlar: readonly FirsatKarti[] }) {
  const { t } = useTranslation();
  return (
    <Bolunmus
      adres="/crm/firsatlar"
      ogeler={kartlar.map((kart) => ({
        kod: kart.kod,
        ad: kart.ad,
        alt: kart.kurumAdi,
        etiket: <DurumEtiketi durum={kart.asamaEtiketi} metin={kart.asamaAdi} />,
      }))}
      ayrinti={(kod) => <Ayrinti key={kod} kod={kod} />}
      telefonListesi={
        <ul className={stiller.liste} aria-label={t('crm:gorunum.bolunmus.liste')}>
          {kartlar.map((kart) => (
            <FirsatKartiGorunumu key={kart.kod} kart={kart} asama />
          ))}
        </ul>
      }
      metinler={{
        liste: t('crm:gorunum.bolunmus.liste'),
        ayrinti: t('crm:gorunum.bolunmus.ayrinti'),
        telefon: t('crm:gorunum.bolunmus.telefon'),
        secin: t('crm:gorunum.bolunmus.secin'),
      }}
    />
  );
}
