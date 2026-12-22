/**
 * Bir müşterinin sayfasının ViewModel kancası.
 *
 * Müşteri bilgisi, getiren ortaklar ve ödemeler sunucudan gelir.
 * Tutarlar burada hesaplanmaz. Ödemeleri saymak ve sıralamak yalnız gösterim işidir.
 */
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { useMusteriOdemeleriSorgusu, useMusteriSorgusu, type MusteriOdemesi } from './sorgular';

/** Varsayılan olarak görünen ödeme sayısı. */
export const SON_ODEME_SAYISI = 12;

const KOD_BICIMI = /^[A-Za-z0-9-]+$/;

export type MusteriSayfaDurumu = 'yukleniyor' | 'yasak' | 'bulunamadi' | 'hata' | 'hazir';

function hataDurumu(hata: unknown): number | undefined {
  return hata instanceof ApiHatasi ? hata.durum : undefined;
}

export function useMusteriAyrintisi(kod: string, butunOdemeler: boolean) {
  const gecerli = KOD_BICIMI.test(kod);
  const { oturum } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const sorgu = useMusteriSorgusu(gecerli ? kod : '');
  const odemeSorgusu = useMusteriOdemeleriSorgusu(gecerli && sorgu.isSuccess ? kod : '');

  const httpDurumu = hataDurumu(sorgu.error);
  const durum: MusteriSayfaDurumu = !gecerli
    ? 'bulunamadi'
    : sorgu.isPending
      ? 'yukleniyor'
      : httpDurumu === 403
        ? 'yasak'
        : httpDurumu === 404
          ? 'bulunamadi'
          : sorgu.isError
            ? 'hata'
            : 'hazir';

  // Sunucu ödemeleri eski tarihten yeniye verir. Telefonda yeni ödeme önce görünür.
  const odemeler: MusteriOdemesi[] = [...(odemeSorgusu.data ?? [])].reverse();
  const gorunenOdemeler = butunOdemeler ? odemeler : odemeler.slice(0, SON_ODEME_SAYISI);

  return {
    durum,
    hataMesaji: sorgu.error instanceof ApiHatasi ? sorgu.error.mesaj : undefined,
    tekrarDene: () => void sorgu.refetch(),
    personel,
    ayrinti: sorgu.data,
    odemeDurumu: odemeSorgusu.isPending
      ? ('yukleniyor' as const)
      : odemeSorgusu.isError
        ? ('hata' as const)
        : ('hazir' as const),
    odemeleriTekrarDene: () => void odemeSorgusu.refetch(),
    gorunenOdemeler,
    odemeSayisi: odemeler.length,
    iadeSayisi: odemeler.filter((o) => o.iade).length,
    dahaFazlaOdemeVar: odemeler.length > SON_ODEME_SAYISI,
    butunOdemeler,
  };
}

export type MusteriAyrintisiModeli = ReturnType<typeof useMusteriAyrintisi>;
