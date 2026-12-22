/**
 * Ortak türleri, kural sürümleri ve senaryo uçlarının TanStack Query kancaları.
 *
 * Bu dosya Model katmanıdır. Ekranlar API'yi yalnız bu kancalarla çağırır.
 * Tutar ve anlatım her zaman sunucudan gelir. Burada hesap yapılmaz.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema, type operations } from '@/baglanti/api';

export type OrtakTuru = Sema<'OrtakTuru'>;
export type OrtakTuruListesi = Sema<'OrtakTuruListesi'>;
export type OrtakTuruAyrintisi = Sema<'OrtakTuruAyrintisi'>;
export type KuralSeti = Sema<'KuralSeti'>;
export type KuralSetiOzeti = Sema<'KuralSetiOzeti'>;
export type KuralBlogu = Sema<'KuralBlogu'>;
export type KuralBloguTanimi = Sema<'KuralBloguTanimi'>;
export type KuralBloguTuru = Sema<'KuralBloguTuru'>;
export type Senaryo = Sema<'Senaryo'>;
export type VergiProfili = Sema<'VergiProfili'>;
export type KuralMatrisi = Sema<'KuralMatrisi'>;
export type KuralMatrisiTuru = Sema<'KuralMatrisiTuru'>;
export type KademeTablosu = Sema<'KademeTablosu'>;

/**
 * Blok ve tür tablosunun sorgu anahtarı.
 * Anahtar bu özelliğe aittir. Kural değişince aşağıdaki kancalar tabloyu tazeler.
 */
export const KURAL_MATRISI_ANAHTARI = ['kural-matrisi'] as const;

/** Yeni tür isteğinin gövdesi. */
export type YeniTurIstegi = operations['turEkle']['requestBody']['content']['application/json'];
/** Taslak kaydetme isteğinin gövdesi. */
export type TaslakIstegi =
  operations['kuralTaslagiKaydet']['requestBody']['content']['application/json'];

/** openapi-fetch hata yanıtında ApiHatasi fırlatır. Başarılı yanıtta veri her zaman vardır. */
function veri<T>(sonuc: { data?: T }): T {
  if (sonuc.data === undefined) {
    throw new Error('Sunucu boş yanıt döndü.');
  }
  return sonuc.data;
}

export function useTurler() {
  return useQuery({
    queryKey: sorguAnahtari.turler(),
    queryFn: async () => veri(await api.GET('/turler')),
  });
}

export function useTur(tur: string) {
  return useQuery({
    queryKey: sorguAnahtari.tur(tur),
    queryFn: async () => veri(await api.GET('/turler/{tur}', { params: { path: { tur } } })),
  });
}

export function useKuralSeti(tur: string, surum: number) {
  return useQuery({
    queryKey: sorguAnahtari.kuralSeti(tur, surum),
    queryFn: async () =>
      veri(await api.GET('/turler/{tur}/kurallar/{surum}', { params: { path: { tur, surum } } })),
    enabled: Number.isInteger(surum) && surum > 0,
  });
}

/** Her türün geçerli kuralında hangi blokların olduğunu getirir. */
export function useKuralMatrisi() {
  return useQuery({
    queryKey: KURAL_MATRISI_ANAHTARI,
    queryFn: async () => veri(await api.GET('/kural-matrisi')),
  });
}

export function useKuralBloklari() {
  return useQuery({
    queryKey: sorguAnahtari.kuralBloklari(),
    queryFn: async () => veri(await api.GET('/kural-bloklari')),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useVergiProfilleri() {
  return useQuery({
    queryKey: sorguAnahtari.vergiProfilleri(),
    queryFn: async () => veri(await api.GET('/vergi/profiller')),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Yeni tür ekler. Başarılı olunca tür listesi yenilenir. */
export function useTurEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (govde: YeniTurIstegi) => veri(await api.POST('/turler', { body: govde })),
    onSuccess: async (sonuc) => {
      istemci.setQueryData(sorguAnahtari.tur(sonuc.tur.kod), sonuc);
      await istemci.invalidateQueries({ queryKey: sorguAnahtari.turler() });
      await istemci.invalidateQueries({ queryKey: KURAL_MATRISI_ANAHTARI, exact: true });
    },
  });
}

/** Kural sürümünü değiştiren isteklerden sonra sürüm ve tür önbelleğini tazeler. */
function useKuralOnbellegi() {
  const istemci = useQueryClient();
  return async (sonuc: KuralSeti) => {
    istemci.setQueryData(sorguAnahtari.kuralSeti(sonuc.tur, sonuc.surum), sonuc);
    await istemci.invalidateQueries({ queryKey: sorguAnahtari.tur(sonuc.tur), exact: true });
    await istemci.invalidateQueries({ queryKey: sorguAnahtari.turler(), exact: true });
    await istemci.invalidateQueries({ queryKey: KURAL_MATRISI_ANAHTARI, exact: true });
  };
}

/** Taslağın bloklarını ve yürürlük tarihini kaydeder. */
export function useTaslakKaydet(tur: string, surum: number) {
  const tazele = useKuralOnbellegi();
  return useMutation({
    mutationFn: async (govde: TaslakIstegi) =>
      veri(
        await api.PUT('/turler/{tur}/kurallar/{surum}', {
          params: { path: { tur, surum } },
          body: govde,
        }),
      ),
    onSuccess: tazele,
  });
}

/** Sürümden yeni taslak açar. Sonuç yeni taslaktır. */
export function useYeniTaslakAc(tur: string) {
  const tazele = useKuralOnbellegi();
  return useMutation({
    mutationFn: async (surum: number) =>
      veri(await api.POST('/turler/{tur}/kurallar/{surum}', { params: { path: { tur, surum } } })),
    onSuccess: tazele,
  });
}

/** Taslağı yayınlar. Sunucu senaryo çalışmadıysa 409 döner. */
export function useTaslagiYayinla(tur: string, surum: number) {
  const tazele = useKuralOnbellegi();
  return useMutation({
    mutationFn: async () =>
      veri(
        await api.PATCH('/turler/{tur}/kurallar/{surum}', {
          params: { path: { tur, surum } },
          body: { durum: 'onayli' },
        }),
      ),
    onSuccess: tazele,
  });
}

/** Taslakla senaryo çalıştırır. Sonuç senaryodur. */
export function useSenaryoCalistir(tur: string, surum: number) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async () => veri(await api.POST('/senaryolar', { body: { tur, surum } })),
    onSuccess: async (senaryo) => {
      istemci.setQueryData(sorguAnahtari.senaryo(senaryo.no), senaryo);
      await istemci.invalidateQueries({ queryKey: sorguAnahtari.kuralSeti(tur, surum) });
      await istemci.invalidateQueries({ queryKey: sorguAnahtari.senaryolar(), exact: true });
    },
  });
}
