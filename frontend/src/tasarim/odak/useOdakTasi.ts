import { useCallback, useRef } from 'react';

/**
 * Basılan düğme ekrandan kalkınca odağı yerine gelen düğmeye taşır.
 * Düğme kalkarken `tasi` çağrılır. Yeni düğme `hedef` ile bağlanır ve çizilince odak alır.
 */
export function useOdakTasi() {
  const bekliyor = useRef(false);
  const tasi = useCallback(() => {
    bekliyor.current = true;
  }, []);
  const hedef = useCallback((oge: HTMLElement | null) => {
    if (!oge || !bekliyor.current) return;
    bekliyor.current = false;
    oge.focus();
  }, []);
  return { tasi, hedef };
}
