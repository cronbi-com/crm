import { useEffect, useRef, type RefObject } from 'react';
import { gorunenAlan, KISA_ALAN_OZNITELIGI, KLAVYE_PAYI_DEGISKENI } from '@/tasarim/gorunenAlan';

/**
 * Ekran klavyesinin kapladığı yüksekliği öğeye `--klavye-payi` olarak yazar.
 * Alta yapışan çubuk bu kadar yukarı çıkar ve klavyenin altında kalmaz.
 * Klavyenin üstünde az yer kalırsa öğe `data-gorunen-alan="kisa"` alır. Çubuk o zaman yapışmaz.
 * Tarayıcı görünen alanı bildirmiyorsa hiçbir şey yazılmaz.
 */
export function useKlavyePayi<T extends HTMLElement>(): RefObject<T | null> {
  const oge = useRef<T>(null);
  useEffect(() => {
    const alan = window.visualViewport;
    if (!alan) return undefined;
    const yaz = () => {
      const { pay, kisa } = gorunenAlan({
        yerlesimYuksekligi: document.documentElement.clientHeight || window.innerHeight,
        yukseklik: alan.height,
        ustKayma: alan.offsetTop,
        olcek: alan.scale,
      });
      oge.current?.style.setProperty(KLAVYE_PAYI_DEGISKENI, `${pay}px`);
      if (kisa) oge.current?.setAttribute(KISA_ALAN_OZNITELIGI, 'kisa');
      else oge.current?.removeAttribute(KISA_ALAN_OZNITELIGI);
    };
    yaz();
    alan.addEventListener('resize', yaz);
    alan.addEventListener('scroll', yaz);
    return () => {
      alan.removeEventListener('resize', yaz);
      alan.removeEventListener('scroll', yaz);
    };
  }, []);
  return oge;
}
