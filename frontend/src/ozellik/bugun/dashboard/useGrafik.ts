import { useMemo } from 'react';
import { grafikModeli, type GrafikModeli } from './grafik';
import { useGrafikSorgusu, type Donem, type GrafikKimligi } from './model';

/** Tek grafiğin görünüm modeli. Her grafik kendi sorgusunu yapar ve kendi hatasını gösterir. */
export type GrafikDurumu =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | ({ durum: 'hazir' } & GrafikModeli);

export function useGrafik(kimlik: GrafikKimligi, donem: Donem): GrafikDurumu {
  const sorgu = useGrafikSorgusu(kimlik, donem);
  // Seçenek yalnız veri değişince yeniden kurulur. Böylece grafik her çizimde baştan kurulmaz.
  const model = useMemo(() => (sorgu.data ? grafikModeli(sorgu.data) : null), [sorgu.data]);
  // Hata yalnız gösterilecek veri yoksa çizilir. Arka plandaki yenileme hatası eldeki içeriği silmez.
  if (!model) {
    return sorgu.isError
      ? { durum: 'hata', tekrarDene: () => void sorgu.refetch() }
      : { durum: 'yukleniyor' };
  }
  return { durum: 'hazir', ...model };
}
