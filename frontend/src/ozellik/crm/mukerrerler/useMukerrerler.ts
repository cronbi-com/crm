/** "Mükerrer kayıtlar" sayfasının ViewModel kancası. Seçilen tür adreste durur. */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import type { UzakListe } from '../ortak/useSayfalama';
import { useIzinler } from '../ortak/useIzinler';
import { useMukerrerlerSorgusu, type KayitCifti, type MukerrerTuru } from './sorgular';

const TURLER: readonly MukerrerTuru[] = ['aday', 'kisi', 'kurum'];
export const HEPSI = 'hepsi';

/** Türün adı ve grup sayısı. Her anahtar açık yazılır. */
function sekmeAdi(t: TFunction, tur: MukerrerTuru, adet: number): string {
  const d = { sayi: sayi(adet) };
  switch (tur) {
    case 'aday':
      return t('crm:mukerrer.sekme.aday', d);
    case 'kisi':
      return t('crm:mukerrer.sekme.kisi', d);
    case 'kurum':
      return t('crm:mukerrer.sekme.kurum', d);
  }
}

export function useMukerrerler() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const izin = useIzinler();
  const tur = TURLER.find((x) => x === arama.tur);
  const sorgu = useMukerrerlerSorgusu(tur);
  const [cift, setCift] = useState<KayitCifti | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const sayfalar = sorgu.data?.pages;
  const turler = (sayfalar?.[0]?.turler ?? []).filter((x) => x.sayi > 0 || x.kod === tur);

  const uzak: UzakListe = {
    toplam: sayfalar?.[0]?.sayfalama?.toplam ?? 0,
    getir: () => {
      if (sorgu.hasNextPage && !sorgu.isFetchingNextPage) void sorgu.fetchNextPage();
    },
    hata: sorgu.isFetchNextPageError,
  };

  return {
    sorgu: {
      data: sayfalar?.flatMap((sayfa) => sayfa.gruplar),
      isPending: sorgu.isPending,
      error: sorgu.error,
      refetch: sorgu.refetch,
    },
    uzak,
    tur: tur ?? HEPSI,
    turSec: (yeni: string) =>
      void gezin({
        to: '/crm/mukerrerler',
        search: TURLER.some((x) => x === yeni) ? { tur: yeni } : {},
      }),
    /** Tek türde grup varsa sekme çizilmez. */
    sekmeler:
      turler.length > 1 || tur
        ? [
            {
              value: HEPSI,
              label: t('crm:mukerrer.sekme.hepsi', {
                sayi: sayi(turler.reduce((toplam, x) => toplam + x.sayi, 0)),
              }),
            },
            ...turler.map((x) => ({ value: x.kod, label: sekmeAdi(t, x.kod, x.sayi) })),
          ]
        : [],
    birlestirebilir: izin.birlestirebilir,
    yalnizGorur: izin.hazir && !izin.birlestirebilir,
    cift,
    karsilastir: (yeni: KayitCifti) => {
      setSonuc(null);
      setCift(yeni);
    },
    kapat: () => setCift(null),
    bitti: () => {
      setCift(null);
      setSonuc(t('crm:mukerrer.birlesti'));
    },
    sonuc,
  };
}
