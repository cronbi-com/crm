/**
 * Bir türün ekranının ViewModel kancası.
 *
 * Türün özetini cümlelere çevirir. Kural sürümlerini satır olarak hazırlar.
 * Ekranın tek ana eylemini seçer: açık taslağa gitmek ya da yeni taslak açmak.
 */
import type { AiBaglami } from '@/katalog/ai';
import { surumAi } from './ai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  alanTuruBelirle,
  jsonSemaMi,
  siraliAlanlar,
  type AlanTuru,
  type JsonSema,
} from '@/katalog/semaForm';
import { sayi } from '@/uygulama/bicim';
import {
  ekranDurumu,
  hataMesaji,
  surumAdresi,
  type EkranDurumu,
} from './parcalar/surumListesi/ekranDurumu';
import {
  surumEtiketi,
  yururlukCumlesi,
  type SurumEtiketi,
} from './parcalar/surumListesi/surumBilgisi';
import { listeyiBirlestir } from './parcalar/blokDuzenleyici/ayarlariListele';
import {
  useTur,
  useVergiProfilleri,
  useYeniTaslakAc,
  type KuralSetiOzeti,
  type OrtakTuru,
} from './sorgular';

export interface TurAlani {
  anahtar: string;
  baslik: string;
  turCumlesi: string;
  zorunlu: boolean;
}

export interface TurOzeti {
  ad: string;
  aciklama: string;
  katkiCumlesi: string;
  odemeCumlesi: string;
  vergiCumlesi: string;
  vergiAciklamasi: string | null;
  ortakCumlesi: string;
  gorunurlukCumlesi: string;
  alanlar: TurAlani[];
}

export interface SurumSatiri {
  anahtar: string;
  surum: number;
  ad: string;
  adres: string;
  etiket: SurumEtiketi;
  yururluk: string;
  aciklama: string;
  /** Sürümün AI bağlamı. Konu yalnız tür kodu ve sürüm numarasıdır. */
  ai: AiBaglami;
}

export type TurAnaEylemi =
  { tur: 'taslagiAc'; surum: number } | { tur: 'yeniTaslak'; kaynak: number };

/**
 * Ekranın tek ana eylemini seçer.
 * Taslak varsa taslağa gidilir. Yoksa değiştirebilen kişi en yeni onaylı sürümden taslak açar.
 */
export function turAnaEylemi(
  kuralSetleri: readonly KuralSetiOzeti[],
  duzenleyebilir: boolean,
): TurAnaEylemi | null {
  const taslak = kuralSetleri.find((k) => k.durum === 'taslak');
  if (taslak) {
    return { tur: 'taslagiAc', surum: taslak.surum };
  }
  if (!duzenleyebilir) {
    return null;
  }
  const kaynak = kuralSetleri
    .filter((k) => k.durum === 'yururlukte' || k.durum === 'onayli')
    .reduce<KuralSetiOzeti | null>((en, k) => (!en || k.surum > en.surum ? k : en), null);
  return kaynak ? { tur: 'yeniTaslak', kaynak: kaynak.surum } : null;
}

function alanTuruSozu(tur: AlanTuru, t: TFunction): string {
  switch (tur) {
    case 'metin':
      return t('yonetim-turler:tur.alanTuru.metin');
    case 'eposta':
      return t('yonetim-turler:tur.alanTuru.eposta');
    case 'adres':
      return t('yonetim-turler:tur.alanTuru.adres');
    case 'tarih':
      return t('yonetim-turler:tur.alanTuru.tarih');
    case 'parola':
      return t('yonetim-turler:tur.alanTuru.parola');
    case 'cokSatir':
      return t('yonetim-turler:tur.alanTuru.cokSatir');
    case 'telefon':
      return t('yonetim-turler:tur.alanTuru.telefon');
    case 'secim':
      return t('yonetim-turler:tur.alanTuru.secim');
    case 'sayi':
      return t('yonetim-turler:tur.alanTuru.sayi');
    case 'tamSayi':
      return t('yonetim-turler:tur.alanTuru.tamSayi');
    case 'evetHayir':
      return t('yonetim-turler:tur.alanTuru.evetHayir');
    case 'cokluSecim':
      return t('yonetim-turler:tur.alanTuru.cokluSecim');
    case 'liste':
      return t('yonetim-turler:tur.alanTuru.liste');
    case 'nesne':
      return t('yonetim-turler:tur.alanTuru.nesne');
    case 'bilinmeyen':
      return t('yonetim-turler:tur.alanTuru.bilinmeyen');
  }
}

function katkiSozu(katki: OrtakTuru['katkilar'][number], t: TFunction): string {
  return katki === 'kapatir'
    ? t('yonetim-turler:tur.katki.kapatir')
    : t('yonetim-turler:tur.katki.tanistir');
}

function odemeCumlesi(bicim: OrtakTuru['odeme_bicimi'], t: TFunction): string {
  switch (bicim) {
    case 'nakit':
      return t('yonetim-turler:tur.odeme.nakit');
    case 'ucretsiz_kullanim':
      return t('yonetim-turler:tur.odeme.ucretsizKullanim');
    case 'bordro':
      return t('yonetim-turler:tur.odeme.bordro');
  }
}

function turAlanlari(tur: OrtakTuru, t: TFunction): TurAlani[] {
  const ham: unknown = tur.alan_semasi;
  if (!jsonSemaMi(ham)) {
    return [];
  }
  const sema: JsonSema = ham;
  const zorunlular: readonly string[] = sema.required ?? [];
  return siraliAlanlar(sema)
    .filter(([, alt]) => alt['x-gizli'] !== true)
    .map(([anahtar, alt]) => ({
      anahtar,
      baslik: alt.title ?? anahtar,
      turCumlesi: t('yonetim-turler:tur.alanTuruCumlesi', {
        tur: alanTuruSozu(alanTuruBelirle(alt), t),
      }),
      zorunlu: zorunlular.includes(anahtar),
    }));
}

export interface TurSayfasiGorunumu {
  durum: EkranDurumu;
  ozet: TurOzeti | null;
  surumler: SurumSatiri[];
  anaEylem: TurAnaEylemi | null;
  saltOkunur: boolean;
  anaEylemiYap: () => Promise<void>;
  islemde: boolean;
  islemHatasi: string | null;
}

export function useTurSayfasi({
  tur,
  git,
}: {
  tur: string;
  git: (adres: string) => void;
}): TurSayfasiGorunumu {
  const { t } = useTranslation();
  const turSorgusu = useTur(tur);
  const vergi = useVergiProfilleri();
  const yeniTaslak = useYeniTaslakAc(tur);
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);

  const durum = ekranDurumu([turSorgusu]);
  const veri = turSorgusu.data;

  let ozet: TurOzeti | null = null;
  let surumler: SurumSatiri[] = [];
  let anaEylem: TurAnaEylemi | null = null;
  if (veri) {
    const bilgi = veri.tur;
    const profil = vergi.data?.profiller.find((p) => p.kod === bilgi.vergi_profili);
    ozet = {
      ad: bilgi.ad,
      aciklama: bilgi.aciklama,
      katkiCumlesi: t('yonetim-turler:tur.katki.cumle', {
        katkilar: listeyiBirlestir(
          bilgi.katkilar.map((k) => katkiSozu(k, t)),
          t,
        ),
      }),
      odemeCumlesi: odemeCumlesi(bilgi.odeme_bicimi, t),
      vergiCumlesi: t('yonetim-turler:tur.vergi', { ad: profil?.ad ?? bilgi.vergi_profili }),
      vergiAciklamasi: profil?.aciklama ?? null,
      ortakCumlesi:
        bilgi.ortak_sayisi > 0
          ? t('yonetim-turler:tur.ortakSayisi', { sayi: sayi(bilgi.ortak_sayisi) })
          : t('yonetim-turler:tur.ortakYok'),
      gorunurlukCumlesi: bilgi.gorunurluk_politikasi.aciklama,
      alanlar: turAlanlari(bilgi, t),
    };
    surumler = veri.kural_setleri.map((k) => ({
      anahtar: String(k.surum),
      surum: k.surum,
      ad: t('yonetim-turler:surum.ad', { surum: k.surum }),
      adres: surumAdresi(k.tur, k.surum),
      etiket: surumEtiketi(k.durum, t),
      yururluk: yururlukCumlesi(k.durum, k.yururluk_tarihi ?? null, t),
      aciklama: k.aciklama,
      ai: surumAi(t, k.tur, veri.tur.ad, k.surum),
    }));
    anaEylem = turAnaEylemi(veri.kural_setleri, veri.duzenleyebilir);
  }

  async function anaEylemiYap() {
    if (!anaEylem) return;
    if (anaEylem.tur === 'taslagiAc') {
      git(surumAdresi(tur, anaEylem.surum));
      return;
    }
    setIslemHatasi(null);
    try {
      const yeni = await yeniTaslak.mutateAsync(anaEylem.kaynak);
      git(surumAdresi(yeni.tur, yeni.surum));
    } catch (hata) {
      setIslemHatasi(hataMesaji(hata));
    }
  }

  return {
    durum,
    ozet,
    surumler,
    anaEylem,
    saltOkunur: veri ? !veri.duzenleyebilir : false,
    anaEylemiYap,
    islemde: yeniTaslak.isPending,
    islemHatasi,
  };
}
