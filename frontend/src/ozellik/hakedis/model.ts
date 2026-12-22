import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari } from '@/baglanti/api';

/**
 * Hakediş ekranlarının model katmanı.
 *
 * Bu kancalar yalnız API'den veri alır. Hesap yapmaz.
 * Görünüm modelleri bu kancaları kullanır. Görünüm bu dosyayı doğrudan kullanmaz.
 */

/** Kullanıcının görebildiği aylar. Yeni ay öncedir. */
export function useHakedisAylariSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.hakedisAylari(),
    queryFn: async () => {
      const { data } = await api.GET('/hakedis/aylar');
      if (!data) throw new Error('Ay listesi boş geldi.');
      return data;
    },
  });
}

/**
 * Bir ayın satırları. Yönetim ekibi `ortak` süzgecini verebilir.
 * `etkin` yanlışsa istek atılmaz. Örneğin adres geçersizse.
 */
export function useHakedisAyiSorgusu(ay: string, ortak?: string, etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.hakedisAyi(ay, ortak),
    enabled: etkin,
    queryFn: async () => {
      const { data } = await api.GET('/hakedis', {
        params: { query: ortak ? { ay, ortak } : { ay } },
      });
      if (!data) throw new Error('Ay bilgisi boş geldi.');
      return data;
    },
  });
}

/** Tek bir satırın hesap izi. Kimlik yokken istek atılmaz. */
export function useHakedisAciklamasiSorgusu(id: string | null) {
  return useQuery({
    queryKey: sorguAnahtari.hakedisAciklamasi(id ?? ''),
    enabled: id !== null,
    queryFn: async () => {
      const { data } = await api.GET('/hakedis/{id}/aciklama', {
        params: { path: { id: id ?? '' } },
      });
      if (!data) throw new Error('Açıklama boş geldi.');
      return data;
    },
  });
}

/** Kadrolu uzmanın bir aylık maaş, kota ve prim bilgisi. */
export function useKadroluPrimleriSorgusu(ay: string, etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.kadroluPrimleri(ay),
    enabled: etkin,
    queryFn: async () => {
      const { data } = await api.GET('/hakedis/prim', { params: { query: { ay } } });
      if (!data) throw new Error('Prim bilgisi boş geldi.');
      return data;
    },
  });
}

/** Mevcut müşterinin ücretsiz kullanım ödülleri. */
export function useOdullerSorgusu(etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.oduller(),
    enabled: etkin,
    queryFn: async () => {
      const { data } = await api.GET('/hakedis/oduller');
      if (!data) throw new Error('Ödül listesi boş geldi.');
      return data;
    },
  });
}
