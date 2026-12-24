import type { Sema } from '@/baglanti/api';
import { adresBul } from '@/uygulama/adresler';

/**
 * Sunucunun verdiği sayfa bağlantısının ekran modeli.
 * `yol` adres tablosundaki yoldur. Parametre yerleri `$ad` biçimindedir.
 * Yönlendirici yolu açar. Böylece bağlantı yönetim panelinin içinde de doğru adrese gider.
 */
export interface BaglantiModeli {
  metin: string;
  yol: string;
  parametreler: Record<string, string>;
  arama: Record<string, string>;
}

/**
 * Sunucunun bağlantısını adres tablosuyla çözer.
 * Kimlik tabloda yoksa ya da yolun bir parametresi eksikse `null` döner. Ekran o zaman bağlantı çizmez.
 */
export function baglantiCoz(
  baglanti: Sema<'SayfaBaglantisi'> | null | undefined,
): BaglantiModeli | null {
  if (!baglanti) return null;
  const adres = adresBul(baglanti.adres_kimligi);
  if (!adres) return null;
  const gereken = [...adres.yol.matchAll(/\$([A-Za-z]+)/g)].map((eslesme) => eslesme[1] ?? '');
  if (gereken.some((ad) => !baglanti.parametreler[ad])) return null;
  return {
    metin: baglanti.metin,
    yol: adres.yol,
    parametreler: baglanti.parametreler,
    arama: baglanti.arama,
  };
}
