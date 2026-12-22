/**
 * Düz cümleyle süzgeç uçlarının kancası (sözleşme C4).
 *
 * Ekranlar bu kancayı katalogdaki `AkilliSuzgec` parçasına bağlar.
 * Katalog API'yi tanımaz. Bu yüzden çözümleme işlevi ve öneriler parçaya özellik olarak verilir.
 */
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from './istemci';
import { sorguAnahtari } from './sorgular';
import type { components } from './tipler';

export type SuzgecEkrani = components['schemas']['SuzgecEkrani'];
export type SuzgecCozumu = components['schemas']['SuzgecCozumu'];

/** Öneriler sık değişmez. Ekran açıkken yeniden sorulmaz. */
const ONERI_TAZELIGI = 5 * 60 * 1000;

export function useSuzgecBaglantisi(ekran: SuzgecEkrani, etkin = true) {
  const oneriler = useQuery({
    queryKey: sorguAnahtari.suzgecOnerileri(ekran),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/suzgec/oneriler', {
        params: { query: { ekran } },
        signal,
      });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data.oneriler.map((o) => o.cumle);
    },
    enabled: etkin,
    staleTime: ONERI_TAZELIGI,
  });

  /** Cümleyi sunucuya gönderir. İptal sinyali gelirse istek durur. */
  const cozumle = useCallback(
    async (cumle: string, signal?: AbortSignal): Promise<SuzgecCozumu> => {
      const { data } = await api.POST('/suzgec/cozumle', { body: { ekran, cumle }, signal });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data;
    },
    [ekran],
  );

  return { oneriler: oneriler.data ?? [], cozumle };
}
