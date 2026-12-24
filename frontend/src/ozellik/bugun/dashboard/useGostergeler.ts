import { gostergeModeli, type GostergeModeli } from './gosterge';
import { useGostergelerSorgusu, type Donem } from './model';

/** Dönemin ana rakamlarının görünüm modeli. Rakamları ve sırayı sunucu verir. */
export type GostergelerModeli =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | { durum: 'hazir'; gostergeler: GostergeModeli[] };

export function useGostergeler(donem: Donem): GostergelerModeli {
  const sorgu = useGostergelerSorgusu(donem);
  const veri = sorgu.data;
  // Hata yalnız gösterilecek veri yoksa çizilir. Arka plandaki yenileme hatası eldeki içeriği silmez.
  if (veri === undefined) {
    return sorgu.isError
      ? { durum: 'hata', tekrarDene: () => void sorgu.refetch() }
      : { durum: 'yukleniyor' };
  }
  return { durum: 'hazir', gostergeler: veri.gostergeler.map(gostergeModeli) };
}
