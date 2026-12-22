import type { OturumPortu } from './port';
import { frappeOturumUyarlayicisi } from './uyarlayicilar/frappeSession';
import { keycloakOturumUyarlayicisi } from './uyarlayicilar/keycloak';

/**
 * Oturum uyarlayıcısı yalnız burada seçilir.
 * `VITE_OTURUM_UYARLAYICI` değeri `keycloak` ise Keycloak, yoksa Frappe kullanılır.
 */
function uyarlayiciSec(): OturumPortu {
  const secim: unknown = import.meta.env.VITE_OTURUM_UYARLAYICI;
  return secim === 'keycloak' ? keycloakOturumUyarlayicisi() : frappeOturumUyarlayicisi();
}

export const oturumPortu: OturumPortu = uyarlayiciSec();
