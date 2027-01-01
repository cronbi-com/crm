import { useEffect, useRef, type RefObject } from 'react';
import { klavyeModuAcikMi } from '@/tasarim/odak';

/** Bu yükseklikten kısa alanda başlık gizlenir. Etkin alan ve ana düğme görünür kalır. */
const KISA_ALAN = 300;

/**
 * Yazılan alan, etiketi ve altındaki cümle görünür kalır.
 * İşaretlenen satır yalnız klavyeyle gezilirken ekrana getirilir. Dokunan kişinin listesi kaymaz.
 */
export function etkinAlaniGoster(kutu: HTMLElement) {
  const etkin = document.activeElement;
  if (!(etkin instanceof HTMLElement) || !etkin.matches('input, textarea')) return;
  if (!kutu.contains(etkin)) return;
  const isaret = etkin.matches('[type="checkbox"], [type="radio"]');
  if (isaret && !klavyeModuAcikMi()) return;
  const alan = etkin.closest(isaret ? 'label' : '[data-alan-grubu]') ?? etkin;
  const cubuk = etkin
    .closest('[data-sayfa="hizli-kayit"]:not([data-tam-ekran])')
    ?.querySelector('[data-kabuk-cubugu="alt"]');
  // Masaüstünde alan ekrana sığsa da sabit düğmelerin arkasında kalabilir.
  const ortulu = cubuk && etkin.getBoundingClientRect().bottom > cubuk.getBoundingClientRect().top;
  alan.scrollIntoView({ block: ortulu ? 'center' : 'nearest' });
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
