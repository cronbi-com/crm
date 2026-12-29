/**
 * Silme, geri alma ve düzeltmenin Model katmanı.
 * Neyin silinebildiğine, neyin birlikte gideceğine ve cümlelere sunucu karar verir.
 */
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';
import { crmYenile, dolu, type FormVerisi, type Hareket, type Not } from '../../sorgular';

export type SilinenTuru = Sema<'CrmSilinenTuru'>;
/** Kendi içinde kalan yazılar. Yanında başka kayıt gitmez, bu yüzden önizlemesi yoktur. */
type TekYazi = 'notlar' | 'hareketler' | 'ozel-alanlar';
type OnizlenenTur = Exclude<SilinenTuru, TekYazi>;

export function onizlenirMi(tur: SilinenTuru): tur is OnizlenenTur {
  return tur !== 'notlar' && tur !== 'hareketler' && tur !== 'ozel-alanlar';
}

export interface SilmeIstegi {
  tur: SilinenTuru;
  kod: string;
  /** Kaydın ekrandaki sürümü. Kayıt bu arada değiştiyse sunucu silmez. */
  surum: string | null;
}

/** Silmeden önce sorulur: ne silinecek, yanında ne gidecek, engel var mı? */
export function useSilmeOnizlemeSorgusu(istek: SilmeIstegi | null) {
  const tur = istek && onizlenirMi(istek.tur) ? istek.tur : null;
  const kod = istek?.kod ?? '';
  return useQuery({
    queryKey: sorguAnahtari.crmSilmeOnizleme(tur ?? '', kod),
    enabled: tur !== null,
    // Önizleme her açılışta yeniden sorulur. Eski sayıyla silme onayı alınmaz.
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Sema<'CrmSilmeOnizlemesi'>> => {
      // Sekiz türün önizleme ucu aynı biçimdedir. Tür adresin içindedir.
      const yol = `/crm/${tur as OnizlenenTur}/{kod}/silme-onizleme` as const;
      const { data } = await api.GET(yol as '/crm/adaylar/{kod}/silme-onizleme', {
        params: { path: { kod } },
        signal,
      });
      return dolu(data);
    },
  });
}

/** Kaydı siler. Ekranı yenilemek çağıranın işidir, çünkü önce silinen kaydın sayfası kapanır. */
export function useKayitSil() {
  return useMutation({
    mutationFn: async ({ tur, kod, surum }: SilmeIstegi): Promise<Sema<'CrmSilmeSonucu'>> => {
      if (tur === 'ozel-alanlar') {
        const { data } = await api.DELETE('/crm/ozel-alanlar/{anahtar}', {
          params: { path: { anahtar: kod } },
        });
        return dolu(data);
      }
      const yol = `/crm/${tur}/{kod}` as const;
      const { data } = await api.DELETE(yol as '/crm/adaylar/{kod}', {
        params: { path: { kod }, query: { surum: surum ?? '' } },
      });
      return dolu(data);
    },
  });
}

/**
 * Silinen kaydı ekrandan düşürür. Önce listeler yenilenir, sonra kaydın kendi sorguları atılır.
 * Kaydın sorgusu yenilenmez. Yenilense kapanmakta olan sayfada bir an "bulunamadı" yazardı.
 */
export async function silineniDusur(istemci: QueryClient, kod: string) {
  await istemci.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'crm' && !queryKey.includes(kod),
  });
  istemci.removeQueries({
    type: 'inactive',
    predicate: ({ queryKey }) =>
      queryKey.includes(kod) || queryKey[0] === sorguAnahtari.crmKayitKomsulari('', '', {})[0],
  });
}

export function useGeriAl() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (silinenKod: string): Promise<Sema<'CrmGeriAlmaSonucu'>> => {
      const { data } = await api.POST('/crm/silinenler/{silinen_kod}/geri-al', {
        params: { path: { silinen_kod: silinenKod } },
      });
      return dolu(data);
    },
    // Listeler beklenmez. Sonuç hemen yazar ve odak sonuca geçer.
    onSettled: () => void crmYenile(istemci),
  });
}

export function useSilinenlerSorgusu(tur: SilinenTuru | null, sayfa: number) {
  return useQuery({
    queryKey: sorguAnahtari.crmSilinenler(tur, sayfa),
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: async ({ signal }): Promise<Sema<'CrmSilinenListesi'>> => {
      const { data } = await api.GET('/crm/silinenler', {
        params: { query: { ...(tur ? { tur } : {}), sayfa } },
        signal,
      });
      return dolu(data);
    },
  });
}

export function useNotDuzelt(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmNotGuncelleme'>): Promise<Not> => {
      const { data } = await api.PATCH('/crm/notlar/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useGorusmeDuzelt() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      surum,
      alanlar,
    }: {
      kod: string;
      surum: string;
      alanlar: FormVerisi;
    }): Promise<Hareket> => {
      const { data } = await api.PATCH('/crm/hareketler/{kod}', {
        params: { path: { kod } },
        // Form sunucunun şemasıyla çizilir ve doğrulanır. Alanların türü bu yüzden kesindir.
        body: { surum, alanlar: alanlar as Sema<'CrmGorusmeGuncelleme'>['alanlar'] },
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}
