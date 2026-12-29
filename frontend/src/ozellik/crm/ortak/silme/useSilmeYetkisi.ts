import { useIzinler } from '../useIzinler';
import type { SilinenTuru } from './sorgular';

/**
 * Silme düğmesi çizilir mi? İzni sunucu verir.
 * Ortak yalnız kendi açtığı görevi siler. Görevi başkası açtıysa pencere nedenini yazar.
 */
export function useSilmeYetkisi(tur: SilinenTuru): boolean {
  const izin = useIzinler();
  return izin.silebilir || (tur === 'gorevler' && izin.kendiKaydiniSilebilir);
}

/**
 * Not ve görüşme silinebiliyor mu? Hangi satırın silineceğini satırın kendi izni söyler.
 * Silmesi kapalı sitede iki izin de kapalı gelir. O zaman satırda silme düğmesi çizilmez.
 */
export function useYaziSilmeYetkisi(): boolean {
  const izin = useIzinler();
  return izin.silebilir || izin.kendiKaydiniSilebilir;
}
