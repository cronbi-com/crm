import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

export type Baglanti = Sema<'Baglanti'>;

/** Kullanıcının görebildiği bağlantıları getirir. Kapsamı sunucu belirler. */
export function useBaglantilarSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.baglantilar(),
    queryFn: async (): Promise<Baglanti[]> => {
      const { data } = await api.GET('/baglantilar');
      return data?.baglantilar ?? [];
    },
  });
}

export type BaglantiHunisi = Sema<'BaglantiHunisi'>;
export type HuniAdimi = Sema<'HuniAdimi'>;

/** Bağlantıların hunisi. Sayılar, kayıplar ve oranlar sunucudan gelir. */
export function useBaglantiHunisiSorgusu() {
  return useQuery({
    queryKey: [...sorguAnahtari.baglantilar(), 'huni'] as const,
    queryFn: async (): Promise<BaglantiHunisi> => {
      const { data } = await api.GET('/baglantilar/huni');
      if (!data) throw new Error('Huni bilgisi boş geldi.');
      return data;
    },
  });
}
