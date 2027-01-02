import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { akissiz } from '../../ortak/adimli/akisSorgusu';
import { Bolunmus } from '../../ortak/Bolunmus';
import { KayitSayfasiGovdesi } from '../../ortak/KayitSayfasi';
import { useKartCekmecesi } from '../../ortak/kart/useKartCekmecesi';
import { useFirsatIzinleri } from '../../ortak/useIzinler';
import { AsamaCekmecesi } from '../AsamaCekmecesi';
import { KartListesi } from '../../ortak/Sayfali';
import { FirsatKartiGorunumu } from '../FirsatPanosu';
import { FirsatIcerigi } from '../FirsatIcerigi';
import { useFirsat } from '../useFirsat';
import type { FirsatKarti } from '../useFirsatPanosu';

/** Seçili fırsatın akışı. Sıradaki fırsat soldaki listeden gelir, seçim adreste değişir. */
function Ayrinti({ kod, sonraki }: { kod: string; sonraki: string | null }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const model = useFirsat(kod);
  const gec = () =>
    void gezin({
      to: '/crm/firsatlar',
      search: { ...akissiz(arama), gorunum: 'bolunmus', secili: sonraki } as never,
      resetScroll: false,
    });
  const bitis = sonraki ? { ad: t('crm:firsatAkisi.siradakiFirsata'), git: gec } : null;
  return (
    <KayitSayfasiGovdesi
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.firsat ? (
        <FirsatIcerigi
          model={model}
          firsat={model.firsat}
          listede
          bitis={bitis}
          siradakineGec={sonraki ? gec : null}
        />
      ) : null}
    </KayitSayfasiGovdesi>
  );
}

/** Fırsatların "Liste ve ayrıntı" görünümü. Ortak bölünmüş görünüm parçası çizer. */
export default function BolunmusGorunum({ kartlar }: { kartlar: readonly FirsatKarti[] }) {
  const { t } = useTranslation();
  const izin = useFirsatIzinleri();
  const cekmece = useKartCekmecesi();
  return (
    <>
      <Bolunmus
        adres="/crm/firsatlar"
        tur="firsat"
        ogeler={kartlar.map((kart) => ({
          kod: kart.kod,
          ad: kart.ad,
          alt: kart.kurumAdi,
          etiket: <DurumEtiketi durum={kart.asamaEtiketi} metin={kart.asamaAdi} />,
        }))}
        ayrinti={(kod) => {
          const sira = kartlar.findIndex((kart) => kart.kod === kod);
          const sonraki = sira === -1 ? null : (kartlar[sira + 1]?.kod ?? null);
          return <Ayrinti key={kod} kod={kod} sonraki={sonraki} />;
        }}
        telefonListesi={
          <KartListesi kartlar={kartlar} tur="firsat" etiket={t('crm:gorunum.bolunmus.liste')}>
            {(kart) => (
              <FirsatKartiGorunumu
                key={kart.kod}
                kart={kart}
                asama
                degistir={cekmece.degisim(
                  kart.kod,
                  t('crm:kart.asama'),
                  izin.yazabilir && kart.kayit.acik,
                )}
              />
            )}
          </KartListesi>
        }
        metinler={{
          liste: t('crm:gorunum.bolunmus.liste'),
          ayrinti: t('crm:gorunum.bolunmus.ayrinti'),
          telefon: t('crm:gorunum.bolunmus.telefon'),
          secin: t('crm:gorunum.bolunmus.secin'),
        }}
      />
      <AsamaCekmecesi cekmece={cekmece} />
    </>
  );
}
