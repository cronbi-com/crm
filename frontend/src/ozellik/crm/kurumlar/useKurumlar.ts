/**
 * Kurum listesinin ve kurum sayfasının ViewModel kancaları.
 * Arama adreste durur. Sayılar ve açık fırsat toplamı sunucudan gelir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { firsatKartlari, kisiKarti } from '../kisiler/useKisiler';
import { alanlardaVarMi, aramaMetni, gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { listeyiKoru } from '../ortak/useGorunum';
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
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const ara = aramaMetni(arama.ara);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const denetim = useListeDenetimi('kurum', LISTE_ADRESI, ara ? { ara } : {});
  const sorgu = useKurumlarSorgusu(oturum !== null, denetim.sorgu);
  const butun = useMemo(() => sorgu.data ?? [], [sorgu.data]);
  const kartlar = useMemo(
    () =>
      butun
        .filter((kurum) => alanlardaVarMi(ara, kurum.ad, kurum.sehir))
        .map((kurum) => kurumKarti(t, kurum)),
    [butun, ara, t],
  );

  /** Görünüm ve sıralama adreste kalır. Temizleme filtreyi de siler. */
  function yaz(yeni: string | undefined, filtreyiSil = false) {
    const metin = aramaMetni(yeni);
    void gezin({
      to: LISTE_ADRESI,
      search: {
        ...(metin ? { ara: metin } : {}),
        ...listeyiKoru(filtreyiSil ? { ...arama, filtre: undefined } : arama),
      },
    });
  }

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
    filtredeYok: listeHazir && denetim.kosul !== null && butun.length === 0,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    ara,
    bos: listeHazir && butun.length === 0 && denetim.kosul === null,
    aramaSonucu:
      yuklendi && ara
        ? t('crm:kurumlar.liste.aramaSonucu', { ara, sayi: sayi(kartlar.length) })
        : null,
    aramadaYok: listeHazir && butun.length > 0 && kartlar.length === 0,
    kartlar,
    aramaYap: (metin: string) => yaz(metin),
    temizle: () => yaz(undefined, true),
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
