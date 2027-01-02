import { useEffect, useRef } from 'react';

/** İki ana düğme basışı arasındaki süre bundan kısaysa ikincisi sayılmaz, milisaniye. */
const PAY = 600;
const ANA_DUGME = '[data-katalog="ana-dugme"]';

/**
 * Ana düğme her adımda aynı yerdedir. İki kez basan kişi sonraki adımın düğmesine istemeden basmaz.
 * Arada başka bir yere bastıysa ya da yazı yazdıysa ikinci basış geçerlidir. Klavyenin basışında `detail` sıfırdır ve engellenmez.
 */
export function useArdArdaDokunus(adim: string) {
  const son = useRef({ an: -PAY, adim });
  useEffect(() => {
    const izle = (olay: MouseEvent) => {
      const ana = olay.target instanceof Element && olay.target.closest(ANA_DUGME) !== null;
      const simdi = performance.now();
      const erken = simdi - son.current.an < PAY && son.current.adim !== adim;
      if (ana && erken && olay.detail > 0) {
        olay.preventDefault();
        olay.stopPropagation();
        return;
      }
      son.current = { an: ana ? simdi : -PAY, adim };
    };
    const birak = () => {
      son.current = { an: -PAY, adim };
    };
    window.addEventListener('click', izle, true);
    window.addEventListener('input', birak, true);
    return () => {
      window.removeEventListener('click', izle, true);
      window.removeEventListener('input', birak, true);
    };
  }, [adim]);
}
