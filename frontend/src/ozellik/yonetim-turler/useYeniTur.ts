/**
 * Yeni tür formunun ViewModel kancası.
 *
 * Formun bütün değerleri burada durur. Çekmece kapanınca ya da ekran dönünce değerler kaybolmaz.
 * İstemci denetimi sözleşmedeki kuralları izler. Son karar sunucunundur.
 */
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi, type Sema } from '@/baglanti/api';
import {
  alanEkle as listeyeAlanEkle,
  alanGuncelle as listedeAlanGuncelle,
  alanlardanSema,
  alanKimligi,
  alanSil as listedenAlanSil,
  alanTasi as listedeAlanTasi,
  secenekEkle as listeyeSecenekEkle,
  secenekGuncelle as listedeSecenekGuncelle,
  secenekSil as listedenSecenekSil,
  type AlanTaslagi,
} from './parcalar/alanKurucu/alanlar';
import { onizlemeCumlesi } from './parcalar/alanKurucu/metinler';
import { useTurEkle, useVergiProfilleri, type YeniTurIstegi } from './sorgular';

export type Katki = Sema<'Katki'>;
export type OdemeBicimi = Sema<'OdemeBicimi'>;

/** Katkıların sözleşmedeki sırası. Gövde her zaman bu sırayla gider. */
export const KATKILAR: readonly Katki[] = ['tanistir', 'kapatir'];
export const ODEME_BICIMLERI: readonly OdemeBicimi[] = ['nakit', 'ucretsiz_kullanim', 'bordro'];

export const AD_EN_AZ = 2;
export const AD_EN_COK = 60;
export const ACIKLAMA_EN_COK = 300;
export const ALT_SEVIYE_EN_COK = 5;

export interface YeniTurDegerleri {
  ad: string;
  aciklama: string;
  katkilar: Katki[];
  odemeBicimi: OdemeBicimi;
  vergiProfili: string | undefined;
  altSeviye: number | null;
  adGorunur: boolean;
  toplamGorunur: boolean;
  musteriAdiGorunur: boolean;
  alanlar: AlanTaslagi[];
}

export interface AlanHatasi {
  baslik?: string;
  secenekler?: string;
}

export interface YeniTurHatalari {
  ad?: string;
  aciklama?: string;
  katkilar?: string;
  vergiProfili?: string;
  altSeviye?: string;
  alanlar?: Record<string, AlanHatasi>;
}

export interface VergiSecenegi {
  value: string;
  label: string;
  aciklama: string;
}

export type GonderimSonucu = { gecerli: true } | { gecerli: false; ilkHata: string };

/** Formdaki denetimlerin kimlikleri. Hata olunca ekran odağı ilk eksik alana taşır. */
export const YENI_TUR_KIMLIKLERI = {
  ad: 'yeni-tur-ad',
  aciklama: 'yeni-tur-aciklama',
  katkilar: 'yeni-tur-katki-tanistir',
  vergiProfili: 'yeni-tur-vergi',
  altSeviye: 'yeni-tur-alt-seviye',
  sunucuHatasi: 'yeni-tur-sunucu-hatasi',
  eksikOzeti: 'yeni-tur-eksik-ozeti',
  alanBasligi: alanKimligi.baslik,
  alanSecenekleri: alanKimligi.secenekler,
} as const;

function bosDegerler(): YeniTurDegerleri {
  return {
    ad: '',
    aciklama: '',
    katkilar: [],
    odemeBicimi: 'nakit',
    vergiProfili: undefined,
    altSeviye: 0,
    adGorunur: false,
    toplamGorunur: false,
    musteriAdiGorunur: false,
    alanlar: [],
  };
}

function harfSayisi(metin: string): number {
  return [...metin].length;
}

export interface YeniTurSecenekleri {
  /** Tür eklenince yeni türün kısa adıyla çağrılır. */
  eklendi: (kod: string) => void;
}

export function useYeniTur({ eklendi }: YeniTurSecenekleri) {
  const { t } = useTranslation();
  const [degerler, setDegerler] = useState<YeniTurDegerleri>(bosDegerler);
  const [denendi, setDenendi] = useState(false);
  const [sunucuHatasi, setSunucuHatasi] = useState<string | null>(null);
  const sayac = useRef(0);
  const ekle = useTurEkle();
  const vergi = useVergiProfilleri();

  function yeniKimlik(onek: string): string {
    sayac.current += 1;
    return `${onek}${sayac.current}`;
  }

  function guncelle(yama: Partial<YeniTurDegerleri>) {
    setDegerler((onceki) => ({ ...onceki, ...yama }));
  }

  function alanlariGuncelle(degistir: (alanlar: AlanTaslagi[]) => AlanTaslagi[]) {
    setDegerler((onceki) => ({ ...onceki, alanlar: degistir(onceki.alanlar) }));
  }

  const tumHatalar = useMemo<YeniTurHatalari>(() => {
    const h: YeniTurHatalari = {};
    const ad = harfSayisi(degerler.ad.trim());
    if (ad < AD_EN_AZ || ad > AD_EN_COK) h.ad = t('yonetim-turler:yeniTur.hata.ad');
    if (harfSayisi(degerler.aciklama.trim()) > ACIKLAMA_EN_COK) {
      h.aciklama = t('yonetim-turler:yeniTur.hata.aciklama');
    }
    if (degerler.katkilar.length === 0) h.katkilar = t('yonetim-turler:yeniTur.hata.katkilar');
    if (!degerler.vergiProfili) h.vergiProfili = t('yonetim-turler:yeniTur.hata.vergiProfili');
    const seviye = degerler.altSeviye;
    if (seviye === null || !Number.isInteger(seviye) || seviye < 0 || seviye > ALT_SEVIYE_EN_COK) {
      h.altSeviye = t('yonetim-turler:yeniTur.hata.altSeviye');
    }
    const alanHatalari: Record<string, AlanHatasi> = {};
    for (const alan of degerler.alanlar) {
      const ah: AlanHatasi = {};
      if (!alan.baslik.trim()) ah.baslik = t('yonetim-turler:yeniTur.hata.alanBasligi');
      if (alan.tur === 'secenek') {
        if (alan.secenekler.length === 0) {
          ah.secenekler = t('yonetim-turler:yeniTur.hata.secenekYok');
        } else if (alan.secenekler.some((s) => !s.etiket.trim())) {
          ah.secenekler = t('yonetim-turler:yeniTur.hata.secenekAdi');
        }
      }
      if (ah.baslik || ah.secenekler) alanHatalari[alan.kimlik] = ah;
    }
    if (Object.keys(alanHatalari).length > 0) h.alanlar = alanHatalari;
    return h;
  }, [degerler, t]);

  const hataSayisi = useMemo(() => {
    const { alanlar, ...ust } = tumHatalar;
    const alanSayisi = Object.values(alanlar ?? {}).reduce(
      (toplam, ah) => toplam + (ah.baslik ? 1 : 0) + (ah.secenekler ? 1 : 0),
      0,
    );
    return Object.keys(ust).length + alanSayisi;
  }, [tumHatalar]);

  function ilkHata(): string | undefined {
    const h = tumHatalar;
    if (h.ad) return YENI_TUR_KIMLIKLERI.ad;
    if (h.aciklama) return YENI_TUR_KIMLIKLERI.aciklama;
    if (h.katkilar) return YENI_TUR_KIMLIKLERI.katkilar;
    if (h.vergiProfili) return YENI_TUR_KIMLIKLERI.vergiProfili;
    if (h.altSeviye) return YENI_TUR_KIMLIKLERI.altSeviye;
    for (const alan of degerler.alanlar) {
      const ah = h.alanlar?.[alan.kimlik];
      if (ah?.baslik) return YENI_TUR_KIMLIKLERI.alanBasligi(alan.kimlik);
      if (ah?.secenekler) return YENI_TUR_KIMLIKLERI.alanSecenekleri(alan.kimlik);
    }
    return undefined;
  }

  const ad = degerler.ad.trim();
  const semaBasligi = ad
    ? t('yonetim-turler:yeniTur.semaBasligi', { ad })
    : t('yonetim-turler:yeniTur.semaBasligiBos');
  const sema = useMemo(
    () => alanlardanSema(degerler.alanlar, semaBasligi),
    [degerler.alanlar, semaBasligi],
  );
  const onizleme = useMemo(
    () => degerler.alanlar.map((alan) => onizlemeCumlesi(t, alan)),
    [degerler.alanlar, t],
  );

  const vergiProfilleri = useMemo<VergiSecenegi[]>(
    () =>
      (vergi.data?.profiller ?? []).map((p) => ({
        value: p.kod,
        label: p.ad,
        aciklama: p.aciklama,
      })),
    [vergi.data],
  );
  const seciliVergi = vergiProfilleri.find((p) => p.value === degerler.vergiProfili);

  function istekGovdesi(): YeniTurIstegi {
    return {
      ad,
      aciklama: degerler.aciklama.trim(),
      katkilar: KATKILAR.filter((k) => degerler.katkilar.includes(k)),
      odeme_bicimi: degerler.odemeBicimi,
      vergi_profili: degerler.vergiProfili ?? '',
      gorunurluk: {
        alt_seviye_sayisi: degerler.altSeviye ?? 0,
        ad_gorunur: degerler.adGorunur,
        toplam_gorunur: degerler.toplamGorunur,
        musteri_adi_gorunur: degerler.musteriAdiGorunur,
      },
      alan_semasi: { ...sema },
    };
  }

  async function gonder(): Promise<GonderimSonucu> {
    setDenendi(true);
    setSunucuHatasi(null);
    const eksik = ilkHata();
    if (eksik) return { gecerli: false, ilkHata: eksik };
    try {
      const sonuc = await ekle.mutateAsync(istekGovdesi());
      setDegerler(bosDegerler());
      setDenendi(false);
      eklendi(sonuc.tur.kod);
      return { gecerli: true };
    } catch (hata) {
      setSunucuHatasi(
        hata instanceof ApiHatasi ? hata.mesaj : t('yonetim-turler:yeniTur.hata.genel'),
      );
      return { gecerli: false, ilkHata: YENI_TUR_KIMLIKLERI.sunucuHatasi };
    }
  }

  return {
    degerler,
    hatalar: denendi ? tumHatalar : {},
    hataSayisi: denendi ? hataSayisi : 0,
    sunucuHatasi,
    gonderiliyor: ekle.isPending,
    vergiProfilleri,
    vergiYukleniyor: vergi.isPending,
    seciliVergiAciklamasi: seciliVergi?.aciklama,
    sema,
    onizleme,
    gonder,
    adDegistir: (ad: string) => guncelle({ ad }),
    aciklamaDegistir: (aciklama: string) => guncelle({ aciklama }),
    katkilarDegistir: (katkilar: Katki[]) => guncelle({ katkilar }),
    odemeBicimiDegistir: (odemeBicimi: OdemeBicimi) => guncelle({ odemeBicimi }),
    vergiProfiliDegistir: (vergiProfili: string | undefined) => guncelle({ vergiProfili }),
    altSeviyeDegistir: (altSeviye: number | null) => guncelle({ altSeviye }),
    adGorunurDegistir: (adGorunur: boolean) => guncelle({ adGorunur }),
    toplamGorunurDegistir: (toplamGorunur: boolean) => guncelle({ toplamGorunur }),
    musteriAdiGorunurDegistir: (musteriAdiGorunur: boolean) => guncelle({ musteriAdiGorunur }),
    /** Yeni alanı ekler ve kimliğini döndürür. */
    alanEkle: (): string => {
      const kimlik = yeniKimlik('a');
      alanlariGuncelle((alanlar) => listeyeAlanEkle(alanlar, kimlik));
      return kimlik;
    },
    alanSil: (kimlik: string) => alanlariGuncelle((alanlar) => listedenAlanSil(alanlar, kimlik)),
    alanTasi: (kimlik: string, yon: -1 | 1) =>
      alanlariGuncelle((alanlar) => listedeAlanTasi(alanlar, kimlik, yon)),
    alanGuncelle: (kimlik: string, yama: Parameters<typeof listedeAlanGuncelle>[2]) =>
      alanlariGuncelle((alanlar) => listedeAlanGuncelle(alanlar, kimlik, yama)),
    /** Yeni seçeneği ekler ve kimliğini döndürür. */
    secenekEkle: (alanKimligi: string): string => {
      const kimlik = yeniKimlik('s');
      alanlariGuncelle((alanlar) => listeyeSecenekEkle(alanlar, alanKimligi, kimlik));
      return kimlik;
    },
    secenekSil: (alanKimligi: string, kimlik: string) =>
      alanlariGuncelle((alanlar) => listedenSecenekSil(alanlar, alanKimligi, kimlik)),
    secenekGuncelle: (alanKimligi: string, kimlik: string, etiket: string) =>
      alanlariGuncelle((alanlar) => listedeSecenekGuncelle(alanlar, alanKimligi, kimlik, etiket)),
  };
}

export type YeniTurModeli = ReturnType<typeof useYeniTur>;
