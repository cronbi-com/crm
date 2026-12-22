import type { TFunction } from 'i18next';
import type { KararKartVerisi, KararSekmesi } from '../useKararlar';

/** Çeviri anahtarları açık yazılır. Böylece çeviri denetimi her anahtarı bulur. */

export type KartDurumu = 'bekliyor' | 'gecikti' | 'onaylandi' | 'reddedildi';

export function sekmeAdi(t: TFunction, sekme: KararSekmesi): string {
  switch (sekme) {
    case 'bekleyen':
      return t('yonetim-kararlar:telefon.sekme.bekleyen');
    case 'geciken':
      return t('yonetim-kararlar:telefon.sekme.geciken');
    case 'tamamlanan':
      return t('yonetim-kararlar:telefon.sekme.tamamlanan');
  }
}

export function sekmeCumlesi(t: TFunction, sekme: KararSekmesi, count: number): string {
  switch (sekme) {
    case 'bekleyen':
      return t('yonetim-kararlar:telefon.sekmeCumlesi.bekleyen', { count });
    case 'geciken':
      return t('yonetim-kararlar:telefon.sekmeCumlesi.geciken', { count });
    case 'tamamlanan':
      return t('yonetim-kararlar:telefon.sekmeCumlesi.tamamlanan', { count });
  }
}

export function bosCumlesi(t: TFunction, sekme: KararSekmesi): string {
  switch (sekme) {
    case 'bekleyen':
      return t('yonetim-kararlar:telefon.bos.bekleyen');
    case 'geciken':
      return t('yonetim-kararlar:telefon.bos.geciken');
    case 'tamamlanan':
      return t('yonetim-kararlar:telefon.bos.tamamlanan');
  }
}

export function konuAdi(t: TFunction, tur: KararKartVerisi['tur']): string {
  switch (tur) {
    case 'odeme_talebi':
      return t('yonetim-kararlar:telefon.konu.odeme_talebi');
    case 'kural_seti':
      return t('yonetim-kararlar:telefon.konu.kural_seti');
    case 'politika':
      return t('yonetim-kararlar:telefon.konu.politika');
    case 'ay_kapanisi':
      return t('yonetim-kararlar:telefon.konu.ay_kapanisi');
  }
}

export function durumAdi(t: TFunction, durum: KartDurumu): string {
  switch (durum) {
    case 'bekliyor':
      return t('yonetim-kararlar:telefon.durum.bekliyor');
    case 'gecikti':
      return t('yonetim-kararlar:telefon.durum.gecikti');
    case 'onaylandi':
      return t('yonetim-kararlar:telefon.durum.onaylandi');
    case 'reddedildi':
      return t('yonetim-kararlar:telefon.durum.reddedildi');
  }
}
