/**
 * Ortaklar ekranlarının TanStack Query kancaları.
 *
 * Bu dosya Model katmanıdır. Ekranlar API'yi yalnız bu kancalarla çağırır.
 * Tutar ve performans cümleleri her zaman sunucudan gelir. Burada hesap yapılmaz.
 */
import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

export type OrtakListeSatiri = Sema<'OrtakListeSatiri'>;
export type OrtakAyrintisi = Sema<'OrtakAyrintisi'>;
export type OrtakMusterisi = OrtakAyrintisi['musteriler'][number];
export type AyToplami = Sema<'AyToplami'>;
export type OrtakDurumu = Sema<'Ortak'>['durum'];
export type OdemeTalebi = Sema<'OdemeTalebi'>;
export type KuralSetiOzeti = Sema<'KuralSetiOzeti'>;
export type KuralSeti = Sema<'KuralSeti'>;

/** openapi-fetch hata yanıtında ApiHatasi fırlatır. Başarılı yanıtta veri her zaman vardır. */
function veri<T>(sonuc: { data?: T }): T {
  if (sonuc.data === undefined) {
    throw new Error('Sunucu boş yanıt döndü.');
  }
  return sonuc.data;
}

/** Ortakları sunucu süzgeçleriyle getirir. Ad ve kod araması ekranda yapılır. */
export function useOrtaklar(tur?: string, durum?: OrtakDurumu) {
  return useQuery({
    queryKey: sorguAnahtari.ortaklar(tur, durum),
    queryFn: async () => veri(await api.GET('/ortaklar', { params: { query: { tur, durum } } })),
  });
}

export function useOrtak(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.ortak(kod),
    queryFn: async () => veri(await api.GET('/ortaklar/{kod}', { params: { path: { kod } } })),
    enabled: kod.length > 0,
  });
}

/** Tür süzgecinin seçenekleri için türleri getirir. */
export function useTurler() {
  return useQuery({
    queryKey: sorguAnahtari.turler(),
    queryFn: async () => veri(await api.GET('/turler')),
  });
}

/** Türün alan şemasını getirir. Alan adları ve seçenek adları bu şemadan okunur. */
export function useOrtakTuruSemasi(tur: string | undefined) {
  return useQuery({
    queryKey: sorguAnahtari.ortakTuruSemasi(tur ?? ''),
    queryFn: async () =>
      veri(await api.GET('/sema/ortak-turu/{tur}', { params: { path: { tur: tur ?? '' } } })),
    enabled: tur !== undefined && tur.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/**
 * Vergi profilinin ekranda yazan adını verir. Örneğin "fatura" kodunun adı "Şirket faturası"dır.
 * Liste okunamazsa ya da kod listede yoksa `okunamadi` doğru olur.
 */
export function useVergiProfiliAdi(kod: string | undefined): {
  ad: string | undefined;
  okunamadi: boolean;
} {
  const sorgu = useQuery({
    queryKey: sorguAnahtari.vergiProfilleri(),
    queryFn: async () => veri(await api.GET('/vergi/profiller')),
    enabled: kod !== undefined,
  });
  const ad = sorgu.data?.profiller.find((p) => p.kod === kod)?.ad;
  return { ad, okunamadi: ad === undefined && (sorgu.isError || sorgu.isSuccess) };
}

/** Ortağın ödeme taleplerini getirir. Ödemeler sekmesi açılınca çalışır. */
export function useOrtakOdemeleri(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.ortakOdemeleri(kod),
    queryFn: async () =>
      veri(await api.GET('/ortaklar/{kod}/odemeler', { params: { path: { kod } } })),
    enabled: kod.length > 0,
  });
}

/** Türün kural sürümlerini getirir. Kurallar sekmesi açılınca çalışır. */
export function useTurKurallari(tur: string) {
  return useQuery({
    queryKey: sorguAnahtari.tur(tur),
    queryFn: async () => veri(await api.GET('/turler/{tur}', { params: { path: { tur } } })),
    enabled: tur.length > 0,
  });
}

/** Bir kural sürümünü bloklarıyla getirir. */
export function useKuralSeti(tur: string, surum: number | undefined) {
  return useQuery({
    queryKey: sorguAnahtari.kuralSeti(tur, surum ?? 0),
    queryFn: async () =>
      veri(
        await api.GET('/turler/{tur}/kurallar/{surum}', {
          params: { path: { tur, surum: surum ?? 0 } },
        }),
      ),
    enabled: tur.length > 0 && surum !== undefined,
  });
}
