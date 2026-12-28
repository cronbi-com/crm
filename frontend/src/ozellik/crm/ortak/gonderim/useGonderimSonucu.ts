/**
 * Gönderilen e-postanın sonucunu izleyen ViewModel kancası.
 *
 * Cümleyi, nedeni ve sonraki adımı sunucu yazar. Ekran sonuç gelene kadar aralıklarla sorar.
 * Aralıklar büyür ve sorular biter. Sonuç hâlâ gelmediyse kullanıcı düğmeyle yeniden sorar.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Sema } from '@/baglanti/api';
import { crmYenile } from '../../sorgular';
import { hataMesaji } from '../model';

export type Gonderim = Sema<'CrmEpostaGonderimi'>;

/** Sorular arasındaki süreler. Toplamı iki buçuk dakikayı geçmez. */
export const SORMA_ARALIKLARI = [2_000, 3_000, 5_000, 8_000, 13_000, 21_000, 34_000, 55_000];

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Sunucu boş yanıt döndü.');
  return veri;
}

/**
 * @param ilk Ekranın bildiği son sonuç.
 * @param yalnizSira Doğruysa yalnız sırada bekleyen e-posta izlenir. Geçmişteki eski e-postalar sorulmaz.
 */
export function useGonderimSonucu(ilk: Gonderim, yalnizSira = false) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  // Yeniden gönderimin yanıtı, sayfanın verisi yenilenene kadar başlangıç sayılır.
  const [yeniden, setYeniden] = useState<{ temel: string; yanit: Gonderim; tur: number } | null>(
    null,
  );
  const baslangic = yeniden?.temel === ilk.durum ? yeniden.yanit : ilk;
  const yol = { params: { path: { kod: ilk.kod } } };
  // Talep kapanınca durum aynı kalır, yalnız yeniden gönderme izni kalkar. İzin bu yüzden anahtardadır.
  const { durum: ilkDurum, yeniden_gonderilebilir: izinli } = baslangic;
  const anahtar = ['crm-gonderim', ilk.kod, ilkDurum, izinli, yeniden?.tur ?? 0];
  const izlenir = (g: Gonderim) => g.bekliyor && (!yalnizSira || g.durum === 'kuyrukta');
  const sorgu = useQuery({
    queryKey: anahtar,
    queryFn: async ({ signal }) =>
      dolu((await api.GET('/crm/eposta/gonderimler/{kod}', { ...yol, signal })).data),
    initialData: baslangic,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    notifyOnChangeProps: 'all',
    refetchInterval: ({ state }) =>
      state.data && izlenir(state.data)
        ? (SORMA_ARALIKLARI[state.dataUpdateCount + state.errorUpdateCount] ?? false)
        : false,
  });
  const gonderim = sorgu.data;
  const durum = istemci.getQueryState(anahtar);
  const sorulan = (durum?.dataUpdateCount ?? 0) + (durum?.errorUpdateCount ?? 0);

  // Sonuç değişince kaydın durumu ve geçmişi de değişmiştir.
  const degisti = gonderim.durum !== baslangic.durum;
  useEffect(() => {
    if (degisti) void crmYenile(istemci);
  }, [degisti, istemci]);

  // Art arda iki dokunuş tek istek gönderir. `isPending` ilk çizime kadar eski değeri taşır.
  const yolda = useRef(false);
  const gonderme = useMutation({
    mutationFn: async () =>
      dolu((await api.POST('/crm/eposta/gonderimler/{kod}/yeniden-gonder', yol)).data),
    onSuccess: (yanit) =>
      setYeniden((onceki) => ({ temel: ilk.durum, yanit, tur: (onceki?.tur ?? 0) + 1 })),
    onSettled: () => {
      yolda.current = false;
      return crmYenile(istemci);
    },
  });

  return {
    gonderim,
    /** Ekran sormayı bıraktı ve sonuç hâlâ gelmedi. */
    elleYenilenir: izlenir(gonderim) && sorulan >= SORMA_ARALIKLARI.length,
    yenile: () => void sorgu.refetch(),
    yenileniyor: sorgu.isFetching,
    yenidenGonder: () => {
      if (yolda.current) return;
      yolda.current = true;
      gonderme.mutate();
    },
    gonderiliyor: gonderme.isPending,
    hata: gonderme.isError ? (hataMesaji(gonderme.error) ?? t('crm:durum.islemHatasi')) : null,
  };
}
