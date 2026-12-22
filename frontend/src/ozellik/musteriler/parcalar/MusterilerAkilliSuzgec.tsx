import { useTranslation } from 'react-i18next';
import { useSuzgecBaglantisi } from '@/baglanti/api/suzgec';
import { AkilliSuzgec } from '@/katalog/AkilliSuzgec';
import { musteriSuzgeciOku, type MusteriListesiModeli } from '../useMusteriListesi';

/** Müşteriler ekranının cümleyle süzülen adres anahtarları. */
const ANAHTARLAR = ['durum', 'ara'] as const;

/**
 * Müşteriler için düz cümleyle süzgeç. Telefon ve masaüstü aynı parçayı kullanır.
 * Süzgeç geçmişe yeni bir adım olarak yazılır. Geri düğmesi süzgeci geri alır.
 */
export function MusterilerAkilliSuzgec({ model }: { model: MusteriListesiModeli }) {
  const { t } = useTranslation();
  const { oneriler, cozumle } = useSuzgecBaglantisi('musteriler');
  return (
    <AkilliSuzgec
      yerTutucu={t('musteriler:liste.akilliYerTutucu')}
      izinliAnahtarlar={ANAHTARLAR}
      dogrula={(arama) => ({ ...musteriSuzgeciOku(arama) })}
      mevcut={{ ...model.suzgec }}
      oneriler={oneriler}
      cozumle={cozumle}
      uygula={model.suzgecUygula}
    />
  );
}
