/**
 * Karlılık ekranının ViewModel kancası.
 *
 * Süzgeçler adres sorgusunda durur. Böylece adres paylaşılabilir.
 * - `tur`: ortakları bu türe göre süzer. Yoksa bütün türler görünür.
 * - `ortaklar=hepsi`: bütün ortakları gösterir. Yoksa ilk 10 ortak görünür.
 *
 * Bütün tutarlar sunucudan gelir. Burada para hesabı yapılmaz.
 * En büyük satırı seçmek ve çubuk boyunu oranlamak yalnız sunumdur.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import { useKarlilik, type Karlilik, type KarlilikSatiri, type OrtakKarliligi } from './sorgular';

/** Varsayılan olarak görünen ortak sayısı. */
export const ILK_ORTAK_SAYISI = 10;
/** Aylık grafikteki ay sayısı. */
export const GRAFIK_AY_SAYISI = 12;
const HEPSI = 'hepsi';

export interface GrafikCubugu {
  /** Ay kodu ya da tür kısa adı. */
  anahtar: string;
  /** Görünen ad. Tür için tür adı. Ay için boş kalır, ekran ayı yazar. */
  etiket: string;
  /** Sunucudan gelen tutar. */
  deger: number;
  negatif: boolean;
  /** Çubuğun boyu. En büyük mutlak değere göre 0 ile 1 arasındadır. */
  oran: number;
}

/** Çizgi grafiğindeki tek ay. Bütün tutarlar sunucudan gelir. */
export interface AylikCizgiNoktasi {
  ay: string;
  ciro: number;
  ortakMaliyeti: number;
  sirketeKalan: number;
}

export interface KarlilikOzeti {
  projeAdi: string;
  donemBaslangic: string;
  donemBitis: string;
  ciro: number;
  ortakMaliyeti: number;
  sirketeKalan: number;
}

export interface KarlilikGorunumu {
  ozet: KarlilikOzeti;
  turSatirlari: KarlilikSatiri[];
  enCokKalanTur: KarlilikSatiri | null;
  ortakSatirlari: OrtakKarliligi[];
  /** Süzgeçten geçen bütün ortakların sayısı. */
  ortakSayisi: number;
  dahaFazlaOrtakVar: boolean;
  aylikCubuklar: GrafikCubugu[];
  /** Son 12 ayın tahsilatı ve ortaklara ödenen tutarı. Eski ay öncedir. */
  aylikCizgi: AylikCizgiNoktasi[];
  turCubuklari: GrafikCubugu[];
}

export type KarlilikDurumu = 'yukleniyor' | 'yasak' | 'bulunamadi' | 'hata' | 'hazir';

export interface KarlilikSayfasiModeli {
  durum: KarlilikDurumu;
  /** Sunucunun 403 ya da 404 mesajı. */
  hataMesaji: string | null;
  tekrarDene: () => void;
  gorunum: KarlilikGorunumu | null;
  turSecenekleri: { tur: string; tur_adi: string }[];
  /** Geçerli tür süzgeci. Süzgeç yoksa `null`. */
  seciliTur: string | null;
  hepsiGorunuyor: boolean;
  turSec: (tur: string | null) => void;
  hepsiniGoster: () => void;
  ilkOnuGoster: () => void;
}

type AdresSorgusu = { tur?: unknown; ortaklar?: unknown };

/** En büyük sunucu değerini taşıyan satırı seçer. */
function enBuyukSatir(satirlar: KarlilikSatiri[]): KarlilikSatiri | null {
  return satirlar.reduce<KarlilikSatiri | null>(
    (en, s) => (en === null || s.sirkete_kalan > en.sirkete_kalan ? s : en),
    null,
  );
}

/** Çubukların boyunu en büyük mutlak değere göre oranlar. */
function cubuklar(kayitlar: { anahtar: string; etiket: string; deger: number }[]): GrafikCubugu[] {
  const enBuyuk = Math.max(0, ...kayitlar.map((k) => Math.abs(k.deger)));
  return kayitlar.map((k) => ({
    ...k,
    negatif: k.deger < 0,
    oran: enBuyuk === 0 ? 0 : Math.abs(k.deger) / enBuyuk,
  }));
}

function gorunumKur(veri: Karlilik, seciliTur: string | null, hepsi: boolean): KarlilikGorunumu {
  const suzulen = seciliTur ? veri.ortaklar.filter((o) => o.tur === seciliTur) : veri.ortaklar;
  return {
    ozet: {
      projeAdi: veri.proje_adi,
      donemBaslangic: veri.donem_baslangic,
      donemBitis: veri.donem_bitis,
      ciro: veri.toplam.ciro,
      ortakMaliyeti: veri.toplam.ortak_maliyeti,
      sirketeKalan: veri.toplam.sirkete_kalan,
    },
    turSatirlari: veri.satirlar,
    enCokKalanTur: enBuyukSatir(veri.satirlar),
    ortakSatirlari: hepsi ? suzulen : suzulen.slice(0, ILK_ORTAK_SAYISI),
    ortakSayisi: suzulen.length,
    dahaFazlaOrtakVar: !hepsi && suzulen.length > ILK_ORTAK_SAYISI,
    aylikCubuklar: cubuklar(
      veri.aylar
        .slice(-GRAFIK_AY_SAYISI)
        .map((a) => ({ anahtar: a.ay, etiket: '', deger: a.sirkete_kalan })),
    ),
    aylikCizgi: veri.aylar.slice(-GRAFIK_AY_SAYISI).map((a) => ({
      ay: a.ay,
      ciro: a.ciro,
      ortakMaliyeti: a.ortak_maliyeti,
      sirketeKalan: a.sirkete_kalan,
    })),
    turCubuklari: cubuklar(
      veri.satirlar.map((s) => ({ anahtar: s.tur, etiket: s.tur_adi, deger: s.sirkete_kalan })),
    ),
  };
}

export function useKarlilikSayfasi(): KarlilikSayfasiModeli {
  const sorgu = useKarlilik();
  const adres = useSearch({ strict: false }) as AdresSorgusu;
  const git = useNavigate();

  const veri = sorgu.data;
  const turSecenekleri = useMemo(
    () => (veri?.satirlar ?? []).map((s) => ({ tur: s.tur, tur_adi: s.tur_adi })),
    [veri],
  );
  const istenenTur = typeof adres.tur === 'string' ? adres.tur : null;
  const seciliTur =
    istenenTur && turSecenekleri.some((s) => s.tur === istenenTur) ? istenenTur : null;
  const hepsiGorunuyor = adres.ortaklar === HEPSI;

  const gorunum = useMemo(
    () => (veri ? gorunumKur(veri, seciliTur, hepsiGorunuyor) : null),
    [veri, seciliTur, hepsiGorunuyor],
  );

  function adresiDegistir(degisiklik: AdresSorgusu) {
    void git({
      to: '.',
      search: (onceki: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries({ ...onceki, ...degisiklik }).filter(([, deger]) => deger !== undefined),
        ),
    } as never);
  }

  const hata = sorgu.error;
  let durum: KarlilikDurumu = 'yukleniyor';
  let hataMesaji: string | null = null;
  if (hata) {
    if (hata instanceof ApiHatasi && hata.durum === 403) {
      durum = 'yasak';
      hataMesaji = hata.mesaj;
    } else if (hata instanceof ApiHatasi && hata.durum === 404) {
      durum = 'bulunamadi';
      hataMesaji = hata.mesaj;
    } else {
      durum = 'hata';
    }
  } else if (gorunum) {
    durum = 'hazir';
  }

  return {
    durum,
    hataMesaji,
    tekrarDene: () => void sorgu.refetch(),
    gorunum: durum === 'hazir' ? gorunum : null,
    turSecenekleri,
    seciliTur,
    hepsiGorunuyor,
    turSec: (tur) => adresiDegistir({ tur: tur ?? undefined }),
    hepsiniGoster: () => adresiDegistir({ ortaklar: HEPSI }),
    ilkOnuGoster: () => adresiDegistir({ ortaklar: undefined }),
  };
}
