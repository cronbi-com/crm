import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { ay as ayBicimi, tarihGunu, tutar } from '@/uygulama/bicim';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useHakedisAylariSorgusu } from '../model';
import { ayBittiMi } from '@/uygulama/hooks/useKapsam';
import { ayDurumuCumlesi, type AyDurumu, type OdemeBicimi } from '../parcalar/sozler';

/**
 * "Aylar" ekranının görünüm modeli.
 * Sunucu listesini yıla göre süzer ve her ay için cümleleri hazırlar.
 * Tutar hesaplamaz. Yalnız sunucudan gelen değeri biçimler.
 */

const YER_TUTUCU = '{{tutar}}';
/** Grafikte gösterilen en çok ay sayısı. */
export const GRAFIK_AY_SAYISI = 12;
const YIL_DESENI = /^\d{4}$/;

export interface KazancCumlesi {
  /** Tam cümle. Tutar biçimlenmiş olarak içindedir. */
  metin: string;
  /** Tutar varsa `{{tutar}}` yerli kalıp. Tutar yoksa `null`. */
  kalip: string | null;
  /** Sunucudan gelen tutar. Kalıp yoksa `null`. */
  tutar: number | null;
}

export interface AySatiri {
  ay: string;
  ayAdi: string;
  adres: string;
  durum: AyDurumu;
  odemeBicimi: OdemeBicimi;
  durumCumlesi: string;
  kazanc: KazancCumlesi;
  odemeCumlesi: string;
}

/** Grafikteki tek ay. Değer sunucudan gelir. */
export interface GrafikAyi {
  ay: string;
  /** "Kasım 2026". */
  ayAdi: string;
  /** Eksen için kısa ad, örneğin "Kas". */
  kisaAd: string;
  /** Para türünde sunucunun tutarı. Ücretsiz kullanımda kazanılan ay sayısı. */
  deger: number;
}

export interface AylarGrafigi {
  /** `tutar` ise değerler Türk lirasıdır. `ay` ise ücretsiz ay sayısıdır. */
  birim: 'tutar' | 'ay';
  /** Grafiğin düz cümlesi. */
  ozet: string;
  /** Eski ay önce gelir. En çok 12 ay vardır. */
  aylar: GrafikAyi[];
}

export type AylarDurumu = 'yukleniyor' | 'hata' | 'bos' | 'hazir';

export interface YilSecenegi {
  value: string;
  label: string;
}

export interface AylarGorunumu {
  durum: AylarDurumu;
  baslik: string;
  soru: string;
  terim: string;
  yilEtiketi: string;
  yil: number | null;
  yilSecenekleri: YilSecenegi[];
  yilSec: (yil: string) => void;
  girisCumlesi: string;
  listeBasligi: string;
  satirlar: AySatiri[];
  /** Son 12 ayın grafiği. Yılın süzgecinden bağımsızdır. Ay yoksa `null`. */
  grafik: AylarGrafigi | null;
  sutunBasliklari: { ay: string; durum: string; kazanc: string; odeme: string };
  yukleniyorMetni: string;
  hataBaslik: string;
  hataAciklama: string;
  bosBaslik: string;
  bosAciklama: string;
  tekrarDene: () => void;
}

/**
 * Adresteki yıl değerini doğrular.
 * Değer listedeki yıllardan biri değilse en yeni yılı verir. Liste boşsa `null` döner.
 */
export function yilCoz(ham: unknown, yillar: readonly number[]): number | null {
  const enYeni = yillar[0] ?? null;
  const metin = typeof ham === 'number' || typeof ham === 'string' ? String(ham) : '';
  if (!YIL_DESENI.test(metin)) return enYeni;
  const yil = Number(metin);
  return yillar.includes(yil) ? yil : enYeni;
}

/** Sunucu listesindeki farklı yıllar. Yeni yıl önce gelir. */
function yillariBul(aylar: readonly Sema<'Ay'>[]): number[] {
  const yillar = new Set(aylar.map((a) => Number(a.ay.slice(0, 4))));
  return [...yillar].sort((x, y) => y - x);
}

function tutarCumlesi(kalip: string, deger: number): KazancCumlesi {
  return { metin: kalip.replace(YER_TUTUCU, tutar(deger)), kalip, tutar: deger };
}

function duzCumle(metin: string): KazancCumlesi {
  return { metin, kalip: null, tutar: null };
}

function kazancCumlesi(t: TFunction, ay: Sema<'Ay'>, personel: boolean): KazancCumlesi {
  const yer = { tutar: YER_TUTUCU };
  switch (ay.odeme_bicimi) {
    case 'bordro':
      return ay.toplam_hakedis === 0
        ? duzCumle(t('hakedis:aylar.kazanc.bordroYok'))
        : tutarCumlesi(t('hakedis:aylar.kazanc.bordro', yer), ay.toplam_hakedis);
    case 'ucretsiz_kullanim':
      return ay.ucretsiz_ay
        ? duzCumle(t('hakedis:aylar.kazanc.ucretsiz', { sayi: ay.ucretsiz_ay }))
        : duzCumle(t('hakedis:aylar.kazanc.ucretsizYok'));
    case 'nakit':
      return personel
        ? tutarCumlesi(t('hakedis:aylar.kazanc.personel', yer), ay.toplam_hakedis)
        : tutarCumlesi(t('hakedis:aylar.kazanc.nakit', yer), ay.toplam_hakedis);
  }
}

function odemeCumlesi(t: TFunction, ay: Sema<'Ay'>, personel: boolean): string {
  const tarih = tarihGunu(ay.odeme_tarihi);
  const yapildi = ay.durum === 'odendi';
  if (ay.odeme_bicimi === 'ucretsiz_kullanim') {
    return yapildi
      ? t('hakedis:aylar.odeme.ucretsizYazildi', { tarih })
      : t('hakedis:aylar.odeme.ucretsizYazilacak', { tarih });
  }
  if (personel) {
    return yapildi
      ? t('hakedis:aylar.odeme.personelYapildi', { tarih })
      : t('hakedis:aylar.odeme.personelYapilacak', { tarih });
  }
  return yapildi
    ? t('hakedis:aylar.odeme.yapildi', { tarih })
    : t('hakedis:aylar.odeme.yapilacak', { tarih });
}

function grafikDegeri(ay: Sema<'Ay'>): number {
  return ay.odeme_bicimi === 'ucretsiz_kullanim' ? (ay.ucretsiz_ay ?? 0) : ay.toplam_hakedis;
}

/**
 * Son 12 ayın grafiği. Sunucu listesi yeni ayı önce verir.
 * Grafik eski ayı solda gösterir. Bu yüzden sıra ters çevrilir.
 * En yüksek ayı seçmek yalnız sunumdur. Tutar hesaplanmaz.
 */
function grafikKur(
  t: TFunction,
  aylar: readonly Sema<'Ay'>[],
  personel: boolean,
  ucretsiz: boolean,
): AylarGrafigi | null {
  const secilen = aylar.slice(0, GRAFIK_AY_SAYISI).reverse();
  if (secilen.length === 0) return null;
  const grafikAylari: GrafikAyi[] = secilen.map((a) => {
    const ayAdi = ayBicimi(a.ay);
    return { ay: a.ay, ayAdi, kisaAd: ayAdi.slice(0, 3), deger: grafikDegeri(a) };
  });
  const enYuksek = grafikAylari.reduce((en, a) => (a.deger > en.deger ? a : en));
  const sayi = grafikAylari.length;
  const bordro = aylar.some((a) => a.odeme_bicimi === 'bordro');
  let ozet: string;
  if (enYuksek.deger <= 0) {
    ozet = t('hakedis:aylar.grafik.bos', { sayi });
  } else if (ucretsiz) {
    ozet = t('hakedis:aylar.grafik.ucretsiz', { sayi, ay: enYuksek.ayAdi });
  } else if (personel) {
    ozet = t('hakedis:aylar.grafik.personel', { sayi, ay: enYuksek.ayAdi });
  } else if (bordro) {
    ozet = t('hakedis:aylar.grafik.bordro', { sayi, ay: enYuksek.ayAdi });
  } else {
    ozet = t('hakedis:aylar.grafik.nakit', { sayi, ay: enYuksek.ayAdi });
  }
  return { birim: ucretsiz ? 'ay' : 'tutar', ozet, aylar: grafikAylari };
}

export function useAylar(): AylarGorunumu {
  const { t } = useTranslation();
  const { soru } = useAdresBasligi('hakedis-aylar');
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const { oturum } = useOturum();
  const sorgu = useHakedisAylariSorgusu();

  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const tumAylar = sorgu.data?.aylar ?? [];
  const yillar = yillariBul(tumAylar);
  const yil = yilCoz(arama.yil, yillar);
  const satirlar: AySatiri[] =
    yil === null
      ? []
      : tumAylar
          .filter((a) => a.ay.startsWith(`${yil}-`))
          .map((a) => ({
            ay: a.ay,
            ayAdi: ayBicimi(a.ay),
            adres: `/hakedis/${a.ay}`,
            durum: a.durum,
            odemeBicimi: a.odeme_bicimi,
            durumCumlesi:
              personel && a.durum === 'acik' && !ayBittiMi(a.ay)
                ? t('hakedis:aylar.durumPersonelAcik')
                : ayDurumuCumlesi(t, a.durum, a.odeme_bicimi, ayBittiMi(a.ay)),
            kazanc: kazancCumlesi(t, a, personel),
            odemeCumlesi: odemeCumlesi(t, a, personel),
          }));

  let durum: AylarDurumu = 'hazir';
  if (sorgu.isPending) durum = 'yukleniyor';
  else if (sorgu.isError) durum = 'hata';
  else if (satirlar.length === 0) durum = 'bos';

  const yilMetni = yil === null ? '' : String(yil);
  // Mevcut müşteri yalnız ücretsiz kullanım kazanır. Bu ortağa para sözleri gösterilmez.
  const ucretsiz = tumAylar.some((a) => a.odeme_bicimi === 'ucretsiz_kullanim');

  return {
    durum,
    baslik: t('hakedis:rotalar.hakedis-aylar.baslik'),
    soru,
    terim: ucretsiz
      ? t('hakedis:ortak.ucretsizTerimi')
      : personel
        ? t('hakedis:ortak.hakedisTerimiPersonel')
        : t('hakedis:ortak.hakedisTerimi'),
    yilEtiketi: t('hakedis:aylar.yilEtiketi'),
    yil,
    yilSecenekleri: yillar.map((y) => ({ value: String(y), label: String(y) })),
    yilSec: (yeni: string) => {
      if (!YIL_DESENI.test(yeni)) return;
      void navigate({ to: '/hakedis', search: { yil: Number(yeni) } });
    },
    girisCumlesi: t('hakedis:aylar.giris', { yil: yilMetni, sayi: satirlar.length }),
    listeBasligi: t('hakedis:aylar.listeBasligi', { yil: yilMetni }),
    satirlar,
    grafik: grafikKur(t, tumAylar, personel, ucretsiz),
    sutunBasliklari: {
      ay: t('hakedis:aylar.sutun.ay'),
      durum: t('hakedis:aylar.sutun.durum'),
      kazanc: ucretsiz ? t('hakedis:aylar.sutun.ucretsizKazanc') : t('hakedis:aylar.sutun.kazanc'),
      odeme: ucretsiz ? t('hakedis:aylar.sutun.ucretsizOdeme') : t('hakedis:aylar.sutun.odeme'),
    },
    yukleniyorMetni: t('hakedis:ortak.yukleniyor'),
    hataBaslik: t('hakedis:ortak.hataBaslik'),
    hataAciklama: t('hakedis:ortak.hataAciklama'),
    bosBaslik: t('hakedis:aylar.bos.baslik'),
    bosAciklama: t('hakedis:aylar.bos.aciklama'),
    tekrarDene: () => void sorgu.refetch(),
  };
}
