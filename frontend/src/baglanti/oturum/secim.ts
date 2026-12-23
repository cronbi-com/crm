import { CRM_KIPI } from '../kip';
import type { OturumPortu } from './port';
import { frappeOAuthUyarlayicisi } from './uyarlayicilar/frappeOAuth';
import { frappeOturumUyarlayicisi } from './uyarlayicilar/frappeSession';
import { keycloakOturumUyarlayicisi } from './uyarlayicilar/keycloak';

/**
 * Oturum uyarlayıcısı yalnız burada seçilir.
 * Frappe CRM kipinde giriş Frappe OAuth ile yapılır. Öteki kurulumlarda
 * `VITE_OTURUM_UYARLAYICI` değeri `keycloak` ise Keycloak, yoksa Frappe kullanılır.
 */
function uyarlayiciSec(): OturumPortu {
  if (CRM_KIPI) return frappeOAuthUyarlayicisi();
  const secim: unknown = import.meta.env.VITE_OTURUM_UYARLAYICI;
  return secim === 'keycloak' ? keycloakOturumUyarlayicisi() : frappeOturumUyarlayicisi();
}

export const oturumPortu: OturumPortu = uyarlayiciSec();
