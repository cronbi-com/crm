import { createContext, use } from 'react';

/** Alt çubuktaki yer. Çubuk çizilmiyorsa boştur ve düğme sayfadaki yerinde kalır. */
export const AltCubukYuvasi = createContext<HTMLElement | null>(null);

export const useAltCubukYuvasi = (): HTMLElement | null => use(AltCubukYuvasi);

/** Ana düğme sayfaya gelince 1, gidince -1 bildirir. Ana düğmesi olmayan sayfada çubuk çizilmez. */
export const AnaEylemBildirimi = createContext<((fark: 1 | -1) => void) | null>(null);
