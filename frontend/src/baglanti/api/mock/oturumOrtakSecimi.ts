/**
 * Geliştirme için örnek ortak seçimi.
 *
 * "Ortak" rolünde hangi ortağın görüneceğini seçer. Böylece uygulama dört ortak
 * türünün her biriyle görülebilir. Seçim `sp-ornek-ortak` anahtarında saklanır.
 * Seçim yoksa örnek API'nin varsayılan ortağı kullanılır.
 */

export const ORNEK_ORTAK_ANAHTARI = 'sp-ornek-ortak';

let bellektekiOrtak: string | null = null;

function depo(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function seciliOrnekOrtak(): string | null {
  const d = depo();
  if (d) {
    try {
      return d.getItem(ORNEK_ORTAK_ANAHTARI);
    } catch {
      // Depo okunamazsa bellekteki seçim kullanılır.
    }
  }
  return bellektekiOrtak;
}

/** `null` seçimi siler. Sonra varsayılan ortak görünür. */
export function ornekOrtakSec(kod: string | null): void {
  bellektekiOrtak = kod;
  try {
    if (kod) depo()?.setItem(ORNEK_ORTAK_ANAHTARI, kod);
    else depo()?.removeItem(ORNEK_ORTAK_ANAHTARI);
  } catch {
    // Depo kapalıysa seçim yalnız bellekte kalır.
  }
}
