import type { Oturum } from '../oturum/port';

/** Oturum uyarlayıcısının okuduğu kullanıcı. Veri katmanı buradan okur. */
let simdiki: Oturum | null = null;
const dinleyiciler = new Set<(oturum: Oturum | null) => void>();

export function oturumuYayinla(oturum: Oturum | null): void {
  const degisti = simdiki?.kullanici.eposta !== oturum?.kullanici.eposta;
  simdiki = oturum;
  if (degisti) for (const dinleyici of dinleyiciler) dinleyici(oturum);
}

export const frappeOturumu = (): Oturum | null => simdiki;

/** Kullanıcı değişince çağrılır. Önceki kişinin verisi böyle silinir. */
export function kullaniciDegisince(dinleyici: (oturum: Oturum | null) => void): void {
  dinleyiciler.add(dinleyici);
}
