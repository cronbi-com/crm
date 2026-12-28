/** Kayıtlı görünümlerin istekleri ve ayarın okunması. Görünümü sunucu saklar. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/baglanti/api';
import type { ListeAdi } from '@/baglanti/api/crmListeIslemleri';
import type { components } from '@/baglanti/api/tipler';

type Sema<K extends keyof components['schemas']> = components['schemas'][K];
export type KayitliGorunum = Sema<'CrmKayitliGorunum'>;
export type KayitliGorunumler = Sema<'CrmKayitliGorunumler'>;
export type GorunumAyari = Sema<'CrmGorunumAyari'>;

const anahtar = (liste: ListeAdi) => ['crm', 'kayitli-gorunumler', liste] as const;

export function useKayitliGorunumlerSorgusu(liste: ListeAdi) {
  return useQuery({
    queryKey: anahtar(liste),
    queryFn: async ({ signal }): Promise<KayitliGorunumler> => {
      const { data } = await api.GET('/crm/kayitli-gorunumler', {
        params: { query: { liste } },
        signal,
      });
      return data ?? { liste, gorunumler: [], paylasabilir: false };
    },
    staleTime: 60_000,
  });
}

export type GorunumIslemi =
  | { is: 'ekle'; ad: string; ekip: boolean; ayar: GorunumAyari }
  | { is: 'degistir'; kod: string; surum: string; ad?: string; ekip?: boolean; ayar?: GorunumAyari }
  | { is: 'sil'; kod: string };

/** Görünümü ekler, değiştirir ya da siler. Yanıt listenin yeni hâlidir. */
export function useGorunumIslemi(liste: ListeAdi) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: GorunumIslemi): Promise<KayitliGorunumler | undefined> => {
      if (istek.is === 'ekle') {
        const { ad, ekip, ayar } = istek;
        return (await api.POST('/crm/kayitli-gorunumler', { body: { liste, ad, ekip, ayar } }))
          .data;
      }
      const yol = { params: { path: { kod: istek.kod } } };
      if (istek.is === 'sil') return (await api.DELETE('/crm/kayitli-gorunumler/{kod}', yol)).data;
      const { surum, ad, ekip, ayar } = istek;
      // Tanımsız alan istekte yer almaz. Backend yalnız gelen alanı değiştirir.
      const govde = { surum, ad, ekip, ayar };
      return (await api.PATCH('/crm/kayitli-gorunumler/{kod}', { ...yol, body: govde })).data;
    },
    onSuccess: (yeni) => {
      if (yeni) istemci.setQueryData(anahtar(liste), yeni);
    },
    // Sürüm eskiyse ya da görünüm silindiyse listenin son hâli okunur.
    onError: () => istemci.invalidateQueries({ queryKey: anahtar(liste) }),
  });
}

/** Adresteki seçimlerden ve sütunlardan saklanacak ayarı kurar. */
export function ayariOku(
  arama: Record<string, unknown>,
  sorgu: { kosul?: string; sirala?: string },
  sutunlar: readonly string[] | null,
): GorunumAyari {
  const metin = (ad: 'ara' | 'adim' | 'durum' | 'gorunum') => {
    const deger = arama[ad];
    return typeof deger === 'string' && deger !== '' ? { [ad]: deger } : {};
  };
  return {
    ...metin('ara'),
    ...metin('adim'),
    ...metin('durum'),
    ...metin('gorunum'),
    ...(sorgu.kosul ? { kosul: sorgu.kosul } : {}),
    ...(sorgu.sirala ? { sirala: sorgu.sirala } : {}),
    ...(sutunlar && sutunlar.length > 0 ? { sutunlar: [...sutunlar] } : {}),
  };
}

const duz = (ayar: GorunumAyari) =>
  JSON.stringify(
    Object.entries(ayar)
      .filter(([, deger]) => deger !== undefined)
      .sort(([x], [y]) => x.localeCompare(y)),
  );
export const ayniAyarMi = (x: GorunumAyari, y: GorunumAyari) => duz(x) === duz(y);

/** Listeyi süzen, dizen ya da sütununu değiştiren bir seçim var mı? Görünüm türü tek başına yetmez. */
export const kaydedilirMi = (ayar: GorunumAyari) =>
  Object.keys(ayar).some((ad) => ad !== 'gorunum');
