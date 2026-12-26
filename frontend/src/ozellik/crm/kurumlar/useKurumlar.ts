/**
 * Kurum listesinin ve kurum sayfasının ViewModel kancaları.
 * Arama adreste durur. Sayılar ve açık fırsat toplamı sunucudan gelir.
 */
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { firsatKartlari, kisiKarti } from '../kisiler/useKisiler';
import { gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { useListeAramasi } from '../ortak/useListeAramasi';
import { useNotIslemi } from '../ortak/useGorevIslemi';
import {
  useKurumlarSorgusu,
  useKurumGuncelle,
  useKurumSorgusu,
  type FormVerisi,
  type Kurum,
} from '../sorgular';

const LISTE_ADRESI = '/crm/kurumlar';

export interface KurumKarti {
  kod: string;
  ad: string;
  sektor: string;
  sehir: string;
  kisiCumlesi: string;
  firsatCumlesi: string;
  /** Açık fırsatların sunucudan gelen toplamı. Açık fırsat yoksa `null`. */
  acikTutar: number | null;
  adres: string;
  /** Sunucudan gelen kayıt. Tablo sütunlarını buradan okur. */
  kayit: Kurum;
}

export function kurumKarti(t: TFunction, kurum: Kurum): KurumKarti {
  return {
    kod: kurum.kod,
    ad: kurum.ad,
    sektor: kurum.sektor,
    sehir: kurum.sehir,
    kisiCumlesi: t('crm:kurumlar.kart.kisi', { sayi: sayi(kurum.kisi_sayisi) }),
    firsatCumlesi:
      kurum.acik_firsat_sayisi > 0
        ? t('crm:kurumlar.kart.firsat', { sayi: sayi(kurum.acik_firsat_sayisi) })
        : t('crm:kurumlar.kart.firsatYok'),
    acikTutar: kurum.acik_firsat_sayisi > 0 ? kurum.acik_firsat_tutari : null,
    adres: `${LISTE_ADRESI}/${kurum.kod}`,
    kayit: kurum,
  };
}

export function useKurumListesi() {
  const { t } = useTranslation();
  const { ara, sorgu: aramaSorgusu, aramaYap, temizle } = useListeAramasi(LISTE_ADRESI);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const denetim = useListeDenetimi('kurum', LISTE_ADRESI, aramaSorgusu);
  const sorgu = useKurumlarSorgusu(oturum !== null, { ...denetim.sorgu, ...aramaSorgusu });
  const butun = useMemo(() => sorgu.data ?? [], [sorgu.data]);
  const kartlar = useMemo(() => butun.map((kurum) => kurumKarti(t, kurum)), [butun, t]);

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const yuklendi = !yukleniyor && sorgu.isSuccess;
  // Yeni liste yoldayken ekrandaki eski listedir. Eski listenin boş olması bir şey söylemez.
  const listeHazir = yuklendi && !sorgu.isPlaceholderData;

  return {
    yukleniyor,
    denetim,
    /** Yeni filtre ya da sıralama yolda mı? Eski liste o ana kadar ekranda kalır. */
    yenileniyor: sorgu.isPlaceholderData,
    toplam: listeHazir ? kartlar.length : null,
    filtreHatasi: denetim.filtreHatasiMi(hata),
    filtredeYok: listeHazir && denetim.kosul !== null && !ara && butun.length === 0,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    ara,
    bos: listeHazir && butun.length === 0 && denetim.kosul === null && !ara,
    aramaSonucu:
      yuklendi && ara
        ? t('crm:kurumlar.liste.aramaSonucu', { ara, sayi: sayi(kartlar.length) })
        : null,
    aramadaYok: listeHazir && butun.length === 0 && Boolean(ara),
    kartlar,
    aramaYap,
    temizle,
  };
}

export type KurumListesiModeli = ReturnType<typeof useKurumListesi>;

export function useKurum(kod: string) {
  const { t } = useTranslation();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useKurumSorgusu(gecerli ? kod : '');
  const notIslemi = useNotIslemi('kurum', kod);
  const kurum = sorgu.data?.kurum ?? null;
  const guncelle = useKurumGuncelle(kod);
  const ustKurum =
    kurum?.ust_kurum_kodu && kurum.ust_kurum_adi
      ? { kod: kurum.ust_kurum_kodu, ad: kurum.ust_kurum_adi }
      : null;
  return {
    ustKurum,
    ustKurumCumlesi: ustKurum
      ? t('crm:kurum.ustKurum', { ad: ustKurum.ad })
      : t('crm:kurum.ustKurumYok'),
    altKurumlar: sorgu.data?.alt_kurumlar ?? [],
    /** Üst kurumu değiştirir. Boş seçim bağı kaldırır. Döngüyü sunucu engeller. */
    ustKurumSec: async (alanlar: FormVerisi) => {
      if (!kurum) return;
      const secilen = alanlar.ust_kurum_kodu;
      await guncelle.mutateAsync({
        ust_kurum_kodu: typeof secilen === 'string' && secilen !== '' ? secilen : null,
        surum: kurum.surum,
      });
    },
    /** Düzenleme formunun ilk değerleri. Sunucu hazırlar. Özel alanların ham değerleri de içindedir. */
    duzenlemeDegerleri: (kurum?.form_degerleri ?? {}) as FormVerisi,
    /** Şirketin kurum için tanımladığı alanlar. Etiketi ve değeri sunucu verir. */
    ozelAlanlar: (kurum?.ozel_alanlar ?? []).map((alan) => ({
      etiket: alan.etiket,
      deger: alan.deger,
    })),
    /** Kurumun bilgilerini değiştirir. Çekmecedeki form çağırır. Hata fırlarsa çekmece açık kalır. */
    duzenle: async (alanlar: FormVerisi) => {
      if (!kurum) return;
      await guncelle.mutateAsync({ alanlar, surum: kurum.surum });
    },
    durum: sayfaDurumu(gecerli, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    kurum,
    kart: kurum ? kurumKarti(t, kurum) : null,
    kisiler: (sorgu.data?.kisiler ?? []).map((kisi) => kisiKarti(t, kisi)),
    firsatlar: firsatKartlari(sorgu.data?.firsatlar ?? []),
    notlar: sorgu.data?.notlar ?? [],
    destekTalepleri: sorgu.data?.destek_talepleri,
    /** Kurumun, kişilerinin ve fırsatlarının ortak geçmişi. */
    hareketler: sorgu.data?.hareketler ?? [],
    notIslemi,
  };
}

export type KurumModeli = ReturnType<typeof useKurum>;
