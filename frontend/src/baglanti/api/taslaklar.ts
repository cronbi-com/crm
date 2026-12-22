/**
 * Asistan taslaklarının Model katmanı: TanStack Query kancaları ve onay akışı.
 *
 * Taslak hiçbir kaydı değiştirmez. Onay her zaman ekranın normal ucundan gider.
 * Bu dosya onayı kendisi göndermez. Ekran `uygula` işlevini verir.
 * `uygula` taslağın `uygulama` gövdesini ve taslak bağını normal uca gönderir.
 * Taslak bu arada değiştiyse normal uç 409 döner. Akış taslağı yeniden okur.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { components } from './tipler';
import { api, ApiHatasi } from './istemci';
import { sorguAnahtari } from './sorgular';

type Semalar = components['schemas'];
export type Taslak = Semalar['Taslak'];
export type TaslakTuru = Semalar['TaslakTuru'];
export type TaslakHedefi = Semalar['TaslakHedefi'];
export type TaslakBagi = Semalar['TaslakBagi'];
export type KararUygulamasi = Semalar['KararUygulamasi'];
export type KuralUygulamasi = Semalar['KuralUygulamasi'];

/** Normal ucun taslak yüzünden döndürdüğü 409 kodları. */
const TASLAK_CAKISMALARI = new Set([
  'taslak-degisti',
  'taslak-eskidi',
  'taslak-kapali',
  'taslak-farkli',
  'taslak-yok',
]);

/** Hata, taslağın değiştiğini mi söylüyor? */
export function taslakCakismasiMi(hata: unknown): hata is ApiHatasi {
  return hata instanceof ApiHatasi && hata.durum === 409 && TASLAK_CAKISMALARI.has(hata.kod);
}

/** Onay isteğine eklenen bağ: taslağın kimliği ve incelenen sürümü. */
export function taslakBagi(taslak: Pick<Taslak, 'kimlik' | 'surum'>): TaslakBagi {
  return { kimlik: taslak.kimlik, surum: taslak.surum };
}

function veri<T>(sonuc: { data?: T }): T {
  if (sonuc.data === undefined) throw new Error('Sunucu boş yanıt döndü.');
  return sonuc.data;
}

function mesaj(hata: unknown): string {
  if (hata instanceof ApiHatasi) return hata.mesaj;
  return '';
}

/** Taslağı okur. `kimlik` boşsa istek gitmez. */
export function useTaslak(kimlik: string | null) {
  return useQuery({
    queryKey: sorguAnahtari.taslak(kimlik ?? ''),
    queryFn: async () =>
      veri(await api.GET('/taslaklar/{kimlik}', { params: { path: { kimlik: kimlik ?? '' } } })),
    enabled: kimlik !== null,
  });
}

/** Taslak hazırlar. Aynı hedefin açık taslağı varsa sunucu sürümü artırır. */
export function useTaslakHazirla() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (govde: { tur: TaslakTuru; hedef: TaslakHedefi; istek: string }) =>
      veri(await api.POST('/taslaklar', { body: govde })),
    onSuccess: (taslak) => istemci.setQueryData(sorguAnahtari.taslak(taslak.kimlik), taslak),
  });
}

/** Taslağı reddeder. Hedef kayıt değişmez. */
export function useTaslagiReddet() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (bag: TaslakBagi) =>
      veri(
        await api.POST('/taslaklar/{kimlik}/reddet', {
          params: { path: { kimlik: bag.kimlik } },
          body: { surum: bag.surum },
        }),
      ),
    onSuccess: (taslak) => istemci.setQueryData(sorguAnahtari.taslak(taslak.kimlik), taslak),
  });
}

export type TaslakAsamasi = 'istek' | 'inceleme' | 'sonuc';
export type TaslakSonucu = 'onaylandi' | 'reddedildi';

export interface TaslakAkisi {
  asama: TaslakAsamasi;
  /** Son okunan taslak. Hazırlanırken `null` olur. */
  taslak: Taslak | null;
  hazirlaniyor: boolean;
  /** Taslak hazırlanamadıysa sunucunun cümlesi. Mesaj yoksa boş metin. Hata yoksa `null`. */
  hazirlamaHatasi: string | null;
  onaySuruyor: boolean;
  retSuruyor: boolean;
  /** İnceleme sırasında çıkan sorun. Örneğin taslak değişti. */
  uyari: string | null;
  sonuc: TaslakSonucu | null;
  hazirla: (istek: string) => Promise<void>;
  onayla: () => Promise<void>;
  reddet: () => Promise<void>;
  /** İstek adımına döner. Örneğin yeni bir taslak hazırlamak için. */
  yenidenBasla: () => void;
}

/**
 * Taslak akışı: istek, inceleme, sonuç.
 * `uygula` onayı ekranın normal ucuna gönderir. Taslak bağını eklemek ekranın işidir.
 */
export function useTaslakAkisi({
  tur,
  hedef,
  uygula,
}: {
  tur: TaslakTuru;
  hedef: TaslakHedefi;
  uygula: (taslak: Taslak) => Promise<void>;
}): TaslakAkisi {
  const [asama, setAsama] = useState<TaslakAsamasi>('istek');
  const [kimlik, setKimlik] = useState<string | null>(null);
  const [hazirlamaHatasi, setHazirlamaHatasi] = useState<string | null>(null);
  const [uyari, setUyari] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<TaslakSonucu | null>(null);
  const [onaySuruyor, setOnaySuruyor] = useState(false);

  const hazirlama = useTaslakHazirla();
  const ret = useTaslagiReddet();
  const sorgu = useTaslak(kimlik);
  const taslak = hazirlama.isPending ? null : (sorgu.data ?? null);

  const { mutateAsync: hazirlaGonder } = hazirlama;
  const hazirla = useCallback(
    async (istek: string) => {
      setHazirlamaHatasi(null);
      setUyari(null);
      setSonuc(null);
      setAsama('inceleme');
      try {
        const yeni = await hazirlaGonder({ tur, hedef, istek });
        setKimlik(yeni.kimlik);
      } catch (hata) {
        setHazirlamaHatasi(mesaj(hata));
        setAsama('istek');
      }
    },
    [hazirlaGonder, tur, hedef],
  );

  const { refetch } = sorgu;
  const onayla = useCallback(async () => {
    if (!taslak) return;
    setUyari(null);
    setOnaySuruyor(true);
    try {
      await uygula(taslak);
      setSonuc('onaylandi');
      setAsama('sonuc');
    } catch (hata) {
      setUyari(mesaj(hata));
      // Taslak değiştiyse yeni hâli okunur. Kullanıcı yeni hâli inceler.
      if (taslakCakismasiMi(hata)) await refetch();
    } finally {
      setOnaySuruyor(false);
    }
  }, [taslak, uygula, refetch]);

  const { mutateAsync: retGonder } = ret;
  const reddet = useCallback(async () => {
    if (!taslak) return;
    setUyari(null);
    try {
      await retGonder(taslakBagi(taslak));
      setSonuc('reddedildi');
      setAsama('sonuc');
    } catch (hata) {
      setUyari(mesaj(hata));
      if (taslakCakismasiMi(hata)) await refetch();
    }
  }, [taslak, retGonder, refetch]);

  const yenidenBasla = useCallback(() => {
    setAsama('istek');
    setUyari(null);
    setSonuc(null);
    setHazirlamaHatasi(null);
  }, []);

  return {
    asama,
    taslak,
    hazirlaniyor: hazirlama.isPending,
    hazirlamaHatasi,
    onaySuruyor,
    retSuruyor: ret.isPending,
    uyari,
    sonuc,
    hazirla,
    onayla,
    reddet,
    yenidenBasla,
  };
}
