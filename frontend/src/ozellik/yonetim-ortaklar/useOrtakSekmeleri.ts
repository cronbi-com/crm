/**
 * Ortak ayrıntısındaki tembel sekmelerin ViewModel kancaları.
 *
 * Her kanca yalnız sekmesi açılınca çağrılır. Böylece sorgu da yalnız o zaman gider.
 * Tutarlar ve kural metinleri sunucudan gelir. Burada hesap yapılmaz.
 * Talepleri ve blokları saymak yalnız gösterim işidir.
 */
import { ApiHatasi } from '@/baglanti/api';
import {
  useKuralSeti,
  useOrtakOdemeleri,
  useTurKurallari,
  type KuralSeti,
  type KuralSetiOzeti,
  type OdemeTalebi,
} from './sorgular';

export type SekmeDurumu = 'yukleniyor' | 'yasak' | 'hata' | 'hazir';

/** Adreste duran sekme adları. İlk sekme adrese yazılmaz. */
export const SEKMELER = ['ozet', 'musteriler', 'odemeler', 'kurallar'] as const;
export type SekmeAdi = (typeof SEKMELER)[number];

export function sekmeOku(deger: unknown): SekmeAdi {
  return typeof deger === 'string' && (SEKMELER as readonly string[]).includes(deger)
    ? (deger as SekmeAdi)
    : 'ozet';
}

function sorguDurumu(sorgu: { isPending: boolean; isError: boolean; error: unknown }) {
  const hata = sorgu.error;
  const durum: SekmeDurumu = sorgu.isPending
    ? 'yukleniyor'
    : hata instanceof ApiHatasi && hata.durum === 403
      ? 'yasak'
      : sorgu.isError
        ? 'hata'
        : 'hazir';
  return { durum, hataMesaji: hata instanceof ApiHatasi ? hata.mesaj : undefined };
}

/** Ödemeler sekmesi: ortağın ödeme talepleri. Yeni ay öncedir. */
export function useOrtakOdemeSekmesi(kod: string) {
  const sorgu = useOrtakOdemeleri(kod);
  const talepler: OdemeTalebi[] = sorgu.data?.odeme_talepleri ?? [];
  return {
    ...sorguDurumu(sorgu),
    tekrarDene: () => void sorgu.refetch(),
    talepler,
    sayi: talepler.length,
    bekleyenSayisi: talepler.filter((t) => t.durum === 'bekliyor').length,
  };
}

/**
 * Kurallar sekmesi: ortağın türünde yürürlükteki kural sürümü ve blokları.
 * Yürürlükte sürüm yoksa en yeni onaylı sürüm de gösterilmez. Ekran bunu açıkça söyler.
 */
export function useOrtakKuralSekmesi(tur: string) {
  const turSorgusu = useTurKurallari(tur);
  const surumler: KuralSetiOzeti[] = turSorgusu.data?.kural_setleri ?? [];
  const yururlukte = surumler.find((s) => s.durum === 'yururlukte');
  const kuralSorgusu = useKuralSeti(tur, yururlukte?.surum);
  const kural: KuralSeti | undefined = kuralSorgusu.data;

  const turDurumu = sorguDurumu(turSorgusu);
  const kuralDurumu = yururlukte ? sorguDurumu(kuralSorgusu) : turDurumu;
  const durum = turDurumu.durum !== 'hazir' ? turDurumu : kuralDurumu;

  return {
    ...durum,
    tekrarDene: () => {
      void turSorgusu.refetch();
      if (yururlukte) void kuralSorgusu.refetch();
    },
    turAdi: turSorgusu.data?.tur.ad,
    yururlukte,
    kural,
    surumSayisi: surumler.length,
  };
}

export type OrtakOdemeSekmesiModeli = ReturnType<typeof useOrtakOdemeSekmesi>;
export type OrtakKuralSekmesiModeli = ReturnType<typeof useOrtakKuralSekmesi>;
