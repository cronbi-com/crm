import { useCallback, useMemo, useState } from 'react';
import { ApiHatasi, ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { aiEylemManifesti, type AiBaglami } from '@/katalog/ai';
import { tutar } from '@/uygulama/bicim';
import { useKararListesi, useKararSec, type Karar, type KararSecimi } from './model';

/**
 * Kartın altında ne görünür?
 * - `sec`: Onaylayın ve Reddedin düğmeleri.
 * - `kapanis`: Karar ay kapanışı ekranında verilir.
 * - `sahipVerir`: Bu kullanıcı seçim yapamaz. Kararı Sahip verir.
 * - `onaylandi`, `reddedildi`: Karar verildi.
 */
export type KararEylemi = 'sec' | 'kapanis' | 'sahipVerir' | 'onaylandi' | 'reddedildi';

export interface KararBaglantisi {
  to: string;
  search: Record<string, string>;
}

export interface KararKartVerisi {
  no: string;
  tur: Karar['tur'];
  baslik: string;
  aciklama: string;
  neden: string;
  tutarCumlesi?: string;
  sonTarih?: string;
  /** Sunucu, kararın son gününün geçtiğini söylüyorsa doğrudur. */
  gecikti: boolean;
  /** Sunucunun verdiği para etkisi. Tutar burada hesaplanmaz. */
  etki?: { tutar: number; cumle: string };
  kartDurumu: 'bekliyor' | 'tamamlandi';
  eylem: KararEylemi;
  baglanti: KararBaglantisi;
  /**
   * Kararın AI bağlamı. Eylemler sunucunun eylem listesinden gelir (C6).
   * Konu yalnız kararın başlığıdır. Tutar konuya girmez.
   */
  ai: AiBaglami;
  /** Kararın para etkisinin AI bağlamı. Açıklama aynı kararın izini açar. */
  etkiAi: AiBaglami;
}

export type KararlarDurumu = 'yukleniyor' | 'hata' | 'yetkiYok' | 'hazir';

/** "/yonetim/odemeler?ay=2026-10" → { to: "/yonetim/odemeler", search: { ay: "2026-10" } }. */
export function baglantiAyir(adres: string): KararBaglantisi {
  const [yol = '/', sorgu = ''] = adres.split('?', 2);
  return { to: yol, search: Object.fromEntries(new URLSearchParams(sorgu)) };
}

function eylemBul(k: Karar): KararEylemi {
  if (k.durum === 'onaylandi') return 'onaylandi';
  if (k.durum === 'reddedildi') return 'reddedildi';
  if (k.tur === 'ay_kapanisi') return 'kapanis';
  if (k.secenekler.includes('onayla') && k.secenekler.includes('reddet')) return 'sec';
  return 'sahipVerir';
}

function kartVerisi(k: Karar, veriZamani: string | undefined): KararKartVerisi {
  const ai: AiBaglami = {
    nesne: { tur: 'karar', kimlik: k.no },
    konu: k.baslik,
    uretim: ORNEK_VERI_ETKIN ? 'ornek' : 'kural',
    veriZamani,
    ...aiEylemManifesti(k.eylemler),
  };
  return {
    ai,
    // Tutar cümlesinde taslak istenmez. Açıklama, soru ve rapor kalır.
    etkiAi: {
      ...ai,
      eylemler: ai.eylemler?.filter((e) => e === 'acikla' || e === 'sor' || e === 'rapor'),
      yasakEylemler: ai.yasakEylemler?.filter((y) => y.eylem !== 'taslak'),
    },
    no: k.no,
    tur: k.tur,
    baslik: k.baslik,
    aciklama: k.aciklama,
    neden: k.neden,
    // Tutarı sunucu hesaplar. Burada yalnız biçimlenip cümleye yerleştirilir.
    tutarCumlesi: k.etki ? k.etki.cumle.replace('{{tutar}}', tutar(k.etki.tutar)) : undefined,
    sonTarih: k.son_tarih ?? undefined,
    gecikti: k.gecikti,
    etki: k.etki ?? undefined,
    kartDurumu: k.durum === 'bekliyor' ? 'bekliyor' : 'tamamlandi',
    eylem: eylemBul(k),
    baglanti: baglantiAyir(k.adres),
  };
}

/** Kuyruğun sekmeleri. Bekleyen sekmesi geciken kararları da gösterir. */
export const KARAR_SEKMELERI = ['bekleyen', 'geciken', 'tamamlanan'] as const;
export type KararSekmesi = (typeof KARAR_SEKMELERI)[number];

/** Adresteki `durum` değerini okur. Yanlış ya da boş değer "bekleyen" olur. */
export function sekmeOku(deger: unknown): KararSekmesi {
  return (KARAR_SEKMELERI as readonly unknown[]).includes(deger)
    ? (deger as KararSekmesi)
    : 'bekleyen';
}

function sekmedeMi(kart: KararKartVerisi, sekme: KararSekmesi): boolean {
  switch (sekme) {
    case 'bekleyen':
      return kart.kartDurumu === 'bekliyor';
    case 'geciken':
      return kart.kartDurumu === 'bekliyor' && kart.gecikti;
    case 'tamamlanan':
      return kart.kartDurumu === 'tamamlandi';
  }
}

/** Son günü yakın olan önce gelir. Son günü olmayan kararlar sona gider. */
function sonTariheGore(x: KararKartVerisi, y: KararKartVerisi): number {
  if (x.sonTarih === y.sonTarih) return 0;
  if (x.sonTarih === undefined) return 1;
  if (y.sonTarih === undefined) return -1;
  return x.sonTarih < y.sonTarih ? -1 : 1;
}

/** Sekmenin kartlarını son güne göre sıralı verir. Her sekmenin kart sayısını da verir. */
export function sekmeleriKur(kartlar: KararKartVerisi[], sekme: KararSekmesi) {
  const sayilar = Object.fromEntries(
    KARAR_SEKMELERI.map((s) => [s, kartlar.filter((k) => sekmedeMi(k, s)).length]),
  ) as Record<KararSekmesi, number>;
  const gorunen = kartlar.filter((k) => sekmedeMi(k, sekme)).sort(sonTariheGore);
  return { sayilar, gorunen };
}

/** Kararlar ekranının görünüm modeli. */
export function useKararlar() {
  const sorgu = useKararListesi();
  const secim = useKararSec();
  const [sonSecim, setSonSecim] = useState<KararSecimi | null>(null);
  const [secimHatasi, setSecimHatasi] = useState<string | null>(null);

  const durum: KararlarDurumu = sorgu.isPending
    ? 'yukleniyor'
    : sorgu.error
      ? sorgu.error instanceof ApiHatasi && sorgu.error.durum === 403
        ? 'yetkiYok'
        : 'hata'
      : 'hazir';

  const { dataUpdatedAt } = sorgu;
  const kartlar = useMemo(() => {
    const zaman = dataUpdatedAt > 0 ? new Date(dataUpdatedAt).toISOString() : undefined;
    return (sorgu.data?.kararlar ?? []).map((k) => kartVerisi(k, zaman));
  }, [sorgu.data, dataUpdatedAt]);

  const { mutateAsync } = secim;
  const sec = useCallback(
    async (no: string, secilen: KararSecimi): Promise<boolean> => {
      setSonSecim(null);
      setSecimHatasi(null);
      try {
        await mutateAsync({ no, secim: secilen });
        setSonSecim(secilen);
        return true;
      } catch (hata) {
        setSecimHatasi(hata instanceof ApiHatasi ? hata.mesaj : '');
        return false;
      }
    },
    [mutateAsync],
  );

  const { refetch } = sorgu;
  const tekrarDene = useCallback(() => {
    void refetch();
  }, [refetch]);

  return {
    durum,
    kartlar,
    bekleyenSayisi: sorgu.data?.bekleyen_sayisi ?? 0,
    sec,
    secimSuruyor: secim.isPending,
    /** Son seçimin sunucu mesajı. Mesaj yoksa boş metindir. Hata yoksa `null` olur. */
    secimHatasi,
    sonSecim,
    tekrarDene,
  };
}
