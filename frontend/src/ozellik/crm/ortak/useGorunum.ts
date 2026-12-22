/**
 * Liste görünümünün adresteki yeri. Görünüm `?gorunum=` sorgusunda durur.
 * Böylece adres paylaşılır ve geri tuşu önceki görünümü getirir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';

/** Görünüm değişince adresten silinen sorgular. Bunlar yalnız bir görünüme aittir. */
const GORUNUME_OZEL = new Set(['gorunum', 'secili', 'ay', 'hafta']);

/** Süzgeç değişirken seçili görünümü adreste tutar. */
export function gorunumuKoru(arama: Record<string, unknown>): { gorunum?: string } {
  return typeof arama.gorunum === 'string' ? { gorunum: arama.gorunum } : {};
}

/**
 * Seçili görünümü adresten okur ve adrese yazar. İlk görünüm varsayılandır ve adrese yazılmaz.
 * Tanınmayan değer ilk görünümü seçer. Öteki süzgeçler adreste kalır.
 */
export function useGorunum<K extends string>(adres: string, gorunumler: readonly K[]) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const varsayilan = gorunumler[0] as K;
  const secili = gorunumler.find((g) => g === arama.gorunum) ?? varsayilan;
  return {
    secili,
    sec: (kod: string) => {
      const yeni = gorunumler.find((g) => g === kod) ?? varsayilan;
      const kalan = Object.fromEntries(
        Object.entries(arama).filter(([anahtar]) => !GORUNUME_OZEL.has(anahtar)),
      );
      void gezin({ to: adres, search: yeni === varsayilan ? kalan : { ...kalan, gorunum: yeni } });
    },
  };
}
