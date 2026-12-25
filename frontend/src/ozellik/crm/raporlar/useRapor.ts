/**
 * Satış raporunun ViewModel kancası.
 *
 * Hat değeri, satış tahmini, sorumlu performansı ve kayıp nedenleri sunucudan gelir.
 * Bu kanca sayıları cümleye çevirir. Toplam ya da oran hesaplamaz.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi, yuzde } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import { useRaporSorgusu } from '../sorgular';

export function useRapor() {
  const { t } = useTranslation();
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const sorgu = useRaporSorgusu(oturum !== null);
  const rapor = sorgu.data;
  const hat = rapor?.hat;

  let acikCumlesi = t('crm:rapor.ozet.acikYok');
  if (hat && hat.acik_sayisi > 0) {
    acikCumlesi = personel
      ? t('crm:rapor.ozet.projeAcik', { sayi: sayi(hat.acik_sayisi) })
      : t('crm:rapor.ozet.acik', { sayi: sayi(hat.acik_sayisi) });
  }
  let kazanmaCumlesi = t('crm:rapor.ozet.kapananYok');
  if (hat && hat.kazanma_orani !== null) {
    kazanmaCumlesi = personel
      ? t('crm:rapor.ozet.projeKazanma', { oran: yuzde(hat.kazanma_orani) })
      : t('crm:rapor.ozet.kazanma', { oran: yuzde(hat.kazanma_orani) });
  }

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;

  return {
    yukleniyor: oturumYukleniyor || (oturum !== null && sorgu.isPending),
    hata: hata !== null && !yetkiYok && rapor === undefined,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    ozetBasligi: personel ? t('crm:rapor.ozet.projeBaslik') : t('crm:rapor.ozet.baslik'),
    ozet: {
      acikCumlesi,
      /** Açık fırsatların sunucudan gelen toplamı. Açık fırsat yoksa `null`. */
      acikTutar: hat && hat.acik_sayisi > 0 ? hat.acik_tutar : null,
      beklenenTutar: hat && hat.acik_sayisi > 0 ? hat.beklenen_tutar : null,
      kazanmaCumlesi,
    },
    tahmin: useMemo(
      () =>
        (rapor?.tahmin ?? []).map((ay) => ({
          kod: ay.kod,
          ad: ay.ad,
          /** Kapanış günü yazılmamış fırsatların kovası. Bu kova bir ay değildir. */
          belirsiz: ay.kod === 'belirsiz',
          sayiCumlesi:
            ay.kod === 'belirsiz'
              ? t('crm:rapor.tahmin.belirsizSayi', { sayi: sayi(ay.firsat_sayisi) })
              : t('crm:rapor.tahmin.sayi', { sayi: sayi(ay.firsat_sayisi) }),
          toplam: ay.toplam_tutar,
          beklenen: ay.beklenen_tutar,
        })),
      [rapor, t],
    ),
    sorumlular: useMemo(
      () =>
        (rapor?.sorumlular ?? []).map((s) => ({
          kod: s.kod,
          ad: s.ad,
          acikSayisi: s.acik_sayisi,
          acikTutar: s.acik_tutar,
          kazanilanSayisi: s.kazanilan_sayisi,
          kazanilanTutar: s.kazanilan_tutar,
          kaybedilenSayisi: s.kaybedilen_sayisi,
          kazanmaOrani:
            s.kazanma_orani === null ? t('crm:rapor.performans.oranYok') : yuzde(s.kazanma_orani),
        })),
      [rapor, t],
    ),
    konular: useMemo(
      () =>
        (rapor?.aday_konulari ?? []).map((k) => ({
          kod: k.kod,
          ad: k.ad,
          sayiCumlesi: t('crm:rapor.konu.sayi', { aday: sayi(k.aday_sayisi) }),
          randevuCumlesi: t('crm:rapor.konu.randevu', {
            randevu: sayi(k.randevu_sayisi),
            ucretli: sayi(k.ucretli_sayisi),
          }),
        })),
      [rapor, t],
    ),
    kayipNedenleri: useMemo(
      () =>
        (rapor?.kayip_nedenleri ?? []).map((n) => ({
          kod: n.kod,
          ad: n.ad,
          sayiCumlesi: t('crm:rapor.kayip.sayi', { sayi: sayi(n.firsat_sayisi) }),
          tutar: n.toplam_tutar,
        })),
      [rapor, t],
    ),
  };
}

export type RaporModeli = ReturnType<typeof useRapor>;
export type SorumluSatiri = RaporModeli['sorumlular'][number];
