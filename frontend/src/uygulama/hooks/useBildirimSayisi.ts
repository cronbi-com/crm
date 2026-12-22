import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari } from '@/baglanti/api';

/**
 * Menüdeki okunmamış bildirim sayısı. Sayıyı sunucu verir. Burada sayım yapılmaz.
 *
 * Anahtar `crm` önekiyle başlar. Bu yüzden her CRM yazmasından sonra sayı yeniden okunur.
 * Örneğin kullanıcı bildirimi okundu yapınca menüdeki sayı düşer.
 * `etkin` yanlışsa istek gitmez. Örneğin oturum yoksa ya da rol "Bildirimler" sayfasını görmüyorsa.
 * Sayı okunamazsa menü sayısız çizilir. Menü bu yüzden bozulmaz.
 */
export function useBildirimSayisi(etkin: boolean): number | null {
  const sorgu = useQuery({
    queryKey: sorguAnahtari.crmBildirimSayisi(),
    queryFn: async ({ signal }): Promise<number> => {
      const { data } = await api.GET('/crm/bildirimler/sayi', { signal });
      if (!data) throw new Error('Bildirim sayısı boş geldi.');
      return data.okunmamis_sayisi;
    },
    enabled: etkin,
    retry: false,
  });
  return sorgu.data ?? null;
}
