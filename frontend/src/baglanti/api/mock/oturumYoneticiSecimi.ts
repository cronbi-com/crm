/**
 * Geliştirme için örnek sistem yöneticisi seçimi.
 *
 * Gerçek backend'de sistem yöneticisi Frappe'nin `System Manager` rolüdür. Bu bilgi rolden ayrıdır:
 * işletme sahibi sistem yöneticisi değildir. Oturum yanıtı bu bilgiyi `sistem_yoneticisi` alanında taşır.
 * Örnek API kullanıcının sistem yöneticisi olup olmadığını buradan okur.
 * Seçim `sp-ornek-sistem-yoneticisi` anahtarında saklanır. Seçim yoksa kullanıcı sistem yöneticisi değildir.
 * Tarayıcı deposu yoksa seçim bellekte tutulur.
 */

export const ORNEK_SISTEM_YONETICISI_ANAHTARI = 'sp-ornek-sistem-yoneticisi';
const ACIK = '1';

let bellektekiSecim = false;

function depo(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function ornekSistemYoneticisiMi(): boolean {
  const d = depo();
  if (d) {
    try {
      return d.getItem(ORNEK_SISTEM_YONETICISI_ANAHTARI) === ACIK;
    } catch {
      // Depo okunamazsa bellekteki seçim kullanılır.
    }
  }
  return bellektekiSecim;
}

export function ornekSistemYoneticisiSec(secili: boolean): void {
  bellektekiSecim = secili;
  try {
    if (secili) depo()?.setItem(ORNEK_SISTEM_YONETICISI_ANAHTARI, ACIK);
    else depo()?.removeItem(ORNEK_SISTEM_YONETICISI_ANAHTARI);
  } catch {
    // Depo kapalıysa seçim yalnız bellekte kalır.
  }
}
