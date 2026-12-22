/**
 * "Bu neden böyle?" kancası.
 *
 * Ekran bu kancayla AiEylemleri ve AciklamaPaneli parçalarını bağlar.
 * Açıklama yalnız sunucudan gelir: `GET /aciklama/{nesne}/{kimlik}`.
 * Kanca hesap yapmaz. Sunucunun cümlelerini parçaya olduğu gibi verir.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { api, ORNEK_VERI_ETKIN, sorguAnahtari, type Sema } from '@/baglanti/api';
import type { AciklamaPaneliOzellikleri } from '@/katalog/AciklamaPaneli';
import type { AiEylemleriOzellikleri } from '@/katalog/AiEylemleri';
import { useAsistanaSor } from './asistanaSor';

export type AciklamaNesnesi = Sema<'AciklamaNesnesi'>;

export interface AciklamaHedefi {
  nesne: AciklamaNesnesi;
  kimlik: string;
  /** Yönetim ekibinin ortak süzgeci. Hakediş ayında kullanılır. */
  ortak?: string | null;
  /** Nesnenin yalın adı, örneğin "Kasım 2026 hakedişi". */
  konu: string;
}

export interface AciklamaModeli {
  /** Bir nesnenin eylemleri. `<AiEylemleri {...eylemler(hedef)} />` biçiminde kullanılır. */
  eylemler: (hedef: AciklamaHedefi) => AiEylemleriOzellikleri;
  /** Ekrandaki tek panelin özellikleri. `<AciklamaPaneli {...panel} />` biçiminde kullanılır. */
  panel: AciklamaPaneliOzellikleri;
}

export function useAciklama(): AciklamaModeli {
  const router = useRouter();
  const asistanaSor = useAsistanaSor();
  const [hedef, hedefAyarla] = useState<AciklamaHedefi | null>(null);
  const [acik, acikAyarla] = useState(false);

  const sorgu = useQuery({
    queryKey: sorguAnahtari.aciklama(hedef?.nesne ?? '', hedef?.kimlik ?? '', hedef?.ortak),
    enabled: hedef !== null,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (!hedef) throw new Error('Açıklanacak nesne yok.');
      const sonuc = await api.GET('/aciklama/{nesne}/{kimlik}', {
        params: {
          path: { nesne: hedef.nesne, kimlik: hedef.kimlik },
          query: hedef.ortak ? { ortak: hedef.ortak } : {},
        },
      });
      if (sonuc.data === undefined) throw new Error('Sunucu boş yanıt döndü.');
      return sonuc.data;
    },
  });

  const sor = useCallback(
    (h: AciklamaHedefi) => asistanaSor({ tur: h.nesne, kimlik: h.kimlik }, h.konu),
    [asistanaSor],
  );

  const eylemler = useCallback(
    (h: AciklamaHedefi): AiEylemleriOzellikleri => ({
      konu: h.konu,
      aciklayin: () => {
        hedefAyarla(h);
        acikAyarla(true);
      },
      asistanaSorun: () => sor(h),
    }),
    [sor],
  );

  const veri = sorgu.data;
  const panel = useMemo((): AciklamaPaneliOzellikleri => {
    const durum = sorgu.isError ? 'hata' : veri ? 'hazir' : 'yukleniyor';
    return {
      acik,
      kapat: () => acikAyarla(false),
      konu: hedef?.konu ?? '',
      durum,
      ozetCumlesi: veri?.ozet_cumlesi,
      adimlar: veri?.iz.map((adim) => ({
        blok: adim.blok,
        aciklama: adim.aciklama,
        kuralSurumu: adim.kural_surumu === null ? undefined : String(adim.kural_surumu),
      })),
      kaynaklar: veri?.kaynaklar.map((k) => ({
        kimlik: `${k.tur}-${k.kimlik}`,
        baslik: k.baslik,
        adres: k.adres,
      })),
      veriZamani: veri?.veri_zamani,
      ornekVeri: ORNEK_VERI_ETKIN,
      tekrarDene: () => void sorgu.refetch(),
      kaynakSecildi: (adres) => router.history.push(adres),
      asistanaSorun: hedef ? () => sor(hedef) : undefined,
    };
  }, [acik, hedef, router, sor, sorgu, veri]);

  return { eylemler, panel };
}
