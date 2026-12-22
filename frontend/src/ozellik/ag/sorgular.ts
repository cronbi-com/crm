import { useQuery } from '@tanstack/react-query';
import { api, ApiHatasi, sorguAnahtari } from '@/baglanti/api';

/** Yetki ve bulunamadı hataları yeniden denenmez. Sonuç değişmez. */
function yenidenDene(sayac: number, hata: Error): boolean {
  if (hata instanceof ApiHatasi && hata.durum >= 400 && hata.durum < 500) return false;
  return sayac < 2;
}

/** Bakan kişinin görebildiği ağ. Kapsamı sunucu belirler. */
export function useAgSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.ag(),
    queryFn: async () => (await api.GET('/ag')).data,
  });
}

/** Ağdaki tek ortağın ayrıntısı. Görünmeyen ortak için sunucu 403 döner. */
export function useAgOrtagiSorgusu(ortakKodu: string) {
  return useQuery({
    queryKey: sorguAnahtari.agOrtagi(ortakKodu),
    queryFn: async () =>
      (await api.GET('/ag/{ortak_kodu}', { params: { path: { ortak_kodu: ortakKodu } } })).data,
    retry: yenidenDene,
    enabled: ortakKodu.length > 0,
  });
}
