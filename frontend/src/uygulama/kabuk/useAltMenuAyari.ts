import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useMenuTercihiYaz, type MenuEkrani } from '@/baglanti/api/menuTercihi';
import type { AltMenu } from './gezinme';

/** Alt menü ayarının görünüm modeli. İki yerde aynı ekran durmaz. */
export function useAltMenuAyari(altMenu: AltMenu) {
  const { t } = useTranslation();
  const yazma = useMenuTercihiYaz();
  const [secim, setSecim] = useState(altMenu.secili);

  function sec(yer: 0 | 1, ekran: MenuEkrani) {
    yazma.reset();
    // Öteki yerdeki ekran seçilirse iki ekran yer değiştirir.
    setSecim((eski) => {
      const oteki = eski[1 - yer] === ekran ? eski[yer] : eski[1 - yer];
      return (yer === 0 ? [ekran, oteki] : [oteki, ekran]) as typeof eski;
    });
  }

  return {
    secim,
    sec,
    kaydet: () => yazma.mutate({ sekmeler: [...secim], surum: altMenu.surum }),
    kaydediliyor: yazma.isPending,
    kaydedildi: yazma.isSuccess,
    hata: yazma.error
      ? yazma.error instanceof ApiHatasi
        ? yazma.error.message
        : t('ortak:altMenu.hata')
      : null,
  };
}
