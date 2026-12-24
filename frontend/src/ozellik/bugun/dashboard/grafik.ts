import type { Sema } from '@/baglanti/api';
import type { GrafikSecenegi } from '@/katalog/Grafik';
import { baglantiCoz, type BaglantiModeli } from '../ortak/baglanti';
import { grafikSecenegi } from './grafikSecenegi';

export interface TabloSatiri {
  anahtar: string;
  hucreler: string[];
}

/** Tek grafiğin ekran modeli: özet cümlesi, çizim seçeneği ve aynı verinin tablosu. */
export interface GrafikModeli {
  kimlik: string;
  baslik: string;
  ozet: string;
  /** Grafiğin yüksekliği, CSS piksel. Verilmezse sayfanın varsayılan yüksekliği kullanılır. */
  yukseklik: number | null;
  /** Çizilecek veri yoksa `null`. Ekran o zaman `bosCumle` metnini gösterir. */
  secenek: GrafikSecenegi | null;
  bosCumle: string | null;
  tablo: { sutunlar: string[]; satirlar: TabloSatiri[] };
  baglanti: BaglantiModeli | null;
}

/** Yatay çubuk grafiğin ölçüleri, CSS piksel: eksen payı, çubuk satırı ve en çok yükseklik. */
const CUBUK_TABANI = 56;
const CUBUK_SATIRI = 44;
const CUBUK_EN_COK = 320;

/** Sunucunun grafiğini ekran modeline çevirir. Hesap yapmaz. */
export function grafikModeli(g: Sema<'DashboardGrafigi'>): GrafikModeli {
  return {
    kimlik: g.kimlik,
    baslik: g.baslik,
    ozet: g.ozet,
    // Yatay çubuk grafikte yükseklik çubuk sayısına göre seçilir. Tek çubuk dev görünmez.
    yukseklik:
      g.tur === 'cubuk'
        ? Math.min(CUBUK_EN_COK, CUBUK_TABANI + g.kategoriler.length * CUBUK_SATIRI)
        : null,
    secenek: g.bos_cumle === null ? grafikSecenegi(g) : null,
    bosCumle: g.bos_cumle,
    tablo: { sutunlar: g.tablo.sutunlar, satirlar: g.tablo.satirlar },
    baglanti: baglantiCoz(g.baglanti),
  };
}
