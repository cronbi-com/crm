/** Hızlı kaydın sunucudan okuduğu bilgiler. Yazma işleri `baglanti/saha` sırasıyla gider. */
import { useQuery } from '@tanstack/react-query';
import { api, type Sema } from '@/baglanti/api';
import { dolu, type MukerrerKaydi } from '../sorgular';

export type HizliKayitSecenekleri = Sema<'CrmHizliKayitSecenekleri'>;

export function useHizliKayitSecenekleri(etkin = true) {
  return useQuery({
    queryKey: ['crm', 'hizli-kayit'],
    queryFn: async ({ signal }): Promise<HizliKayitSecenekleri> =>
      dolu((await api.GET('/crm/hizli-kayit', { signal })).data),
    enabled: etkin,
  });
}

/** Numaraya ya da e-postaya kayıtlı müşteriler. Yalnız kullanıcının görebildiği kayıtlar gelir. */
export function useKayitliMusteriler(alan: 'telefon' | 'eposta', deger: string | null) {
  return useQuery({
    queryKey: ['crm', 'hizli-kayit', 'kayitli', alan, deger],
    queryFn: async ({ signal }): Promise<MukerrerKaydi[]> =>
      dolu(
        (
          await api.POST('/crm/mukerrer-denetimi', {
            body: { alanlar: { [alan]: deger } },
            signal,
          })
        ).data,
      ).eslesmeler,
    enabled: deger !== null,
    staleTime: 0,
    retry: 1,
  });
}
