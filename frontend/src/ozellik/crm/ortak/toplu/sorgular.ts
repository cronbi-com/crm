/** Toplu işlemin istekleri. İşi ve kayıt başına sonucu sunucu verir. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '@/baglanti/api';
import type { components } from '@/baglanti/api/tipler';
import { CRM_KIPI } from '@/baglanti/kip';

type Sema<K extends keyof components['schemas']> = components['schemas'][K];
export type TopluIslem = Sema<'CrmTopluIslem'>;
export type TopluIstek = Sema<'CrmTopluIslemIstegi'>;
export type TopluTur = TopluIslem['kayit_turu'];

const ANAHTAR = ['crm', 'toplu-islemler'] as const;
/** Süren işin okunma aralığı, milisaniye. */
const OKUMA_ARALIGI = 2000;

export const suruyorMu = (is: TopluIslem) => is.durum === 'sirada' || is.durum === 'suruyor';

export function useTopluIslemlerSorgusu(etkin: boolean) {
  return useQuery({
    queryKey: ANAHTAR,
    queryFn: async ({ signal }): Promise<TopluIslem[]> => {
      const { data } = await api.GET('/crm/toplu-islemler', { signal });
      return data?.islemler ?? [];
    },
    enabled: etkin && !CRM_KIPI,
  });
}

/** Süren işi izler. İş bitince listeler ve sonuç yeniden okunur. */
export function useTopluIslemIzle(is: TopluIslem): TopluIslem {
  const istemci = useQueryClient();
  const suruyor = suruyorMu(is);
  const { data } = useQuery({
    queryKey: ['crm-toplu-islem', is.kod],
    queryFn: async ({ signal }): Promise<TopluIslem> => {
      const { data: yeni } = await api.GET('/crm/toplu-islemler/{kod}', {
        params: { path: { kod: is.kod } },
        signal,
      });
      return yeni ?? is;
    },
    enabled: suruyor,
    refetchInterval: (sorgu) =>
      sorgu.state.data && !suruyorMu(sorgu.state.data) ? false : OKUMA_ARALIGI,
  });
  const son = suruyor ? (data ?? is) : is;
  const bitti = suruyor && !suruyorMu(son);
  useEffect(() => {
    if (bitti) void istemci.invalidateQueries({ queryKey: ['crm'] });
  }, [bitti, istemci]);
  return son;
}

export function useTopluBaslat() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: TopluIstek) =>
      (await api.POST('/crm/toplu-islemler', { body: istek })).data,
    // Hata olsa da listeler yenilenir. Böylece eski sayı ve eski sürüm kalmaz.
    onSettled: () => istemci.invalidateQueries({ queryKey: ['crm'] }),
  });
}

export function useTopluKapat() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (kod: string) =>
      (await api.POST('/crm/toplu-islemler/{kod}/kapat', { params: { path: { kod } } })).data,
    onSuccess: (yeni) => {
      if (yeni) istemci.setQueryData([...ANAHTAR], yeni.islemler);
    },
  });
}
