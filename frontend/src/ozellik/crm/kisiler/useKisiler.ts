/**
 * Kişi listesinin ve kişi sayfasının ViewModel kancaları.
 * Arama adreste durur. Ad ve kurum araması yalnız gösterim işidir. Sayılar sunucudan gelir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { firsatKarti } from '../firsatlar/useFirsatPanosu';
import {
  alanlardaVarMi,
  aramaMetni,
  epostaBaglantisi,
  gecerliKodMu,
  hataMesaji,
  sayfaDurumu,
  telefonBaglantisi,
} from '../ortak/model';
import { gorunumuKoru } from '../ortak/useGorunum';
import { useNotIslemi } from '../ortak/useGorevIslemi';
import {
  useKisiGuncelle,
  useKisilerSorgusu,
  useKisiSorgusu,
  type Firsat,
  type FormVerisi,
  type Kisi,
} from '../sorgular';

const LISTE_ADRESI = '/crm/kisiler';

export interface KisiKarti {
  kod: string;
  ad: string;
  gorevCumlesi: string;
  firsatCumlesi: string;
  adres: string;
}

/** Kişinin kurumunu ve görevini anlatan cümle. */
export function kisiGorevCumlesi(t: TFunction, kisi: Pick<Kisi, 'kurum_adi' | 'unvan'>): string {
  if (!kisi.kurum_adi) return t('crm:kisiler.kart.kurumYok');
  if (!kisi.unvan) return t('crm:kisiler.kart.kurum', { kurum: kisi.kurum_adi });
  return t('crm:kisiler.kart.gorev', { kurum: kisi.kurum_adi, unvan: kisi.unvan });
}

export function kisiKarti(t: TFunction, kisi: Kisi): KisiKarti {
  return {
    kod: kisi.kod,
    ad: kisi.ad,
    gorevCumlesi: kisiGorevCumlesi(t, kisi),
    firsatCumlesi:
      kisi.acik_firsat_sayisi > 0
        ? t('crm:kisiler.kart.firsat', { sayi: sayi(kisi.acik_firsat_sayisi) })
        : t('crm:kisiler.kart.firsatYok'),
    adres: `${LISTE_ADRESI}/${kisi.kod}`,
  };
}

/** Fırsatları kart modeline çevirir. Fırsatın açık olup olmadığını sunucu söyler. */
export function firsatKartlari(firsatlar: readonly Firsat[]) {
  return firsatlar.map((firsat) => firsatKarti(firsat, firsat.acik));
}

export function useKisiListesi() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const ara = aramaMetni(arama.ara);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const sorgu = useKisilerSorgusu(oturum !== null);
  const butun = useMemo(() => sorgu.data ?? [], [sorgu.data]);
  const kartlar = useMemo(
    () =>
      butun
        .filter((kisi) => alanlardaVarMi(ara, kisi.ad, kisi.kurum_adi))
        .map((kisi) => kisiKarti(t, kisi)),
    [butun, ara, t],
  );

  function yaz(yeni: string | undefined) {
    const metin = aramaMetni(yeni);
    // Seçili görünüm adreste kalır. Yalnız arama değişir.
    void gezin({
      to: LISTE_ADRESI,
      search: { ...(metin ? { ara: metin } : {}), ...gorunumuKoru(arama) },
    });
  }

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const yuklendi = !yukleniyor && sorgu.isSuccess;

  return {
    yukleniyor,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    ara,
    bos: yuklendi && butun.length === 0,
    aramaSonucu:
      yuklendi && ara
        ? t('crm:kisiler.liste.aramaSonucu', { ara, sayi: sayi(kartlar.length) })
        : null,
    aramadaYok: yuklendi && butun.length > 0 && kartlar.length === 0,
    kartlar,
    aramaYap: (metin: string) => yaz(metin),
    temizle: () => yaz(undefined),
  };
}

export type KisiListesiModeli = ReturnType<typeof useKisiListesi>;

export function useKisi(kod: string) {
  const { t } = useTranslation();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useKisiSorgusu(gecerli ? kod : '');
  const notIslemi = useNotIslemi('kisi', kod);
  const kisi = sorgu.data?.kisi ?? null;
  const guncelle = useKisiGuncelle(kod);
  return {
    /** Düzenleme formunun ilk değerleri. Sunucu hazırlar. Özel alanların ham değerleri de içindedir. */
    duzenlemeDegerleri: (kisi?.form_degerleri ?? {}) as FormVerisi,
    /** Şirketin kişi için tanımladığı alanlar. Etiketi ve değeri sunucu verir. */
    ozelAlanlar: (kisi?.ozel_alanlar ?? []).map((alan) => ({
      etiket: alan.etiket,
      deger: alan.deger,
    })),
    /** Kişinin bilgilerini değiştirir. Çekmecedeki form çağırır. Hata fırlarsa çekmece açık kalır. */
    duzenle: async (alanlar: FormVerisi) => {
      if (!kisi) return;
      await guncelle.mutateAsync({ alanlar, surum: kisi.surum });
    },
    durum: sayfaDurumu(gecerli, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    kisi,
    gorevCumlesi: kisi ? kisiGorevCumlesi(t, kisi) : '',
    telefon: telefonBaglantisi(kisi?.telefon ?? null),
    eposta: epostaBaglantisi(kisi?.eposta ?? null),
    firsatlar: firsatKartlari(sorgu.data?.firsatlar ?? []),
    notlar: sorgu.data?.notlar ?? [],
    destekTalepleri: sorgu.data?.destek_talepleri,
    /** Kişinin ve fırsatlarının ortak geçmişi. */
    hareketler: sorgu.data?.hareketler ?? [],
    notIslemi,
  };
}

export type KisiModeli = ReturnType<typeof useKisi>;
