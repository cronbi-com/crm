import { createContext, useContext } from 'react';

/** Kök düzenin ev sahibinden aldığı bilgiler. */
export interface ModulBaglami {
  /** Örnek veri açık mı? Açıksa ekranın üstünde bilgi şeridi görünür. */
  ornekVeri: boolean;
  /** Açık ekranın adı değişince çağrılır. */
  baslikDegisince?: (baslik: string) => void;
  /** Oturum kapalıysa çağrılır. */
  oturumKapaninca?: () => void;
}

const Baglam = createContext<ModulBaglami>({ ornekVeri: false });

export const ModulBaglamiSaglayici = Baglam.Provider;

export function useModulBaglami(): ModulBaglami {
  return useContext(Baglam);
}
