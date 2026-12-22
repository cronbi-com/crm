import { createContext, useContext, type ReactNode } from 'react';
import type { AsistanPortu } from './port';
import { akisAsistanOlustur } from './uyarlayicilar/akisAsistan';

/**
 * Asistan bağlantı noktasının sağlayıcısı.
 *
 * Varsayılan uyarlayıcı akış uyarlayıcısıdır. 1. sürüm işlerini HTTP uyarlayıcısı yapar.
 * Ekranlar uyarlayıcıyı doğrudan almaz.
 * Ekranlar `useAsistanPortu()` ile portu alır. Testler sahte port verebilir.
 */
const varsayilanPort: AsistanPortu = akisAsistanOlustur();

const AsistanPortuBaglami = createContext<AsistanPortu>(varsayilanPort);

export function AsistanPortuSaglayici({
  port,
  children,
}: {
  port: AsistanPortu;
  children: ReactNode;
}) {
  return <AsistanPortuBaglami.Provider value={port}>{children}</AsistanPortuBaglami.Provider>;
}

export function useAsistanPortu(): AsistanPortu {
  return useContext(AsistanPortuBaglami);
}
