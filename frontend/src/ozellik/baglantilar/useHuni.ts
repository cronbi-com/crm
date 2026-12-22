import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ApiHatasi, ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { aiEylemManifesti, type AiBaglami } from '@/katalog/ai';
import type { GrafikSecenegi } from '@/katalog/Grafik';
import { sayi, yuzde } from '@/uygulama/bicim';
import { useBaglantiHunisiSorgusu, type HuniAdimi } from './sorgular';

/**
 * Bağlantı hunisinin görünüm modeli.
 *
 * Sayılar, kayıplar ve geçiş oranları sunucudan gelir. Bu kanca hesap yapmaz.
 * Yalnız cümleleri kurar ve grafiğin verisini hazırlar.
 */

export interface HuniSatiri {
  adim: HuniAdimi['adim'];
  sira: number;
  ad: string;
  /** Adımın sayı cümlesi. Adım ölçülmüyorsa bunu söyler. */
  cumle: string;
  /** Önceki adımdan kaybın cümlesi. İlk adımda ya da ölçüm yoksa boştur. */
  kayip: string | null;
  olculdu: boolean;
  /** Adımın AI bağlamı. Eylemler sunucudan gelir. Ölçülmeyen adımda açıklama kapalıdır. */
  ai: AiBaglami;
}

export function adimAdi(t: TFunction, adim: HuniAdimi['adim']): string {
  switch (adim) {
    case 'tiklama':
      return t('baglantilar:huni.adim.tiklama');
    case 'kayit':
      return t('baglantilar:huni.adim.kayit');
    case 'musteri':
      return t('baglantilar:huni.adim.musteri');
    case 'tahsilat':
      return t('baglantilar:huni.adim.tahsilat');
  }
}

function sayiCumlesi(t: TFunction, a: HuniAdimi): string {
  if (a.sayi === null) {
    return a.adim === 'tiklama'
      ? t('baglantilar:huni.olculmuyor.tiklama')
      : t('baglantilar:huni.olculmuyor.genel');
  }
  const deger = { sayi: sayi(a.sayi) };
  switch (a.adim) {
    case 'tiklama':
      return t('baglantilar:huni.cumle.tiklama', deger);
    case 'kayit':
      return t('baglantilar:huni.cumle.kayit', deger);
    case 'musteri':
      return t('baglantilar:huni.cumle.musteri', deger);
    case 'tahsilat':
      return t('baglantilar:huni.cumle.tahsilat', deger);
  }
}

function kayipCumlesi(t: TFunction, a: HuniAdimi): string | null {
  if (a.kayip === null) return null;
  if (a.kayip === 0) return t('baglantilar:huni.kayip.yok');
  return a.gecis_orani === null
    ? t('baglantilar:huni.kayip.oransiz', { sayi: sayi(a.kayip) })
    : t('baglantilar:huni.kayip.oranli', { sayi: sayi(a.kayip), oran: yuzde(a.gecis_orani) });
}

export function useHuni() {
  const { t } = useTranslation();
  const sorgu = useBaglantiHunisiSorgusu();
  const veri = sorgu.data;
  const veriZamani =
    sorgu.dataUpdatedAt > 0 ? new Date(sorgu.dataUpdatedAt).toISOString() : undefined;
  const uretim = ORNEK_VERI_ETKIN ? 'ornek' : 'kural';

  const satirlar: HuniSatiri[] = useMemo(
    () =>
      (veri?.adimlar ?? []).map((a, sira) => ({
        adim: a.adim,
        sira: sira + 1,
        ad: adimAdi(t, a.adim),
        cumle: sayiCumlesi(t, a),
        kayip: kayipCumlesi(t, a),
        olculdu: a.sayi !== null,
        ai: {
          nesne: { tur: 'huni-adimi', kimlik: a.adim },
          konu: t('baglantilar:ai.adimKonusu', { ad: adimAdi(t, a.adim) }),
          uretim,
          veriZamani,
          ...aiEylemManifesti(a.eylemler),
        },
      })),
    [veri, t, uretim, veriZamani],
  );

  const olculen = useMemo(
    () => (veri?.adimlar ?? []).filter((a): a is HuniAdimi & { sayi: number } => a.sayi !== null),
    [veri],
  );

  /** Grafik yalnız ölçülen adımları çizer. Renkler tasarım tokenlarından gelir. */
  const secenek: GrafikSecenegi = useMemo(
    () => ({
      tooltip: { show: false },
      legend: { show: false },
      xAxis: { show: false },
      yAxis: { show: false },
      series: [
        {
          type: 'funnel',
          sort: 'none',
          left: 0,
          right: 0,
          top: 8,
          bottom: 8,
          // Genişlik sayıyla orantılıdır. En büyük sayı tam genişliktir.
          min: 0,
          max: Math.max(...olculen.map((a) => a.sayi), 1),
          minSize: '0%',
          maxSize: '100%',
          gap: 4,
          label: { show: false },
          labelLine: { show: false },
          emphasis: { disabled: true },
          data: olculen.map((a) => ({ name: adimAdi(t, a.adim), value: a.sayi })),
        },
      ],
    }),
    [olculen, t],
  );

  const ilk = olculen[0];
  const son = olculen[olculen.length - 1];
  let ozet = t('baglantilar:huni.ozet.bos');
  if (ilk && son && ilk !== son) {
    ozet = t('baglantilar:huni.ozet.dolu', {
      ilkSayi: sayi(ilk.sayi),
      ilkAd: adimAdi(t, ilk.adim),
      sonSayi: sayi(son.sayi),
      sonAd: adimAdi(t, son.adim),
    });
  }

  const yetkiYok = sorgu.error instanceof ApiHatasi && sorgu.error.durum === 403;

  return {
    yukleniyor: sorgu.isPending,
    hata: sorgu.isError && !yetkiYok,
    gizli: yetkiYok,
    tekrarDene: () => void sorgu.refetch(),
    bos: veri !== undefined && veri.baglanti_sayisi === 0,
    baslik: t('baglantilar:huni.baslik'),
    aciklama: t('baglantilar:huni.aciklama'),
    listeAdi: t('baglantilar:huni.listeAdi'),
    ozet,
    grafikCizilir: olculen.length >= 2,
    /** Grafiğin AI bağlamı. Grafik tek bir adım değildir. Bu yüzden yalnız soru ve rapor sunar. */
    grafikAi: {
      nesne: { tur: 'baglanti', kimlik: 'huni' },
      konu: t('baglantilar:huni.baslik'),
      uretim,
      veriZamani,
      eylemler: ['sor', 'rapor'],
    } satisfies AiBaglami,
    /**
     * Cevap bölümünün AI bağlamı. Bağlantı sayısı huninin kaydındadır.
     * Cevap tek bir adım değildir. Bu yüzden yalnız soru ve rapor sunar.
     * Kişi huniyi göremiyorsa bağlam yoktur ve AI düğmesi çizilmez.
     */
    cevapAi: yetkiYok
      ? undefined
      : ({
          nesne: { tur: 'baglanti', kimlik: 'huni' },
          konu: t('baglantilar:ai.cevapKonusu'),
          uretim,
          veriZamani,
          eylemler: ['sor', 'rapor'],
        } satisfies AiBaglami),
    secenek,
    satirlar,
    baglantiCumlesi: veri
      ? t('baglantilar:huni.baglantiSayisi', { sayi: sayi(veri.baglanti_sayisi) })
      : null,
  };
}

export type HuniGorunumu = ReturnType<typeof useHuni>;
