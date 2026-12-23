import { useState } from 'react';

/** Bir seferde çizilen en çok kayıt. Binlerce kayıt birden çizilirse sayfa donar. */
export const PARCA_BOYU = 100;

export interface Parcali<T> {
  gorunen: readonly T[];
  /** Daha çizilmemiş kayıt sayısı. Sıfırsa düğme görünmez. */
  kalan: number;
  dahaFazla: () => void;
}

/** Uzun listeyi parça parça gösterir. Kayıtların hepsi elde durur, yalnız çizim bölünür. */
export function useParcali<T>(liste: readonly T[]): Parcali<T> {
  const [parca, parcaAyarla] = useState(1);
  const sinir = parca * PARCA_BOYU;
  return {
    gorunen: liste.length > sinir ? liste.slice(0, sinir) : liste,
    kalan: Math.max(0, liste.length - sinir),
    dahaFazla: () => parcaAyarla((onceki) => onceki + 1),
  };
}
