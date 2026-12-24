import { useQuery } from '@tanstack/react-query';
import { api, type Sema } from '@/baglanti/api';

/**
 * "Bugün" sayfasının model katmanı.
 *
 * Çerçeve ve her bölüm ayrı sorgudur. Böylece bir bölüm hata verince öteki bölümler çalışır.
 * Rol ve proje oturumdan gelir. İstekte rol ya da proje yoktur. Bu kancalar hesap yapmaz.
 */

export type BolumKimligi = Sema<'BugunBolumKimligi'>;

/** "Bugün" sayfasının sorgu anahtarları. Yalnız bu özellik kullanır. */
export const bugunAnahtari = {
  cerceve: () => ['bugun', 'cerceve'] as const,
  bolum: (kimlik: BolumKimligi) => ['bugun', 'bolum', kimlik] as const,
};

/** `GET /bugun`: gün başlığı ve rolün gördüğü bölümler. */
export function useBugunSorgusu() {
  return useQuery({
    queryKey: bugunAnahtari.cerceve(),
    queryFn: async () => {
      const { data } = await api.GET('/bugun');
      if (!data) throw new Error('Bugün sayfası boş geldi.');
      return data;
    },
  });
}

/** `GET /bugun/bolumler/{bolum}`: bir bölümün satırları. */
export function useBugunBolumuSorgusu(kimlik: BolumKimligi) {
  return useQuery({
    queryKey: bugunAnahtari.bolum(kimlik),
    queryFn: async () => {
      const { data } = await api.GET('/bugun/bolumler/{bolum}', {
        params: { path: { bolum: kimlik } },
      });
      if (!data) throw new Error('Bölüm boş geldi.');
      return data;
    },
  });
}
