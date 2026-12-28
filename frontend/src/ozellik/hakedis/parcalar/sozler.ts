import type { TFunction } from 'i18next';
import type { Sema } from '@/baglanti/api';

/**
 * Sunucudan gelen durum kodlarını ekran sözlerine çevirir.
 * Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür.
 * Bu dosya hesap yapmaz.
 */

export type AyDurumu = Sema<'AyDurumu'>;
export type Katki = Sema<'Katki'>;
export type Donem = Sema<'Donem'>;
export type SatirTuru = Sema<'SatirTuru'>;

export type OdemeBicimi = Sema<'OdemeBicimi'>;

/**
 * Durum sözü. Ücretsiz kullanımda "ödendi" yerine "hesaba geçti" yazılır.
 * Böylece mevcut müşteri ödülü nakit sanmaz.
 */
export function ayDurumuSozu(t: TFunction, durum: AyDurumu, bicim?: OdemeBicimi): string {
  if (bicim === 'ucretsiz_kullanim' && durum === 'odendi') {
    return t('hakedis:ortak.durum.ucretsizOdendi');
  }
  switch (durum) {
    case 'acik':
      return t('hakedis:ortak.durum.acik');
    case 'on_kapanis':
      return t('hakedis:ortak.durum.onKapanis');
    case 'onayli':
      return t('hakedis:ortak.durum.onayli');
    case 'odendi':
      return t('hakedis:ortak.durum.odendi');
  }
}

/** `bitti`: ay bitti ama kapanmadı. Süren ayın cümlesi o ay için yanlış olur. */
export function ayDurumuCumlesi(
  t: TFunction,
  durum: AyDurumu,
  bicim?: OdemeBicimi,
  bitti = false,
): string {
  if (bicim === 'ucretsiz_kullanim' && durum === 'odendi') {
    return t('hakedis:ortak.durumCumlesi.ucretsizOdendi');
  }
  if (bicim === 'ucretsiz_kullanim' && durum === 'onayli') {
    return t('hakedis:ortak.durumCumlesi.ucretsizOnayli');
  }
  switch (durum) {
    case 'acik':
      return bitti ? t('hakedis:ortak.durumCumlesi.bitti') : t('hakedis:ortak.durumCumlesi.acik');
    case 'on_kapanis':
      return t('hakedis:ortak.durumCumlesi.onKapanis');
    case 'onayli':
      return t('hakedis:ortak.durumCumlesi.onayli');
    case 'odendi':
      return t('hakedis:ortak.durumCumlesi.odendi');
  }
}

export function katkiSozu(t: TFunction, katki: Katki): string {
  return katki === 'tanistir'
    ? t('hakedis:ortak.katki.tanistir')
    : t('hakedis:ortak.katki.kapatir');
}

export function katkiCumlesi(t: TFunction, katki: Katki): string {
  return katki === 'tanistir'
    ? t('hakedis:ortak.katkiCumlesi.tanistir')
    : t('hakedis:ortak.katkiCumlesi.kapatir');
}

export function donemSozu(t: TFunction, donem: Donem): string {
  switch (donem) {
    case 'ilk_12_ay':
      return t('hakedis:ortak.donem.ilk_12_ay');
    case '2_yil':
      return t('hakedis:ortak.donem.2_yil');
    case '3_yil':
      return t('hakedis:ortak.donem.3_yil');
    case '4_yil':
      return t('hakedis:ortak.donem.4_yil');
  }
}

export function satirTuruSozu(t: TFunction, tur: SatirTuru): string {
  switch (tur) {
    case 'hakedis':
      return t('hakedis:ortak.satirTuru.hakedis');
    case 'duzeltme':
      return t('hakedis:ortak.satirTuru.duzeltme');
    case 'geri_alma':
      return t('hakedis:ortak.satirTuru.geri_alma');
  }
}
