import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

export type OdemeTalebiListesi = Sema<'YonetimOdemeTalebiListesi'>;
export type YonetimOdemeTalebi = Sema<'YonetimOdemeTalebi'>;
export type TopluOnaySonucu = Sema<'TopluOnaySonucu'>;
export type TalepDurumu = YonetimOdemeTalebi['durum'];
export type BelgeDurumu = YonetimOdemeTalebi['belge_durumu'];
export type TalepIslemi = Sema<'TalepIslemi'>;

/** Sunucuya giden süzgeç. Yalnız doğrulanmış değerler buraya girer. */
export interface OdemeSuzgeci {
  ay?: string;
  durum?: TalepDurumu;
  belge?: BelgeDurumu;
}

/** Bir ayın ödeme taleplerini süzgeçle getirir. */
export function useOdemeTalepleriSorgusu(suzgec: OdemeSuzgeci) {
  return useQuery({
    queryKey: [
      ...sorguAnahtari.odemeTalepleri(suzgec.ay),
      suzgec.durum ?? null,
      suzgec.belge ?? null,
    ],
    queryFn: async (): Promise<OdemeTalebiListesi> => {
      const { data } = await api.GET('/yonetim/odemeler', {
        params: { query: { ay: suzgec.ay, durum: suzgec.durum, belge: suzgec.belge } },
      });
      if (!data) throw new Error('Ödeme talepleri boş geldi.');
      return data;
    },
  });
}

/** Seçilen talepleri topluca onaylar. Başarıda yönetim ve özet verisi yenilenir. */
export function useTopluOnay() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (nolar: string[]): Promise<TopluOnaySonucu> => {
      const { data } = await api.PATCH('/yonetim/odemeler', { body: { nolar } });
      if (!data) throw new Error('Onay sonucu boş geldi.');
      return data;
    },
    // Hata da olsa yenilenir. Örneğin 409 durumunda ekran sunucunun güncel halini gösterir.
    onSettled: async () => {
      await Promise.all([
        istemci.invalidateQueries({ queryKey: ['yonetim'] }),
        istemci.invalidateQueries({ queryKey: sorguAnahtari.ozet() }),
      ]);
    },
  });
}

/** Tek talebi onaylar ya da bekletir. Başarıda yönetim ve özet verisi yenilenir. */
export function useTalepIslemi() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      no,
      islem,
    }: {
      no: string;
      islem: TalepIslemi;
    }): Promise<YonetimOdemeTalebi> => {
      const { data } = await api.PATCH('/yonetim/odemeler/{no}', {
        params: { path: { no } },
        body: { islem },
      });
      if (!data) throw new Error('Talep yanıtı boş geldi.');
      return data;
    },
    // Hata da olsa yenilenir. Örneğin 409 durumunda ekran sunucunun güncel halini gösterir.
    onSettled: async () => {
      await Promise.all([
        istemci.invalidateQueries({ queryKey: ['yonetim'] }),
        istemci.invalidateQueries({ queryKey: sorguAnahtari.ozet() }),
      ]);
    },
  });
}
