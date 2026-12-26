import { useEffect, useRef, type RefObject } from 'react';

/** Bu yükseklikten kısa alanda başlık gizlenir. Etkin alan ve ana düğme görünür kalır. */
const KISA_ALAN = 300;

/** Yazılan alan, etiketi ve altındaki cümle görünür kalır. */
export function etkinAlaniGoster(kutu: HTMLElement) {
  const etkin = document.activeElement;
  if (!(etkin instanceof HTMLElement) || !etkin.matches('input, textarea')) return;
  if (!kutu.contains(etkin)) return;
  (etkin.closest('[data-alan-grubu]') ?? etkin).scrollIntoView({ block: 'nearest' });
}

/**
 * Tam ekran kutuyu klavyenin üstündeki görünen alana oturtur.
 * Klavye açılınca kutu kısalır. Ana düğme klavyenin hemen üstünde kalır.
 * Kişi ekranı büyüttüyse (zoom) kutuya dokunulmaz.
 */
export function useGorunenKutu<T extends HTMLElement>(): RefObject<T | null> {
  const kutu = useRef<T>(null);
  useEffect(() => {
    const alan = window.visualViewport;
    const yaz = () => {
      const oge = kutu.current;
      if (!oge) return;
      const yukseklik = alan?.height ?? window.innerHeight;
      if ((alan?.scale ?? 1) > 1.01) return;
      oge.style.setProperty('--gorunen-ust', `${alan?.offsetTop ?? 0}px`);
      oge.style.setProperty('--gorunen-boy', `${yukseklik}px`);
      oge.toggleAttribute('data-kisa', yukseklik < KISA_ALAN);
      etkinAlaniGoster(oge);
    };
    yaz();
    alan?.addEventListener('resize', yaz);
    alan?.addEventListener('scroll', yaz);
    window.addEventListener('resize', yaz);
    return () => {
      alan?.removeEventListener('resize', yaz);
      alan?.removeEventListener('scroll', yaz);
      window.removeEventListener('resize', yaz);
    };
  }, []);
  return kutu;
}
