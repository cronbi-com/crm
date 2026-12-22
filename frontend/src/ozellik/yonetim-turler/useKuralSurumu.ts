/**
 * Bir kural sürümü ekranının ViewModel kancası.
 *
 * Sürümün durumunu ve bloklarını hazırlar. Taslaktaki her değişiklik bütün listeyi PUT ile gönderir.
 * Sunucu blokların anlatımını yeniden yazar ve son senaryoyu boşaltır.
 * Ekranın tek ana eylemini seçer: senaryo, yayın ya da yeni taslak.
 */
import type { AiBaglami } from '@/katalog/ai';
import { surumAi } from './ai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18next, { type TFunction } from 'i18next';
import type { Adim } from '@/katalog/NumaraliAdimlar';
import { jsonSemaMi, type FormVerisi, type JsonSema } from '@/katalog/semaForm';
import {
  ayariDegistir,
  blokAnahtarlari,
  bloguCikar as listedenCikar,
  bloguEkle as listeyeEkle,
  bloguTasi as listedeTasi,
  taslakGovdesi,
  varsayilanAyarlar,
  type TaslakBlogu,
  type TasimaYonu,
} from './parcalar/blokDuzenleyici/bloklar';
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
import {
  useKuralBloklari,
  useKuralSeti,
  useSenaryoCalistir,
  useTaslagiYayinla,
  useTaslakKaydet,
  useTur,
  useYeniTaslakAc,
  type KademeTablosu,
  type KuralSeti,
  type OrtakTuruAyrintisi,
} from './sorgular';

export type KuralAnaEylemi = 'senaryo' | 'yayinla' | 'yeniTaslak';
export type SaltOkunurNedeni = 'rol' | 'onayli';

export interface BlokGorunumu {
  anahtar: string;
  /** Listedeki yeri, 0'dan başlar. */
  yer: number;
  sira: number;
  tur: string;
  ad: string;
  gorev: string | null;
  aciklama: string;
  ayarSemasi: JsonSema;
  ayarlar: FormVerisi;
}

export interface EklenebilirBlok {
  tur: string;
  ad: string;
  devreDisi: boolean;
}

export interface SurumOzeti {
  surum: number;
  durum: KuralSeti['durum'];
  ad: string;
  etiket: SurumEtiketi;
  yururlukCumlesi: string;
  yururlukTarihi: string | null;
  aciklama: string;
  degisiklikler: string[];
  /** Sürümün AI bağlamı. Konu yalnız tür kodu ve sürüm numarasıdır. */
  ai: AiBaglami;
}

/** Ekranın tek ana eylemini seçer. */
export function kuralAnaEylemi(
  kural: KuralSeti,
  tur: OrtakTuruAyrintisi | undefined,
): KuralAnaEylemi | null {
  if (kural.durum === 'taslak') {
    if (!kural.duzenleyebilir) return null;
    if (!kural.son_senaryo_no) return 'senaryo';
    // Senaryo var ama başka bir engel var. Uyarı kutusu nedeni söyler. Yayın düğmesi çıkmaz.
    return kural.yayin_engeli ? null : 'yayinla';
  }
  if (!tur?.duzenleyebilir) return null;
  const taslakVar = tur.kural_setleri.some((k) => k.durum === 'taslak');
  return taslakVar ? null : 'yeniTaslak';
}

/** Yayına hazırlığın dört adımı. İlk yapılmamış adım sıradaki iştir. */
export function hazirlikAdimlari(kural: KuralSeti, t: TFunction = i18next.t): Adim[] {
  const yapildi = [
    kural.bloklar.length > 0,
    Boolean(kural.yururluk_tarihi),
    Boolean(kural.son_senaryo_no),
    false,
  ];
  const metinler = [
    t('yonetim-turler:surum.adim.bloklar'),
    t('yonetim-turler:surum.adim.tarih'),
    t('yonetim-turler:surum.adim.senaryo'),
    t('yonetim-turler:surum.adim.yayin'),
  ];
  const siradaki = yapildi.findIndex((y) => !y);
  return metinler.map((metin, yer) => ({
    metin,
    durum: yapildi[yer] ? 'yapildi' : yer === siradaki ? 'siradaki' : 'bekliyor',
  }));
}

function semaYap(deger: unknown): JsonSema {
  return jsonSemaMi(deger) ? deger : { type: 'object' };
}

export interface KuralSurumuGorunumu {
  durum: EkranDurumu;
  surum: SurumOzeti | null;
  bloklar: BlokGorunumu[];
  /** Kota bloğunun seviye tabloları. Sunucu yazar. Kota yoksa boştur. */
  kademeler: KademeTablosu[];
  duzenlenebilir: boolean;
  saltOkunurNedeni: SaltOkunurNedeni | null;
  anaEylem: KuralAnaEylemi | null;
  acikTaslak: number | null;
  hazirlik: Adim[] | null;
  yayinEngeli: string | null;
  sonSenaryoNo: string | null;
  eklenebilirBloklar: EklenebilirBlok[];
  yayinlandi: number | null;
  turAdresi: string;
  blokHatasi: string | null;
  yayinHatasi: string | null;
  kaydediliyor: boolean;
  yayinIslemde: boolean;
  ayarlariKaydet: (yer: number, ayarlar: FormVerisi) => Promise<string | null>;
  /** Blok işlemleri başarılıysa `true` döner. Görünüm odağı buna göre taşır. */
  bloguTasi: (yer: number, yon: TasimaYonu) => Promise<boolean>;
  bloguCikar: (yer: number) => Promise<boolean>;
  bloguEkle: (tur: string) => Promise<boolean>;
  tarihiKaydet: (tarih: string | null) => Promise<boolean>;
  senaryoyuCalistir: () => Promise<void>;
  yayinla: () => Promise<void>;
  yeniTaslakAc: () => Promise<void>;
}

export function useKuralSurumu({
  tur,
  surum: surumMetni,
  git,
}: {
  tur: string;
  surum: string;
  git: (adres: string) => void;
}): KuralSurumuGorunumu {
  const { t } = useTranslation();
  const surumNo = /^[1-9]\d*$/.test(surumMetni) ? Number(surumMetni) : 0;
  const gecerli = surumNo > 0;

  const turSorgusu = useTur(tur);
  const kuralSorgusu = useKuralSeti(tur, surumNo);
  const katalog = useKuralBloklari();
  const kaydet = useTaslakKaydet(tur, surumNo);
  const yeniTaslak = useYeniTaslakAc(tur);
  const yayin = useTaslagiYayinla(tur, surumNo);
  const senaryo = useSenaryoCalistir(tur, surumNo);

  const [blokHatasi, setBlokHatasi] = useState<string | null>(null);
  const [yayinHatasi, setYayinHatasi] = useState<string | null>(null);
  const [yayinlandi, setYayinlandi] = useState<number | null>(null);

  const durum: EkranDurumu = gecerli
    ? ekranDurumu([kuralSorgusu, turSorgusu])
    : { tur: 'bulunamadi' };
  const kural = gecerli ? kuralSorgusu.data : undefined;
  const turVerisi = turSorgusu.data;
  const katalogBloklari = katalog.data?.bloklar ?? [];

  const anahtarlar = blokAnahtarlari((kural?.bloklar ?? []).map((b) => b.tur));
  const bloklar: BlokGorunumu[] = (kural?.bloklar ?? []).map((b, yer) => ({
    anahtar: anahtarlar[yer] ?? `${b.tur}#${yer}`,
    yer,
    sira: b.sira,
    tur: b.tur,
    ad: b.ad,
    gorev: katalogBloklari.find((k) => k.tur === b.tur)?.gorev ?? null,
    aciklama: b.aciklama,
    ayarSemasi: semaYap(b.ayar_semasi),
    ayarlar: b.ayarlar,
  }));

  const taslakMi = kural?.durum === 'taslak';
  const duzenlenebilir = Boolean(kural && taslakMi && kural.duzenleyebilir);
  let saltOkunurNedeni: SaltOkunurNedeni | null = null;
  if (kural && !duzenlenebilir) {
    if (turVerisi && !turVerisi.duzenleyebilir) saltOkunurNedeni = 'rol';
    else if (!taslakMi) saltOkunurNedeni = 'onayli';
    else saltOkunurNedeni = 'rol';
  }

  const acikTaslakSurumu =
    kural && !taslakMi
      ? (turVerisi?.kural_setleri.find((k) => k.durum === 'taslak' && k.surum !== kural.surum)
          ?.surum ?? null)
      : null;

  const mevcutTurler = new Set(bloklar.map((b) => b.tur));
  const eklenebilirBloklar: EklenebilirBlok[] = katalogBloklari.map((k) => ({
    tur: k.tur,
    ad: k.ad,
    devreDisi: k.tur !== 'kosullu-kural' && mevcutTurler.has(k.tur),
  }));

  const surumOzeti: SurumOzeti | null = kural
    ? {
        surum: kural.surum,
        durum: kural.durum,
        ad: t('yonetim-turler:surum.ad', { surum: kural.surum }),
        etiket: surumEtiketi(kural.durum, t),
        yururlukCumlesi: yururlukCumlesi(kural.durum, kural.yururluk_tarihi ?? null, t),
        yururlukTarihi: kural.yururluk_tarihi ?? null,
        aciklama: kural.aciklama,
        degisiklikler: kural.degisiklikler,
        ai: surumAi(t, tur, turVerisi?.tur.ad ?? tur, kural.surum),
      }
    : null;

  function taslakBloklari(): TaslakBlogu[] {
    return (kural?.bloklar ?? []).map((b) => ({ tur: b.tur, ayarlar: b.ayarlar }));
  }

  async function gonder(bloklarListesi: readonly TaslakBlogu[], tarih?: string | null) {
    if (!kural) return 'kural-yok';
    const govde = taslakGovdesi(
      tarih === undefined ? (kural.yururluk_tarihi ?? null) : tarih,
      bloklarListesi,
    );
    await kaydet.mutateAsync(govde);
    return null;
  }

  async function blokIslemi(
    bloklarListesi: readonly TaslakBlogu[],
    tarih?: string | null,
  ): Promise<boolean> {
    // Önceki kayıt sürerken ikinci istek gönderilmez.
    if (kaydet.isPending) return false;
    setBlokHatasi(null);
    try {
      await gonder(bloklarListesi, tarih);
      return true;
    } catch (hata) {
      setBlokHatasi(hataMesaji(hata));
      return false;
    }
  }

  return {
    durum,
    surum: surumOzeti,
    bloklar,
    kademeler: kural?.kademeler ?? [],
    duzenlenebilir,
    saltOkunurNedeni,
    anaEylem: kural ? kuralAnaEylemi(kural, turVerisi) : null,
    acikTaslak: acikTaslakSurumu,
    hazirlik: kural && taslakMi ? hazirlikAdimlari(kural, t) : null,
    yayinEngeli: taslakMi ? (kural?.yayin_engeli ?? null) : null,
    sonSenaryoNo: taslakMi ? (kural?.son_senaryo_no ?? null) : null,
    eklenebilirBloklar,
    yayinlandi,
    turAdresi: `/yonetim/turler/${tur}`,
    blokHatasi,
    yayinHatasi,
    kaydediliyor: kaydet.isPending,
    yayinIslemde: yayin.isPending || senaryo.isPending || yeniTaslak.isPending,

    async ayarlariKaydet(yer, ayarlar) {
      try {
        await gonder(ayariDegistir(taslakBloklari(), yer, ayarlar));
        return null;
      } catch (hata) {
        return hataMesaji(hata);
      }
    },
    bloguTasi: (yer, yon) => blokIslemi(listedeTasi(taslakBloklari(), yer, yon)),
    bloguCikar: (yer) => blokIslemi(listedenCikar(taslakBloklari(), yer)),
    bloguEkle: (blokTuru) => {
      const tanim = katalogBloklari.find((k) => k.tur === blokTuru);
      const ayarlar = tanim ? varsayilanAyarlar(semaYap(tanim.ayar_semasi)) : {};
      return blokIslemi(listeyeEkle(taslakBloklari(), blokTuru, ayarlar));
    },
    tarihiKaydet: (tarih) => blokIslemi(taslakBloklari(), tarih),

    async senaryoyuCalistir() {
      setYayinHatasi(null);
      try {
        const sonuc = await senaryo.mutateAsync();
        git(`/yonetim/senaryolar/${sonuc.no}`);
      } catch (hata) {
        setYayinHatasi(hataMesaji(hata));
      }
    },
    async yayinla() {
      setYayinHatasi(null);
      try {
        const sonuc = await yayin.mutateAsync();
        setYayinlandi(sonuc.surum);
      } catch (hata) {
        setYayinHatasi(hataMesaji(hata));
      }
    },
    async yeniTaslakAc() {
      if (!kural) return;
      setYayinHatasi(null);
      try {
        const yeni = await yeniTaslak.mutateAsync(kural.surum);
        git(surumAdresi(yeni.tur, yeni.surum));
      } catch (hata) {
        setYayinHatasi(hataMesaji(hata));
      }
    },
  };
}
