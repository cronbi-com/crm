import type { TFunction } from 'i18next';
import type { Sema } from '@/baglanti/api';

/**
 * Ay kapanışı ekranının sözleri.
 *
 * Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür.
 */

export type KapanisAsamasi = Sema<'AyKapanisiDurumu'>;
export type KapanisIslemi = Sema<'AyKapanisiIslemi'>;

/** Numaralı listedeki adımın cümlesi. */
export function adimSozu(t: TFunction, asama: KapanisAsamasi): string {
  switch (asama) {
    case 'acik':
      return t('yonetim-ay-kapanisi:adimlar.acik');
    case 'on_kapanis':
      return t('yonetim-ay-kapanisi:adimlar.onKapanis');
    case 'onayli':
      return t('yonetim-ay-kapanisi:adimlar.onayli');
    case 'odeme_talebi_acildi':
      return t('yonetim-ay-kapanisi:adimlar.odemeTalebi');
  }
}

/** Geçmişteki bir adımın cümlesi. Kişi yoksa adımı sistem yapmıştır. */
export function gecmisSozu(
  t: TFunction,
  asama: KapanisAsamasi,
  tarih: string,
  kisi: string | null,
): string {
  switch (asama) {
    case 'acik':
      return kisi
        ? t('yonetim-ay-kapanisi:gecmis.acikKisi', { tarih, kisi })
        : t('yonetim-ay-kapanisi:gecmis.acikSistem', { tarih });
    case 'on_kapanis':
      return kisi
        ? t('yonetim-ay-kapanisi:gecmis.onKapanisKisi', { tarih, kisi })
        : t('yonetim-ay-kapanisi:gecmis.onKapanisSistem', { tarih });
    case 'onayli':
      return kisi
        ? t('yonetim-ay-kapanisi:gecmis.onayliKisi', { tarih, kisi })
        : t('yonetim-ay-kapanisi:gecmis.onayliSistem', { tarih });
    case 'odeme_talebi_acildi':
      return kisi
        ? t('yonetim-ay-kapanisi:gecmis.odemeTalebiKisi', { tarih, kisi })
        : t('yonetim-ay-kapanisi:gecmis.odemeTalebiSistem', { tarih });
  }
}

/** Sıradaki adımın düğme yazısı. */
export function dugmeSozu(t: TFunction, islem: KapanisIslemi): string {
  switch (islem) {
    case 'on_kapanis':
      return t('yonetim-ay-kapanisi:eylem.onKapanis.dugme');
    case 'kapat':
      return t('yonetim-ay-kapanisi:eylem.kapat.dugme');
    case 'odeme_talebi_ac':
      return t('yonetim-ay-kapanisi:eylem.odemeTalebi.dugme');
  }
}

/** Kullanıcı adımı yapamıyorsa adımı kimin yaptığını söyler. */
export function izinSozu(t: TFunction, islem: KapanisIslemi): string {
  return islem === 'odeme_talebi_ac'
    ? t('yonetim-ay-kapanisi:eylem.izinYokOdeme')
    : t('yonetim-ay-kapanisi:eylem.izinYok');
}

/** Onay penceresinin sorusu ve açıklaması. */
export function diyalogSozleri(
  t: TFunction,
  islem: KapanisIslemi,
  ay: string,
): { soru: string; aciklama: string } {
  switch (islem) {
    case 'on_kapanis':
      return {
        soru: t('yonetim-ay-kapanisi:eylem.onKapanis.soru', { ay }),
        aciklama: t('yonetim-ay-kapanisi:eylem.onKapanis.aciklama'),
      };
    case 'kapat':
      return {
        soru: t('yonetim-ay-kapanisi:eylem.kapat.soru', { ay }),
        aciklama: t('yonetim-ay-kapanisi:eylem.kapat.aciklama'),
      };
    case 'odeme_talebi_ac':
      return {
        soru: t('yonetim-ay-kapanisi:eylem.odemeTalebi.soru', { ay }),
        aciklama: t('yonetim-ay-kapanisi:eylem.odemeTalebi.aciklama'),
      };
  }
}

/** Adım başarıyla bitince ekranda kalan cümle. */
export function basariSozu(t: TFunction, islem: KapanisIslemi): string {
  switch (islem) {
    case 'on_kapanis':
      return t('yonetim-ay-kapanisi:eylem.onKapanis.basari');
    case 'kapat':
      return t('yonetim-ay-kapanisi:eylem.kapat.basari');
    case 'odeme_talebi_ac':
      return t('yonetim-ay-kapanisi:eylem.odemeTalebi.basari');
  }
}
