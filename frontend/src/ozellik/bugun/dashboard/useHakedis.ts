import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import type { AiBaglami } from '@/katalog/ai';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { ay } from '@/uygulama/bicim';
import { kayitAi } from '../ortak/ai';
import { baglantiCoz, type BaglantiModeli } from '../ortak/baglanti';
import { satirModeli, type SatirModeli } from '../ortak/satir';
import { gostergeModeli, type GostergeModeli } from './gosterge';
import { grafikModeli, type GrafikModeli } from './grafik';
import { useHakedisSorgusu, type Donem } from './model';

/**
 * Dashboard sayfasındaki "Hakediş" bölümünün görünüm modeli.
 *
 * Bölüm dönemin bittiği ayı gösterir. Rol yalnız sunucunun gönderdiği parçaları görür.
 * Ortak kendi hakedişini, yönetim ekibi şirketin ayını alır. Bu kanca hesap yapmaz.
 */
export interface KapanisModeli {
  etiket: EtiketDurumu;
  durumAdi: string;
  cumle: string;
  baglanti: BaglantiModeli | null;
}

export interface KararlarModeli {
  cumle: string;
  satirlar: SatirModeli[];
  fazlasi: string | null;
  tumu: BaglantiModeli | null;
}

export type HakedisModeli =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | {
      durum: 'hazir';
      baslik: string;
      /** "Kasım 2026" biçiminde ay. */
      ayAdi: string;
      cumle: string;
      /** Bölümün yapay zekâ bağlamı: ayın kapanışı ya da ortağın hakediş ayı. */
      ai?: AiBaglami;
      rakamlar: GostergeModeli[];
      dagilim: GrafikModeli | null;
      kapanis: KapanisModeli | null;
      kararlar: KararlarModeli | null;
    };

const KAPANIS_ETIKETI: Record<Sema<'AyKapanisiDurumu'>, EtiketDurumu> = {
  acik: 'acik',
  on_kapanis: 'on-kapanis',
  onayli: 'onayli',
  odeme_talebi_acildi: 'kapandi',
};

export function useHakedis(donem: Donem): HakedisModeli {
  const { t } = useTranslation();
  const sorgu = useHakedisSorgusu(donem);
  const veri = sorgu.data;
  // Grafik seçeneği yalnız veri değişince yeniden kurulur.
  const dagilim = useMemo(() => (veri?.dagilim ? grafikModeli(veri.dagilim) : null), [veri]);
  // Hata yalnız gösterilecek veri yoksa çizilir. Arka plandaki yenileme hatası eldeki içeriği silmez.
  if (!veri) {
    return sorgu.isError
      ? { durum: 'hata', tekrarDene: () => void sorgu.refetch() }
      : { durum: 'yukleniyor' };
  }
  return {
    durum: 'hazir',
    baslik: veri.baslik,
    ayAdi: ay(veri.ay),
    cumle: veri.cumle,
    ai: kayitAi(veri.kayit, `${veri.baslik}, ${ay(veri.ay)}`),
    rakamlar: veri.rakamlar.map(gostergeModeli),
    dagilim,
    kapanis: veri.kapanis
      ? {
          etiket: KAPANIS_ETIKETI[veri.kapanis.durum],
          durumAdi: veri.kapanis.durum_adi,
          cumle: veri.kapanis.cumle,
          baglanti: baglantiCoz(veri.kapanis.baglanti),
        }
      : null,
    kararlar: veri.kararlar
      ? {
          cumle: veri.kararlar.cumle,
          satirlar: veri.kararlar.satirlar.map((satir) => satirModeli(satir, t, false)),
          fazlasi: veri.kararlar.fazlasi_cumlesi,
          tumu: baglantiCoz(veri.kararlar.tumu),
        }
      : null,
  };
}
