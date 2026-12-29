import { useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../model';
import { bildirimiKapat, pencereleriKapat, useSilmeDurumu, type SilmeBildirimi } from './depo';
import { useGeriAl } from './sorgular';
import { kayitSayfasi } from './turler';

/** Son silmenin sonucu ve geri alma. Bildirim yalnız silmenin bittiği sayfada durur. */
export function useSilmeBildirimi() {
  const { t } = useTranslation();
  const { bildirim } = useSilmeDurumu();
  const yol = useRouterState({ select: (durum) => durum.location.pathname });
  const geriAlma = useGeriAl();
  const [geri, setGeri] = useState<{
    kaynak: SilmeBildirimi;
    adres: string | null;
    cumle?: string | undefined;
  } | null>(null);
  const [hata, setHata] = useState<{ kaynak: SilmeBildirimi; cumle: string } | null>(null);

  useEffect(() => pencereleriKapat, [yol]);

  const gorunen = bildirim?.yol === yol ? bildirim : null;
  const geldi = gorunen !== null && geri?.kaynak === gorunen;

  async function geriAl() {
    if (!gorunen?.silinenKod || geriAlma.isPending) return;
    setHata(null);
    try {
      const { tur, kod, cumle } = await geriAlma.mutateAsync(gorunen.silinenKod);
      setGeri({ kaynak: gorunen, adres: kayitSayfasi(tur, kod), cumle });
    } catch (h) {
      setHata({ kaynak: gorunen, cumle: hataMesaji(h) ?? t('crm:durum.islemHatasi') });
    }
  }

  return {
    bildirim: gorunen,
    cumle: gorunen
      ? geldi
        ? (geri?.cumle ?? t('crm:silme.geldi', { ad: gorunen.ad }))
        : t('crm:silme.silindi', { ad: gorunen.ad })
      : '',
    /** Kayıt geri geldiyse doğrudur. */
    geldi,
    hata: gorunen && hata?.kaynak === gorunen ? hata.cumle : null,
    kayitAdresi: geldi ? (geri?.adres ?? null) : null,
    geriAlinabilir: !geldi && gorunen !== null && gorunen.silinenKod !== null,
    geriAl: () => void geriAl(),
    bekliyor: geriAlma.isPending,
    kapat: bildirimiKapat,
  };
}
