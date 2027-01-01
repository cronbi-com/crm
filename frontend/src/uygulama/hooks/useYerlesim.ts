import { createContext, useContext, useLayoutEffect, useSyncExternalStore } from 'react';
import { yerlesim } from '@/tasarim/tokenlar';

export type Yerlesim = 'telefon' | 'masaustu';

/** Açık pencere kapanana kadar aynı kabuğu ve içindeki sayfayı korur. */
export const KabukYerlesimi = createContext<{
  yerlesim: Yerlesim;
  sabitle: (deger: Yerlesim | null) => void;
} | null>(null);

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
export function useYerlesim(): Yerlesim {
  const anlik = useSyncExternalStore<Yerlesim>(abone, simdikiYerlesim, () => 'telefon');
  return useContext(KabukYerlesimi)?.yerlesim ?? anlik;
}

/** Pencereyi kapatınca veya sayfadan ayrılınca genişliği yeniden izle. */
export function useYerlesimiKoru(koru: boolean): void {
  const { yerlesim, sabitle } = useContext(KabukYerlesimi) ?? {};
  useLayoutEffect(() => {
    if (!koru || !yerlesim || !sabitle) return;
    sabitle(yerlesim);
    return () => sabitle(null);
  }, [koru, yerlesim, sabitle]);
}
