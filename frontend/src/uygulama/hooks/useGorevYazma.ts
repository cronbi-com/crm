import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

/**
 * Görevi değiştiren ve ekleyen istekler. "Bugün", "Görevlerim" ve kayıt sayfaları aynı isteği kullanır.
 * Yazma bitince CRM ve "Bugün" sorguları yenilenir. Hata olsa da yenilenir. Böylece eski sürüm kalmaz.
 */
export type Gorev = Sema<'CrmGorev'>;
export type GorevDegisikligi = Omit<Sema<'CrmGorevGuncelleme'>, 'surum'>;

function gorevleriYenile(istemci: QueryClient) {
  return Promise.all([
    istemci.invalidateQueries({ queryKey: sorguAnahtari.crm() }),
    istemci.invalidateQueries({ queryKey: ['bugun'] }),
  ]);
}

/** Bir istek tek değişiklik taşır: durum, pano sütunu, erteleme ya da form alanları. */
export function useGorevDegistir() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: {
      kod: string;
      surum: string;
      degisiklik: GorevDegisikligi;
    }): Promise<Gorev> => {
      const { data } = await api.PATCH('/crm/gorevler/{kod}', {
        params: { path: { kod: istek.kod } },
        body: { ...istek.degisiklik, surum: istek.surum },
      });
      if (!data) throw new Error('Görev boş geldi.');
      return data;
    },
    // Yenileme beklenir. "Bugün" ekranında geri alınan görevin satırı yenilenen listeden gelir.
    onSettled: () => gorevleriYenile(istemci),
  });
}

/** Kayda görev ekler. Alanlar görev formunun şemasına uyar. */
export function useGorevEkle() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (istek: Sema<'CrmKayitIstegi'>): Promise<Gorev> => {
      const { data } = await api.POST('/crm/gorevler', { body: istek });
      if (!data) throw new Error('Görev boş geldi.');
      return data;
    },
    onSettled: () => void gorevleriYenile(istemci),
  });
}
