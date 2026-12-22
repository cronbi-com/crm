import type { TFunction } from 'i18next';
import type { TalepDurumu } from '../model';

/** Çeviri anahtarları açık yazılır. Böylece çeviri denetimi her anahtarı bulur. */

export function grupBasligi(t: TFunction, durum: TalepDurumu): string {
  switch (durum) {
    case 'bekliyor':
      return t('yonetim-odemeler:telefon.grup.bekliyor');
    case 'bekletildi':
      return t('yonetim-odemeler:telefon.grup.bekletildi');
    case 'onaylandi':
      return t('yonetim-odemeler:telefon.grup.onaylandi');
    case 'odendi':
      return t('yonetim-odemeler:telefon.grup.odendi');
  }
}

export function grupCumlesi(t: TFunction, durum: TalepDurumu): string {
  switch (durum) {
    case 'bekliyor':
      return t('yonetim-odemeler:telefon.grupCumlesi.bekliyor');
    case 'bekletildi':
      return t('yonetim-odemeler:telefon.grupCumlesi.bekletildi');
    case 'onaylandi':
      return t('yonetim-odemeler:telefon.grupCumlesi.onaylandi');
    case 'odendi':
      return t('yonetim-odemeler:telefon.grupCumlesi.odendi');
  }
}

/** Adın ilk iki kelimesinin baş harfleri. Yalnız avatar için kullanılır. */
export function basHarfler(ad: string): string {
  return ad
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((kelime) => kelime.charAt(0).toLocaleUpperCase('tr-TR'))
    .join('');
}
