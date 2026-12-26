/**
 * Yapay zekâ ayarlarının Model katmanı (sözleşme: `api/paths/yapay-zeka.yaml`).
 *
 * Ayar ekranını yalnız sistem yöneticisi açar. Menü bu bilgiyi oturum yanıtından okur.
 * Ekran `GET /yapay-zeka/ayarlar` ucunu ister. Sunucu 403 dönerse ekran sunucunun cümlesini yazar.
 *
 * Yazma işlemleri düz işlevlerdir, `useMutation` değildir. Neden: TanStack Query yazma işleminin
 * girdisini önbellekte tutar. Anahtarın değeri hiçbir depoda kalmamalıdır. Değer yalnız isteğin
 * gövdesinde gider. Bu dosya değeri saklamaz, günlüğe yazmaz ve adrese koymaz.
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api, ApiHatasi } from './istemci';
import { sorguAnahtari } from './sorgular';
import type { components } from './tipler';

type Sema<Ad extends keyof components['schemas']> = components['schemas'][Ad];

export type YzAyarlar = Sema<'YzAyarlar'>;
export type YzSaglayici = Sema<'YzSaglayici'>;
export type YzAnahtar = Sema<'YzAnahtar'>;
export type YzEklenebilirSaglayici = Sema<'YzEklenebilirSaglayici'>;
export type YzKademeKodu = Sema<'YzKademeKodu'>;
export type YzApiTuru = Sema<'YzApiTuru'>;
export type YzModeller = Sema<'YzModeller'>;
export type YzDeneme = Sema<'YzDeneme'>;
export type YzKullanim = Sema<'YzKullanim'>;
export type YzKullanimKalemi = Sema<'YzKullanimKalemi'>;
export type YzGecisler = Sema<'YzGecisler'>;
export type YzGecis = Sema<'YzGecis'>;

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Sunucu boş yanıt döndü.');
  return veri;
}

/** Sunucunun reddettiği istek yeniden denenmez. Yalnız ağ hatası bir kez yeniden denenir. */
function yenidenDene(deneme: number, hata: unknown): boolean {
  return !(hata instanceof ApiHatasi) && deneme < 1;
}

/** Sunucu "oturum yok" ya da "yetki yok" dediyse doğrudur. Ağ hatası yetkisizlik değildir. */
export function yetkiHatasiMi(hata: unknown): boolean {
  return hata instanceof ApiHatasi && (hata.durum === 401 || hata.durum === 403);
}

/** Ayar ekranının verisi. `etkin` yanlışsa istek gitmez. Örneğin oturum yokken. */
export function useYapayZekaAyarlari(etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.yapayZekaAyarlari(),
    queryFn: async ({ signal }): Promise<YzAyarlar> => {
      const { data } = await api.GET('/yapay-zeka/ayarlar', { signal });
      return dolu(data);
    },
    enabled: etkin,
    retry: yenidenDene,
    // Sunucu isteği reddettiyse pencere öne gelince yeniden sorulmaz. Böylece yetkisi olmayan
    // kullanıcı her odakta yeni bir 403 isteği göndermez.
    refetchOnWindowFocus: (sorgu) => !(sorgu.state.error instanceof ApiHatasi),
  });
}

/**
 * Kullanıcı yapay zekâ ayarlarını yönetebiliyor mu? Menü bu bilgiyle öğeyi gösterir ya da gizler.
 * Cevap oturum yanıtındadır. Böylece her sayfada ayrı istek gitmez.
 * Eski backend bu alanı göndermez. O zaman ayar ucu sorulur: başarıyla dönerse cevap evettir.
 * Cevap gelene kadar sonuç yanlıştır. Böylece menü izinsiz öğe göstermez.
 * Sunucu sonradan yetkiyi reddederse öğe gizlenir. Geçici ağ hatası öğeyi gizlemez.
 */
export function useYapayZekaYonetimi(oturum: { sistemYoneticisi?: boolean } | null): boolean {
  const oturumdaki = oturum?.sistemYoneticisi;
  const etkin = oturum !== null && oturumdaki === undefined;
  const sorgu = useYapayZekaAyarlari(etkin);
  if (oturumdaki !== undefined) return oturumdaki;
  return etkin && sorgu.data !== undefined && !yetkiHatasiMi(sorgu.error);
}

export function useYapayZekaKullanimi(gunSayisi: number, etkin: boolean) {
  return useQuery({
    queryKey: sorguAnahtari.yapayZekaKullanimi(gunSayisi),
    queryFn: async ({ signal }): Promise<YzKullanim> => {
      const { data } = await api.GET('/yapay-zeka/kullanim', {
        params: { query: { gun_sayisi: gunSayisi } },
        signal,
      });
      return dolu(data);
    },
    enabled: etkin,
    retry: yenidenDene,
  });
}

export function useYapayZekaGecisleri(sayfa: number, etkin: boolean) {
  return useQuery({
    queryKey: sorguAnahtari.yapayZekaGecisleri(sayfa),
    queryFn: async ({ signal }): Promise<YzGecisler> => {
      const { data } = await api.GET('/yapay-zeka/gecisler', {
        params: { query: { sayfa } },
        signal,
      });
      return dolu(data);
    },
    enabled: etkin,
    retry: yenidenDene,
    // Sayfa değişince eski sayfanın satırları yeni sayfa numarasının altında görünmez.
    placeholderData: undefined,
  });
}

/** Sunucunun döndüğü yeni ayarları önbelleğe yazar. Ekran sunucunun gerçek cevabını gösterir. */
async function ayarlariYaz(istemci: QueryClient, ayarlar: YzAyarlar): Promise<YzAyarlar> {
  // Süren eski bir okuma varsa durdurulur. Yoksa geç gelen eski cevap yeni cevabı ezer.
  await istemci.cancelQueries({ queryKey: sorguAnahtari.yapayZekaAyarlari() });
  istemci.setQueryData(sorguAnahtari.yapayZekaAyarlari(), ayarlar);
  return ayarlar;
}

/** Ekranın bütün verisini sunucudan yeniden okur. Süreli durumlar sunucuda okunurken biter. */
export function yapayZekayiYenile(istemci: QueryClient): Promise<void> {
  return istemci.invalidateQueries({ queryKey: sorguAnahtari.yapayZeka() });
}

export async function yzAyarDegistir(
  istemci: QueryClient,
  degisiklik: Sema<'YzAyarDegisikligi'>,
): Promise<YzAyarlar> {
  const { data } = await api.PATCH('/yapay-zeka/ayarlar', { body: degisiklik });
  return ayarlariYaz(istemci, dolu(data));
}

export async function yzSaglayiciEkle(
  istemci: QueryClient,
  istek: Sema<'YzSaglayiciEklemeIstegi'>,
): Promise<YzAyarlar> {
  const { data } = await api.POST('/yapay-zeka/saglayicilar', { body: istek });
  return ayarlariYaz(istemci, dolu(data));
}

export async function yzSirayiYaz(istemci: QueryClient, sira: string[]): Promise<YzAyarlar> {
  const { data } = await api.PUT('/yapay-zeka/saglayicilar/sira', { body: { sira } });
  return ayarlariYaz(istemci, dolu(data));
}

export async function yzSaglayiciDegistir(
  istemci: QueryClient,
  kod: string,
  degisiklik: Sema<'YzSaglayiciDegisikligi'>,
): Promise<YzAyarlar> {
  const { data } = await api.PATCH('/yapay-zeka/saglayicilar/{kod}', {
    params: { path: { kod } },
    body: degisiklik,
  });
  return ayarlariYaz(istemci, dolu(data));
}

export async function yzSaglayiciSil(istemci: QueryClient, kod: string): Promise<void> {
  await api.DELETE('/yapay-zeka/saglayicilar/{kod}', { params: { path: { kod } } });
  await yapayZekayiYenile(istemci);
}

/**
 * Sağlayıcıya anahtar ekler. `deger` anahtarın değeridir ve yalnız bu isteğin gövdesinde gider.
 * İşlev değeri saklamaz. Yanıt değeri taşımaz.
 */
export async function yzAnahtarEkle(
  istemci: QueryClient,
  kod: string,
  etiket: string,
  deger: string,
): Promise<YzAnahtar> {
  const { data } = await api.POST('/yapay-zeka/saglayicilar/{kod}/anahtarlar', {
    params: { path: { kod } },
    body: { etiket, api_key: deger },
  });
  await yapayZekayiYenile(istemci);
  return dolu(data);
}

/** Anahtarın değerini yeniler. Sunucu durumu sıfırlar. İşlev değeri saklamaz. */
export async function yzAnahtarDegeriniYenile(
  istemci: QueryClient,
  kimlik: string,
  deger: string,
): Promise<YzAnahtar> {
  const { data } = await api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', {
    params: { path: { kimlik } },
    body: { api_key: deger },
  });
  await yapayZekayiYenile(istemci);
  return dolu(data);
}

/** Anahtarı açar, kapatır ya da yeniden açar. Bu işlev anahtarın değerini taşımaz. */
export async function yzAnahtarDegistir(
  istemci: QueryClient,
  kimlik: string,
  degisiklik: { etkin: boolean } | { yeniden_ac: true },
): Promise<YzAnahtar> {
  const { data } = await api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', {
    params: { path: { kimlik } },
    body: degisiklik,
  });
  await yapayZekayiYenile(istemci);
  return dolu(data);
}

export async function yzAnahtarSil(istemci: QueryClient, kimlik: string): Promise<void> {
  await api.DELETE('/yapay-zeka/anahtarlar/{kimlik}', { params: { path: { kimlik } } });
  await yapayZekayiYenile(istemci);
}

/** Anahtarı canlı dener. Sunucu sağlayıcıya küçük bir istek gönderir. */
export async function yzAnahtarDene(istemci: QueryClient, kimlik: string): Promise<YzDeneme> {
  const { data } = await api.POST('/yapay-zeka/anahtarlar/{kimlik}/dene', {
    params: { path: { kimlik } },
  });
  await yapayZekayiYenile(istemci);
  return dolu(data);
}
