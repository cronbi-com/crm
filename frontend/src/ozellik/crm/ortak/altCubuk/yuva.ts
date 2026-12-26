import { createContext, use } from 'react';

/** Alt çubuktaki yer. Çubuk çizilmiyorsa boştur ve düğme sayfadaki yerinde kalır. */
export const AltCubukYuvasi = createContext<HTMLElement | null>(null);

export const useAltCubukYuvasi = (): HTMLElement | null => use(AltCubukYuvasi);
