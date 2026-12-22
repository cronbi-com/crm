/**
 * "Rapor oluşturun" kancası.
 *
 * Kabuktaki AI katmanı bu kancayla RaporPaneli parçasını bağlar.
 * Rapor yalnız sunucudan gelir: `GET /rapor/{nesne}/{kimlik}`.
 * Kanca hesap yapmaz. Sunucunun grafiğini, tablosunu ve cümlelerini parçaya olduğu gibi verir.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { api, ApiHatasi, ORNEK_VERI_ETKIN, sorguAnahtari } from '@/baglanti/api';
import type { RaporPaneliOzellikleri } from '@/katalog/RaporPaneli';

export interface RaporHedefi {
  /** Kaydın türü, örneğin `hakedis-ayi`. */
  nesne: string;
  kimlik: string;
  /** Yönetim ekibinin ortak süzgeci. Hakediş ayında kullanılır. */
  ortak?: string | null;
  /** Kaydın yalın adı, örneğin "Kasım 2026 hakedişi". Panelin başlığı olur. */
  konu: string;
}

export interface RaporModeli {
  /** Raporu açar. Panel hemen açılır ve iskeletle başlar. */
  ac: (hedef: RaporHedefi) => void;
  /** Ekrandaki tek panelin özellikleri. `<RaporPaneli {...panel} />` biçiminde kullanılır. */
  panel: RaporPaneliOzellikleri;
}

/** Rapor bir kez yüklenince beş dakika tazedir. */
const TAZELIK = 5 * 60 * 1000;

/** Raporu olmayan ya da görülemeyen kayıt. Bu bir bağlantı hatası değildir. */
function raporYokMu(hata: unknown): boolean {
  return hata instanceof ApiHatasi && (hata.durum === 404 || hata.durum === 403);
}

export function useRapor(): RaporModeli {
  const router = useRouter();
  const [hedef, hedefAyarla] = useState<RaporHedefi | null>(null);
  /*
   * Panel açıldığı sayfada açık kalır. Sayfa değişince panel kendiliğinden kapanır.
   * Örneğin kaynak bağlantısı başka bir sayfayı açtığında panel arkada açık kalmaz.
   */
  const [acilisAdresi, acilisAdresiAyarla] = useState<string | null>(null);
  const adres = useRouterState({ select: (durum) => durum.location.href });
  const acik = acilisAdresi !== null && acilisAdresi === adres;

  const sorgu = useQuery({
    queryKey: sorguAnahtari.rapor(hedef?.nesne ?? '', hedef?.kimlik ?? '', hedef?.ortak),
    enabled: hedef !== null,
    staleTime: TAZELIK,
    // Raporu olmayan kayıt 404, izni olmayan kayıt 403 döner. Bunlar yeniden denenmez.
    retry: (deneme, hata) => !raporYokMu(hata) && deneme < 1,
    queryFn: async () => {
      if (!hedef) throw new Error('Raporu istenen kayıt yok.');
      const sonuc = await api.GET('/rapor/{nesne}/{kimlik}', {
        params: {
          path: { nesne: hedef.nesne, kimlik: hedef.kimlik },
          query: hedef.ortak ? { ortak: hedef.ortak } : {},
        },
      });
      if (sonuc.data === undefined) throw new Error('Sunucu boş yanıt döndü.');
      return sonuc.data;
    },
  });

  const ac = useCallback(
    (h: RaporHedefi) => {
      hedefAyarla(h);
      acilisAdresiAyarla(router.state.location.href);
    },
    [router],
  );

  const veri = sorgu.data;
  const yok = raporYokMu(sorgu.error);
  const panel = useMemo((): RaporPaneliOzellikleri => {
    // Önbellekteki rapor varsa arka plandaki yenileme hatası raporu silmez.
    const durum = veri ? 'hazir' : yok ? 'yok' : sorgu.isError ? 'hata' : 'yukleniyor';
    return {
      acik,
      kapat: () => acilisAdresiAyarla(null),
      konu: hedef?.konu ?? '',
      durum,
      rapor: veri
        ? {
            baslik: veri.baslik,
            ozetCumlesi: veri.ozet_cumlesi,
            grafik: veri.grafik,
            tablo: veri.tablo,
            nedenSonuc: veri.neden_sonuc.map((c) => ({
              neden: c.neden,
              sonuc: c.sonuc,
              kaynak: c.kaynak ? { baslik: c.kaynak.baslik, adres: c.kaynak.adres } : undefined,
            })),
            kaynaklar: veri.kaynaklar.map((k) => ({ baslik: k.baslik, adres: k.adres })),
            uretim: veri.uretim,
            veriZamani: veri.veri_zamani,
          }
        : undefined,
      ornekVeri: ORNEK_VERI_ETKIN,
      tekrarDene: () => void sorgu.refetch(),
      kaynakSecildi: (adres) => router.history.push(adres),
    };
  }, [acik, hedef, router, sorgu, veri, yok]);

  return { ac, panel };
}
