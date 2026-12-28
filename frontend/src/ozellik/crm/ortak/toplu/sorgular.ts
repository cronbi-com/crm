/** Toplu işlemin istekleri. İşi ve kayıt başına sonucu sunucu verir. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api, ApiHatasi } from '@/baglanti/api';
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

/**
 * Süren işi izler. İş bitince listeler ve sonuç yeniden okunur.
 * Okuma başarısızsa izleme durur. Ekran bunu söyler ve kullanıcı yeniden dener.
 */
export function useTopluIslemIzle(is: TopluIslem) {
  const istemci = useQueryClient();
  const suruyor = suruyorMu(is);
  const sorgu = useQuery({
    queryKey: ['crm-toplu-islem', is.kod],
    queryFn: async ({ signal }): Promise<TopluIslem> => {
      const { data: yeni } = await api.GET('/crm/toplu-islemler/{kod}', {
        params: { path: { kod: is.kod } },
        signal,
      });
      return yeni ?? is;
    },
    enabled: suruyor,
    initialData: is,
    refetchInterval: ({ state: { data, status } }) =>
      status === 'error' || !data || !suruyorMu(data) ? false : OKUMA_ARALIGI,
  });
  const son = suruyor ? sorgu.data : is;
  const bitti = suruyor && !suruyorMu(son);
  useEffect(() => {
    if (bitti) void istemci.invalidateQueries({ queryKey: ['crm'] });
  }, [bitti, istemci]);
  return {
    son,
    okunamadi: suruyor && !bitti && (sorgu.isError || sorgu.fetchStatus === 'paused'),
    okunuyor: sorgu.isFetching,
    yenidenOku: () => void sorgu.refetch(),
  };
}

/** 100 kayıt aynı istekte değişir. Sunucuya öteki yazmalardan daha uzun süre verilir. */
const TOPLU_SURE_MS = 90_000;
/** Aradaki sunucu yanıtı kesti. İşi yapan sunucu sürdürmüş olabilir. */
const YANITSIZ = new Set([408, 502, 504]);

/** Yanıt gelmedi. İşin yapılıp yapılmadığı bilinmez. */
export const sonucBilinmiyorMu = (hata: unknown): boolean =>
  hata !== null && (!(hata instanceof ApiHatasi) || YANITSIZ.has(hata.durum));

export function useTopluBaslat() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: TopluIstek) =>
      (
        await api.POST('/crm/toplu-islemler', {
          body: istek,
          signal: AbortSignal.timeout(TOPLU_SURE_MS),
        })
      ).data,
    // Sonuç hemen çizilir, listeler arkadan yenilenir. Sunucu yalnız son işi saklar.
    onSuccess: (is) => {
      if (is) istemci.setQueryData<TopluIslem[]>(ANAHTAR, [is]);
    },
    // Hata olsa da listeler yenilenir. Böylece eski sayı ve eski sürüm kalmaz.
    onSettled: () => void istemci.invalidateQueries({ queryKey: ['crm'] }),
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
