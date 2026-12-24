import { useQuery } from '@tanstack/react-query';
import { api, type Sema } from '@/baglanti/api';

/**
 * Dashboard sayfasının model katmanı.
 *
 * Çerçeve, ana rakamlar, her grafik ve hakediş bölümü ayrı sorgudur.
 * Böylece bir parça hata verince öteki parçalar çalışır. Bu kancalar hesap yapmaz.
 */

export type Donem = Sema<'DashboardDonemi'>;
export type GrafikKimligi = Sema<'DashboardGrafikKimligi'>;

export const DONEMLER: readonly Donem[] = ['bu-hafta', 'bu-ay', 'bu-ceyrek'];
export const VARSAYILAN_DONEM: Donem = 'bu-ay';

/** Adresteki dönemi okur. Tanınmayan değer sunucuya gitmez, varsayılan dönem kullanılır. */
export function donemOku(deger: unknown): Donem {
  return DONEMLER.find((d) => d === deger) ?? VARSAYILAN_DONEM;
}

/** Dashboard sayfasının sorgu anahtarları. Yalnız bu özellik kullanır. */
export const dashboardAnahtari = {
  /** Sayfanın bütün sorgularının ortak öneki. */
  hepsi: () => ['dashboard'] as const,
  cerceve: (donem: Donem) => ['dashboard', 'cerceve', donem] as const,
  gostergeler: (donem: Donem) => ['dashboard', 'gostergeler', donem] as const,
  grafik: (kimlik: GrafikKimligi, donem: Donem) => ['dashboard', 'grafik', kimlik, donem] as const,
  hakedis: (donem: Donem) => ['dashboard', 'hakedis', donem] as const,
};

/** `GET /dashboard`: dönem, özet cümlesi ve rolün gördüğü parçalar. */
export function useDashboardSorgusu(donem: Donem) {
  return useQuery({
    queryKey: dashboardAnahtari.cerceve(donem),
    queryFn: async () => {
      const { data } = await api.GET('/dashboard', { params: { query: { donem } } });
      if (!data) throw new Error('Dashboard boş geldi.');
      return data;
    },
    // Dönem değişince eski çerçeve ekranda kalır. Böylece sayfa boşalıp yeniden dolmaz.
    placeholderData: (onceki) => onceki,
  });
}

/** `GET /dashboard/gostergeler`: dönemin ana rakamları. */
export function useGostergelerSorgusu(donem: Donem) {
  return useQuery({
    queryKey: dashboardAnahtari.gostergeler(donem),
    queryFn: async () => {
      const { data } = await api.GET('/dashboard/gostergeler', { params: { query: { donem } } });
      if (!data) throw new Error('Rakamlar boş geldi.');
      return data;
    },
    placeholderData: (onceki) => onceki,
  });
}

/** `GET /dashboard/grafikler/{grafik}`: tek grafik. */
export function useGrafikSorgusu(kimlik: GrafikKimligi, donem: Donem) {
  return useQuery({
    queryKey: dashboardAnahtari.grafik(kimlik, donem),
    queryFn: async () => {
      const { data } = await api.GET('/dashboard/grafikler/{grafik}', {
        params: { path: { grafik: kimlik }, query: { donem } },
      });
      if (!data) throw new Error('Grafik boş geldi.');
      return data;
    },
    placeholderData: (onceki) => onceki,
  });
}

/** `GET /dashboard/hakedis`: dönemin bittiği ayın hakediş özeti. */
export function useHakedisSorgusu(donem: Donem) {
  return useQuery({
    queryKey: dashboardAnahtari.hakedis(donem),
    queryFn: async () => {
      const { data } = await api.GET('/dashboard/hakedis', { params: { query: { donem } } });
      if (!data) throw new Error('Hakediş bölümü boş geldi.');
      return data;
    },
    placeholderData: (onceki) => onceki,
  });
}
