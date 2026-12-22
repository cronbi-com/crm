/**
 * "Ortak türleri" ekranının ViewModel kancası.
 *
 * Türleri cümlelere çevirir. Yeni tür izni sunucudan gelir (`duzenleyebilir`).
 * Ekran yalnız bu kancanın verdiği metinleri çizer.
 */
import type { TFunction } from 'i18next';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { sayi, tarih } from '@/uygulama/bicim';
import { useTurler, type KuralSetiOzeti, type OrtakTuru } from './sorgular';

export interface TurSatiri {
  kod: string;
  ad: string;
  aciklama: string;
  katkilar: string;
  odemeBicimi: string;
  ortakCumlesi: string;
  kuralCumlesi: string;
  gorunurluk: string;
}

export type TurlerDurumu = 'yukleniyor' | 'hazir' | 'yasak' | 'hata';

function katkiAdi(t: TFunction, katki: OrtakTuru['katkilar'][number]): string {
  return katki === 'kapatir'
    ? t('yonetim-turler:liste.katki.kapatir')
    : t('yonetim-turler:liste.katki.tanistir');
}

function odemeAdi(t: TFunction, odeme: OrtakTuru['odeme_bicimi']): string {
  switch (odeme) {
    case 'ucretsiz_kullanim':
      return t('yonetim-turler:liste.odeme.ucretsizKullanim');
    case 'bordro':
      return t('yonetim-turler:liste.odeme.bordro');
    default:
      return t('yonetim-turler:liste.odeme.nakit');
  }
}

function kuralCumlesi(t: TFunction, kural: KuralSetiOzeti): string {
  const surum = kural.surum;
  if (kural.durum === 'taslak') return t('yonetim-turler:liste.kural.taslak', { surum });
  if (kural.durum === 'eski') return t('yonetim-turler:liste.kural.eski', { surum });
  if (!kural.yururluk_tarihi) return t('yonetim-turler:liste.kural.tarihsiz', { surum });
  const gun = tarih(kural.yururluk_tarihi);
  return kural.durum === 'onayli'
    ? t('yonetim-turler:liste.kural.onayli', { surum, tarih: gun })
    : t('yonetim-turler:liste.kural.yururlukte', { surum, tarih: gun });
}

/** Katkıları sözleşme sırasıyla yazar: önce tanıştırma, sonra satışı kapatma. */
const KATKI_SIRASI = ['tanistir', 'kapatir'] as const;

export function turSatiri(t: TFunction, tur: OrtakTuru): TurSatiri {
  return {
    kod: tur.kod,
    ad: tur.ad,
    aciklama: tur.aciklama,
    katkilar: KATKI_SIRASI.filter((k) => tur.katkilar.includes(k))
      .map((k) => katkiAdi(t, k))
      .join(', '),
    odemeBicimi: odemeAdi(t, tur.odeme_bicimi),
    ortakCumlesi:
      tur.ortak_sayisi > 0
        ? t('yonetim-turler:liste.ortakSayisi', { sayi: sayi(tur.ortak_sayisi) })
        : t('yonetim-turler:liste.ortakYok'),
    kuralCumlesi: kuralCumlesi(t, tur.gecerli_kural_seti),
    gorunurluk: tur.gorunurluk_politikasi.aciklama,
  };
}

export function useTurlerSayfasi() {
  const { t } = useTranslation();
  const sorgu = useTurler();
  const [cekmeceAcik, setCekmeceAcik] = useState(false);

  const hata = sorgu.error;
  const durum: TurlerDurumu = sorgu.isPending
    ? 'yukleniyor'
    : hata
      ? hata instanceof ApiHatasi && hata.durum === 403
        ? 'yasak'
        : 'hata'
      : 'hazir';

  const turler = sorgu.data?.turler;
  const satirlar = useMemo(() => (turler ?? []).map((tur) => turSatiri(t, tur)), [turler, t]);
  const duzenleyebilir = sorgu.data?.duzenleyebilir === true;

  return {
    durum,
    hataMesaji: hata instanceof ApiHatasi ? hata.mesaj : undefined,
    tekrarDene: () => void sorgu.refetch(),
    sayiCumlesi: t('yonetim-turler:liste.sayiCumlesi', { sayi: sayi(satirlar.length) }),
    satirlar,
    duzenleyebilir,
    cekmeceAcik: cekmeceAcik && duzenleyebilir,
    cekmeceyiAc: () => {
      if (duzenleyebilir) setCekmeceAcik(true);
    },
    cekmeceyiKapat: () => setCekmeceAcik(false),
  };
}

export type TurlerSayfasiModeli = ReturnType<typeof useTurlerSayfasi>;
