import type { TFunction } from 'i18next';
import type { Sema } from '@/baglanti/api';

/** Rolün ekranda görünen adı. Ortak rol adları `ortak` çevirisinden gelir. */
export function rolAdi(rol: Sema<'Rol'>, t: TFunction): string {
  switch (rol) {
    case 'sahip':
      return t('ortak:roller.sahip');
    case 'muhasebe':
      return t('ortak:roller.muhasebe');
    case 'operasyon':
      return t('ortak:roller.operasyon');
    case 'destek':
      return t('ortak:roller.destek');
    case 'ag-lideri':
      return t('ortak:roller.agLideri');
    case 'ortak':
      return t('ortak:roller.ortak');
  }
}

/** Belge türünü düz bir cümleyle anlatır. */
export function belgeCumlesi(belge: Sema<'BelgeTuru'>, t: TFunction): string {
  switch (belge) {
    case 'fatura':
      return t('profil:vergi.belge.fatura');
    case 'serbest_meslek_makbuzu':
      return t('profil:vergi.belge.serbestMeslekMakbuzu');
    case 'gider_pusulasi':
      return t('profil:vergi.belge.giderPusulasi');
    case 'bordro':
      return t('profil:vergi.belge.bordro');
    case 'yok':
      return t('profil:vergi.belge.yok');
  }
}
