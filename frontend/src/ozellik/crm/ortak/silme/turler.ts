import type { TFunction } from 'i18next';
import type { SilinenTuru } from './sorgular';

/** Kaydın kendi sayfasının adresi. Kendi sayfası olmayan türde `null` döner. */
export function kayitSayfasi(tur: SilinenTuru, kod: string): string | null {
  switch (tur) {
    case 'adaylar':
    case 'firsatlar':
    case 'kisiler':
    case 'kurumlar':
    case 'teklifler':
      return `/crm/${tur}/${kod}`;
    case 'destek/talepler':
      return `/crm/destek/${kod}`;
    default:
      return null;
  }
}

/** Kayıt silinince açılan liste. */
export function listeSayfasi(tur: SilinenTuru): string {
  switch (tur) {
    case 'destek/talepler':
      return '/crm/destek';
    case 'teklifler':
      return '/crm/firsatlar';
    default:
      return `/crm/${tur}`;
  }
}

/** "Adayı silin" gibi tam ad. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
export function silmeAdi(t: TFunction, tur: SilinenTuru): string {
  switch (tur) {
    case 'adaylar':
      return t('crm:silme.ad.aday');
    case 'firsatlar':
      return t('crm:silme.ad.firsat');
    case 'kisiler':
      return t('crm:silme.ad.kisi');
    case 'kurumlar':
      return t('crm:silme.ad.kurum');
    case 'gorevler':
      return t('crm:silme.ad.gorev');
    case 'teklifler':
      return t('crm:silme.ad.teklif');
    case 'urunler':
      return t('crm:silme.ad.urun');
    case 'destek/talepler':
      return t('crm:silme.ad.talep');
    case 'notlar':
      return t('crm:silme.ad.not');
    case 'hareketler':
      return t('crm:silme.ad.gorusme');
    case 'ozel-alanlar':
      return t('crm:silme.ad.ozelAlan');
  }
}

/**
 * Listedeki adayın düzenleme engeli. Fırsata dönüşen aday düzenlenmez ve satır nedenini söyler.
 * Öteki adayda `undefined` döner ve kaydın kendi sayfası formla açılır.
 */
export const adayDuzenleme = (
  t: TFunction,
  { durum }: { durum: string },
): { engel: string } | undefined =>
  durum === 'donustu' ? { engel: t('crm:aday.donusenDuzenlenmez') } : undefined;
