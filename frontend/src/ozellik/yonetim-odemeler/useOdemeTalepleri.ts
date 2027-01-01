import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ApiHatasi } from '@/baglanti/api';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import { ay as ayMetni, gecerliAyMi, tarih, tutar, yuzde } from '@/uygulama/bicim';
import type { AiBaglami } from '@/katalog/ai';
import { kayitAi, veriZamani } from '@/uygulama/hooks/useAsistanBaglami';
import {
  useOdemeTalepleriSorgusu,
  useTopluOnay,
  type BelgeDurumu,
  type OdemeSuzgeci,
  type TalepDurumu,
  type YonetimOdemeTalebi,
} from './model';

export const TALEP_DURUMLARI: readonly TalepDurumu[] = [
  'bekliyor',
  'bekletildi',
  'onaylandi',
  'odendi',
];
const BELGE_DURUMLARI: readonly BelgeDurumu[] = ['bekleniyor', 'geldi', 'gerekmiyor'];

/** TutarCumlesi kalıbındaki tutar yeri çeviride korunur. */
const TUTAR_YERI = { tutar: '{{tutar}}' };

export type SuzgecAlani = keyof OdemeSuzgeci;

function listede<T extends string>(liste: readonly T[], deger: unknown): deger is T {
  return typeof deger === 'string' && (liste as readonly string[]).includes(deger);
}

/** Adresteki arama değerlerini doğrular. Yanlış değer atılır, sunucuya gitmez. */
export function suzgeciOku(arama: Record<string, unknown>): OdemeSuzgeci {
  const suzgec: OdemeSuzgeci = {};
  if (typeof arama.ay === 'string' && gecerliAyMi(arama.ay)) suzgec.ay = arama.ay;
  if (listede(TALEP_DURUMLARI, arama.durum)) suzgec.durum = arama.durum;
  if (listede(BELGE_DURUMLARI, arama.belge)) suzgec.belge = arama.belge;
  return suzgec;
}

/** Bir alanı değiştirir. Değer boşsa alanı siler. Diğer alanlar korunur. */
export function aramayiGuncelle(
  suzgec: OdemeSuzgeci,
  alan: SuzgecAlani,
  deger: string | undefined,
): OdemeSuzgeci {
  // Boş değer doğrulamadan geçmez. Böylece alan adresten silinir.
  return suzgeciOku({ ...suzgec, [alan]: deger || undefined });
}

export interface Secenek {
  value: string;
  label: string;
}

export interface EtiketBilgisi {
  durum: EtiketDurumu;
  metin: string;
}

/** Ekranda bir talep satırı. Bütün değerler sunucudan gelir, burada yalnız biçimlenir. */
export interface TalepSatiri {
  no: string;
  ortakAdi: string;
  talepNo: string;
  kdvHaric: string;
  kdv: string;
  stopaj: string;
  odenecek: string;
  belge: string;
  belgeDurumu: EtiketBilgisi;
  durum: EtiketBilgisi;
  odemeGunu: string;
  /** Sunucunun durum kodu. Telefon görünümü talepleri buna göre gruplar. */
  durumKodu: TalepDurumu;
  /** Sunucunun yazdığı vergi dökümü cümlesi. */
  vergiCumlesi: string;
  /** Ödenecek tutar. Sunucudan gelir, burada hesaplanmaz. */
  odenecekTutar: number;
  /** "YYYY-AA-GG" biçiminde ödeme günü. */
  odemeTarihi: string;
  /** Oturumdaki kişinin bu talepte yapabileceği işler. */
  secenekler: YonetimOdemeTalebi['secenekler'];
  /** Talebin AI bağlamı. Konu yalnız ortağın adı ve talep numarasıdır. Tutar yazılmaz. */
  ai: AiBaglami;
}

export type EkranDurumu = 'yukleniyor' | 'hata' | 'yetkiYok' | 'hazir';

function belgeTuruSozu(t: TFunction, tur: YonetimOdemeTalebi['belge_turu']): string {
  switch (tur) {
    case 'fatura':
      return t('yonetim-odemeler:belgeTuru.fatura');
    case 'serbest_meslek_makbuzu':
      return t('yonetim-odemeler:belgeTuru.serbestMeslekMakbuzu');
    case 'gider_pusulasi':
      return t('yonetim-odemeler:belgeTuru.giderPusulasi');
    case 'bordro':
      return t('yonetim-odemeler:belgeTuru.bordro');
    case 'yok':
      return t('yonetim-odemeler:belgeTuru.yok');
  }
}

function belgeDurumuSozu(t: TFunction, durum: BelgeDurumu): string {
  switch (durum) {
    case 'bekleniyor':
      return t('yonetim-odemeler:belgeDurumu.bekleniyor');
    case 'geldi':
      return t('yonetim-odemeler:belgeDurumu.geldi');
    case 'gerekmiyor':
      return t('yonetim-odemeler:belgeDurumu.gerekmiyor');
  }
}

function belgeEtiketi(t: TFunction, durum: BelgeDurumu): EtiketBilgisi {
  const etiket: Record<BelgeDurumu, EtiketDurumu> = {
    bekleniyor: 'bekliyor',
    geldi: 'onayli',
    gerekmiyor: 'kapandi',
  };
  return { durum: etiket[durum], metin: belgeDurumuSozu(t, durum) };
}

function talepDurumuSozu(t: TFunction, durum: TalepDurumu): string {
  switch (durum) {
    case 'bekliyor':
      return t('yonetim-odemeler:durum.bekliyor');
    case 'bekletildi':
      return t('yonetim-odemeler:durum.bekletildi');
    case 'onaylandi':
      return t('yonetim-odemeler:durum.onaylandi');
    case 'odendi':
      return t('yonetim-odemeler:durum.odendi');
  }
}

function talepEtiketi(t: TFunction, durum: TalepDurumu): EtiketBilgisi {
  const etiket: Record<TalepDurumu, EtiketDurumu> = {
    bekliyor: 'bekliyor',
    bekletildi: 'uyari',
    onaylandi: 'onayli',
    odendi: 'odendi',
  };
  return { durum: etiket[durum], metin: talepDurumuSozu(t, durum) };
}

/** Oran 0 ise "yok", boşsa "Belirlenmedi", değilse "tutar (%oran)" yazar. */
function vergiMetni(
  t: TFunction,
  oran: number | null,
  miktar: number | null,
  yokSozu: string,
): string {
  if (oran === null || miktar === null) return t('yonetim-odemeler:liste.belirlenmedi');
  if (oran === 0) return yokSozu;
  return t('yonetim-odemeler:liste.oranli', { tutar: tutar(miktar), oran: yuzde(oran) });
}

function satiraCevir(
  t: TFunction,
  talep: YonetimOdemeTalebi,
  zaman: string | undefined,
): TalepSatiri {
  return {
    ai: kayitAi(
      'odeme-talebi',
      talep.no,
      t('yonetim-odemeler:ai.konu', { ad: talep.ortak_adi, no: talep.no }),
      { veriZamani: zaman },
    ),
    no: talep.no,
    ortakAdi: talep.ortak_adi,
    talepNo: t('yonetim-odemeler:liste.talepNo', { no: talep.no }),
    kdvHaric: tutar(talep.kdv_haric_tutar),
    kdv: vergiMetni(t, talep.kdv_orani, talep.kdv_tutari, t('yonetim-odemeler:liste.kdvYok')),
    stopaj: vergiMetni(
      t,
      talep.stopaj_orani,
      talep.stopaj_tutari,
      t('yonetim-odemeler:liste.stopajYok'),
    ),
    odenecek: tutar(talep.odenecek_tutar),
    belge: belgeTuruSozu(t, talep.belge_turu),
    belgeDurumu: belgeEtiketi(t, talep.belge_durumu),
    durum: talepEtiketi(t, talep.durum),
    odemeGunu: tarih(talep.odeme_tarihi),
    durumKodu: talep.durum,
    vergiCumlesi: talep.vergi_cumlesi,
    odenecekTutar: talep.odenecek_tutar,
    odemeTarihi: talep.odeme_tarihi,
    secenekler: talep.secenekler,
  };
}

/**
 * Ödeme talepleri ekranının görünüm modeli.
 *
 * Süzgeçler adresten gelir. Görünüm adresi değiştirir, bu kanca yalnız okur.
 * Para hesabı yapılmaz. Sayılar ve toplamlar sunucudan gelir.
 */
export function useOdemeTalepleri(arama: Record<string, unknown>) {
  const { t } = useTranslation();
  const { aylar } = useKapsam();
  const suzgec = suzgeciOku(arama);
  const sorgu = useOdemeTalepleriSorgusu(suzgec);
  const onay = useTopluOnay();
  const [pencereAcik, setPencereAcik] = useState(false);

  const veri = sorgu.data;
  const hata = sorgu.error;
  let durum: EkranDurumu = 'hazir';
  if (hata instanceof ApiHatasi && hata.durum === 403) durum = 'yetkiYok';
  else if (sorgu.isError) durum = 'hata';
  else if (!veri) durum = 'yukleniyor';

  const secilenAy = suzgec.ay ?? veri?.ay;
  const aySecenekleri: Secenek[] = [
    ...aylar,
    ...(secilenAy && !aylar.includes(secilenAy) ? [secilenAy] : []),
  ].map((deger) => ({ value: deger, label: ayMetni(deger) }));

  const hepsi = t('yonetim-odemeler:suzgec.hepsi');
  const durumSecenekleri: Secenek[] = [
    { value: '', label: hepsi },
    ...TALEP_DURUMLARI.map((d) => ({ value: d, label: talepDurumuSozu(t, d) })),
  ];
  const belgeSecenekleri: Secenek[] = [
    { value: '', label: hepsi },
    ...BELGE_DURUMLARI.map((d) => ({ value: d, label: belgeDurumuSozu(t, d) })),
  ];

  const talepler = veri?.odeme_talepleri ?? [];
  const zaman = veriZamani(sorgu.dataUpdatedAt);
  const satirlar = talepler.map((talep) => satiraCevir(t, talep, zaman));
  const belirlenmeyenVar = talepler.some(
    (talep) =>
      talep.kdv_orani === null ||
      talep.kdv_tutari === null ||
      talep.stopaj_orani === null ||
      talep.stopaj_tutari === null,
  );

  const ozet = veri
    ? {
        ay: veri.ay,
        ayAdi: ayMetni(veri.ay),
        talepleriAcik: veri.talepler_acik,
        kapanisAdresi: `/yonetim/ay-kapanisi/${veri.ay}`,
        talepSayisi: veri.talep_sayisi,
        bekleyenSayisi: veri.bekleyen_sayisi,
        talepSayisiCumlesi: t('yonetim-odemeler:ozet.talepSayisi', {
          ay: ayMetni(veri.ay),
          sayi: veri.talep_sayisi,
        }),
        bekleyenCumlesi:
          veri.bekleyen_sayisi > 0
            ? t('yonetim-odemeler:ozet.bekleyenSayisi', { sayi: veri.bekleyen_sayisi })
            : t('yonetim-odemeler:ozet.bekleyenYok'),
        bekleyenToplamKalibi:
          veri.bekleyen_sayisi > 0 ? t('yonetim-odemeler:ozet.bekleyenToplam', TUTAR_YERI) : null,
        bekleyenToplam: veri.bekleyen_toplam,
      }
    : null;

  const yapabilir = veri?.toplu_onay_yapabilir === true;
  const sonuc = onay.data;
  const onayHatasi = onay.error;

  return {
    durum,
    tekrarDene: () => void sorgu.refetch(),
    suzgec,
    suzgecVar: Object.keys(suzgec).length > 0,
    secilenAy,
    aySecenekleri,
    durumSecenekleri,
    belgeSecenekleri,
    ozet,
    satirlar,
    listeBasligi: veri ? t('yonetim-odemeler:liste.baslik', { ay: ayMetni(veri.ay) }) : '',
    belirlenmeyenVar,
    topluOnay: {
      yapabilir,
      yalnizSahip: !yapabilir && (veri?.bekleyen_sayisi ?? 0) > 0,
      pencereAcik,
      gonderiliyor: onay.isPending,
      pencereyiAc: () => {
        onay.reset();
        setPencereAcik(true);
      },
      pencereyiKapat: () => setPencereAcik(false),
      onayla: () => {
        const nolar = talepler
          .filter((talep) => talep.durum === 'bekliyor' && talep.secenekler.includes('onayla'))
          .map((talep) => talep.no);
        onay.mutate(nolar, { onSettled: () => setPencereAcik(false) });
      },
      /**
       * Yalnız verilen talepleri onaylar. Masaüstü tablosundaki seçim için kullanılır.
       * Toplamı sunucu döner. Sonuç cümlesi sunucunun toplamıyla kurulur.
       */
      seciliOnayla: (nolar: string[], bitince?: () => void) => {
        onay.mutate(nolar, {
          onSettled: () => {
            setPencereAcik(false);
            bitince?.();
          },
        });
      },
      sayiCumlesi: t('yonetim-odemeler:onay.sayi', { sayi: veri?.bekleyen_sayisi ?? 0 }),
      toplamKalibi: t('yonetim-odemeler:onay.toplam', TUTAR_YERI),
      bekleyenToplam: veri?.bekleyen_toplam ?? 0,
      sonucCumlesi: sonuc
        ? t('yonetim-odemeler:onay.sonuc', {
            sayi: sonuc.onaylanan_sayisi,
            tutar: tutar(sonuc.onaylanan_toplam),
          })
        : null,
      hataMesaji:
        onayHatasi instanceof ApiHatasi
          ? onayHatasi.mesaj
          : onayHatasi
            ? t('katalog:hata.aciklama')
            : null,
    },
  };
}

export type OdemeTalepleriModeli = ReturnType<typeof useOdemeTalepleri>;
