import type { OturumPortu } from './port';
import { frappeOturumUyarlayicisi } from './uyarlayicilar/frappeSession';
import { keycloakOturumUyarlayicisi } from './uyarlayicilar/keycloak';

/** Frappe içindeki derlemede `/api/v1` yerine yöntem adresi kullanılır. Sunucu `yol` başındaki eğik çizgiyi atar. */
const FRAPPE_TABANI = '/api/method/sales_partner_core.rest.yonlendir?yol=';

/**
 * Oturum uyarlayıcısı yalnız burada seçilir.
 * `VITE_OTURUM_UYARLAYICI` değeri `keycloak` ise Keycloak, yoksa Frappe kullanılır.
 */
function uyarlayiciSec(): OturumPortu {
  const secim: unknown = import.meta.env.VITE_OTURUM_UYARLAYICI;
  if (secim === 'keycloak') return keycloakOturumUyarlayicisi();
  return import.meta.env.VITE_API_BICIMI === 'frappe'
    ? frappeOturumUyarlayicisi({ tabanAdres: FRAPPE_TABANI })
    : frappeOturumUyarlayicisi();
}

export const oturumPortu: OturumPortu = uyarlayiciSec();
