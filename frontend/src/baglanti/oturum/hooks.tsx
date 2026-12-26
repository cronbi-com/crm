import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { sahaSil } from '@/baglanti/saha/depo';
import { cihaziBirak } from '../anlikBildirim/esitleme';
import type { GirisBilgisi, Oturum, OturumPortu } from './port';
import { oturumPortu } from './secim';

export const OTURUM_SORGU_ANAHTARI = ['oturum'] as const;

const OturumPortuBaglami = createContext<OturumPortu>(oturumPortu);

/** Testler ve örnekler sahte bir port verebilsin diye bağlamı sağlar. */
export function OturumPortuSaglayici({
  port,
  children,
}: {
  port: OturumPortu;
  children: ReactNode;
}) {
  return <OturumPortuBaglami.Provider value={port}>{children}</OturumPortuBaglami.Provider>;
}

export function useOturumPortu(): OturumPortu {
  return useContext(OturumPortuBaglami);
}

export type OturumDurumu = {
  oturum: Oturum | null;
  yukleniyor: boolean;
  hata: Error | null;
};

export function useOturum(): OturumDurumu {
  const port = useOturumPortu();
  const sorgu = useQuery({
    queryKey: OTURUM_SORGU_ANAHTARI,
    // Sinyal okunur. Böylece iptal edilen eski okuma sonucu önbelleğe yazılmaz.
    queryFn: async ({ signal }) => {
      const oturum = await port.mevcutOturum();
      signal.throwIfAborted();
      return oturum;
    },
    staleTime: 5 * 60 * 1000,
  });
  return {
    oturum: sorgu.data ?? null,
    yukleniyor: sorgu.isPending,
    hata: sorgu.error,
  };
}

export function useGirisYap() {
  const port = useOturumPortu();
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: (bilgi: GirisBilgisi) => port.girisYap(bilgi),
    onSuccess: async (oturum) => {
      // Girişten önce başlamış bir oturum okuması sonradan `null` yazmasın.
      await istemci.cancelQueries({ queryKey: OTURUM_SORGU_ANAHTARI });
      istemci.setQueryData<Oturum | null>(OTURUM_SORGU_ANAHTARI, oturum);
    },
  });
}

export function useCikisYap() {
  const port = useOturumPortu();
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      // Oturum kapanınca bu istek gidemez. Bu yüzden cihaz çıkıştan önce bırakılır.
      await cihaziBirak();
      await port.cikisYap();
    },
    onSuccess: () => {
      // Hızlı kayıtta yazılan müşteri bilgisi ortak cihazda kalmaz.
      sahaSil();
      istemci.removeQueries({
        predicate: (sorgu) => sorgu.queryKey[0] !== OTURUM_SORGU_ANAHTARI[0],
      });
      istemci.setQueryData<Oturum | null>(OTURUM_SORGU_ANAHTARI, null);
    },
  });
}
