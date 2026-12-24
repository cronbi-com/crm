import { useEffect, useState } from 'react';

/** Yükleme iskeleti bu süreden sonra görünür (milisaniye). Hızlı cevapta ekran titremez. */
export const ISKELET_GECIKMESI = 400;

/**
 * `etkin` doğru kaldıkça bekler. Süre dolunca doğru döner.
 * Cevap süreden önce gelirse iskelet hiç görünmez.
 */
export function useGecikme(etkin: boolean, sure = ISKELET_GECIKMESI): boolean {
  const [doldu, setDoldu] = useState(false);
  useEffect(() => {
    if (!etkin) return undefined;
    const sayac = window.setTimeout(() => setDoldu(true), sure);
    return () => {
      window.clearTimeout(sayac);
      setDoldu(false);
    };
  }, [etkin, sure]);
  return etkin && doldu;
}
