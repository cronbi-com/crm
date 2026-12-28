import { MutationCache, QueryCache, QueryClient, keepPreviousData } from '@tanstack/react-query';
import { ApiHatasi, BELIRTEC_ESKI } from '@/baglanti/api/istemci';
import { OTURUM_SORGU_ANAHTARI } from '@/baglanti/oturum';

function oturumKapandiMi(hata: unknown): boolean {
  return hata instanceof ApiHatasi && hata.durum === 401;
}
const belirtecEskidiMi = (hata: unknown): boolean =>
  hata instanceof ApiHatasi && hata.kod === BELIRTEC_ESKI;

/**
 * Sorgu istemcisini kurar.
 * Bir istek 401 alırsa oturum sayfanın ortasında kapanmıştır.
 * Bu durumda istemci oturum sorgusunu yeniden okur. Oturum yoksa koruma giriş sayfasını açar.
 * Uyarlayıcı dönüş adresini saklar. Giriş bitince kullanıcı aynı sayfaya döner.
 *
 * Bu dosya yönlendiriciyi içe aktarmaz. Modül girişi (`src/modul`) istemciyi buradan alır.
 */
export function sorguIstemcisiOlustur(): QueryClient {
  const oturumuYenile = () => {
    void istemci.invalidateQueries({ queryKey: OTURUM_SORGU_ANAHTARI });
  };
  const istemci: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (hata, sorgu) => {
        // Oturum sorgusunun kendi hatası yeniden okumayı tetiklemez. Yoksa döngü olur.
        if (sorgu.queryKey[0] === OTURUM_SORGU_ANAHTARI[0]) return;
        if (oturumKapandiMi(hata)) oturumuYenile();
      },
    }),
    mutationCache: new MutationCache({
      onError: (hata) => {
        // Oturum yeniden okununca belirteç de yenilenir. Kullanıcının ikinci denemesi geçer.
        if (oturumKapandiMi(hata) || belirtecEskidiMi(hata)) oturumuYenile();
      },
    }),
    defaultOptions: {
      mutations: {
        /*
         * İnternet yokken yazma işi hemen hata verir. Varsayılan ayarda iş bekletilir:
         * pencere kilitli kalır ve iş, bağlantı gelince kullanıcı istemeden gider.
         */
        networkMode: 'always',
      },
      queries: {
        retry: 1,
        refetchOnWindowFocus: !import.meta.env.DEV,
        /*
         * Süzgeç ya da seçim değişince yeni veri gelene kadar eski veri ekranda kalır.
         * Böylece ekran "Yükleniyor" durumuna düşmez ve sayfa yeniden yüklenmiş gibi görünmez.
         */
        placeholderData: keepPreviousData,
      },
    },
  });
  return istemci;
}
