/**
 * Son bakılan kayıtlar. Liste kullanıcının ve projenindir. Listeyi sunucu saklar.
 * Kayıt sayfası açılınca kayıt listeye yazılır. Yazma başarısız olursa kullanıcıya hata gösterilmez.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '@/baglanti/api';
import { sorguAnahtari } from '@/baglanti/api/sorgular/anahtarlar';
import type { components } from '@/baglanti/api/tipler';
import { gecerliKodMu } from '../ortak/model';

export type AramaTuru = components['schemas']['CrmAramaTuru'];

export function useSonBakilanlarSorgusu(etkin = true) {
  return useQuery({
    queryKey: sorguAnahtari.crmSonBakilanlar(),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/son-bakilanlar', { signal });
      return data?.kayitlar ?? [];
    },
    enabled: etkin,
    // Kullanıcı kayıt açıp geri döner. Liste her açılışta yeniden okunur.
    staleTime: 0,
  });
}

/** Açılan kaydı son bakılanlara yazar. Kayıt sayfaları çağırır. */
export function useSonBakilan(tur: AramaTuru, kod: string): void {
  const istemci = useQueryClient();
  useEffect(() => {
    if (!gecerliKodMu(kod)) return;
    api
      .POST('/crm/son-bakilanlar', { body: { kayit_turu: tur, kayit_kodu: kod } })
      .then(async ({ data }) => {
        if (!data) return;
        // Ctrl+K penceresi listeyi aynı anda okuyabilir. O eski yanıt yeni listeyi ezmesin.
        await istemci.cancelQueries({ queryKey: sorguAnahtari.crmSonBakilanlar() });
        istemci.setQueryData(sorguAnahtari.crmSonBakilanlar(), data.kayitlar);
      })
      // Kayıt silinmiş ya da bağlantı kopmuş olabilir. Kayıt sayfası bunu kendisi söyler.
      .catch(() => undefined);
  }, [istemci, kod, tur]);
}
