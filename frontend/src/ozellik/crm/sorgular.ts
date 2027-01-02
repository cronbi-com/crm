/**
 * CRM özelliğinin Model katmanı: sorgular ve yazma işlemleri.
 *
 * Sayıları, toplamları ve "gecikti" bilgisini sunucu verir. Burada hesap yapılmaz.
 * Her yazma işleminden sonra bütün CRM sorguları yenilenir. Böylece liste, pano,
 * görevler ve kayıt sayfası aynı veriyi gösterir.
 */
import {
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';
import type { paths } from '@/baglanti/api/tipler';
import {
  FOTO_SURESI_MS,
  kesinRetMi,
  kisiyiDuzelt,
  sureSinyali,
  sureyeBagla,
} from '@/baglanti/saha';

export type Aday = Sema<'CrmAday'>;
export type AdayDurumu = Sema<'CrmAdayDurumu'>;
export type AdayAdimi = Sema<'CrmAdayAdimi'>;
export type DurumKatalogu = Sema<'CrmDurumKatalogu'>;
export type DurumGrubu = Sema<'CrmDurumGrubu'>;
export type DurumCevaplari = Sema<'CrmDurumCevaplari'>;
export type DurumSecimi = Sema<'CrmDurumSecimi'>;
export type AdayListesi = Sema<'CrmAdayListesi'>;
export type AdayAyrintisi = Sema<'CrmAdayAyrintisi'>;
export type Firsat = Sema<'CrmFirsat'>;
export type Asama = Sema<'CrmAsama'>;
export type AsamaKodu = Sema<'CrmAsamaKodu'>;
export type FirsatPanosu = Sema<'CrmFirsatPanosu'>;
export type FirsatAyrintisi = Sema<'CrmFirsatAyrintisi'>;
export type Kisi = Sema<'CrmKisi'>;
export type KisiAyrintisi = Sema<'CrmKisiAyrintisi'>;
export type Kurum = Sema<'CrmKurum'>;
export type KurumAyrintisi = Sema<'CrmKurumAyrintisi'>;
export type Gorev = Sema<'CrmGorev'>;
export type GorevListesi = Sema<'CrmGorevListesi'>;
export type GorevDurumu = Gorev['durum'];
export type Not = Sema<'CrmNot'>;
export type Hareket = Sema<'CrmHareket'>;
export type Oneri = Sema<'CrmOneri'>;
export type KayitTuru = Sema<'CrmKayitTuru'>;
export type IsZamani = Sema<'CrmIsZamani'>;
export type Huni = Sema<'CrmHuni'>;
export type Pivot = Sema<'CrmPivot'>;
export type PivotBoyutu = Sema<'CrmPivotBoyutu'>;
export type Takvim = Sema<'CrmTakvim'>;
export type TakvimGunu = Sema<'CrmTakvimGunu'>;
export type ZamanCizelgesi = Sema<'CrmZamanCizelgesi'>;
export type FormAdi = Sema<'CrmFormAdi'>;
export type FormVerisi = Record<string, unknown>;
export type Secenek = Sema<'CrmSecenek'>;
export type KayipNedeni = Sema<'CrmKayipNedeniKodu'>;
export type MukerrerKaydi = Sema<'CrmMukerrerKaydi'>;
export type DonusumSonucu = Sema<'CrmDonusumSonucu'>;
export type Rapor = Sema<'CrmRapor'>;
export type Teklif = Sema<'CrmTeklif'>;
export type TeklifOnizleme = Sema<'CrmTeklifOnizleme'>;
export type TeklifDurumu = Sema<'CrmTeklifDurumu'>;
export type ParaBirimi = Sema<'CrmParaBirimi'>;
export type EpostaIstegi = Sema<'CrmEpostaIstegi'>;
export type EpostaOnizleme = Sema<'CrmEpostaOnizleme'>;
export type EpostaAyarlari = Sema<'CrmEpostaAyarlari'>;
export type EpostaSinama = Sema<'CrmEpostaSinama'>;

export function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Sunucu boş yanıt döndü.');
  return veri;
}

/** Listenin koşullu filtresi ve sıralaması. Değerler sunucuya olduğu gibi gider. */
export interface ListeSuzgeciSorgusu {
  /** JSON metni. Biçimi sözleşmedeki `CrmListeKosulu` şemasıdır. */
  kosul?: string;
  /** Alan adları. Başındaki tire büyükten küçüğe demektir. Örnek: `-tutar,ad`. */
  sirala?: string;
  /** Arama kutusunun metni: ad, telefon, e-posta ya da kayıt kodu. */
  ara?: string;
}

/** Filtre yoksa anahtar eskisiyle aynıdır. Filtre değişince liste yeniden istenir. */
const suzgecAnahtari = ({ kosul, sirala, ara }: ListeSuzgeciSorgusu = {}) =>
  kosul || sirala || ara ? [{ kosul, sirala, ara }] : [];

/** Listenin süzülen, sıralanan ve sütun olan alanları. Seçenekleri sunucu verir. */
export function useListeAlanlariSorgusu(liste: Sema<'CrmListeAdi'>) {
  return useQuery({
    queryKey: ['crm', 'liste-alanlari', liste],
    queryFn: async ({ signal }): Promise<Sema<'CrmListeAlanlari'>> => {
      const { data } = await api.GET('/crm/liste-alanlari', {
        params: { query: { liste } },
        signal,
      });
      return dolu(data);
    },
  });
}

export type ListeOzetiSorgusu = Omit<
  NonNullable<paths['/crm/liste-ozeti']['get']['parameters']['query']>,
  'liste'
>;

/**
 * Filtre penceresinin kayıt sayıları. Yeni sayılar gelene kadar eskileri durur, ekran zıplamaz.
 * Pencere kapalıyken istek gitmez.
 */
export function useListeOzetiSorgusu(
  liste: Sema<'CrmListeAdi'>,
  sorgu: ListeOzetiSorgusu,
  etkin: boolean,
) {
  return useQuery({
    queryKey: ['crm', 'liste-ozeti', liste, sorgu],
    enabled: etkin,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<Sema<'CrmListeOzeti'>> => {
      const { data } = await api.GET('/crm/liste-ozeti', {
        params: { query: { liste, ...sorgu } },
        signal,
      });
      return dolu(data);
    },
  });
}

/** Aday listesinin bir isteğinde gelen en çok kayıt sayısı. */
export const ADAY_PARCASI = 100;

/**
 * Adaylar parça parça gelir. On binlerce aday tek istekte okunmaz.
 * Aramayı da sunucu yapar. Böylece daha gelmemiş adaylar da bulunur.
 */
export function useAdaylarSorgusu(
  adim: AdayAdimi | null,
  ara: string | undefined,
  {
    etkin = true,
    oncekiniTut = false,
    suzgec,
  }: { etkin?: boolean; oncekiniTut?: boolean; suzgec?: ListeSuzgeciSorgusu } = {},
) {
  return useInfiniteQuery({
    queryKey: [
      ...sorguAnahtari.crmAdaylar(),
      'sayfali',
      adim,
      ara ?? null,
      ...suzgecAnahtari(suzgec),
    ],
    queryFn: async ({ pageParam, signal }): Promise<AdayListesi> => {
      const { data } = await api.GET('/crm/adaylar', {
        params: {
          query: {
            ...(adim ? { adim } : {}),
            ...(ara ? { ara } : {}),
            ...suzgec,
            sayfa: pageParam,
            sayfa_boyutu: ADAY_PARCASI,
          },
        },
        signal,
      });
      return dolu(data);
    },
    initialPageParam: 1,
    getNextPageParam: ({ sayfalama }) =>
      sayfalama && sayfalama.sayfa < sayfalama.sayfa_sayisi ? sayfalama.sayfa + 1 : undefined,
    enabled: etkin,
    placeholderData: oncekiniTut ? keepPreviousData : undefined,
  });
}

export function useAdaySorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmAday(kod),
    queryFn: async ({ signal }): Promise<AdayAyrintisi> => {
      const { data } = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod } }, signal });
      return dolu(data);
    },
    enabled: kod.length > 0,
  });
}

export function useFirsatPanosuSorgusu(etkin = true, suzgec: ListeSuzgeciSorgusu = {}) {
  return useQuery({
    queryKey: [...sorguAnahtari.crmFirsatlar(), ...suzgecAnahtari(suzgec)],
    queryFn: async ({ signal }): Promise<FirsatPanosu> => {
      const { data } = await api.GET('/crm/firsatlar', { params: { query: suzgec }, signal });
      return dolu(data);
    },
    enabled: etkin,
    // Filtre değişirken eski liste ekranda kalır. Böylece sayfa zıplamaz.
    placeholderData: keepPreviousData,
  });
}

export function useFirsatSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmFirsat(kod),
    queryFn: async ({ signal }): Promise<FirsatAyrintisi> => {
      const { data } = await api.GET('/crm/firsatlar/{kod}', { params: { path: { kod } }, signal });
      return dolu(data);
    },
    enabled: kod.length > 0,
  });
}

export function useKisilerSorgusu(etkin = true, suzgec: ListeSuzgeciSorgusu = {}) {
  return useQuery({
    queryKey: [...sorguAnahtari.crmKisiler(), ...suzgecAnahtari(suzgec)],
    queryFn: async ({ signal }): Promise<Kisi[]> => {
      const { data } = await api.GET('/crm/kisiler', { params: { query: suzgec }, signal });
      return dolu(data).kisiler;
    },
    enabled: etkin,
    // Filtre değişirken eski liste ekranda kalır. Böylece sayfa zıplamaz.
    placeholderData: keepPreviousData,
  });
}

/** Kişinin sorgusu. Ekran da ön yükleme de (`onYukle.ts`) bunu kullanır. */
export function kisiSorgusu(kod: string) {
  return queryOptions({
    queryKey: sorguAnahtari.crmKisi(kod),
    queryFn: async ({ signal }): Promise<KisiAyrintisi> => {
      const { data } = await api.GET('/crm/kisiler/{kod}', { params: { path: { kod } }, signal });
      return dolu(data);
    },
    // Ön yüklenen veri ekran açılınca ikinci kez istenmez. Yazma işlemi veriyi yine hemen yeniler.
    staleTime: 10_000,
  });
}

export function useKisiSorgusu(kod: string) {
  return useQuery({ ...kisiSorgusu(kod), enabled: kod.length > 0 });
}

export function useKurumlarSorgusu(etkin = true, suzgec: ListeSuzgeciSorgusu = {}) {
  return useQuery({
    queryKey: [...sorguAnahtari.crmKurumlar(), ...suzgecAnahtari(suzgec)],
    queryFn: async ({ signal }): Promise<Kurum[]> => {
      const { data } = await api.GET('/crm/kurumlar', { params: { query: suzgec }, signal });
      return dolu(data).kurumlar;
    },
    enabled: etkin,
    // Filtre değişirken eski liste ekranda kalır. Böylece sayfa zıplamaz.
    placeholderData: keepPreviousData,
  });
}

export function useKurumSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmKurum(kod),
    queryFn: async ({ signal }): Promise<KurumAyrintisi> => {
      const { data } = await api.GET('/crm/kurumlar/{kod}', { params: { path: { kod } }, signal });
      return dolu(data);
    },
    enabled: kod.length > 0,
  });
}

/** Kurumla eşleşen müşteri kayıtları. Eşleşmeyi ve izni sunucu denetler. */
export function useKurumMusterileriSorgusu(kod: string, etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.crmKurumMusterileri(kod),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/kurumlar/{kod}/musteriler', {
        params: { path: { kod } },
        signal,
      });
      return dolu(data).musteriler;
    },
    enabled: etkin && kod.length > 0,
  });
}

export function useGorevlerSorgusu(
  durum: GorevDurumu | null,
  etkin = true,
  suzgec: ListeSuzgeciSorgusu = {},
) {
  return useQuery({
    queryKey: [...sorguAnahtari.crmGorevler(durum ?? undefined), ...suzgecAnahtari(suzgec)],
    queryFn: async ({ signal }): Promise<GorevListesi> => {
      const { data } = await api.GET('/crm/gorevler', {
        params: { query: { ...(durum ? { durum } : {}), ...suzgec } },
        signal,
      });
      return dolu(data);
    },
    placeholderData: keepPreviousData,
    enabled: etkin,
  });
}

export function useHuniSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmHuni(),
    queryFn: async ({ signal }): Promise<Huni> => {
      const { data } = await api.GET('/crm/huni', { signal });
      return dolu(data);
    },
  });
}

export function usePivotSorgusu(satir: PivotBoyutu) {
  return useQuery({
    queryKey: sorguAnahtari.crmPivot(satir),
    queryFn: async ({ signal }): Promise<Pivot> => {
      const { data } = await api.GET('/crm/pivot', { params: { query: { satir } }, signal });
      return dolu(data);
    },
  });
}

export interface TakvimKapsami {
  /** `bagli` ise kurumun ya da kişinin bağlı kayıtlarının işleri de gelir. Kapsamı sunucu uygular. */
  kapsam?: 'bagli';
  /** `gorev` ise yalnız görevler gelir. */
  olay?: 'gorev';
}

/** Takvim. `kayitTuru` verilirse yalnız o türdeki kayıtların işleri gelir. */
export function useTakvimSorgusu(
  ay: string | undefined,
  kayitTuru?: KayitTuru,
  { kapsam, olay }: TakvimKapsami = {},
) {
  return useQuery({
    queryKey: sorguAnahtari.crmTakvim(ay, kayitTuru, kapsam, olay),
    queryFn: async ({ signal }): Promise<Takvim> => {
      const { data } = await api.GET('/crm/takvim', {
        params: {
          query: {
            ...(ay ? { ay } : {}),
            ...(kayitTuru ? { kayit_turu: kayitTuru } : {}),
            ...(kapsam ? { kapsam } : {}),
            ...(olay ? { olay } : {}),
          },
        },
        signal,
      });
      return dolu(data);
    },
  });
}

/** Süre çizelgesi. `kayitTuru` verilirse yalnız o türdeki kayıtlara harcanan süre gelir. */
export function useZamanCizelgesiSorgusu(hafta: string | undefined, kayitTuru?: 'aday' | 'firsat') {
  return useQuery({
    queryKey: sorguAnahtari.crmZamanCizelgesi(hafta, kayitTuru),
    queryFn: async ({ signal }): Promise<ZamanCizelgesi> => {
      const { data } = await api.GET('/crm/zaman-cizelgesi', {
        params: {
          query: { ...(hafta ? { hafta } : {}), ...(kayitTuru ? { kayit_turu: kayitTuru } : {}) },
        },
        signal,
      });
      return dolu(data);
    },
  });
}

export type IsCizelgesi = Sema<'CrmIsCizelgesi'>;
export type IsCizelgesiListesi = IsCizelgesi['liste'];

/** İş çizelgesi: görevlerin günü, taleplerin süresi ya da kurumların günlük iş sayısı. */
export function useIsCizelgesiSorgusu(liste: IsCizelgesiListesi, hafta: string | undefined) {
  return useQuery({
    queryKey: sorguAnahtari.crmIsCizelgesi(liste, hafta),
    queryFn: async ({ signal }): Promise<IsCizelgesi> => {
      const { data } = await api.GET('/crm/is-cizelgesi', {
        params: { query: { liste, ...(hafta ? { hafta } : {}) } },
        signal,
      });
      return dolu(data);
    },
  });
}

export type TalepHunisi = Sema<'CrmTalepHunisi'>;

export function useTalepHunisiSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmTalepHunisi(),
    queryFn: async ({ signal }): Promise<TalepHunisi> => {
      const { data } = await api.GET('/crm/destek/huni', { signal });
      return dolu(data);
    },
  });
}

export type ListeHunisi = Sema<'CrmListeHunisi'>;
export type HuniliListe = ListeHunisi['liste'];

/** Kişi, kurum ya da görev listesinin hunisi. Sayıları, oranları ve cümleleri sunucu verir. */
export function useListeHunisiSorgusu(liste: HuniliListe) {
  return useQuery({
    queryKey: sorguAnahtari.crmListeHunisi(liste),
    queryFn: async ({ signal }): Promise<ListeHunisi> => {
      const { data } = await api.GET('/crm/liste-hunisi', { params: { query: { liste } }, signal });
      return dolu(data);
    },
  });
}

/** Yazma bitince bütün CRM sorgularını yeniler. Hata olsa da yeniler. Böylece eski sürüm kalmaz. */
export function crmYenile(istemci: QueryClient) {
  return istemci.invalidateQueries({ queryKey: sorguAnahtari.crm() });
}

/** Formun şeması. Form bu şemadan çizilir. Şirketin kendi alanları da şemadadır. */
export function useFormSemasiSorgusu(form: FormAdi, etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.crmSema(form),
    queryFn: async ({ signal }): Promise<unknown> => {
      const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form } }, signal });
      return dolu(data).sema;
    },
    enabled: etkin,
  });
}

/** Atanabilecek sorumlular. Yalnız yönetim ekibi için istenir. */
export function useSorumlularSorgusu(etkin: boolean) {
  return useQuery({
    queryKey: sorguAnahtari.crmSorumlular(),
    queryFn: async ({ signal }): Promise<Secenek[]> => {
      const { data } = await api.GET('/crm/sorumlular', { signal });
      return dolu(data).sorumlular;
    },
    enabled: etkin,
  });
}

export function useAdayGuncelle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmAdayGuncelleme'>): Promise<AdayAyrintisi> => {
      const { data } = await api.PATCH('/crm/adaylar/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmAday(kod), yeni),
    onSettled: () => void crmYenile(istemci),
  });
}

/** Projenin durum grupları. Liste kod ile gelir ve oturumda değişmez. */
export function useDurumKatalogu(etkin = true) {
  return useQuery({
    queryKey: ['crm', 'durum-gruplari'],
    queryFn: async ({ signal }): Promise<DurumKatalogu> => {
      const { data } = await api.GET('/crm/durum-gruplari', { signal });
      return dolu(data);
    },
    enabled: etkin,
    staleTime: Infinity,
  });
}

/** Adayın bir grubunda yeni durum seçer. Görevi, geçmişi ve haberi sunucu yazar. */
export function useAdayDurumSec() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      ...istek
    }: DurumSecimi & { kod: string }): Promise<AdayAyrintisi> => {
      const { data } = await api.POST('/crm/adaylar/{kod}/durum', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmAday(yeni.aday.kod), yeni),
    onSettled: () => void crmYenile(istemci),
  });
}

/** Görüşmenin sonucunu, notunu ve takip gününü tek istekte kaydeder. */
export function useGorusmeSonucuYaz() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      ...istek
    }: Sema<'CrmGorusmeSonucu'> & { kod: string }): Promise<AdayAyrintisi> => {
      const { data } = await api.POST('/crm/adaylar/{kod}/gorusme-sonucu', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmAday(yeni.aday.kod), yeni),
    onSettled: () => void crmYenile(istemci),
  });
}

export type TakipOnerileri = Sema<'CrmTakipOnerileri'>;
export type AdayKomsulari = Sema<'CrmAdayKomsulari'>;
/** Aday sayfasının geldiği liste: durum, arama, koşullu filtre ve sıralama. */
export type AdayListesiSorgusu = NonNullable<
  paths['/crm/adaylar/{kod}/komsular']['get']['parameters']['query']
>;

/** Listedeki önceki ve sıradaki aday. Sırayı sunucu bulur. */
export async function adayKomsulariGetir(
  kod: string,
  sorgu: AdayListesiSorgusu,
): Promise<AdayKomsulari> {
  const { data } = await api.GET('/crm/adaylar/{kod}/komsular', {
    params: { path: { kod }, query: sorgu },
  });
  return dolu(data);
}

/** Fırsatın açıldığı listedeki önceki ve sıradaki fırsat. Sırayı sunucu bulur. */
export async function firsatKomsulariGetir(
  kod: string,
  sorgu: NonNullable<paths['/crm/firsatlar/{kod}/komsular']['get']['parameters']['query']>,
): Promise<Sema<'CrmFirsatKomsulari'>> {
  const { data } = await api.GET('/crm/firsatlar/{kod}/komsular', {
    params: { path: { kod }, query: sorgu },
  });
  return dolu(data);
}

export function useAdayEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmYeniKayit'>): Promise<AdayAyrintisi> => {
      const { data } = await api.POST('/crm/adaylar', { body: istek });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** Yeni kayda benzeyen kayıtları sorar. Kayıt eklemez. */
export function useMukerrerDenetimi() {
  return useMutation({
    mutationFn: async (istek: Sema<'CrmMukerrerIstegi'>): Promise<MukerrerKaydi[]> => {
      const { data } = await api.POST('/crm/mukerrer-denetimi', { body: istek });
      return dolu(data).eslesmeler;
    },
  });
}

export function useAdayDonustur(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmDonusumIstegi'>): Promise<DonusumSonucu> => {
      const { data } = await api.POST('/crm/adaylar/{kod}/donustur', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSettled: () => void crmYenile(istemci),
  });
}

export function useFirsatEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<FirsatAyrintisi> => {
      const { data } = await api.POST('/crm/firsatlar', { body: { alanlar } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useFirsatGuncelle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmFirsatGuncelleme'>): Promise<FirsatAyrintisi> => {
      const { data } = await api.PATCH('/crm/firsatlar/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmFirsat(kod), yeni),
    onSettled: () => void crmYenile(istemci),
  });
}

/** Kayda görüşme kaydı ekler. Alanlar görüşme formunun şemasına uyar. */
export function useGorusmeEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmKayitIstegi'>): Promise<Hareket> => {
      const { data } = await api.POST('/crm/hareketler', { body: istek });
      return dolu(data);
    },
    onSettled: () => void crmYenile(istemci),
  });
}

/** Notu gösteren kayıt sayfalarının sorgusu. Destek talebinin sayfasında bu not listesi yoktur. */
const NOTLU_SAYFA: Partial<Record<KayitTuru, (kod: string) => readonly unknown[]>> = {
  aday: sorguAnahtari.crmAday,
  firsat: sorguAnahtari.crmFirsat,
  kisi: sorguAnahtari.crmKisi,
  kurum: sorguAnahtari.crmKurum,
};

/** Kaydedilmesi süren ya da kaydedilemeyen not. */
export interface BekleyenNot {
  kimlik: number;
  metin: string;
  /** Kaydedilemediyse sunucunun hatası. Kayıt sürüyorsa `null`. */
  hata: Error | null;
}

const notAnahtari = (tur: KayitTuru, kod: string) => ['crm-not-ekle', tur, kod] as const;

/** Kaydı süren ve kaydedilemeyen yazılar. Kişi sayfadan çıkınca da kaybolmaz. */
function useYaziKuyrugu(anahtar: readonly string[], metinOku: (degiskenler: unknown) => string) {
  const istemci = useQueryClient();
  const bekleyenler = useMutationState<BekleyenNot | null>({
    filters: { mutationKey: anahtar, exact: true },
    select: ({ mutationId, state }) =>
      state.status === 'pending' || state.status === 'error'
        ? { kimlik: mutationId, metin: metinOku(state.variables), hata: state.error }
        : null,
  }).filter((not) => not !== null);

  function sil(kimlik: number) {
    const depo = istemci.getMutationCache();
    const kayit = depo.getAll().find((k) => k.mutationId === kimlik);
    if (kayit?.state.status === 'error') depo.remove(kayit);
  }
  return { bekleyenler, sil };
}

/**
 * Kayda not ekler. Notlar sıraya girer ve tek tek gönderilir. Kişi beklemeden yeni not yazar.
 * Kaydedilemeyen not kişi sayfadan çıkınca da kaybolmaz. Kişi onu yeniden gönderir ya da siler.
 */
export function useNotEkle(tur: KayitTuru, kod: string) {
  const istemci = useQueryClient();
  const anahtar = notAnahtari(tur, kod);
  const ekleme = useMutation({
    mutationKey: anahtar,
    scope: { id: anahtar.join('/') },
    // Kaydedilemeyen not bellekten kendiliğinden silinmez.
    gcTime: Infinity,
    // Bağlantı yokken istek sessizce beklemez. Hata hemen görünür.
    networkMode: 'always',
    mutationFn: async (istek: Sema<'CrmYeniNot'>): Promise<Not> => {
      const { data } = await api.POST('/crm/notlar', { body: istek });
      return dolu(data);
    },
    // Kaydedilen not açık sayfaya hemen yazılır. Zayıf bağlantıda kişi yeniden okumayı beklemez.
    onSuccess: (yeni, istek) => {
      const anahtar = NOTLU_SAYFA[istek.kayit_turu]?.(istek.kayit_kodu);
      if (!anahtar) return;
      istemci.setQueryData<{ notlar: Not[] }>(
        anahtar,
        (eski) =>
          eski && { ...eski, notlar: [...eski.notlar.filter((n) => n.kod !== yeni.kod), yeni] },
      );
    },
    onSettled: () => {
      void crmYenile(istemci);
    },
  });

  const kuyruk = useYaziKuyrugu(
    anahtar,
    (degiskenler) => (degiskenler as Sema<'CrmYeniNot'>).metin,
  );
  return { ekle: ekleme.mutate, yaz: ekleme.mutateAsync, ...kuyruk };
}

const gorusmeAnahtari = (kod: string) => ['crm-gorusme-ekle', 'firsat', kod] as const;

/** Sırada bekleyen telefon görüşmesi. */
interface SiradakiGorusme {
  metin: string;
  /** Yazı ilk kez gönderilirken geçmişte duran kayıtlar. Yeniden denemede yeni kayıt bununla ayrılır. */
  bilinenler: readonly string[];
  /** Kişi yazıyı yeniden mi gönderdi? */
  yeniden: boolean;
}

/**
 * Fırsata telefon görüşmesi yazar. Sıra ve hata kuralları nottaki gibidir (`useNotEkle`).
 * Görüşme ucu aynı isteği ikinci kez gelince tanımaz. Cevabı kaybolan istek kaydedilmiş olabilir.
 * Bu yüzden yeniden denemeden önce geçmiş okunur. Görüşme oradaysa ikinci kez yazılmaz.
 */
export function useGorusmeKuyrugu(kod: string) {
  const istemci = useQueryClient();
  const anahtar = gorusmeAnahtari(kod);
  const ekleme = useMutation({
    mutationKey: anahtar,
    scope: { id: anahtar.join('/') },
    gcTime: Infinity,
    networkMode: 'always',
    mutationFn: async ({ metin, bilinenler, yeniden }: SiradakiGorusme): Promise<void> => {
      if (yeniden) {
        const { data } = await api.GET('/crm/firsatlar/{kod}', { params: { path: { kod } } });
        const yazilmis = dolu(data).hareketler.some(
          (h) => h.tur === 'arama' && h.ozet === metin && !bilinenler.includes(h.kod),
        );
        if (yazilmis) return;
      }
      await api.POST('/crm/hareketler', {
        body: {
          kayit_turu: 'firsat',
          kayit_kodu: kod,
          alanlar: { tur: 'arama', ozet: metin },
        },
      });
    },
    onSettled: () => {
      void crmYenile(istemci);
    },
  });
  const kuyruk = useYaziKuyrugu(anahtar, (degiskenler) => (degiskenler as SiradakiGorusme).metin);

  /** Yazının ilk gönderildiği andaki geçmiş. Yeniden denemede de aynı kalır. */
  const bilinenler = (kimlik: number | null): readonly string[] => {
    const eski = istemci
      .getMutationCache()
      .getAll()
      .find((k) => k.mutationId === kimlik)?.state.variables as SiradakiGorusme | undefined;
    const gecmis = istemci.getQueryData<FirsatAyrintisi>(sorguAnahtari.crmFirsat(kod))?.hareketler;
    return eski?.bilinenler ?? gecmis?.map((h) => h.kod) ?? [];
  };

  return {
    yaz: (metin: string) =>
      ekleme.mutateAsync({ metin, bilinenler: bilinenler(null), yeniden: false }),
    yenidenYaz: ({ kimlik, metin }: BekleyenNot) => {
      const istek = { metin, bilinenler: bilinenler(kimlik), yeniden: true };
      kuyruk.sil(kimlik);
      return ekleme.mutateAsync(istek);
    },
    ...kuyruk,
  };
}

export function useBirlestir() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (
      istek: Sema<'CrmBirlestirmeIstegi'>,
    ): Promise<Sema<'CrmBirlestirmeSonucu'>> => {
      const { data } = await api.POST('/crm/birlestir', { body: istek });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** Raporun tarih aralığı ve temsilcisi. Dönemi güne sunucu çevirir. */
export interface RaporSuzgeci {
  donem?: RaporDonemi;
  baslangic?: string;
  bitis?: string;
  sorumlu?: string;
}
export type RaporDonemi = 'bugun' | 'bu-hafta' | 'gecen-hafta' | 'bu-ay' | 'gecen-ay';
export type TemsilciOlcutu = Sema<'CrmTemsilciOlcutu'>;
export type TemsilciSatiri = Sema<'CrmTemsilciSatiri'>;

/** Süzgeç değişince eski rapor ekranda kalır. Ekran boşalıp yeniden dolmaz. */
export function useRaporSorgusu(etkin = true, suzgec: RaporSuzgeci = {}) {
  return useQuery({
    queryKey: sorguAnahtari.crmRapor(suzgec),
    queryFn: async ({ signal }): Promise<Rapor> => {
      const { data } = await api.GET('/crm/rapor', { params: { query: suzgec }, signal });
      return dolu(data);
    },
    enabled: etkin,
    placeholderData: keepPreviousData,
  });
}

export function useRaporTemsilcileriSorgusu(suzgec: RaporSuzgeci, etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.crmRaporTemsilcileri(suzgec),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/rapor/temsilciler', {
        params: { query: suzgec },
        signal,
      });
      return dolu(data);
    },
    enabled: etkin,
    placeholderData: keepPreviousData,
  });
}

/** Bir sayının arkasındaki kayıtlar. Pencere açılınca istenir. */
export function useTemsilciKayitlariSorgusu(
  olcut: TemsilciOlcutu | null,
  sorumlu: string,
  suzgec: RaporSuzgeci,
) {
  return useQuery({
    queryKey: sorguAnahtari.crmRaporTemsilciKayitlari({ ...suzgec, olcut, sorumlu }),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/rapor/temsilci-kayitlari', {
        params: { query: { ...suzgec, olcut: olcut ?? 'arama', sorumlu } },
        signal,
      });
      return dolu(data);
    },
    enabled: olcut !== null && sorumlu.length > 0,
  });
}

/**
 * Fırsatın tekliflerini okur. Geçici hatada bir kez daha dener. İki deneme aynı süre sınırının içindedir.
 * Fırsatı kazanan kişi bu okumayı bekler. Cevap gelmezse istek kesilir ve neden yazar.
 */
export function teklifleriOku(
  firsatKodu: string,
  ekran: AbortSignal = new AbortController().signal,
): Promise<Teklif[]> {
  return sureyeBagla(ekran, async (signal) => {
    const oku = async () => {
      const { data } = await api.GET('/crm/teklifler', {
        params: { query: { firsat: firsatKodu } },
        signal,
      });
      return dolu(data).teklifler;
    };
    try {
      return await oku();
    } catch (h) {
      if (signal.aborted || kesinRetMi(h)) throw h;
      return oku();
    }
  });
}

/**
 * Fırsatın teklifleri. `hatadaYenidenIste` yanlışsa sonradan çizilen parça okunamayan teklifi
 * kendiliğinden yeniden istemez. Hata yerinde kalır ve kullanıcı "Tekrar deneyin" düğmesine basar.
 * `kendiliginden` yanlışsa teklif yalnız `refetch` çağrılınca okunur.
 */
export function useTekliflerSorgusu(
  firsatKodu: string,
  {
    hatadaYenidenIste = true,
    kendiliginden = true,
  }: { hatadaYenidenIste?: boolean; kendiliginden?: boolean } = {},
) {
  return useQuery({
    queryKey: sorguAnahtari.crmTeklifler(firsatKodu),
    queryFn: ({ signal }) => teklifleriOku(firsatKodu, signal),
    // Yeniden denemeyi okuma kendi süresi içinde yapar. İnternet yokken de hata hemen yazar.
    retry: false,
    networkMode: 'always',
    enabled: kendiliginden && firsatKodu.length > 0,
    retryOnMount: hatadaYenidenIste,
  });
}

export type TeklifBaslangici = Sema<'CrmTeklifBaslangici'>;

/** Yeni teklife başlangıç olabilecek teklifler. Aramayı sunucu yapar. Bütün teklifler ekrana inmez. */
export function useTeklifBaslangiclariSorgusu(ara: string, etkin: boolean) {
  return useQuery({
    queryKey: sorguAnahtari.crmTeklifBaslangiclari(ara),
    queryFn: async ({ signal }): Promise<Sema<'CrmTeklifBaslangiclari'>> => {
      const { data } = await api.GET('/crm/teklif-baslangiclari', {
        params: { query: ara === '' ? {} : { ara } },
        signal,
      });
      return dolu(data);
    },
    enabled: etkin,
    placeholderData: keepPreviousData,
  });
}

export function useTeklifSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmTeklif(kod),
    queryFn: async ({ signal }): Promise<Teklif> => {
      const { data } = await api.GET('/crm/teklifler/{kod}', { params: { path: { kod } }, signal });
      return dolu(data);
    },
    enabled: kod.length > 0,
  });
}

/**
 * Kaydedilmemiş teklifin hesabı. Tutarları sunucu hesaplar.
 * Form değişince yeni hesap istenir ve eski istek iptal edilir. Yeni hesap gelene kadar eski hesap görünür.
 */
export function useTeklifOnizlemeSorgusu(firsatKodu: string, alanlar: FormVerisi | null) {
  return useQuery({
    queryKey: sorguAnahtari.crmTeklifOnizleme(firsatKodu, JSON.stringify(alanlar)),
    queryFn: async ({ signal }): Promise<TeklifOnizleme> => {
      const { data } = await api.POST('/crm/teklifler/onizle', {
        body: { firsat_kodu: firsatKodu, alanlar: alanlar ?? {} },
        signal,
      });
      return dolu(data);
    },
    enabled: alanlar !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** Yeni teklif kaydeder. Teklif kopyaysa `kaynakTeklif` kaynağının kodudur. */
export function useTeklifEkle(firsatKodu: string, kaynakTeklif?: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<Teklif> => {
      const { data } = await api.POST('/crm/teklifler', {
        body: {
          firsat_kodu: firsatKodu,
          alanlar,
          ...(kaynakTeklif ? { kaynak_teklif: kaynakTeklif } : {}),
        },
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useTeklifGuncelle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmTeklifGuncelleme'>): Promise<Teklif> => {
      const { data } = await api.PATCH('/crm/teklifler/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTeklif(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

/** Yanlış verilen kabul ya da ret kararını gerekçeyle düzeltir. Yetkiyi sunucu denetler. */
export function useTeklifKarariDuzelt(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmTeklifKararDuzeltmeIstegi'>): Promise<Teklif> => {
      const { data } = await api.POST('/crm/teklifler/{kod}/karar-duzelt', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTeklif(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

/** Taslak teklifin kalemlerini değiştirir. Tutarları sunucu yeniden hesaplar. */
export function useTeklifDuzenle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmTeklifDuzenleme'>): Promise<Teklif> => {
      const { data } = await api.PUT('/crm/teklifler/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTeklif(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

/** Kabul edilen teklifle fırsatın tutarını ve aşamasını tek istekte değiştirir. */
export function useTeklifFirsataIsle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmTeklifFirsataIsleme'>): Promise<Teklif> => {
      const { data } = await api.POST('/crm/teklifler/{kod}/firsata-isle', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTeklif(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export function useEpostaSecenekleriSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmEpostaSecenekleri(),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/eposta/secenekler', { signal });
      return dolu(data);
    },
  });
}

/**
 * Gönderilecek e-postanın önizlemesi. Alıcıyı, metni ve eki sunucu hazırlar.
 * İstek değişince yeni önizleme istenir. Yenisi gelene kadar eskisi görünür.
 */
export const epostaOnizlemeSorgusu = (istek: EpostaIstegi | null) =>
  queryOptions({
    queryKey: sorguAnahtari.crmEpostaOnizleme(JSON.stringify(istek)),
    queryFn: async ({ signal }): Promise<EpostaOnizleme> => {
      if (!istek) throw new Error('İstek yok.');
      const { data } = await api.POST('/crm/eposta/onizle', { body: istek, signal });
      return dolu(data);
    },
    retry: false,
  });

export function useEpostaOnizlemeSorgusu(istek: EpostaIstegi | null) {
  return useQuery({
    ...epostaOnizlemeSorgusu(istek),
    enabled: istek !== null,
    placeholderData: keepPreviousData,
  });
}

export type EpostaTaslagi = Sema<'CrmEpostaTaslagi'>;
type TaslakHedefi = Pick<EpostaIstegi, 'tur' | 'kayit_turu' | 'kayit_kodu' | 'teklif_kodu'>;

/**
 * Kullanıcının bu kayda yazdığı taslak. Yalnız sayfa açılırken okunur, bellekte tutulmaz.
 * Sonraki her değişiklik önce ekranda durur, sonra kaydedilir.
 */
export function useEpostaTaslagiSorgusu(hedef: TaslakHedefi | null) {
  return useQuery({
    queryKey: sorguAnahtari.crmEpostaTaslagi(JSON.stringify(hedef)),
    queryFn: async ({ signal }): Promise<EpostaTaslagi> => {
      if (!hedef) throw new Error('Hedef yok.');
      // Kullanıcı sayfadan çıkıp hemen döndüyse son yazdığı metin hâlâ kaydediliyor olabilir.
      await surenTaslakKaydi;
      const { data } = await api.GET('/crm/eposta/taslak', { params: { query: hedef }, signal });
      return dolu(data);
    },
    enabled: hedef !== null,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

let surenTaslakKaydi: Promise<unknown> = Promise.resolve();

export async function epostaTaslagiKaydet(istek: EpostaIstegi): Promise<EpostaTaslagi> {
  // Sekme kapansa da istek yarıda kesilmez. Tarayıcı isteği tamamlar.
  const kayit = api.PUT('/crm/eposta/taslak', { body: istek, keepalive: true });
  surenTaslakKaydi = kayit.catch(() => undefined);
  return dolu((await kayit).data);
}

/** E-postayı gönderir. Aynı anahtarla gelen ikinci istek yeni e-posta göndermez. */
export function useEpostaGonder() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({ istek, anahtar }: { istek: EpostaIstegi; anahtar: string }) => {
      const { data } = await api.POST('/crm/eposta/gonder', {
        body: istek,
        params: { header: { 'Idempotency-Key': anahtar } },
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useEpostaAyarlariSorgusu(etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.crmEpostaAyarlari(),
    queryFn: async ({ signal }): Promise<EpostaAyarlari> => {
      const { data } = await api.GET('/crm/eposta/ayarlar', { signal });
      return dolu(data);
    },
    enabled: etkin,
    retry: false,
  });
}

/** Ayar kaydının kendi ekranı olan bölümü. Bölümün formu da aynı adı taşır. */
export type AyarBolumu = Sema<'CrmAyarBolumu'>;

export function useEpostaAyarKaydet() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmEpostaAyarGuncelleme'>): Promise<EpostaAyarlari> => {
      const { data } = await api.PUT('/crm/eposta/ayarlar', { body: istek });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmEpostaAyarlari(), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export function useEpostaSina() {
  return useMutation({
    mutationFn: async (): Promise<EpostaSinama> => {
      const { data } = await api.POST('/crm/eposta/ayarlar/sina');
      return dolu(data);
    },
  });
}

/** Teklifin PDF belgesini sunucudan alır. Belgeyi sunucu hazırlar. */
export async function teklifPdfGetir(kod: string): Promise<Blob> {
  const { data } = await api.GET('/crm/teklifler/{kod}/pdf', {
    params: { path: { kod } },
    parseAs: 'blob',
  });
  return dolu(data);
}

export type DisaAktarilanListe = 'aday' | 'firsat' | 'kisi' | 'kurum';

/** Dışa aktarılan dosyanın türü: Excel dosyası ya da CSV dosyası. */
export type DisaAktarmaBicimi = 'xlsx' | 'csv';

/** Ekrandaki listenin süzgeçleri. Dosyaya yalnız ekrandaki kayıtlar, ekrandaki sırayla yazılır. */
export interface EkrandakiListe extends ListeSuzgeciSorgusu {
  adim?: AdayAdimi;
  ara?: string;
}

/** Listeyi Excel ya da CSV dosyası olarak sunucudan alır. Dosyayı sunucu hazırlar. */
export async function listeDosyasiGetir(
  tur: DisaAktarilanListe,
  bicim: DisaAktarmaBicimi,
  ekrandaki: EkrandakiListe = {},
): Promise<Blob> {
  const { data } = await api.GET('/crm/disa-aktar', {
    params: { query: { tur, bicim, ...ekrandaki } },
    parseAs: 'blob',
  });
  return dolu(data);
}

export function useKurumGuncelle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmKurumGuncelleme'>): Promise<KurumAyrintisi> => {
      const { data } = await api.PATCH('/crm/kurumlar/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmKurum(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export function useKisiEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmYeniKayit'>): Promise<KisiAyrintisi> => {
      const { data } = await api.POST('/crm/kisiler', { body: istek });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useKurumEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmYeniKayit'>): Promise<KurumAyrintisi> => {
      const { data } = await api.POST('/crm/kurumlar', { body: istek });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useKisiGuncelle(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmKisiGuncelleme'>): Promise<KisiAyrintisi> => {
      const { data } = await api.PATCH('/crm/kisiler/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmKisi(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

/**
 * Bütün kayıtlarda arama. Eşleşmeyi sunucu yapar. Metin 2 harften kısaysa istek gitmez.
 * Sonuçlar 30'ar kayıtlık sayfalarla gelir.
 */
export function useAramaSorgusu(q: string, tur?: Sema<'CrmAramaTuru'>) {
  return useInfiniteQuery({
    queryKey: sorguAnahtari.crmArama(q, tur),
    queryFn: async ({ signal, pageParam }) => {
      const query = { q, ...(tur ? { tur } : {}), ...(pageParam > 1 ? { sayfa: pageParam } : {}) };
      const { data } = await api.GET('/crm/ara', { params: { query }, signal });
      return dolu(data);
    },
    initialPageParam: 1,
    getNextPageParam: (son, sayfalar) => {
      const gelen = sayfalar.reduce((ara, sayfa) => ara + sayfa.sonuclar.length, 0);
      return son.sonuclar.length > 0 && gelen < son.toplam ? sayfalar.length + 1 : undefined;
    },
    enabled: q.length >= 2,
  });
}

export type IceAktarmaIstegi = Sema<'CrmIceAktarmaIstegi'>;
export type IceAktarmaListesi = Sema<'CrmIceAktarmaListesi'>;
export type IceAktarmaOnizleme = Sema<'CrmIceAktarmaOnizleme'>;

/** CSV dosyasını sunucuya denetletir. Kayıt eklenmez. */
export function useIceAktarOnizle() {
  return useMutation({
    mutationFn: async (istek: IceAktarmaIstegi): Promise<IceAktarmaOnizleme> => {
      const { data } = await api.POST('/crm/ice-aktar/onizle', { body: istek });
      return dolu(data);
    },
  });
}

export type IceAktarmaSutunlari = Sema<'CrmIceAktarmaSutunlari'>;
export type AktarimIsi = Sema<'CrmIceAktarmaIsi'>;

/** Dosyanın sütunlarını sunucuya tanıtır. Sunucu alan önerir ve tanımadığı sütunu söyler. */
export function useIceAktarSutunlari() {
  return useMutation({
    mutationFn: async (istek: IceAktarmaIstegi): Promise<IceAktarmaSutunlari> => {
      const { data } = await api.POST('/crm/ice-aktar/sutunlar', { body: istek });
      return dolu(data);
    },
  });
}

/** Örnek dosyayı sunucudan alır. Başlıkları ve örnek satırı sunucu yazar. */
export async function ornekDosyaGetir(
  liste: IceAktarmaListesi,
  bicim: DisaAktarmaBicimi,
): Promise<Blob> {
  const { data } = await api.GET('/crm/ice-aktar/sablon', {
    params: { query: { liste, bicim } },
    parseAs: 'blob',
  });
  return dolu(data);
}

/** Kullanıcının son aktarımları. Sayfa açılınca bir kez okunur. */
export function useAktarimIsleri(liste: IceAktarmaListesi) {
  return useQuery({
    queryKey: sorguAnahtari.crmAktarimIsleri(liste),
    queryFn: async ({ signal }): Promise<AktarimIsi[]> => {
      const { data } = await api.GET('/crm/ice-aktar/isler', {
        params: { query: { liste } },
        signal,
      });
      return dolu(data).isler;
    },
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
}

/** Süren aktarım bu aralıkla yeniden sorulur (milisaniye). */
export const AKTARIM_YENILEME_ARALIGI = 2000;

/** Bir aktarımın ilerlemesi. Aktarım bitene ya da durana kadar sayfa kendiliğinden yenilenir. */
export function useAktarimIsiSorgusu(kod: string | null) {
  return useQuery({
    queryKey: sorguAnahtari.crmAktarimIsi(kod ?? ''),
    queryFn: async ({ signal }): Promise<AktarimIsi> => {
      const { data } = await api.GET('/crm/ice-aktar/isler/{kod}', {
        params: { path: { kod: kod ?? '' } },
        signal,
      });
      return dolu(data);
    },
    enabled: kod !== null,
    refetchInterval: (sorgu) => {
      const durum = sorgu.state.data?.durum;
      return durum === 'bitti' || durum === 'durdu' || durum === 'birakildi'
        ? false
        : AKTARIM_YENILEME_ARALIGI;
    },
  });
}

/** Büyük dosyanın aktarımını başlatır. Sunucu satırları arka planda ekler. */
export function useAktarimBaslat() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: IceAktarmaIstegi): Promise<AktarimIsi> => {
      const { data } = await api.POST('/crm/ice-aktar/isler', { body: istek });
      return dolu(data);
    },
    onSuccess: (is) => istemci.setQueryData(sorguAnahtari.crmAktarimIsi(is.kod), is),
  });
}

/** Yarıda kalan aktarımı sürdürür. Sunucu eklenen kayıtları yeniden eklemez. */
export function useAktarimDevam() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (kod: string): Promise<AktarimIsi> => {
      const { data } = await api.POST('/crm/ice-aktar/isler/{kod}/devam', {
        params: { path: { kod } },
      });
      return dolu(data);
    },
    onSuccess: (is) => istemci.setQueryData(sorguAnahtari.crmAktarimIsi(is.kod), is),
  });
}

/** Bitmemiş aktarımı bırakır. Sunucu dosyanın satırlarını hemen siler, eklenen kayıtlar kalır. */
export function useAktarimBirak() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (kod: string): Promise<AktarimIsi> => {
      const { data } = await api.POST('/crm/ice-aktar/isler/{kod}/birak', {
        params: { path: { kod } },
      });
      return dolu(data);
    },
    onSuccess: async (is) => {
      const anahtar = sorguAnahtari.crmAktarimIsi(is.kod);
      // Yoldaki eski ilerleme yanıtı yeni durumun üstüne yazmaz.
      await istemci.cancelQueries({ queryKey: anahtar });
      istemci.setQueryData(anahtar, is);
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** CSV dosyasındaki yeni adayları ekler. Hangi satırın ekleneceğine sunucu karar verir. */
export function useIceAktar() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: IceAktarmaIstegi) => {
      const { data } = await api.POST('/crm/ice-aktar', { body: istek });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export type Ek = Sema<'CrmEk'>;
export type EkListesi = Sema<'CrmEkListesi'>;

/** Bir kaydın dosyaları. Hangi dosyanın eklenebildiğini de sunucu söyler. */
export function useEklerSorgusu(tur: KayitTuru, kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmEkler(tur, kod),
    queryFn: async ({ signal }): Promise<EkListesi> => {
      const { data } = await api.GET('/crm/ekler', {
        params: { query: { kayit_turu: tur, kayit_kodu: kod } },
        signal,
      });
      return dolu(data);
    },
    enabled: kod.length > 0,
  });
}

/** Kartvizit fotoğrafı. Aynı `kimlik` ve `yuz` yeniden gelirse eski fotoğraf değişir. */
export interface YeniKart {
  veri: Blob;
  kimlik: string;
  yuz: Sema<'CrmKartYuzu'>;
  /** Karttaki kişinin kodu ya da "ana". */
  kisi?: string | undefined;
  /** Aynı fotoğraf aynı istekle gider. Yeniden göndermede ikinci dosya açılmaz. */
  istek?: string | undefined;
}

async function ekGonder(tur: KayitTuru, kod: string, dosya: File, kart?: YeniKart): Promise<Ek> {
  const { data } = await api.POST('/crm/ekler', {
    ...(kart?.istek ? { params: { header: istekAnahtari(kart.istek) } } : {}),
    ...(kart ? sureSinyali(FOTO_SURESI_MS) : {}),
    body: { kayit_turu: tur, kayit_kodu: kod, dosya: '' },
    bodySerializer: () => {
      const form = new FormData();
      form.append('kayit_turu', tur);
      form.append('kayit_kodu', kod);
      if (kart) {
        form.append('kartvizit', 'true');
        form.append('kart_kimligi', kart.kimlik);
        form.append('kart_yuzu', kart.yuz);
        if (kart.kisi) form.append('kart_kisisi', kart.kisi);
      }
      form.append('dosya', dosya);
      return form;
    },
  });
  return dolu(data);
}

/** Kayda dosya ekler. Boyutu ve türü sunucu denetler. */
export function useEkEkle(tur: KayitTuru, kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: (dosya: File) => ekGonder(tur, kod, dosya),
    onSettled: () => crmYenile(istemci),
  });
}

/** Kaydın kartvizit fotoğrafını ekler. Fotoğraf cihazda küçültülmüş data URL olarak gelir. */
export function useKartEkle(tur: KayitTuru, kod: string, { yenilemeyiBekle = true } = {}) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: (kart: YeniKart) =>
      ekGonder(tur, kod, new File([kart.veri], 'kartvizit.jpg', { type: kart.veri.type }), kart),
    onSettled: () => {
      const yenileme = crmYenile(istemci);
      return yenilemeyiBekle ? yenileme : undefined;
    },
  });
}

export type KayitKisisi = Sema<'CrmKayitKisisi'>;
export type KisiBilgisi = Sema<'CrmYeniKayitKisisi'>['alanlar'];
const istekAnahtari = (kimlik: string) => ({ 'Idempotency-Key': kimlik });

/** Kayda kişi ekler. `istek` aynı kalırsa ikinci gönderme ikinci kişiyi açmaz. */
export function useKayitKisisiEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      istek,
      ...body
    }: Sema<'CrmYeniKayitKisisi'> & { istek: string }): Promise<Sema<'CrmEklenenKayitKisisi'>> => {
      const { data } = await api.POST('/crm/kayit-kisileri', {
        params: { header: istekAnahtari(istek) },
        body,
        ...sureSinyali(),
      });
      return dolu(data);
    },
    // Ekranın yenilenmesi beklenmez. Yavaş bir okuma pencereyi açık tutmaz.
    onSettled: () => void crmYenile(istemci),
  });
}

/** Az önce eklenen kişinin yalnız değişen alanlarını yazar. */
export function useKisiDuzelt() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: ({ kod, onceki, yeni }: { kod: string } & Record<'onceki' | 'yeni', KisiBilgisi>) =>
      kisiyiDuzelt(kod, onceki, yeni),
    onSettled: () => void crmYenile(istemci),
  });
}

/** Not ve randevunun yazılacağı kişiyi değiştirir. */
const anaKisiAnahtari = (kod: string) => ['crm-ana-kisi', kod] as const;

/** Kişinin kendi yazmasının değiştirdiği sürüm: yazmadan önceki ve sonraki hâli. */
export interface SurumGecisi {
  once: string;
  sonra: string;
}

/**
 * Ana kişiyi değiştirmek adayın sürümünü de değiştirir. Sunucu yeni sürümü cevapta vermez.
 * Aday bu yüzden hemen yeniden okunur. Araya başka bir olay girdiyse geçiş yazılmaz.
 */
export function useAnaKisiGecisleri(kod: string): SurumGecisi[] {
  return useMutationState<SurumGecisi | null>({
    filters: { mutationKey: anaKisiAnahtari(kod), exact: true, status: 'success' },
    select: ({ state }) => state.data as SurumGecisi | null,
  }).filter((gecis) => gecis !== null);
}

export function useAnaKisiYap(kod: string) {
  const istemci = useQueryClient();
  const anahtar = sorguAnahtari.crmAday(kod);
  return useMutation({
    mutationKey: anaKisiAnahtari(kod),
    // Kişi seçtiği sonucu sonra da kaydedebilir. Geçiş o zamana kadar durur.
    gcTime: Infinity,
    mutationFn: async ({
      istek,
      ...body
    }: Sema<'CrmAnaKisiSecimi'> & { istek: string }): Promise<SurumGecisi | null> => {
      const once = istemci.getQueryData<AdayAyrintisi>(anahtar);
      await api.POST('/crm/adaylar/{kod}/ana-kisi', {
        params: { path: { kod }, header: istekAnahtari(istek) },
        body,
        ...sureSinyali(),
      });
      await istemci.refetchQueries({ queryKey: anahtar, exact: true });
      const sonra = istemci.getQueryData<AdayAyrintisi>(anahtar);
      if (!once || !sonra || once.aday.surum === sonra.aday.surum) return null;
      const bilinen = new Set(once.hareketler.map((h) => h.kod));
      if (sonra.hareketler.some((h) => !bilinen.has(h.kod))) return null;
      return { once: once.aday.surum, sonra: sonra.aday.surum };
    },
    onSettled: () => void crmYenile(istemci),
  });
}

export function useEkSil() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (kod: string): Promise<void> => {
      await api.DELETE('/crm/ekler/{kod}', { params: { path: { kod } } });
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** Dosyayı sunucudan alır. Kullanıcı dosyanın kaydını göremiyorsa sunucu dosyayı vermez. */
export async function ekGetir(kod: string): Promise<Blob> {
  const { data } = await api.GET('/crm/ekler/{kod}', {
    params: { path: { kod } },
    parseAs: 'blob',
  });
  return dolu(data);
}

/** Panoda fırsatı başka aşamaya taşır. Taşımanın geçerli olup olmadığına sunucu karar verir. */
export function useFirsatAsamaTasi() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: { kod: string; asama: AsamaKodu; surum: string }) => {
      const { data } = await api.PATCH('/crm/firsatlar/{kod}', {
        params: { path: { kod: istek.kod } },
        body: { asama: istek.asama, surum: istek.surum },
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export type OzelAlanTanimi = Sema<'CrmOzelAlanTanimi'>;
export type OzelAlanListesi = Sema<'CrmOzelAlanListesi'>;

/** Kayıt formlarının özel alanları. Sunucu kayıt türüne göre gruplar. Yalnız işletme sahibi görür. */
export function useOzelAlanlarSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmOzelAlanlar(),
    queryFn: async ({ signal }): Promise<OzelAlanListesi> => {
      const { data } = await api.GET('/crm/ozel-alanlar', { signal });
      return dolu(data);
    },
    retry: false,
  });
}

export function useOzelAlanEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<OzelAlanTanimi> => {
      const { data } = await api.POST('/crm/ozel-alanlar', { body: { alanlar } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useOzelAlanGuncelle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      anahtar,
      istek,
    }: {
      anahtar: string;
      istek: Sema<'CrmOzelAlanGuncelleme'>;
    }): Promise<OzelAlanTanimi> => {
      const { data } = await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
        params: { path: { anahtar } },
        body: istek,
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export type TeklifBaglantisi = Sema<'CrmTeklifBaglantisi'>;
export type AcikTeklif = Sema<'CrmAcikTeklif'>;

export type RandevuBaglantisi = Sema<'CrmRandevuBaglantisi'>;

export type RandevuBilgisi = Sema<'CrmRandevuBilgisi'>;

/** Adayın bekleyen randevusu ve çalışan bağlantısı. Sayfa açılınca okunur. */
export function useAdayRandevusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmAdayRandevusu(kod),
    queryFn: async (): Promise<RandevuBilgisi> => {
      const { data } = await api.GET('/crm/adaylar/{kod}/randevu', { params: { path: { kod } } });
      return dolu(data);
    },
  });
}

/** Adayın sorumlusunun bir gündeki boş saatleri. Gün seçilmeden istek gitmez. */
export function useBosSaatler(kod: string, tarih: string | undefined) {
  return useQuery({
    queryKey: sorguAnahtari.crmBosSaatler(kod, tarih ?? ''),
    queryFn: async (): Promise<Sema<'CrmBosSaatler'>> => {
      const { data } = await api.GET('/crm/adaylar/{kod}/bos-saatler', {
        params: { path: { kod }, query: { tarih: tarih ?? '' } },
      });
      return dolu(data);
    },
    enabled: Boolean(tarih),
    // Takvim başka yerden de dolar. Eski saat listesi gösterilmez.
    staleTime: 0,
  });
}

const baglantiYaz = (istemci: QueryClient, kod: string, baglanti: RandevuBaglantisi | null) =>
  istemci.setQueryData<RandevuBilgisi>(
    sorguAnahtari.crmAdayRandevusu(kod),
    (eski) => eski && { ...eski, baglanti },
  );

/** Adayın randevu bağlantısını oluşturur. Geçerli bağlantı varsa sunucu onu döner. */
export function useRandevuBaglantisiOlustur(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<RandevuBaglantisi> => {
      const { data } = await api.POST('/crm/adaylar/{kod}/randevu-baglantisi', {
        params: { path: { kod } },
      });
      return dolu(data);
    },
    onSuccess: (baglanti) => baglantiYaz(istemci, kod, baglanti),
  });
}

/** Bağlantıyı iptal eder. Eski bağlantı bir daha açılmaz. */
export function useRandevuBaglantisiIptal(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      await api.DELETE('/crm/adaylar/{kod}/randevu-baglantisi', { params: { path: { kod } } });
    },
    onSuccess: () => baglantiYaz(istemci, kod, null),
  });
}

/** Teklifin web bağlantısını oluşturur. Geçerli bağlantı varsa sunucu onu döner. */
export function useTeklifBaglantisiOlustur(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<TeklifBaglantisi> => {
      const { data } = await api.POST('/crm/teklifler/{kod}/baglanti', {
        params: { path: { kod } },
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useTeklifBaglantisiIptal(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      await api.DELETE('/crm/teklifler/{kod}/baglanti', { params: { path: { kod } } });
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** Web bağlantısıyla açılan teklif. Oturum istemez. Geçersiz bağlantı yeniden denenmez. */
export function useAcikTeklifSorgusu(belirtec: string) {
  return useQuery({
    queryKey: sorguAnahtari.acikTeklif(belirtec),
    queryFn: async ({ signal }): Promise<AcikTeklif> => {
      const { data } = await api.GET('/teklif-baglantisi/{belirtec}', {
        params: { path: { belirtec } },
        signal,
      });
      return dolu(data);
    },
    enabled: belirtec.length > 0,
    retry: false,
    // Belge önbellekte bekletilmez. Sayfa her açılışta sunucuya sorar.
    staleTime: 0,
    gcTime: 0,
  });
}

/** Müşterinin onayı. Oturum istemez. Yanıt açık teklifin yeni hâlidir. */
export function useAcikTeklifOnayi(belirtec: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmTeklifOnayIstegi'>): Promise<AcikTeklif> => {
      const { data } = await api.POST('/teklif-baglantisi/{belirtec}/onay', {
        params: { path: { belirtec } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.acikTeklif(belirtec), yeni),
    // Belge o arada değiştiyse müşteri yeni belgeyi görür.
    onError: () => istemci.invalidateQueries({ queryKey: sorguAnahtari.acikTeklif(belirtec) }),
  });
}

export type Urun = Sema<'CrmUrun'>;
export type UrunListesi = Sema<'CrmUrunListesi'>;

/** Ürün kataloğu. Oturumu açık her kullanıcı okur. */
export function useUrunlerSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmUrunler(),
    queryFn: async ({ signal }): Promise<UrunListesi> => {
      const { data } = await api.GET('/crm/urunler', { signal });
      return dolu(data);
    },
  });
}

export function useUrunEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<Urun> => {
      const { data } = await api.POST('/crm/urunler', { body: { alanlar } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useUrunGuncelle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      istek,
    }: {
      kod: string;
      istek: Sema<'CrmUrunGuncelleme'>;
    }): Promise<Urun> => {
      const { data } = await api.PATCH('/crm/urunler/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export type Bildirim = Sema<'CrmBildirim'>;
export type BildirimListesi = Sema<'CrmBildirimListesi'>;

/** Kullanıcının bildirimleri. Hatırlatmayı ve sayıyı sunucu üretir. */
export function useBildirimlerSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmBildirimler(),
    queryFn: async ({ signal }): Promise<BildirimListesi> => {
      const { data } = await api.GET('/crm/bildirimler', { signal });
      return dolu(data);
    },
  });
}

export function useBildirimGuncelle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({ kod, okundu }: { kod: string; okundu: boolean }): Promise<Bildirim> => {
      const { data } = await api.PATCH('/crm/bildirimler/{kod}', {
        params: { path: { kod } },
        body: { okundu },
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useBildirimleriOku() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<BildirimListesi> => {
      const { data } = await api.POST('/crm/bildirimler/okundu');
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmBildirimler(), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export type BildirimTercihi = Sema<'CrmBildirimTercihi'>;
export type BildirimTercihleri = Sema<'CrmBildirimTercihleri'>;

/** Kullanıcının kendi bildirim tercihleri. Bütün yollar kapalı başlar. */
export function useBildirimTercihleriSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmBildirimTercihleri(),
    queryFn: async ({ signal }): Promise<BildirimTercihleri> => {
      const { data } = await api.GET('/crm/bildirimler/tercihler', { signal });
      return dolu(data);
    },
  });
}

export function useBildirimTercihleriKaydet() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (govde: Sema<'CrmBildirimTercihGuncelleme'>): Promise<BildirimTercihleri> => {
      const { data } = await api.PUT('/crm/bildirimler/tercihler', { body: govde });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmBildirimTercihleri(), yeni),
    // Kayıt başka sekmede değiştiyse güncel tercih yeniden okunur.
    onError: () => istemci.invalidateQueries({ queryKey: sorguAnahtari.crmBildirimTercihleri() }),
  });
}

export type OtomatikKurallar = Sema<'CrmOtomatikKurallar'>;

/** Projenin otomatik kuralları ve son çalışması. */
export function useOtomatikKurallarSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmOtomatikKurallar(),
    queryFn: async ({ signal }): Promise<OtomatikKurallar> => {
      const { data } = await api.GET('/crm/otomatik-kurallar', { signal });
      return dolu(data);
    },
  });
}

export function useOtomatikKurallariKaydet() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (govde: Sema<'CrmOtomatikKurallarGuncelleme'>): Promise<OtomatikKurallar> => {
      const { data } = await api.PUT('/crm/otomatik-kurallar', { body: govde });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmOtomatikKurallar(), yeni),
    // Kurallar başka yerde değiştiyse güncel hâli yeniden okunur.
    onError: () => istemci.invalidateQueries({ queryKey: sorguAnahtari.crmOtomatikKurallar() }),
  });
}

export type Kullanici = Sema<'CrmKullanici'>;
export type KullaniciListesi = Sema<'CrmKullaniciListesi'>;
export type DenetimEylemi = Sema<'CrmDenetimEylemi'>;
export type DenetimListesi = Sema<'CrmDenetimListesi'>;

/** Projenin kullanıcıları. Yalnız işletme sahibi görür. */
export function useKullanicilarSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmKullanicilar(),
    queryFn: async ({ signal }): Promise<KullaniciListesi> => {
      const { data } = await api.GET('/crm/kullanicilar', { signal });
      return dolu(data);
    },
    retry: false,
  });
}

/** Rolü ya da hesap durumunu değiştirir. Son sahibi sunucu korur. */
export function useKullaniciGuncelle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      istek,
    }: {
      kod: string;
      istek: Sema<'CrmKullaniciGuncelleme'>;
    }): Promise<Kullanici> => {
      const { data } = await api.PATCH('/crm/kullanicilar/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export interface DenetimSuzgeci {
  eylem: DenetimEylemi | null;
  kullanici: string | null;
  /** Seçilen günler. Örnek: `2026-11-18`. İkisi de süzgece dahildir. */
  ilkGun: string | null;
  sonGun: string | null;
  sayfa: number;
}

/** İki süzgeç aynı kayıtları mı istiyor? Sayfaya bakılmaz. */
const ayniSuzgec = (a: DenetimSuzgeci, b: DenetimSuzgeci | undefined) =>
  a.eylem === b?.eylem &&
  a.kullanici === b.kullanici &&
  a.ilkGun === b.ilkGun &&
  a.sonGun === b.sonGun;

/**
 * Denetim kaydının bir sayfası. Süzmeyi ve sayfalamayı sunucu yapar.
 * Yeni sayfa gelene kadar eski sayfa ekranda kalır. Böylece liste boşalıp dolmaz.
 */
export function useDenetimKaydiSorgusu(suzgec: DenetimSuzgeci) {
  return useQuery({
    queryKey: sorguAnahtari.crmDenetimKaydi(suzgec),
    queryFn: async ({ signal }): Promise<DenetimListesi> => {
      const { data } = await api.GET('/crm/denetim-kaydi', {
        params: {
          query: {
            ...(suzgec.eylem ? { eylem: suzgec.eylem } : {}),
            ...(suzgec.kullanici ? { kullanici: suzgec.kullanici } : {}),
            ...(suzgec.ilkGun ? { ilk_gun: suzgec.ilkGun } : {}),
            ...(suzgec.sonGun ? { son_gun: suzgec.sonGun } : {}),
            sayfa: suzgec.sayfa,
          },
        },
        signal,
      });
      return dolu(data);
    },
    // Yalnız sayfa değişince eski satırlar durur. Süzgeç değişince durmaz: yeni süzgecin sonucu sanılırdı.
    placeholderData: (onceki, oncekiSorgu) =>
      ayniSuzgec(suzgec, oncekiSorgu?.queryKey[2] as DenetimSuzgeci | undefined)
        ? onceki
        : undefined,
    retry: false,
  });
}

export type Abonelik = Sema<'CrmAbonelik'>;
export type AbonelikOdemesi = Sema<'CrmAbonelikOdemesi'>;
export type OdemeKarari = Sema<'CrmOdemeKarari'>['karar'];

/** Abonelik planı ve ödeme geçmişi. İşletme sahibi ve muhasebe görür. */
export function useAbonelikSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmAbonelik(),
    queryFn: async ({ signal }): Promise<Abonelik> => {
      const { data } = await api.GET('/crm/abonelik', { signal });
      return dolu(data);
    },
    retry: false,
  });
}

/** Havale ya da EFT ile yapılan ödemeyi bildirir. Bildirimi sunucu doğrular. */
export function useOdemeBildir() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<Abonelik> => {
      const { data } = await api.POST('/crm/abonelik/odemeler', { body: { alanlar } });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmAbonelik(), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

/** Ödeme bildirimini onaylar ya da reddeder. Bitiş gününü sunucu uzatır. */
export function useOdemeKarari() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      istek,
    }: {
      kod: string;
      istek: Sema<'CrmOdemeKarari'>;
    }): Promise<Abonelik> => {
      const { data } = await api.PATCH('/crm/abonelik/odemeler/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmAbonelik(), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export type Talep = Sema<'CrmTalep'>;
export type TalepListesi = Sema<'CrmTalepListesi'>;
export type TalepAyrintisi = Sema<'CrmTalepAyrintisi'>;
export type TalepDurumu = Sema<'CrmTalepDurumu'>;
export type TalepOnceligi = Sema<'CrmTalepOnceligi'>;
export type TalepMesaji = Sema<'CrmTalepMesaji'>;
export type HazirYanit = Sema<'CrmHazirYanit'>;
export type DestekRaporu = Sema<'CrmDestekRaporu'>;

export interface TalepSuzgeci extends ListeSuzgeciSorgusu {
  durum?: TalepDurumu;
  kapsam?: 'hepsi' | 'benim' | 'atanmamis';
  oncelik?: TalepOnceligi;
  ara?: string;
}

/** Destek talepleri. Görünürlüğü, sırayı ve sayıları sunucu belirler. */
export function useTaleplerSorgusu(suzgec: TalepSuzgeci) {
  return useQuery({
    queryKey: sorguAnahtari.crmTalepler(JSON.stringify(suzgec)),
    queryFn: async ({ signal }): Promise<TalepListesi> => {
      const { data } = await api.GET('/crm/destek/talepler', {
        params: { query: suzgec },
        signal,
      });
      return dolu(data);
    },
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useTalepSorgusu(kod: string) {
  return useQuery({
    queryKey: sorguAnahtari.crmTalep(kod),
    queryFn: async ({ signal }): Promise<TalepAyrintisi> => {
      const { data } = await api.GET('/crm/destek/talepler/{kod}', {
        params: { path: { kod } },
        signal,
      });
      return dolu(data);
    },
    enabled: kod.length > 0,
    retry: false,
  });
}

export function useTalepEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<TalepAyrintisi> => {
      const { data } = await api.POST('/crm/destek/talepler', { body: { alanlar } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** Talebin durumunu, önceliğini ya da sorumlusunu değiştirir. Geçişi sunucu denetler. */
export function useTalepGuncelle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kod,
      istek,
    }: {
      kod: string;
      istek: Sema<'CrmTalepGuncelleme'>;
    }): Promise<TalepAyrintisi> => {
      const { data } = await api.PATCH('/crm/destek/talepler/{kod}', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTalep(yeni.talep.kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

/** Müşteriye yanıt ya da iç not yazar. Yanıtı sunucu e-postayla gönderir. */
/** Sorumlusu olmayan talebi kullanıcıya verir. Başkası önce aldıysa sunucu 409 döner. */
export function useTalepUstlen(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<TalepAyrintisi> => {
      const { data } = await api.POST('/crm/destek/talepler/{kod}/ustlen', {
        params: { path: { kod } },
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTalep(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export function useTalepYanitla(kod: string) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmTalepYaniti'>): Promise<TalepAyrintisi> => {
      const { data } = await api.POST('/crm/destek/talepler/{kod}/yanitlar', {
        params: { path: { kod } },
        body: istek,
      });
      return dolu(data);
    },
    onSuccess: (yeni) => istemci.setQueryData(sorguAnahtari.crmTalep(kod), yeni),
    onSettled: () => crmYenile(istemci),
  });
}

export function useHazirYanitlarSorgusu(etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.crmHazirYanitlar(),
    queryFn: async ({ signal }): Promise<HazirYanit[]> => {
      const { data } = await api.GET('/crm/destek/hazir-yanitlar', { signal });
      return dolu(data).hazir_yanitlar;
    },
    enabled: etkin,
    retry: false,
  });
}

/** Hazır yanıtı talebe göre doldurur. Yer tutucuları sunucu doldurur. */
export async function hazirYanitDoldur(kod: string, talep: string): Promise<string> {
  const { data } = await api.GET('/crm/destek/hazir-yanitlar/{kod}/doldur', {
    params: { path: { kod }, query: { talep } },
  });
  return dolu(data).metin;
}

/** Hazır yanıt ekler ya da değiştirir. Kod verilirse değiştirir. */
export function useHazirYanitKaydet() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async ({
      yanit,
      alanlar,
    }: {
      yanit: Pick<HazirYanit, 'kod' | 'surum'> | null;
      alanlar: FormVerisi;
    }): Promise<HazirYanit> => {
      if (yanit) {
        const { data } = await api.PATCH('/crm/destek/hazir-yanitlar/{kod}', {
          params: { path: { kod: yanit.kod } },
          body: { alanlar, surum: yanit.surum },
        });
        return dolu(data);
      }
      const { data } = await api.POST('/crm/destek/hazir-yanitlar', { body: { alanlar } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useHazirYanitSil() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (kod: string): Promise<void> => {
      await api.DELETE('/crm/destek/hazir-yanitlar/{kod}', { params: { path: { kod } } });
    },
    onSettled: () => crmYenile(istemci),
  });
}

export function useDestekRaporuSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmDestekRaporu(),
    queryFn: async ({ signal }): Promise<DestekRaporu> => {
      const { data } = await api.GET('/crm/destek/rapor', { signal });
      return dolu(data);
    },
  });
}

/** Oturumdaki kullanıcının imzasını kaydeder. Yalnız gönderilen alanlar değişir. */
export function useEpostaImzaKaydet() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi) => {
      const { data } = await api.PUT('/crm/eposta/imza', { body: { alanlar } });
      return dolu(data);
    },
    // Önizleme yenilenir. Çünkü imza e-postanın ve belgenin içindedir.
    onSuccess: () => istemci.invalidateQueries({ queryKey: ['crm', 'eposta-onizleme'] }),
  });
}

export type GrupListesi = Sema<'CrmGrupListesi'>;
export type GrupluListe = 'aday' | 'kisi' | 'kurum' | 'gorev';
export type SayilanListe = 'aday' | 'kurum' | 'gorev' | 'talep' | 'kisi';
export type AdayHunisi = Sema<'CrmAdayHunisi'>;
export type SayimTablosu = Sema<'CrmSayimTablosu'>;

/** Panonun sütunları. Gruplamayı ve sayıları sunucu yapar. */
export function useGruplarSorgusu(liste: GrupluListe, kosul?: string, ara?: string) {
  return useQuery({
    queryKey: [...sorguAnahtari.crmGruplar(liste), ...suzgecAnahtari({ kosul, ara })],
    queryFn: async ({ signal }): Promise<GrupListesi> => {
      const { data } = await api.GET('/crm/gruplar', {
        params: { query: { liste, ...(kosul ? { kosul } : {}), ...(ara ? { ara } : {}) } },
        signal,
      });
      return dolu(data);
    },
  });
}

export function useAdayHunisiSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmAdayHunisi(),
    queryFn: async ({ signal }): Promise<AdayHunisi> => {
      const { data } = await api.GET('/crm/aday-hunisi', { signal });
      return dolu(data);
    },
  });
}

export function useSayimSorgusu(liste: SayilanListe) {
  return useQuery({
    queryKey: sorguAnahtari.crmSayim(liste),
    queryFn: async ({ signal }): Promise<SayimTablosu> => {
      const { data } = await api.GET('/crm/sayim', { params: { query: { liste } }, signal });
      return dolu(data);
    },
  });
}

/** Panoda adayın durumunu değiştirir. Hangi duruma geçilebildiğine sunucu karar verir. */
export function useAdayDurumTasi() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: { kod: string; durum: AdayDurumu; surum: string }) => {
      const { data } = await api.PATCH('/crm/adaylar/{kod}', {
        params: { path: { kod: istek.kod } },
        body: { durum: istek.durum, surum: istek.surum },
      });
      return dolu(data);
    },
    onSettled: () => void crmYenile(istemci),
  });
}

export type Izinler = Sema<'CrmIzinler'>;

/**
 * Kullanıcının CRM izinleri. Sunucu rolden ve kapsamdan hesaplar. Ön yüz rol adına bakmaz.
 * İzinler oturum boyunca seyrek değişir. Bu yüzden yanıt bir süre taze sayılır.
 */
export function izinlerSorgusu() {
  return queryOptions({
    queryKey: sorguAnahtari.crmIzinler(),
    queryFn: async ({ signal }): Promise<Izinler> => {
      const { data } = await api.GET('/crm/izinler', { signal });
      return dolu(data);
    },
    staleTime: 60_000,
    // İzinler okunamadıysa her yeni bileşen isteği yeniden başlatmaz. Aksi halde hatalı uç
    // art arda çağrılır. Kullanıcı sayfayı yenileyince ya da pencereye dönünce yeniden denenir.
    retryOnMount: false,
  });
}

export function useIzinlerSorgusu() {
  return useQuery(izinlerSorgusu());
}

/** Yeni kullanıcı davet eder. Alanlar "kullanici-davet" formunun şemasına uyar. */
export function useKullaniciDavetEt() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (alanlar: FormVerisi): Promise<Kullanici> => {
      const { data } = await api.POST('/crm/kullanicilar', { body: { alanlar } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

export type TelefonTakvimi = Sema<'CrmTelefonTakvimi'>;

/** Kullanıcının telefon takvimi. Adres gizlidir ve yalnız sahibine gelir. */
export function useTelefonTakvimiSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmTelefonTakvimi(),
    queryFn: async ({ signal }): Promise<TelefonTakvimi> => {
      const { data } = await api.GET('/crm/telefon-takvimi', { signal });
      return dolu(data);
    },
  });
}

export type TelefonTakvimiIsi = 'ac' | 'yenile' | 'kapat';

/** Telefon takvimini açar, yeni adres verir ya da kapatır. Yanıt takvimin yeni durumudur. */
export function useTelefonTakvimiIsi() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (is: TelefonTakvimiIsi): Promise<TelefonTakvimi> => {
      const yanit =
        is === 'ac'
          ? await api.POST('/crm/telefon-takvimi')
          : is === 'yenile'
            ? await api.POST('/crm/telefon-takvimi/yenile')
            : await api.DELETE('/crm/telefon-takvimi');
      return dolu(yanit.data);
    },
    onSuccess: (veri) => istemci.setQueryData(sorguAnahtari.crmTelefonTakvimi(), veri),
  });
}

export type Baglanti = Sema<'CrmBaglanti'>;
export type BaglantiTuru = Sema<'CrmBaglantiTuru'>;
export type BaglantiDurumu = Sema<'CrmBaglantiDurumu'>;
export type BaglantiListesi = Sema<'CrmBaglantiListesi'>;

/**
 * Kullanıcının e-posta, takvim ve kişi bağlantıları. Her kullanıcı yalnız kendi bağlantısını görür.
 * `yenileme` verilirse liste o aralıkla yeniden okunur. Ekran süren eşitlemenin sonucunu böyle öğrenir.
 */
export function useBaglantilarSorgusu(yenileme: number | false = false) {
  return useQuery({
    refetchInterval: yenileme,
    queryKey: sorguAnahtari.crmBaglantilar(),
    queryFn: async ({ signal }): Promise<BaglantiListesi> => {
      const { data } = await api.GET('/crm/baglantilar', { signal });
      return dolu(data);
    },
  });
}

/** Bağlantıyı başlatır. Sunucu sağlayıcının yetki sayfasının adresini döner. */
export function useBaglantiBaslat() {
  return useMutation({
    mutationFn: async ({
      tur,
      donusYolu,
    }: {
      tur: BaglantiTuru;
      donusYolu: string;
    }): Promise<Sema<'CrmBaglantiBaslatma'>> => {
      const { data } = await api.POST('/crm/baglantilar/{tur}/baslat', {
        params: { path: { tur } },
        body: { donus_yolu: donusYolu },
      });
      return dolu(data);
    },
  });
}

export function useBaglantiKaldir() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (tur: BaglantiTuru): Promise<Baglanti> => {
      const { data } = await api.DELETE('/crm/baglantilar/{tur}', { params: { path: { tur } } });
      return dolu(data);
    },
    onSettled: () => crmYenile(istemci),
  });
}

/** Sunucudan posta kutusunu ya da takvimi şimdi çekmesini ister. Sunucu işi sıraya koyar. */
export function useBaglantiEsitle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (tur: BaglantiTuru): Promise<Baglanti> => {
      const { data } = await api.POST('/crm/baglantilar/{tur}/esitle', {
        params: { path: { tur } },
      });
      return dolu(data);
    },
    // Eşitleme arka planda sürer. Kişi ve görev listeleri iş bitince yenilenir, şimdi değil.
    onSettled: () => istemci.invalidateQueries({ queryKey: sorguAnahtari.crmBaglantilar() }),
  });
}

/** Kişi bağlantısını takvimin ayarıyla kurar. Gizli anahtar sunucudan çıkmaz. */
export function useBaglantiKur() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (tur: BaglantiTuru): Promise<BaglantiListesi> => {
      const { data } = await api.POST('/crm/baglantilar/{tur}/kur', { params: { path: { tur } } });
      return dolu(data);
    },
    onSuccess: (liste) => istemci.setQueryData(sorguAnahtari.crmBaglantilar(), liste),
  });
}

export type PostaKutusu = Sema<'CrmPostaKutusu'>;
export type PostaKutulari = Sema<'CrmPostaKutulari'>;
export type PostaKutusuTuru = Sema<'CrmPostaKutusuTuru'>;

/** Kullanıcının şirket posta kutusu. Ortak kutu yalnız ayarları yönetebilen kullanıcıya gelir. */
export function usePostaKutulariSorgusu(yenileme: number | false = false) {
  return useQuery({
    refetchInterval: yenileme,
    queryKey: sorguAnahtari.crmPostaKutulari(),
    queryFn: async ({ signal }): Promise<PostaKutulari> => {
      const { data } = await api.GET('/crm/posta-kutusu', { signal });
      return dolu(data);
    },
  });
}

/** `bagla` işi parola taşır. Parola yalnız istekte durur, iş bitince bellekten de silinir. */
export type PostaKutusuIsi =
  | { is: 'bagla'; tur: PostaKutusuTuru; adres: string; parola: string }
  | { is: 'esitle' | 'kaldir'; tur: PostaKutusuTuru };

/** Sunucu kutuyu bağlarken posta sunucusuna da bağlanır. Bu yüzden daha uzun beklenir. */
const POSTA_SURESI_MS = 60_000;

/** Kutuyu bağlar, şimdi denetler ya da kaldırır. Yanıt kutunun yeni durumudur. */
export function usePostaKutusuIsi() {
  const istemci = useQueryClient();
  return useMutation({
    // Bitmiş işin değişkenleri bellekte kalmaz. Parola böylece ekrandan sonra yaşamaz.
    gcTime: 0,
    mutationFn: async (istek: PostaKutusuIsi): Promise<PostaKutusu> => {
      const params = { path: { tur: istek.tur } };
      const yanit =
        istek.is === 'bagla'
          ? await api.POST('/crm/posta-kutusu/{tur}', {
              params,
              body: { adres: istek.adres, parola: istek.parola },
              ...sureSinyali(POSTA_SURESI_MS),
            })
          : istek.is === 'esitle'
            ? await api.POST('/crm/posta-kutusu/{tur}/esitle', {
                params,
                ...sureSinyali(POSTA_SURESI_MS),
              })
            : await api.DELETE('/crm/posta-kutusu/{tur}', { params, ...sureSinyali() });
      return dolu(yanit.data);
    },
    onSuccess: (kutu) =>
      istemci.setQueryData<PostaKutulari>(
        sorguAnahtari.crmPostaKutulari(),
        (eski) =>
          eski && { ...eski, kutular: eski.kutular.map((k) => (k.tur === kutu.tur ? kutu : k)) },
      ),
    onError: () => void istemci.invalidateQueries({ queryKey: sorguAnahtari.crmPostaKutulari() }),
  });
}

export type RehberKisisi = Sema<'CrmRehberKisisi'>;

/** Rehberde olup CRM'de olmayan kişiler. Sunucu rehberi o anda okur. Bu yüzden yalnız istenince çalışır. */
export function useRehberSorgusu(tur: BaglantiTuru, etkin: boolean) {
  return useQuery({
    queryKey: sorguAnahtari.crmRehber(tur),
    enabled: etkin,
    staleTime: 0,
    gcTime: 0,
    // Her okuma bütün rehberi sağlayıcıdan getirir. Kullanıcı başka sekmeden dönünce yeniden okunmaz.
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }): Promise<Sema<'CrmRehberKisileri'>> => {
      const { data } = await api.GET('/crm/rehber/{tur}', { params: { path: { tur } }, signal });
      return dolu(data);
    },
  });
}

/** Rehberden seçilen kişileri CRM'e ekler. */
export function useRehberdenAl(tur: BaglantiTuru) {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (kimlikler: string[]): Promise<Sema<'CrmRehberSonucu'>> => {
      const { data } = await api.POST('/crm/rehber/{tur}', {
        params: { path: { tur } },
        body: { kimlikler },
      });
      return dolu(data);
    },
    onSuccess: () => crmYenile(istemci),
  });
}

/** Kişi kartı dosyası. Kod verilmezse kullanıcının sorumlu olduğu bütün kişiler gelir. */
export async function kisiKartiGetir(kod?: string): Promise<Sema<'CrmKisiKarti'>> {
  const { data } =
    kod === undefined
      ? await api.GET('/crm/rehber/kart')
      : await api.GET('/crm/kisiler/{kod}/kart', { params: { path: { kod } } });
  return dolu(data);
}
