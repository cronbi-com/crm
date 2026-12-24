import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari } from '@/baglanti/api';
import type { Sema } from '@/baglanti/api';

export type VergiProfili = Sema<'VergiProfiliAyrintisi'>;
export type BelgeTuru = Sema<'BelgeTuru'>;

/** Vergi profillerini sunucudan okur. Hata `ApiHatasi` olarak gelir. */
export function useVergiProfilleriSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.vergiProfilleri(),
    // Ön belleği tür ve ortak ekranları da okur. Bu yüzden sunucunun cevabı olduğu gibi saklanır.
    queryFn: async () => {
      const { data } = await api.GET('/vergi/profiller');
      return data ?? { profiller: [] };
    },
    select: (cevap): VergiProfili[] => cevap.profiller,
  });
}
