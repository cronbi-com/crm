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
import { useRaporSorgusu, type RaporSuzgeci } from '../sorgular';
import { donemZarfi, sayilarinDonemi } from './adlar';

const SUZGEC_YOK: RaporSuzgeci = {};

/**
 * `suzgec` tarih aralığı ve temsilcidir. Başka bir temsilci seçiliyse özet onun adına konuşur.
 */
export function useRapor(suzgec: RaporSuzgeci = SUZGEC_YOK) {
  const { t } = useTranslation();
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const sorgu = useRaporSorgusu(oturum !== null, suzgec);
  const baskasi = suzgec.sorumlu !== undefined && suzgec.sorumlu !== oturum?.ortakKodu;
  const rapor = sorgu.data;
  const hat = rapor?.hat;
  const aralik = rapor?.donem ?? null;
  /** Ekrandaki sayıların dönemi. Her toplamın yanında yazar. */
  const donemKodu = sayilarinDonemi(suzgec, aralik, sorgu.isPlaceholderData);
  const donem = donemZarfi(t, donemKodu, aralik);

  function ozetCumlesi(): { acik: string; kazanma: string; baslik: string } {
    const acik = hat && hat.acik_sayisi > 0 ? sayi(hat.acik_sayisi) : null;
    const oran = hat && hat.kazanma_orani !== null ? yuzde(hat.kazanma_orani) : null;
    if (baskasi) {
      return {
        baslik: t('crm:rapor.ozet.temsilciBaslik'),
        acik: acik
          ? t('crm:rapor.ozet.temsilciAcik', { sayi: acik })
          : t('crm:rapor.ozet.temsilciAcikYok'),
        kazanma: oran
          ? t('crm:rapor.ozet.temsilciKazanma', { donem, oran })
          : t('crm:rapor.ozet.temsilciKapananYok', { donem }),
      };
    }
    let acikCumlesi = t('crm:rapor.ozet.acikYok');
    if (acik) {
      acikCumlesi = personel
        ? t('crm:rapor.ozet.projeAcik', { sayi: acik })
        : t('crm:rapor.ozet.acik', { sayi: acik });
    }
    let kazanmaCumlesi = t('crm:rapor.ozet.kapananYok', { donem });
    if (oran) {
      kazanmaCumlesi = personel
        ? t('crm:rapor.ozet.projeKazanma', { donem, oran })
        : t('crm:rapor.ozet.kazanma', { donem, oran });
    }
    return {
      baslik: personel ? t('crm:rapor.ozet.projeBaslik') : t('crm:rapor.ozet.baslik'),
      acik: acikCumlesi,
      kazanma: kazanmaCumlesi,
    };
  }
  const cumleler = ozetCumlesi();

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;

  return {
    yukleniyor: oturumYukleniyor || (oturum !== null && sorgu.isPending),
    hata: hata !== null && !yetkiYok && rapor === undefined,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    /** Sunucunun okuduğu aralık. Aralık seçilmediyse `null`. */
    aralik,
    /** Ekrandaki sayıların dönemi. Sütun başlıkları bunu kullanır. */
    donemKodu,
    /** Kapanan fırsat ya da aday yoksa yazan cümleler. */
    bosCumleler: {
      konu: t('crm:rapor.konu.bos', { donem }),
      kayip: t('crm:rapor.kayip.bos', { donem }),
    },
    ozetBasligi: cumleler.baslik,
    ozet: {
      acikCumlesi: cumleler.acik,
      /** Açık fırsatların sunucudan gelen toplamı. Açık fırsat yoksa `null`. */
      acikTutar: hat && hat.acik_sayisi > 0 ? hat.acik_tutar : null,
      beklenenTutar: hat && hat.acik_sayisi > 0 ? hat.beklenen_tutar : null,
      kazanmaCumlesi: cumleler.kazanma,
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
              : t('crm:rapor.tahmin.sayi', { sayi: sayi(ay.firsat_sayisi), ay: ay.ad }),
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
          sayiCumlesi: t('crm:rapor.konu.sayi', { donem, aday: sayi(k.aday_sayisi) }),
          randevuCumlesi: t('crm:rapor.konu.randevu', {
            randevu: sayi(k.randevu_sayisi),
            ucretli: sayi(k.ucretli_sayisi),
          }),
        })),
      [rapor, donem, t],
    ),
    kayipNedenleri: useMemo(
      () =>
        (rapor?.kayip_nedenleri ?? []).map((n) => ({
          kod: n.kod,
          ad: n.ad,
          sayiCumlesi: t('crm:rapor.kayip.sayi', { donem, sayi: sayi(n.firsat_sayisi) }),
          tutar: n.toplam_tutar,
        })),
      [rapor, donem, t],
    ),
  };
}

export type RaporModeli = ReturnType<typeof useRapor>;
export type SorumluSatiri = RaporModeli['sorumlular'][number];
