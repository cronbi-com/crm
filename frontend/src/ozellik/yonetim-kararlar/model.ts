import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';
import type { TaslakBagi } from '@/baglanti/api/taslaklar';

export type Karar = Sema<'Karar'>;
export type KararListesi = Sema<'KararListesi'>;
export type KararSecimi = 'onayla' | 'reddet';

async function kararlariGetir(): Promise<KararListesi> {
  const { data } = await api.GET('/yonetim/kararlar');
  if (!data) throw new Error('Karar listesi boş geldi.');
  return data;
}

/** Karar kuyruğu. `etkin` yanlışsa istek gitmez. */
export function useKararListesi({ etkin = true }: { etkin?: boolean } = {}) {
  return useQuery({
    queryKey: sorguAnahtari.kararlar(),
    queryFn: kararlariGetir,
    enabled: etkin,
  });
}

/**
 * Kararı onaylar ya da reddeder. Başarıdan sonra yönetim ve özet sorguları yenilenir.
 * Cevap bir asistan taslağından geliyorsa `taslak` bağı gider. Taslak değiştiyse sunucu 409 döner.
 */
export function useKararSec() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      no,
      secim,
      taslak,
    }: {
      no: string;
      secim: KararSecimi;
      taslak?: TaslakBagi;
    }) => {
      const { data } = await api.PATCH('/yonetim/kararlar', {
        body: taslak ? { no, secim, taslak } : { no, secim },
      });
      if (!data) throw new Error('Karar yanıtı boş geldi.');
      return data;
    },
    // Hata da olsa yenilenir. Örneğin 409 durumunda ekran sunucunun güncel halini gösterir.
    onSettled: async () => {
      await Promise.all([
        istemci.invalidateQueries({ queryKey: ['yonetim'] }),
        istemci.invalidateQueries({ queryKey: ['ozet'] }),
      ]);
    },
  });
}
