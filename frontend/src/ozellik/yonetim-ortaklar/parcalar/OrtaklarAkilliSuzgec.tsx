import { useTranslation } from 'react-i18next';
import { useSuzgecBaglantisi } from '@/baglanti/api/suzgec';
import { AkilliSuzgec } from '@/katalog/AkilliSuzgec';
import { suzgeciOku, type OrtaklarSuzgeci } from '../useOrtaklarSayfasi';

/** Ortaklar ekranının adres süzgecindeki anahtarlar. */
const ANAHTARLAR = ['tur', 'durum', 'ara'] as const;

/**
 * Ortaklar için düz cümleyle süzgeç. Telefon ve masaüstü aynı parçayı kullanır.
 * `uygula` süzgeci geçmişe yeni bir adım olarak yazar. Geri düğmesi süzgeci geri alır.
 */
export function OrtaklarAkilliSuzgec({
  suzgec,
  uygula,
}: {
  suzgec: OrtaklarSuzgeci;
  uygula: (yeni: OrtaklarSuzgeci) => void;
}) {
  const { t } = useTranslation();
  const { oneriler, cozumle } = useSuzgecBaglantisi('yonetim-ortaklar');
  return (
    <AkilliSuzgec
      yerTutucu={t('yonetim-ortaklar:liste.akilliYerTutucu')}
      izinliAnahtarlar={ANAHTARLAR}
      dogrula={(arama) => ({ ...suzgeciOku(arama) })}
      mevcut={{ ...suzgec }}
      oneriler={oneriler}
      cozumle={cozumle}
      uygula={(arama) => uygula(suzgeciOku(arama))}
    />
  );
}
