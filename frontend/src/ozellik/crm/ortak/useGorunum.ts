/**
 * Liste görünümünün adresteki yeri. Görünüm `?gorunum=` sorgusunda durur.
 * Böylece adres paylaşılır ve geri tuşu önceki görünümü getirir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';

/** Görünüm değişince adresten silinen sorgular. Bunlar yalnız bir görünüme aittir. */
const GORUNUME_OZEL = new Set(['gorunum', 'secili', 'ay', 'hafta']);

/** Süzgeç değişirken seçili görünümü adreste tutar. */
export function gorunumuKoru(arama: Record<string, unknown>): { gorunum?: string } {
  return typeof arama.gorunum === 'string' ? { gorunum: arama.gorunum } : {};
}

/**
 * Arama ya da durum değişirken adreste kalan sorgular: görünüm, koşullu filtre, sıralama ve açık
 * kayıtlı görünüm.
 * `filtre` ve `sirala` değerlerini `ortak/liste` okur ve denetler.
 */
export function listeyiKoru(arama: Record<string, unknown>): Record<string, unknown> {
  return {
    ...gorunumuKoru(arama),
    ...(arama.filtre ? { filtre: arama.filtre } : {}),
    ...(arama.sirala ? { sirala: arama.sirala } : {}),
    ...(arama.kayitli ? { kayitli: arama.kayitli } : {}),
  };
}

/**
 * Seçili görünümü adresten okur ve adrese yazar. Varsayılan görünüm adrese yazılmaz.
 * Geniş ekranda varsayılan tablodur: sütunlar orada sıralanır ve süzülür. Telefonda ilk görünümdür.
 * Asıl işi listede yapılan sayfa `tabloylaAcilir` değerini kapatır. Örnek: görev listede tamamlanır.
 * Tanınmayan değer varsayılanı seçer. Öteki süzgeçler adreste kalır.
 */
export function useGorunum<K extends string>(
  adres: string,
  gorunumler: readonly K[],
  tabloylaAcilir = true,
) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const genis = useYerlesim() === 'masaustu';
  const tablo = genis && tabloylaAcilir ? gorunumler.find((g) => g === 'tablo') : undefined;
  const varsayilan = tablo ?? (gorunumler[0] as K);
  const secili = gorunumler.find((g) => g === arama.gorunum) ?? varsayilan;
  return {
    secili,
    varsayilan,
    sec: (kod: string) => {
      const yeni = gorunumler.find((g) => g === kod) ?? varsayilan;
      const kalan = Object.fromEntries(
        Object.entries(arama).filter(([anahtar]) => !GORUNUME_OZEL.has(anahtar)),
      );
      void gezin({ to: adres, search: yeni === varsayilan ? kalan : { ...kalan, gorunum: yeni } });
    },
  };
}
