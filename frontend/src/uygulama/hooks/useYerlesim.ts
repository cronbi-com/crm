import { createContext, useContext, useSyncExternalStore } from 'react';
import { yerlesim } from '@/tasarim/tokenlar';

export type Yerlesim = 'telefon' | 'masaustu';

/** Açık formun sayfası ve kabuğu aynı yerleşimi kullanır. */
export const SabitYerlesim = createContext<Yerlesim | null>(null);

const SORGU = `(min-width: ${yerlesim.masaustuEsigi}px)`;

function sorguListesi(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  return window.matchMedia(SORGU);
}

function abone(dinleyici: () => void): () => void {
  const liste = sorguListesi();
  if (!liste) {
    return () => undefined;
  }
  liste.addEventListener('change', dinleyici);
  return () => liste.removeEventListener('change', dinleyici);
}

/** Şu anki yerleşim. Bileşen dışında, örneğin yönlendiricide kullanılır. Değişimi izlemez. */
export function simdikiYerlesim(): Yerlesim {
  return sorguListesi()?.matches ? 'masaustu' : 'telefon';
}

/**
 * Kullanılabilir genişliğe göre kabuk yerleşimini döner.
 * Genişlik 1024 CSS pikselden azsa telefon, değilse masaüstü olur.
 * Sunucuda ve matchMedia yoksa telefon döner.
 */
export function useEkranYerlesimi(): Yerlesim {
  return useSyncExternalStore<Yerlesim>(abone, simdikiYerlesim, () => 'telefon');
}

/** Sayfa yükleyicisi açık form boyunca kabukla aynı yerleşimde kalır. */
export function useYerlesim(): Yerlesim {
  const sabit = useContext(SabitYerlesim);
  const ekran = useEkranYerlesimi();
  return sabit ?? ekran;
}
