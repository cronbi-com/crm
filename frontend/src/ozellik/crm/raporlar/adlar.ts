import type { TFunction } from 'i18next';
import { tarih } from '@/uygulama/bicim';
import type { Rapor, RaporSuzgeci, TemsilciOlcutu } from '../sorgular';
import type { DonemSecimi } from './useRaporSuzgeci';

/** Dönem seçeneğinin ekrandaki adı. */
export function donemSecimiAdi(t: TFunction, donem: DonemSecimi): string {
  switch (donem) {
    case 'hepsi':
      return t('crm:rapor.suzgec.donemler.hepsi');
    case 'bugun':
      return t('crm:rapor.suzgec.donemler.bugun');
    case 'bu-hafta':
      return t('crm:rapor.suzgec.donemler.bu-hafta');
    case 'gecen-hafta':
      return t('crm:rapor.suzgec.donemler.gecen-hafta');
    case 'bu-ay':
      return t('crm:rapor.suzgec.donemler.bu-ay');
    case 'gecen-ay':
      return t('crm:rapor.suzgec.donemler.gecen-ay');
    case 'aralik':
      return t('crm:rapor.suzgec.donemler.aralik');
  }
}

/** Temsilci sayısının ekrandaki adı. */
export function olcutAdi(t: TFunction, olcut: TemsilciOlcutu): string {
  switch (olcut) {
    case 'arama':
      return t('crm:rapor.temsilci.olcut.arama');
    case 'eposta':
      return t('crm:rapor.temsilci.olcut.eposta');
    case 'gorusme':
      return t('crm:rapor.temsilci.olcut.gorusme');
    case 'biten-gorev':
      return t('crm:rapor.temsilci.olcut.biten-gorev');
    case 'geciken-gorev':
      return t('crm:rapor.temsilci.olcut.geciken-gorev');
    case 'aranmamis-aday':
      return t('crm:rapor.temsilci.olcut.aranmamis-aday');
    case 'acik-firsat':
      return t('crm:rapor.temsilci.olcut.acik-firsat');
    case 'kazanilan-firsat':
      return t('crm:rapor.temsilci.olcut.kazanilan-firsat');
    case 'kaybedilen-firsat':
      return t('crm:rapor.temsilci.olcut.kaybedilen-firsat');
  }
}

/**
 * Ekrandaki sayıların dönemi. Yeni dönem yüklenirken ekranda eski sayılar durur.
 * O arada yanıttaki iki gün yazılır. Böylece eski sayının yanında yeni dönem yazmaz.
 */
export function sayilarinDonemi(
  suzgec: RaporSuzgeci,
  yanitDonemi: Rapor['donem'],
  eskiSayilar: boolean,
): DonemSecimi {
  if (yanitDonemi === null) return 'hepsi';
  return eskiSayilar ? 'aralik' : (suzgec.donem ?? 'aralik');
}

/** Cümlenin başındaki dönem. Örnek: "Bu ay". Kendi tarihlerinde iki gün de yazar. */
export function donemZarfi(t: TFunction, donem: DonemSecimi, aralik: Rapor['donem']): string {
  switch (donem) {
    case 'hepsi':
      return t('crm:rapor.sayiDonemi.zarf.hepsi');
    case 'bugun':
      return t('crm:rapor.sayiDonemi.zarf.bugun');
    case 'bu-hafta':
      return t('crm:rapor.sayiDonemi.zarf.bu-hafta');
    case 'gecen-hafta':
      return t('crm:rapor.sayiDonemi.zarf.gecen-hafta');
    case 'bu-ay':
      return t('crm:rapor.sayiDonemi.zarf.bu-ay');
    case 'gecen-ay':
      return t('crm:rapor.sayiDonemi.zarf.gecen-ay');
    case 'aralik':
      return aralik
        ? t('crm:rapor.sayiDonemi.zarf.aralik', {
            baslangic: tarih(aralik.baslangic),
            bitis: tarih(aralik.bitis),
          })
        : t('crm:rapor.sayiDonemi.zarf.hepsi');
  }
}

/** Sütun başlığındaki dönem. Örnek: "Kazanılan (bu ay)". */
export function donemliBaslik(t: TFunction, ad: string, donem: DonemSecimi): string {
  return t('crm:rapor.sayiDonemi.baslik', { ad, donem: kisaDonem(t, donem) });
}

function kisaDonem(t: TFunction, donem: DonemSecimi): string {
  switch (donem) {
    case 'hepsi':
      return t('crm:rapor.sayiDonemi.kisa.hepsi');
    case 'bugun':
      return t('crm:rapor.sayiDonemi.kisa.bugun');
    case 'bu-hafta':
      return t('crm:rapor.sayiDonemi.kisa.bu-hafta');
    case 'gecen-hafta':
      return t('crm:rapor.sayiDonemi.kisa.gecen-hafta');
    case 'bu-ay':
      return t('crm:rapor.sayiDonemi.kisa.bu-ay');
    case 'gecen-ay':
      return t('crm:rapor.sayiDonemi.kisa.gecen-ay');
    case 'aralik':
      return t('crm:rapor.sayiDonemi.kisa.aralik');
  }
}
