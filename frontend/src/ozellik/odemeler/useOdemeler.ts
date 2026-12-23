import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { api, ApiHatasi, sorguAnahtari, type Sema } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { veriZamani } from '@/uygulama/hooks/useAsistanBaglami';

type Talep = Sema<'OdemeTalebi'>;
type Yanit = Sema<'OdemeTalebiListesi'>;

/** Ekrandaki iki liste. Seçim adreste `liste` olarak durur. */
export type OdemeListesi = 'bekleyen' | 'yapilan';

/**
 * Adresteki seçimi okur. Seçim yoksa ya da tanınmıyorsa bekleyen liste açılır.
 * Adres değeri `liste` adını taşır. `durum` adı kabukta süzgeç sayılır ve kapsam çubuğuna yazılır.
 */
export function listeOku(arama: Record<string, unknown>): OdemeListesi {
  return arama.liste === 'yapilan' ? 'yapilan' : 'bekleyen';
}

/**
 * Bir ödemenin döküm satırı. Her satır ekranda ayrı ve adlı bir cümle olur.
 * Tutarların hepsi sunucudan gelir. Burada hesap yapılmaz.
 */
export type DokumSatiri =
  | { tur: 'kdvHaric'; tutar: number }
  | { tur: 'kdv'; tutar: number; oran: number | null }
  | { tur: 'kdvYok' }
  | { tur: 'stopaj'; tutar: number; oran: number | null }
  | { tur: 'stopajYok' }
  | { tur: 'stopajBelirsiz' }
  | { tur: 'odenecek'; tutar: number }
  | { tur: 'odenecekBelirsiz' }
  | { tur: 'bordro'; tutar: number }
  | { tur: 'ucretsiz'; tutar: number }
  | { tur: 'tutar'; tutar: number };

/** Cevap bölümündeki tutar cümlesi. */
export type CevapSatiri = Extract<
  DokumSatiri,
  { tur: 'odenecek' | 'odenecekBelirsiz' | 'bordro' | 'ucretsiz' | 'tutar' }
>;

export type Cevap =
  | { tur: 'siradaki'; tarih: string; satir: CevapSatiri }
  | { tur: 'bekleyenYok' }
  | { tur: 'personel'; sayi: number };

export interface OdemeSatiri {
  no: string;
  ortakAdi: string;
  ay: string;
  odemeTarihi: string;
  odemeBicimi: Talep['odeme_bicimi'];
  tutar: number;
  etiket: EtiketDurumu;
  /** Ödeme yapıldıysa doğrudur. Tarih cümlesi buna göre seçilir. */
  yapildi: boolean;
  /** Ortağın belgesinin durumu. Belge bağlantısı buna göre gösterilir. */
  belgeDurumu: Talep['belge_durumu'];
  /** Hesaba yatan ya da yatacak tutarın tek cümlesi. Telefon görünümü kullanır. */
  tutarSatiri: CevapSatiri;
  /** Açılan dökümün cümleleri. Her satır ayrı bir cümledir. */
  satirlar: DokumSatiri[];
}

/** Bir ödeme günü ve o günün ekrandaki ödemeleri. Sayıyı ve toplamı sunucu verir. */
export interface OdemeGunu {
  /** Ödeme günü, örneğin "2026-11-30". */
  tarih: string;
  /** O gün listede kaç ödeme olduğu. Sunucu vermediyse `null`. */
  sayi: number | null;
  /** O günün hakediş toplamı. Sunucu vermediyse `null`. */
  toplam: number | null;
  odemeler: OdemeSatiri[];
}

/** Bekleyen ödemelerin özeti. Bütün değerleri sunucu verir. */
export interface BekleyenOzeti {
  sayi: number;
  toplam: number;
  /** En yakın ödeme günü. Bekleyen ödeme yoksa `null`. */
  siradakiGun: string | null;
  /** Sıradaki ödemenin hakediş ayı. Yönetim ekibinin AI kaydı bu ayın talepleridir. */
  siradakiAy: string | null;
}

/** Sunucunun verdiği yıllık özet. Toplamı sunucu hesaplar. */
export interface OdemeOzeti {
  yil: number;
  odenenToplam: number;
  odenenSayisi: number;
}

export interface OdemelerModeli {
  /** İlk cevap gelene kadar doğrudur. */
  yukleniyor: boolean;
  /** Türkçe hata mesajı. Hata yoksa `null`. */
  hata: string | null;
  yenidenDene: () => void;
  /** Hiç ödeme kaydı yoksa doğrudur. */
  bos: boolean;
  /** Yönetim ekibi ya da birden çok ortağın verisi görünüyorsa doğrudur. */
  cokOrtakli: boolean;
  cevap: Cevap;
  /** Seçili liste. */
  liste: OdemeListesi;
  /** Liste değişti ve yeni listenin cevabı bekleniyorsa doğrudur. */
  listeYukleniyor: boolean;
  /** Seçim düğmelerindeki sayılar. Sunucu vermediyse `null`. */
  sayilar: { bekleyen: number | null; yapilan: number | null };
  /** Bekleyen ödemelerin özeti. Sunucu vermediyse `null`. */
  bekleyenOzeti: BekleyenOzeti | null;
  /** Ortağın sıradaki ödemesi. Yönetim ekibinde `null`. */
  siradaki: OdemeSatiri | null;
  /** Ortağın faturası beklenen ödemesinin ayı. Böyle bir ödeme yoksa `null`. */
  belgeBekleyenAy: string | null;
  /** Seçili listenin satırları, ödeme gününe göre gruplu. Sıra sunucunun sırasıdır. */
  gunler: OdemeGunu[];
  /** Sunucunun sayaç cümlesi. Satır yoksa ya da sunucu vermediyse `null`. */
  sayacCumlesi: string | null;
  /** Bu yılın özeti. Sunucu vermezse `null`. */
  ozet: OdemeOzeti | null;
  /** Cevabın geldiği an, yerel saatle. AI bağlamı ve kaynak etiketi bunu taşır. */
  veriZamani: string | undefined;
  dahaFazlaVar: boolean;
  dahaFazlaYukleniyor: boolean;
  dahaFazlaGoster: () => void;
}

function etiketSec(durum: Talep['durum']): EtiketDurumu {
  switch (durum) {
    case 'bekliyor':
      return 'bekliyor';
    case 'onaylandi':
      return 'onayli';
    case 'odendi':
      return 'odendi';
  }
}

/** Dökümü olmayan ödemenin tek satırı. Ödeme biçimine göre seçilir. */
function dokumsuzSatir(talep: Talep): CevapSatiri {
  switch (talep.odeme_bicimi) {
    case 'bordro':
      return { tur: 'bordro', tutar: talep.tutar };
    case 'ucretsiz_kullanim':
      return { tur: 'ucretsiz', tutar: talep.tutar };
    case 'nakit':
      return { tur: 'tutar', tutar: talep.tutar };
  }
}

function yatacakSatir(talep: Talep): CevapSatiri {
  const d = talep.dokum;
  if (!d) return dokumsuzSatir(talep);
  return d.odenecek === null ? { tur: 'odenecekBelirsiz' } : { tur: 'odenecek', tutar: d.odenecek };
}

/**
 * Açılan dökümün cümleleri. Dökümü olmayan ödemede önce tutar yazılır.
 * Böylece bordro ve ücretsiz kullanım satırında da tutar görünür.
 */
function dokumSatirlari(talep: Talep): DokumSatiri[] {
  const d = talep.dokum;
  if (!d) {
    const satir = dokumsuzSatir(talep);
    return satir.tur === 'tutar' ? [satir] : [{ tur: 'tutar', tutar: talep.tutar }, satir];
  }
  const kdv: DokumSatiri =
    d.kdv === null ? { tur: 'kdvYok' } : { tur: 'kdv', tutar: d.kdv, oran: d.kdv_orani };
  let stopaj: DokumSatiri;
  if (d.stopaj === null) stopaj = { tur: 'stopajBelirsiz' };
  else if (d.stopaj === 0) stopaj = { tur: 'stopajYok' };
  else stopaj = { tur: 'stopaj', tutar: d.stopaj, oran: d.stopaj_orani };
  return [{ tur: 'kdvHaric', tutar: d.kdv_haric }, kdv, stopaj, yatacakSatir(talep)];
}

function satirKur(talep: Talep): OdemeSatiri {
  return {
    no: talep.no,
    ortakAdi: talep.ortak_adi,
    ay: talep.ay,
    odemeTarihi: talep.odeme_tarihi,
    odemeBicimi: talep.odeme_bicimi,
    tutar: talep.tutar,
    etiket: etiketSec(talep.durum),
    yapildi: talep.durum === 'odendi',
    belgeDurumu: talep.belge_durumu,
    tutarSatiri: yatacakSatir(talep),
    satirlar: dokumSatirlari(talep),
  };
}

/**
 * Sayfaların satırlarını ödeme gününün altına koyar. Sıra sunucunun sırasıdır.
 * Günün sayısı ve toplamı sunucunun gün başlığından gelir. Burada hesap yapılmaz.
 */
function gunlereBol(sayfalar: { satirlar: Talep[]; basliklar: Yanit['gunler'] }[]): OdemeGunu[] {
  const gunler = new Map<string, OdemeGunu>();
  for (const sayfa of sayfalar) {
    for (const talep of sayfa.satirlar) {
      let gun = gunler.get(talep.odeme_tarihi);
      if (!gun) {
        gun = { tarih: talep.odeme_tarihi, sayi: null, toplam: null, odemeler: [] };
        gunler.set(talep.odeme_tarihi, gun);
      }
      gun.odemeler.push(satirKur(talep));
    }
    for (const baslik of sayfa.basliklar ?? []) {
      const gun = gunler.get(baslik.odeme_tarihi);
      if (gun) {
        gun.sayi = baslik.sayi;
        gun.toplam = baslik.toplam;
      }
    }
  }
  return [...gunler.values()];
}

/** Listeye giren talep mi? Yalnız eski sunucunun sayfasız cevabında kullanılır. */
function listedeMi(talep: Talep, liste: OdemeListesi): boolean {
  return liste === 'yapilan' ? talep.durum === 'odendi' : talep.durum !== 'odendi';
}

/**
 * Eski sunucu özet vermez ve bütün talepleri tek cevapta yollar.
 * O zaman sıradaki ödeme cevaptaki en yakın günlü bekleyen ödemedir.
 * Sunucu `durum_ozeti` verince bu yol kullanılmaz.
 */
function eskiSiradaki(talepler: Talep[]): Talep | null {
  let ilk: Talep | null = null;
  for (const talep of talepler) {
    if (talep.durum === 'odendi') continue;
    if (!ilk || talep.odeme_tarihi < ilk.odeme_tarihi) ilk = talep;
  }
  return ilk;
}

/** Ödemelerim ekranının ViewModel'i. Seçili listeyi görünüm adresten okur. */
export function useOdemeler(liste: OdemeListesi): OdemelerModeli {
  const { oturum } = useOturum();
  const sorgu = useInfiniteQuery({
    queryKey: [...sorguAnahtari.odemeler(), liste],
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<{ liste: OdemeListesi; yanit: Yanit }> => {
      const { data } = await api.GET('/odemeler', {
        params: { query: { durum: liste, sayfa: pageParam } },
      });
      return { liste, yanit: data ?? { odeme_talepleri: [] } };
    },
    getNextPageParam: (son) => {
      const { sayfa, sayfa_sayisi: sayfaSayisi } = son.yanit;
      if (sayfa === undefined || sayfaSayisi === undefined) return undefined;
      return sayfa < sayfaSayisi ? sayfa + 1 : undefined;
    },
    placeholderData: keepPreviousData,
  });

  const sayfalar = sorgu.data?.pages;
  const yonetim = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const turetilen = useMemo(() => {
    const hepsi = sayfalar ?? [];
    const son = hepsi.at(-1)?.yanit;
    const ilk = hepsi[0]?.yanit;
    // Liste değişirken eski listenin cevabı ekranda kalır. Özet listeden bağımsızdır.
    const listeHazir = hepsi[0]?.liste === liste;
    const durumOzeti = son?.durum_ozeti;
    const sayfali = son?.sayfa_sayisi !== undefined;
    const butunSatirlar = hepsi.flatMap((s) => s.yanit.odeme_talepleri);
    const gunler = listeHazir
      ? gunlereBol(
          hepsi.map((s) => ({
            satirlar: sayfali
              ? s.yanit.odeme_talepleri
              : s.yanit.odeme_talepleri.filter((t) => listedeMi(t, liste)),
            basliklar: s.yanit.gunler,
          })),
        )
      : [];
    const cokOrtakli = yonetim || durumOzeti?.cok_ortakli === true;
    const siradakiTalep = durumOzeti ? durumOzeti.siradaki : eskiSiradaki(butunSatirlar);
    let cevap: Cevap;
    if (cokOrtakli) {
      cevap = {
        tur: 'personel',
        sayi: durumOzeti ? durumOzeti.bekleyen_sayisi : gunler.flatMap((g) => g.odemeler).length,
      };
    } else if (siradakiTalep) {
      cevap = {
        tur: 'siradaki',
        tarih: siradakiTalep.odeme_tarihi,
        satir: yatacakSatir(siradakiTalep),
      };
    } else cevap = { tur: 'bekleyenYok' };
    const yilOzeti = ilk?.ozet;
    return {
      cokOrtakli,
      cevap,
      gunler,
      siradaki: !cokOrtakli && siradakiTalep ? satirKur(siradakiTalep) : null,
      belgeBekleyenAy: cokOrtakli ? null : (durumOzeti?.belge_bekleyen_ay ?? null),
      sayilar: {
        bekleyen: durumOzeti?.bekleyen_sayisi ?? null,
        yapilan: durumOzeti?.yapilan_sayisi ?? null,
      },
      bekleyenOzeti: durumOzeti
        ? {
            sayi: durumOzeti.bekleyen_sayisi,
            toplam: durumOzeti.bekleyen_toplam,
            siradakiGun: durumOzeti.siradaki_odeme_tarihi,
            siradakiAy: durumOzeti.siradaki?.ay ?? null,
          }
        : null,
      bos: durumOzeti
        ? durumOzeti.bekleyen_sayisi === 0 && durumOzeti.yapilan_sayisi === 0
        : butunSatirlar.length === 0,
      sayacCumlesi: listeHazir && gunler.length > 0 ? (son?.cumle ?? null) : null,
      ozet: yilOzeti
        ? {
            yil: yilOzeti.yil,
            odenenToplam: yilOzeti.odenen_toplam,
            odenenSayisi: yilOzeti.odenen_sayisi,
          }
        : null,
      listeYukleniyor: hepsi.length > 0 && !listeHazir,
    };
  }, [sayfalar, liste, yonetim]);

  const { refetch, fetchNextPage } = sorgu;
  const yenidenDene = useCallback(() => {
    void refetch();
  }, [refetch]);
  const dahaFazlaGoster = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);

  const hata = sorgu.error
    ? sorgu.error instanceof ApiHatasi
      ? sorgu.error.mesaj
      : sorgu.error.message
    : null;

  return {
    ...turetilen,
    liste,
    veriZamani: veriZamani(sorgu.dataUpdatedAt),
    yukleniyor: sorgu.isPending,
    hata,
    yenidenDene,
    dahaFazlaVar: !turetilen.listeYukleniyor && sorgu.hasNextPage,
    dahaFazlaYukleniyor: sorgu.isFetchingNextPage,
    dahaFazlaGoster,
  };
}
