import { useTranslation } from 'react-i18next';
import { useSuzgecBaglantisi } from '@/baglanti/api/suzgec';
import { AkilliSuzgec } from '@/katalog/AkilliSuzgec';
import type { OdemeSuzgeci } from '../model';
import { suzgeciOku } from '../useOdemeTalepleri';

/** Ödeme talepleri ekranının adres süzgecindeki anahtarlar. */
const ANAHTARLAR = ['ay', 'durum', 'belge'] as const;

/**
 * Ödeme talepleri için düz cümleyle süzgeç. Telefon ve masaüstü aynı parçayı kullanır.
 * Süzgeç yalnız listeyi daraltır. Onay ve bekletme her zaman ekrandaki düğmelerle yapılır.
 * `uygula` süzgeci geçmişe yeni bir adım olarak yazar. Geri düğmesi süzgeci geri alır.
 */
export function OdemelerAkilliSuzgec({
  suzgec,
  uygula,
}: {
  suzgec: OdemeSuzgeci;
  uygula: (yeni: OdemeSuzgeci) => void;
}) {
  const { t } = useTranslation();
  const { oneriler, cozumle } = useSuzgecBaglantisi('yonetim-odemeler');
  return (
    <AkilliSuzgec
      yerTutucu={t('yonetim-odemeler:suzgec.akilliYerTutucu')}
      izinliAnahtarlar={ANAHTARLAR}
      dogrula={(arama) => ({ ...suzgeciOku(arama) })}
      mevcut={{ ...suzgec }}
      oneriler={oneriler}
      cozumle={cozumle}
      uygula={(arama) => uygula(suzgeciOku(arama))}
    />
  );
}
