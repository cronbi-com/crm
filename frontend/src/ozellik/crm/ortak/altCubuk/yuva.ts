import { createContext, use, useLayoutEffect } from 'react';

/** Alt çubuktaki yer. Çubuk çizilmiyorsa boştur ve düğme sayfadaki yerinde kalır. */
export const AltCubukYuvasi = createContext<HTMLElement | null>(null);

export const useAltCubukYuvasi = (): HTMLElement | null => use(AltCubukYuvasi);

/** Ana düğme sayfaya gelince 1, gidince -1 bildirir. Ana düğmesi olmayan sayfada çubuk çizilmez. */
export const AnaEylemBildirimi = createContext<((fark: 1 | -1) => void) | null>(null);

/** Çok adımlı sayfada önceki adıma dönüş. */
export interface AdimGerisi {
  metin: string;
  git: () => void;
}

/** Çubuktaki geri düğmesinin yeri. Değer boşsa düğme listeye döner. */
export const CubukGerisiBaglami = createContext<((geri: AdimGerisi | null) => void) | null>(null);

/** Çubuktaki geri düğmesini önceki adıma bağlar. `git` aynı kalan bir işlev olmalıdır. */
export function useCubukGerisi(metin: string | null, git: () => void): void {
  const yaz = use(CubukGerisiBaglami);
  useLayoutEffect(() => {
    if (metin === null || !yaz) return undefined;
    yaz({ metin, git });
    return () => yaz(null);
  }, [yaz, metin, git]);
}
