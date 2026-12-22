import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari } from '@/baglanti/api';
import type { Sema } from '@/baglanti/api';

export type VergiProfili = Sema<'VergiProfiliAyrintisi'>;
export type BelgeTuru = Sema<'BelgeTuru'>;

/** Vergi profillerini sunucudan okur. Hata `ApiHatasi` olarak gelir. */
export function useVergiProfilleriSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.vergiProfilleri(),
    queryFn: async (): Promise<VergiProfili[]> => {
      const { data } = await api.GET('/vergi/profiller');
      return data?.profiller ?? [];
    },
  });
}
