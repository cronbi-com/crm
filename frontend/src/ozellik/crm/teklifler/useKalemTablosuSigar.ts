import { useSyncExternalStore } from 'react';

/** Kalem tablosunun bütün sütunları bu genişlikte yana kaydırmadan görünür. A4 kâğıt da böyledir. */
const SORGU = '(min-width: 768px)';

function abone(dinleyici: () => void): () => void {
  const liste = window.matchMedia(SORGU);
  liste.addEventListener('change', dinleyici);
  return () => liste.removeEventListener('change', dinleyici);
}

/** Tablo ekrana sığıyor mu? Sığmıyorsa kalemler alt alta yazar. */
export function useKalemTablosuSigar(): boolean {
  return useSyncExternalStore(
    abone,
    () => window.matchMedia(SORGU).matches,
    () => false,
  );
}
