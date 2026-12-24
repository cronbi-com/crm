import type { Sema } from '@/baglanti/api';
import { baglantiCoz, type BaglantiModeli } from '../ortak/baglanti';

export type DegisimYonu = Sema<'DashboardDegisimYonu'>;
export type DegisimTonu = Sema<'DashboardDegisimTonu'>;

export interface DegisimModeli {
  yon: DegisimYonu;
  /** Değişimin iş için anlamı: iyi, kötü ya da nötr. Renk buna göre seçilir. */
  ton: DegisimTonu;
  /** Değişimin kısa yazımı. Örnek: "%2 arttı". */
  metin: string;
  /** Önceki dönemin değerini söyleyen cümle. */
  cumle: string;
}

/** Tek ana rakamın ekran modeli. Değeri sunucu biçimler. */
export interface GostergeModeli {
  anahtar: string;
  baslik: string;
  deger: string;
  cumle: string;
  degisim: DegisimModeli | null;
  baglanti: BaglantiModeli | null;
}

/** Sunucunun rakamını ekran modeline çevirir. Hesap yapmaz. */
export function gostergeModeli(g: Sema<'DashboardGostergesi'>): GostergeModeli {
  return {
    anahtar: g.anahtar,
    baslik: g.baslik,
    deger: g.deger_metni,
    cumle: g.cumle,
    degisim: g.degisim,
    baglanti: baglantiCoz(g.baglanti),
  };
}
