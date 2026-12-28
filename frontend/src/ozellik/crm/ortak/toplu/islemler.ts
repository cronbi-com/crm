/** Listede hangi toplu işlem var ve işlemin yazıları neler? Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
import type { TFunction } from 'i18next';
import type { IzinModeli } from '../useIzinler';
import type { TopluIslem, TopluTur } from './sorgular';

export type TopluIslemAdi = TopluIslem['islem'];

/** Kullanıcının bu listede yapabildiği işlemler. `durum` listenin durum seçimidir. İzni sunucu verir. */
export function topluIslemler(
  tur: TopluTur,
  izin: Pick<IzinModeli, 'yazabilir' | 'firsatYazabilir' | 'sorumluAtayabilir'>,
  durum?: string,
): TopluIslemAdi[] {
  if (!izin.yazabilir) return [];
  const devret: TopluIslemAdi[] = izin.sorumluAtayabilir ? ['devret'] : [];
  switch (tur) {
    case 'aday':
      return [...devret, 'durum'];
    case 'firsat':
      return izin.firsatYazabilir ? [...devret, 'asama'] : [];
    case 'gorev':
      // Biten görevin günü değişmez ve görev ikinci kez bitmez.
      return durum === 'tamamlandi' ? devret : ['tamamla', 'gun', ...devret];
    case 'talep':
      // Talebi atayabilen kullanıcıyı talep listesinin `sorumlular` alanı söyler.
      return ['devret'];
    default:
      return devret;
  }
}

/** Seçilen kayıt sayısının cümlesi. */
export function secildiCumlesi(t: TFunction, tur: TopluTur, sayi: string): string {
  switch (tur) {
    case 'aday':
      return t('crm:topluIslem.secildi.aday', { sayi });
    case 'firsat':
      return t('crm:topluIslem.secildi.firsat', { sayi });
    case 'kisi':
      return t('crm:topluIslem.secildi.kisi', { sayi });
    case 'kurum':
      return t('crm:topluIslem.secildi.kurum', { sayi });
    case 'gorev':
      return t('crm:topluIslem.secildi.gorev', { sayi });
    case 'talep':
      return t('crm:topluIslem.secildi.talep', { sayi });
  }
}

export function hepsiniSecMetni(t: TFunction, tur: TopluTur, sayi: string): string {
  switch (tur) {
    case 'aday':
      return t('crm:topluIslem.hepsiniSec.aday', { sayi });
    case 'firsat':
      return t('crm:topluIslem.hepsiniSec.firsat', { sayi });
    case 'kisi':
      return t('crm:topluIslem.hepsiniSec.kisi', { sayi });
    case 'kurum':
      return t('crm:topluIslem.hepsiniSec.kurum', { sayi });
    case 'gorev':
      return t('crm:topluIslem.hepsiniSec.gorev', { sayi });
    case 'talep':
      return t('crm:topluIslem.hepsiniSec.talep', { sayi });
  }
}

/** Onaydan önce yazan cümle: kaç kayıt değişir. */
export function onayCumlesi(t: TFunction, tur: TopluTur, sayi: string): string {
  switch (tur) {
    case 'aday':
      return t('crm:topluIslem.onay.aday', { sayi });
    case 'firsat':
      return t('crm:topluIslem.onay.firsat', { sayi });
    case 'kisi':
      return t('crm:topluIslem.onay.kisi', { sayi });
    case 'kurum':
      return t('crm:topluIslem.onay.kurum', { sayi });
    case 'gorev':
      return t('crm:topluIslem.onay.gorev', { sayi });
    case 'talep':
      return t('crm:topluIslem.onay.talep', { sayi });
  }
}

/** Devirde yanlış seçimin sonucunu söyler. Öteki işlemlerde cümle yoktur. */
export function yenidenCumlesi(
  t: TFunction,
  tur: TopluTur,
  islem: TopluIslemAdi | null,
): string | null {
  if (islem !== 'devret') return null;
  return tur === 'talep' ? t('crm:topluIslem.yenidenSorumlu') : t('crm:topluIslem.yenidenDevir');
}

/** Çubuktaki düğmenin adı. */
export function islemAdi(t: TFunction, tur: TopluTur, islem: TopluIslemAdi): string {
  switch (islem) {
    case 'devret':
      return tur === 'talep' ? t('crm:topluIslem.sorumlu') : t('crm:topluIslem.devret');
    case 'durum':
      return t('crm:topluIslem.durum');
    case 'asama':
      return t('crm:topluIslem.asama');
    case 'gun':
      return t('crm:topluIslem.gun');
    case 'tamamla':
      return t('crm:topluIslem.tamamla');
  }
}

export function pencereBasligi(t: TFunction, tur: TopluTur, islem: TopluIslemAdi): string {
  switch (islem) {
    case 'durum':
      return t('crm:topluIslem.durumBaslik');
    case 'asama':
      return t('crm:topluIslem.asamaBaslik');
    case 'gun':
      return t('crm:topluIslem.gunBaslik');
    case 'tamamla':
      return t('crm:topluIslem.tamamlaBaslik');
    case 'devret':
      switch (tur) {
        case 'aday':
          return t('crm:topluIslem.devretBaslik.aday');
        case 'firsat':
          return t('crm:topluIslem.devretBaslik.firsat');
        case 'kisi':
          return t('crm:topluIslem.devretBaslik.kisi');
        case 'kurum':
          return t('crm:topluIslem.devretBaslik.kurum');
        case 'gorev':
          return t('crm:topluIslem.devretBaslik.gorev');
        case 'talep':
          return t('crm:topluIslem.devretBaslik.talep');
      }
  }
}

/** Penceredeki ana düğmenin yazısı. */
export function uygulaMetni(
  t: TFunction,
  tur: TopluTur,
  islem: TopluIslemAdi,
  sayi: string,
): string {
  switch (islem) {
    case 'durum':
      return t('crm:topluIslem.uygula.durum', { sayi });
    case 'asama':
      return t('crm:topluIslem.uygula.asama', { sayi });
    case 'gun':
      return t('crm:topluIslem.uygula.gun', { sayi });
    case 'tamamla':
      return t('crm:topluIslem.uygula.tamamla', { sayi });
    case 'devret':
      switch (tur) {
        case 'aday':
          return t('crm:topluIslem.uygula.devret.aday', { sayi });
        case 'firsat':
          return t('crm:topluIslem.uygula.devret.firsat', { sayi });
        case 'kisi':
          return t('crm:topluIslem.uygula.devret.kisi', { sayi });
        case 'kurum':
          return t('crm:topluIslem.uygula.devret.kurum', { sayi });
        case 'gorev':
          return t('crm:topluIslem.uygula.devret.gorev', { sayi });
        case 'talep':
          return t('crm:topluIslem.uygula.devret.talep', { sayi });
      }
  }
}

/** Devirle birlikte ne olduğunu söyleyen cümle. Adayda ek kayıt geçmez. */
export function devirNotu(t: TFunction, tur: TopluTur): string | null {
  switch (tur) {
    case 'firsat':
      return t('crm:topluIslem.devirNotu.firsat');
    case 'kurum':
      return t('crm:topluIslem.devirNotu.kurum');
    case 'gorev':
      return t('crm:topluIslem.devirNotu.gorev');
    default:
      return null;
  }
}

/** Biten işin sonucu: kaç kayıt değişti ve yeni değer nedir. */
export function sonucCumlesi(
  t: TFunction,
  { kayit_turu: tur, islem, hedef }: Pick<TopluIslem, 'kayit_turu' | 'islem' | 'hedef'>,
  sayi: string,
): string {
  const deger = { sayi, hedef };
  switch (islem) {
    case 'durum':
      return t('crm:topluIslem.sonuc.durum', deger);
    case 'asama':
      return t('crm:topluIslem.sonuc.asama', deger);
    case 'gun':
      return t('crm:topluIslem.sonuc.gun', deger);
    case 'tamamla':
      return t('crm:topluIslem.sonuc.tamamla', deger);
    case 'devret':
      switch (tur) {
        case 'aday':
          return t('crm:topluIslem.sonuc.devret.aday', deger);
        case 'firsat':
          return t('crm:topluIslem.sonuc.devret.firsat', deger);
        case 'kisi':
          return t('crm:topluIslem.sonuc.devret.kisi', deger);
        case 'kurum':
          return t('crm:topluIslem.sonuc.devret.kurum', deger);
        case 'gorev':
          return t('crm:topluIslem.sonuc.devret.gorev', deger);
        case 'talep':
          return t('crm:topluIslem.sonuc.devret.talep', deger);
      }
  }
}
