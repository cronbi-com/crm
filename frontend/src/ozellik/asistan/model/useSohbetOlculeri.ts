import { useEffect, useRef } from 'react';
import { gorunenAlan, KISA_ALAN_OZNITELIGI, KLAVYE_PAYI_DEGISKENI } from '@/tasarim/gorunenAlan';
import { cubukPaylari } from '@/tasarim/odak/kaydirmaPayi';

/**
 * Sabit soru kutusunun ölçüleri. Değerler panelin köküne yazılır, stil dosyası onları kullanır.
 * - `--klavye-payi`: ekran klavyesinin kapladığı yükseklik. Kutu bu kadar yukarı çıkar.
 * - `--soru-boyu`: kutunun yüksekliği. Kaydırılan içerik kutunun arkasında kalmaz.
 * - `--ust-cubuk`: sayfanın üst çubuğunun yüksekliği. Cevabın başı çubuğun altında kalmaz.
 * Klavyenin üstünde az yer kalırsa kök `data-gorunen-alan="kisa"` alır. Kutu o zaman yapışmaz.
 */
export function useSohbetOlculeri(sayfada: boolean) {
  const kok = useRef<HTMLDivElement>(null);
  const kutu = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = kok.current;
    const soru = kutu.current;
    if (!panel || !soru) return undefined;
    const alan = window.visualViewport;
    const yaz = () => {
      const ust = sayfada ? cubukPaylari(document, window.innerHeight).ust : 0;
      panel.style.setProperty('--ust-cubuk', `${ust}px`);
      panel.style.setProperty('--soru-boyu', `${soru.offsetHeight}px`);
      if (!alan) return;
      const { pay, kisa } = gorunenAlan({
        yerlesimYuksekligi: document.documentElement.clientHeight || window.innerHeight,
        yukseklik: alan.height,
        ustKayma: alan.offsetTop,
        olcek: alan.scale,
      });
      panel.style.setProperty(KLAVYE_PAYI_DEGISKENI, `${pay}px`);
      if (kisa) panel.setAttribute(KISA_ALAN_OZNITELIGI, 'kisa');
      else panel.removeAttribute(KISA_ALAN_OZNITELIGI);
    };
    yaz();
    const izleyici = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(yaz);
    izleyici?.observe(soru);
    window.addEventListener('resize', yaz);
    alan?.addEventListener('resize', yaz);
    alan?.addEventListener('scroll', yaz);
    return () => {
      izleyici?.disconnect();
      window.removeEventListener('resize', yaz);
      alan?.removeEventListener('resize', yaz);
      alan?.removeEventListener('scroll', yaz);
    };
  }, [sayfada]);
  return { kok, kutu };
}
