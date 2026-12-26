/**
 * Geliştirme için örnek rol seçimi.
 *
 * Örnek API hangi rolle yanıt vereceğini buradan okur. Seçim tarayıcıda
 * `sp-ornek-rol` anahtarında saklanır. Seçim yoksa Sahip rolü kullanılır.
 * Tarayıcı deposu yoksa seçim bellekte tutulur.
 *
 * Ortak rolünün hangi ortak olacağı `oturumOrtakSecimi.ts` dosyasında seçilir.
 */
import type { Rol } from './tipler';

export const ORNEK_ROLLER: readonly Rol[] = [
  'sahip',
  'muhasebe',
  'operasyon',
  'destek',
  'ag-lideri',
  'ortak',
];

export const ORNEK_ROL_ANAHTARI = 'sp-ornek-rol';
const VARSAYILAN_ROL: Rol = 'sahip';

let bellektekiRol: Rol | null = null;

function rolMu(deger: unknown): deger is Rol {
  return typeof deger === 'string' && (ORNEK_ROLLER as readonly string[]).includes(deger);
}

function depo(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function seciliOrnekRol(): Rol {
  const d = depo();
  if (d) {
    try {
      const kayitli = d.getItem(ORNEK_ROL_ANAHTARI);
      return rolMu(kayitli) ? kayitli : VARSAYILAN_ROL;
    } catch {
      // Depo okunamazsa bellekteki seçim kullanılır.
    }
  }
  return bellektekiRol ?? VARSAYILAN_ROL;
}

export function ornekRolSec(rol: Rol): void {
  bellektekiRol = rol;
  try {
    depo()?.setItem(ORNEK_ROL_ANAHTARI, rol);
  } catch {
    // Depo kapalıysa seçim yalnız bellekte kalır.
  }
}
