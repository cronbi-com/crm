/**
 * "Hesap bağlantıları" ekranının saf yardımcıları. Burada ağ isteği ve durum yoktur.
 */
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import type { BaglantiDurumu } from '../sorgular';

/** Bağlantılar ekranının uygulama içindeki yolu. Örnek izin sayfası buraya döner. */
export const BAGLANTILAR_YOLU = '/crm/ayarlar/baglantilar';

/** Kartın tek eylemi. Kurulmamış bağlantıda eylem yoktur. */
export type BaglantiEylemi = 'bagla' | 'yeniden-bagla' | 'kaldir';

export const DURUM_EYLEMI: Readonly<Record<BaglantiDurumu, BaglantiEylemi | null>> = {
  kurulmadi: null,
  'bagli-degil': 'bagla',
  bagli: 'kaldir',
  hata: 'yeniden-bagla',
};

export const DURUM_ETIKETI: Readonly<Record<BaglantiDurumu, EtiketDurumu>> = {
  kurulmadi: 'taslak',
  'bagli-degil': 'bekliyor',
  bagli: 'onayli',
  hata: 'uyari',
};

export type YetkiAdresi =
  { tur: 'ic'; yol: string; arama: Record<string, string> } | { tur: 'dis'; adres: string };

/**
 * Sunucunun verdiği yetki adresini çözer.
 * Tek eğik çizgiyle başlayan adres uygulamanın içindeki sayfadır. Örnek veride böyledir.
 * Öteki adres sağlayıcının sayfasıdır ve yalnız `https:` ile açılır.
 * Yerel geliştirme sunucusu için `http://localhost` da kabul edilir. Başka adres açılmaz.
 */
export function yetkiAdresiniCoz(adres: string): YetkiAdresi | null {
  if (/^\/(?![/\\])/.test(adres)) {
    const cozulen = new URL(adres, 'http://ornek.invalid');
    return {
      tur: 'ic',
      yol: cozulen.pathname,
      arama: Object.fromEntries(cozulen.searchParams),
    };
  }
  let cozulen: URL;
  try {
    cozulen = new URL(adres);
  } catch {
    return null;
  }
  const yerel = cozulen.protocol === 'http:' && cozulen.hostname === 'localhost';
  return cozulen.protocol === 'https:' || yerel ? { tur: 'dis', adres: cozulen.href } : null;
}
