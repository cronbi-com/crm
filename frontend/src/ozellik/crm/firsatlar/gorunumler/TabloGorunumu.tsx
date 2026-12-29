import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IsHucresi } from '../../ortak/liste/IsHucresi';
import { KayitTablosu, type Hucreler } from '../../ortak/liste/KayitTablosu';
import { asamaEtiketi } from '../../ortak/model';
import { Sayfali } from '../../ortak/Sayfali';
import type { TopluSecim } from '../../ortak/toplu/useTopluSecim';
import { SAYFA_BOYUTU } from '../../ortak/useSayfalama';
import type { Firsat } from '../../sorgular';
import type { FirsatPanosuModeli } from '../useFirsatPanosu';

const HUCRELER: Hucreler<Firsat> = {
  asama: (firsat) => (
    <DurumEtiketi
      durum={asamaEtiketi({ kod: firsat.asama, acik: firsat.acik })}
      metin={firsat.asama_adi}
    />
  ),
  siradaki_is_tarihi: (firsat) => <IsHucresi kayit={firsat} />,
};

/**
 * Tablo görünümü. Katalogdaki veri görünümü geniş ekranda tablo, telefonda satır listesi çizer.
 * Tablo kendi kutusunda yatay kayar. Sayfa taşmaz. Satırlar sayfa sayfa açılır.
 */
export default function TabloGorunumu({
  model,
  secim,
}: {
  model: FirsatPanosuModeli;
  secim: TopluSecim;
}) {
  const { t } = useTranslation();
  return (
    <Sayfali satirlar={model.kartlar} boyut={SAYFA_BOYUTU.tablo} tur="firsat">
      {(gorunen) => (
        <KayitTablosu
          denetim={model.denetim}
          baslik={t('crm:gorunum.tablo.baslik')}
          satirlar={gorunen}
          hucreler={HUCRELER}
          bekliyor={model.yenileniyor}
          secim={secim.tabloSecimi(gorunen)}
          islemler={({ kod, kayit }) => ({
            kayit: { tur: 'firsatlar', kod, ad: kayit.ad, surum: kayit.surum },
          })}
        />
      )}
    </Sayfali>
  );
}
