import type { TFunction } from 'i18next';
import type { TemsilciOlcutu } from '../sorgular';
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
  }
}
