import { useIsFetching } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import {
  dashboardAnahtari,
  donemOku,
  useDashboardSorgusu,
  type Donem,
  type GrafikKimligi,
} from './model';

/**
 * Dashboard sayfasının görünüm modeli: dönem seçimi ve sayfanın parçaları.
 *
 * Dönem adreste durur: `?donem=bu-ay`. Böylece adres paylaşılabilir ve geri düğmesi çalışır.
 * Hangi parçanın görüneceğine sunucu karar verir. Bu kanca hesap yapmaz.
 */
export interface DonemSecenegi {
  kod: Donem;
  ad: string;
}

export type DashboardModeli =
  | { durum: 'yukleniyor'; donem: Donem }
  | { durum: 'hata'; donem: Donem; tekrarDene: () => void }
  | {
      durum: 'hazir';
      donem: Donem;
      donemler: DonemSecenegi[];
      donemSec: (donem: Donem) => void;
      /** Dönemi tek cümleyle anlatır. */
      ozet: string;
      /** Dönemin ilk ve son gününü söyler. */
      aralik: string;
      /** Rakamların hangi dönemle karşılaştırıldığını söyler. */
      karsilastirma: string;
      /**
       * Dönem değişti ve yeni rakamlar henüz gelmedi. Ekranda önceki dönemin rakamları durur.
       * Ekran bunu söyler. Böylece kullanıcı eski rakamı yeni dönemin rakamı sanmaz.
       */
      guncelleniyor: boolean;
      grafikler: { kimlik: GrafikKimligi; baslik: string }[];
      hakedisVar: boolean;
    };

export function useDashboard(): DashboardModeli {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const donem = donemOku(arama.donem);
  const sorgu = useDashboardSorgusu(donem);
  // Verisi henüz gelmemiş parçalar. Arka plandaki yenileme sayılmaz, çünkü ekrandaki veri günceldir.
  const bekleyenParca = useIsFetching({
    queryKey: dashboardAnahtari.hepsi(),
    predicate: (parca) => parca.state.data === undefined,
  });
  // Kullanıcının bıraktığı dönem. İlk açılışta boştur. O zaman ekranda eski rakam yoktur.
  const [birakilan, setBirakilan] = useState<Donem | null>(null);
  const veri = sorgu.data;
  // Hata yalnız gösterilecek veri yoksa çizilir. Arka plandaki yenileme hatası eldeki içeriği silmez.
  if (veri === undefined) {
    return sorgu.isError
      ? { durum: 'hata', donem, tekrarDene: () => void sorgu.refetch() }
      : { durum: 'yukleniyor', donem };
  }
  return {
    durum: 'hazir',
    donem,
    donemler: veri.donemler,
    donemSec: (secilen) => {
      if (secilen !== donem) setBirakilan(donem);
      void navigate({ to: '.', search: { donem: secilen }, resetScroll: false });
    },
    ozet: veri.ozet_cumlesi,
    aralik: veri.aralik_cumlesi,
    karsilastirma: veri.karsilastirma_cumlesi,
    guncelleniyor:
      sorgu.isPlaceholderData || (birakilan !== null && birakilan !== donem && bekleyenParca > 0),
    grafikler: veri.grafikler,
    hakedisVar: veri.hakedis_var,
  };
}
