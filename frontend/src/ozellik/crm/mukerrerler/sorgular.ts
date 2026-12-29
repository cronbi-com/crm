/** Mükerrer kayıtların sunucu istekleri. İki kaydı birleştirme isteği `../sorgular` dosyasındadır. */
import { queryOptions, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

export type MukerrerTuru = Sema<'CrmMukerrerTuru'>;
export type MukerrerListesi = Sema<'CrmMukerrerListesi'>;
export type MukerrerGrubu = Sema<'CrmMukerrerGrubu'>;
export type Karsilastirma = Sema<'CrmKarsilastirma'>;
export type KarsilastirmaAlani = Sema<'CrmKarsilastirmaAlani'>;
export type KarsilastirilanKayit = Sema<'CrmKarsilastirilanKayit'>;

/** Karşılaştırılacak iki kayıt. İlk kayıt grubun en eski kaydıdır. */
export interface KayitCifti {
  tur: MukerrerTuru;
  bir: string;
  iki: string;
}

export const GRUP_PARCASI = 24;

export function useMukerrerlerSorgusu(tur: MukerrerTuru | undefined) {
  return useInfiniteQuery({
    queryKey: [...sorguAnahtari.crmMukerrerler(), tur ?? null],
    queryFn: async ({ pageParam, signal }): Promise<MukerrerListesi> => {
      const { data } = await api.GET('/crm/mukerrerler', {
        params: {
          query: { ...(tur ? { tur } : {}), sayfa: pageParam, sayfa_boyutu: GRUP_PARCASI },
        },
        signal,
      });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data;
    },
    initialPageParam: 1,
    getNextPageParam: ({ sayfalama }) =>
      sayfalama && sayfalama.sayfa < sayfalama.sayfa_sayisi ? sayfalama.sayfa + 1 : undefined,
  });
}

/** İki kaydın karşılaştırması. Her açılışta yeniden okunur: kayıtlar bu arada değişmiş olabilir. */
export function useKarsilastirmaSorgusu({ tur, bir, iki }: KayitCifti) {
  return useQuery({
    queryKey: sorguAnahtari.crmKarsilastirma(tur, bir, iki),
    queryFn: async ({ signal }): Promise<Karsilastirma> => {
      const { data } = await api.GET('/crm/mukerrerler/karsilastir', {
        params: { query: { kayit_turu: tur, bir, iki } },
        signal,
      });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data;
    },
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export type BenzerIstegi = Sema<'CrmBenzerKarsilastirmaIstegi'>;
export type BenzerKarsilastirma = Sema<'CrmBenzerKarsilastirma'>;
export type BirlestirmeSonucu = Sema<'CrmBirlestirmeSonucu'>;

/**
 * Formun benzer kayıtla karşılaştırması. Uyarı çıkmadan önce yüklenir, sonra kendiliğinden yenilenmez.
 * Formun değerleri anahtardadır: başka değerlerin karşılaştırması bu forma kullanılmaz.
 */
export const benzerKarsilastirmaSecenekleri = (istek: BenzerIstegi) =>
  queryOptions({
    queryKey: sorguAnahtari.crmBenzerKarsilastirma(istek),
    queryFn: async ({ signal }): Promise<BenzerKarsilastirma> => {
      const { data } = await api.POST('/crm/benzer/karsilastir', { body: istek, signal });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data;
    },
    // Bağlantı yokken istek bekletilmez, hemen hata verir. Form bekleyen isteğe kilitlenmez.
    networkMode: 'always',
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // Başka bir formun karşılaştırması ekranda kalmaz.
    placeholderData: undefined,
  });

/** Formu benzer kayıtla birleştirir. Ekranı birleştirmeden sonra çağıran yeniler. */
export function useBenzerBirlestir() {
  return useMutation({
    networkMode: 'always',
    mutationFn: async (istek: Sema<'CrmBenzerBirlestirmeIstegi'>): Promise<BirlestirmeSonucu> => {
      const { data } = await api.POST('/crm/benzer/birlestir', { body: istek });
      if (!data) throw new Error('Sunucu boş yanıt döndü.');
      return data;
    },
  });
}
