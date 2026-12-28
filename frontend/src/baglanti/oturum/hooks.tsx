import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { sahaSil } from '@/baglanti/saha/depo';
import { cihaziBirak } from '../anlikBildirim/esitleme';
import {
  OTURUM_HATA_KODLARI,
  OturumHatasi,
  type CikisDurumu,
  type GirisBilgisi,
  type Oturum,
  type OturumPortu,
} from './port';
import { oturumPortu } from './secim';

export const OTURUM_SORGU_ANAHTARI = ['oturum'] as const;
const CIKIS_ANAHTARI = [...OTURUM_SORGU_ANAHTARI, 'cikis-yapildi'] as const;
/** Cihazdaki kayıtlar bu sürede silinmezse çıkış beklemez. Silme arkada sürer. */
const SILME_BEKLEMESI_MS = 3_000;
/** Oturum bu sürede okunamazsa ekran beklemez, "Yeniden deneyin" sayfası açılır. */
export const OTURUM_SURESI_MS = 20_000;

/** Yanıt gelmezse hata verir. Okuma biçimi uyarlayıcıya göre değişir, bu yüzden süre burada sayılır. */
function sureyleOku<T>(okuma: Promise<T>): Promise<T> {
  let zaman: ReturnType<typeof setTimeout> | undefined;
  const sure = new Promise<never>((_, reddet) => {
    zaman = setTimeout(
      () =>
        reddet(
          new OturumHatasi(
            OTURUM_HATA_KODLARI.baglantiYok,
            'Sunucudan yanıt gelmedi. İnternet bağlantınızı kontrol edin.',
          ),
        ),
      OTURUM_SURESI_MS,
    );
  });
  return Promise.race([okuma, sure]).finally(() => clearTimeout(zaman));
}

const baskaSorguMu = (sorgu: { queryKey: readonly unknown[] }) =>
  sorgu.queryKey[0] !== OTURUM_SORGU_ANAHTARI[0];

/** Öteki sekmede hesap değişti. Önceki kişinin verisi bırakılır, oturum hemen yeniden okunur. */
export function oturumuBastanOku(istemci: QueryClient): void {
  void istemci.resetQueries({ queryKey: OTURUM_SORGU_ANAHTARI });
  istemci.removeQueries({ predicate: baskaSorguMu });
}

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
      const oturum = await sureyleOku(port.mevcutOturum());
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
      istemci.removeQueries({ queryKey: CIKIS_ANAHTARI });
    },
  });
}

function depoyuDinle(haberVer: () => void): () => void {
  window.addEventListener('storage', haberVer);
  return () => window.removeEventListener('storage', haberVer);
}

/** Sunucuda başlatılan çıkışın sonucu. Başka sekme çıkışı bitirince kendiliğinden değişir. */
export function useCikisDurumu(): CikisDurumu | null {
  const port = useOturumPortu();
  return useSyncExternalStore(depoyuDinle, () => port.cikisDurumu?.() ?? null);
}

/** Kişi bu ekranda çıkış yaptı mı? Menüden çıkan kişi giriş sayfasında sonucu görür. */
export function useCikisYapildi(): boolean {
  return useQueryClient().getQueryData(CIKIS_ANAHTARI) === true;
}

export function useCikisYap() {
  const port = useOturumPortu();
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      // Oturum kapanınca bu istek gidemez. Bu yüzden cihaz çıkıştan önce bırakılır.
      await cihaziBirak();
      await port.cikisYap();
      // Hızlı kayıtta yazılan müşteri bilgisi ortak cihazda kalmaz. Sayfadan ayrılmadan önce silinir.
      await Promise.race([
        Promise.resolve(sahaSil()).catch(() => undefined),
        new Promise((coz) => setTimeout(coz, SILME_BEKLEMESI_MS)),
      ]);
      await port.cikistanSonra?.();
    },
    onSuccess: () => {
      istemci.removeQueries({ predicate: baskaSorguMu });
      istemci.setQueryData(CIKIS_ANAHTARI, true);
      istemci.setQueryData<Oturum | null>(OTURUM_SORGU_ANAHTARI, null);
    },
  });
}
