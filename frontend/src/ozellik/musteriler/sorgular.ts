import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

export type Musteri = Sema<'Musteri'>;
export type MusteriDurumu = Musteri['durum'];

/** Kullanıcının görebildiği müşterileri getirir. Kapsamı ve süzgeci sunucu uygular. */
export function useMusterilerSorgusu(durum: MusteriDurumu | null, etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.musteriler(durum ?? undefined),
    queryFn: async (): Promise<Musteri[]> => {
      const { data } = await api.GET('/musteriler', {
        params: { query: durum ? { durum } : {} },
      });
      return data?.musteriler ?? [];
    },
    enabled: etkin,
  });
}

export type MusteriAyrintisi = Sema<'MusteriAyrintisi'>;
export type MusteriOrtagi = Sema<'MusteriOrtagi'>;
export type MusteriOdemesi = Sema<'MusteriOdemesi'>;

/** Bir müşteriyi ve onu getiren ortakları getirir. */
export function useMusteriSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.musteri(kod),
    queryFn: async (): Promise<MusteriAyrintisi> => {
      const { data } = await api.GET('/musteriler/{kod}', { params: { path: { kod } } });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data;
    },
    enabled: kod.length > 0,
  });
}

/** Müşterinin bütün ödemelerini tarih sırasıyla getirir. */
export function useMusteriOdemeleriSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.musteriOdemeleri(kod),
    queryFn: async (): Promise<MusteriOdemesi[]> => {
      const { data } = await api.GET('/musteriler/{kod}/odemeler', { params: { path: { kod } } });
      return data?.odemeler ?? [];
    },
    enabled: kod.length > 0,
  });
}

/** Müşterinin CRM kurumu. Eşleşmeyi ve izni sunucu denetler. Eşleşme yoksa `null` gelir. */
export function useMusteriKurumuSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.musteriKurumu(kod),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/musteriler/{kod}/kurum', {
        params: { path: { kod } },
        signal,
      });
      return data?.kurum ?? null;
    },
    enabled: kod.length > 0,
  });
}
