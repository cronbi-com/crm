import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { api, ApiHatasi, sorguAnahtari, type Sema } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';

type Talep = Sema<'OdemeTalebi'>;

/** Yapılan ödemeler listesinde bir seferde gösterilen satır sayısı. */
export const SAYFA_BOYU = 12;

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

/** Tablo hücresinin değeri. Sayı tutardır. Diğerleri okunur bir söze çevrilir. */
export type HucreDegeri = number | 'yok' | 'belliDegil' | 'bordro' | 'ucretsiz';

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
  satirlar: DokumSatiri[];
  hucreler: {
    kdvHaric: HucreDegeri;
    kdv: HucreDegeri;
    stopaj: HucreDegeri;
    odenecek: HucreDegeri;
  };
}

/** Ödeme gününün ayına göre bir grup. Telefon zaman çizelgesi kullanır. */
export interface OdemeAyi {
  /** Ödeme gününün ayı, örneğin "2026-10". */
  ay: string;
  odemeler: OdemeSatiri[];
}

/** Sunucunun verdiği yıllık özet. Toplamı sunucu hesaplar. */
export interface OdemeOzeti {
  yil: number;
  odenenToplam: number;
  odenenSayisi: number;
}

export interface OdemelerModeli {
  yukleniyor: boolean;
  /** Türkçe hata mesajı. Hata yoksa `null`. */
  hata: string | null;
  yenidenDene: () => void;
  /** Hiç ödeme kaydı yoksa doğrudur. */
  bos: boolean;
  /** Yönetim ekibi ya da birden çok ortağın verisi görünüyorsa doğrudur. */
  cokOrtakli: boolean;
  cevap: Cevap;
  /** Ödeme günü yakın olan önce gelir. */
  bekleyenler: OdemeSatiri[];
  /** Ortağın sıradaki ödemesi. Yönetim ekibinde `null`. */
  siradaki: OdemeSatiri | null;
  /** Ortağın bekleyen bir ödemesi faturasını bekliyorsa doğrudur. */
  belgeEksik: boolean;
  /** Yeni ödeme önce gelir. */
  yapilanlar: OdemeSatiri[];
  gorunenYapilanlar: OdemeSatiri[];
  /** Görünen yapılan ödemeler, ödeme ayına göre gruplu. Yeni ay önce gelir. */
  gorunenAylar: OdemeAyi[];
  /** Bu yılın özeti. Sunucu vermezse `null`. */
  ozet: OdemeOzeti | null;
  dahaFazlaVar: boolean;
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

function dokumSatirlari(talep: Talep): DokumSatiri[] {
  const d = talep.dokum;
  if (!d) return [dokumsuzSatir(talep)];
  const kdv: DokumSatiri =
    d.kdv === null ? { tur: 'kdvYok' } : { tur: 'kdv', tutar: d.kdv, oran: d.kdv_orani };
  let stopaj: DokumSatiri;
  if (d.stopaj === null) stopaj = { tur: 'stopajBelirsiz' };
  else if (d.stopaj === 0) stopaj = { tur: 'stopajYok' };
  else stopaj = { tur: 'stopaj', tutar: d.stopaj, oran: d.stopaj_orani };
  return [{ tur: 'kdvHaric', tutar: d.kdv_haric }, kdv, stopaj, yatacakSatir(talep)];
}

function hucreler(talep: Talep): OdemeSatiri['hucreler'] {
  const d = talep.dokum;
  if (!d) {
    const bicim: HucreDegeri =
      talep.odeme_bicimi === 'bordro'
        ? 'bordro'
        : talep.odeme_bicimi === 'ucretsiz_kullanim'
          ? 'ucretsiz'
          : 'yok';
    return {
      kdvHaric: talep.tutar,
      kdv: 'yok',
      stopaj: bicim,
      odenecek: bicim === 'yok' ? talep.tutar : bicim,
    };
  }
  return {
    kdvHaric: d.kdv_haric,
    kdv: d.kdv ?? 'yok',
    stopaj: d.stopaj ?? 'belliDegil',
    odenecek: d.odenecek ?? 'belliDegil',
  };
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
    hucreler: hucreler(talep),
  };
}

/** Satırları ödeme gününün ayına göre gruplar. Sıra korunur. Hesap yapılmaz. */
function aylaraBol(satirlar: OdemeSatiri[]): OdemeAyi[] {
  const aylar: OdemeAyi[] = [];
  for (const satir of satirlar) {
    const ay = satir.odemeTarihi.slice(0, 7);
    const son = aylar.at(-1);
    if (son?.ay === ay) son.odemeler.push(satir);
    else aylar.push({ ay, odemeler: [satir] });
  }
  return aylar;
}

function karsilastir(a: Talep, b: Talep): number {
  if (a.odeme_tarihi !== b.odeme_tarihi) return a.odeme_tarihi.localeCompare(b.odeme_tarihi);
  if (a.ay !== b.ay) return a.ay.localeCompare(b.ay);
  return a.ortak_adi.localeCompare(b.ortak_adi, 'tr');
}

/** Ödemelerim ekranının ViewModel'i. */
export function useOdemeler(): OdemelerModeli {
  const { oturum } = useOturum();
  const sorgu = useQuery({
    queryKey: sorguAnahtari.odemeler(),
    queryFn: async () => {
      const { data } = await api.GET('/odemeler');
      return data ?? { odeme_talepleri: [] };
    },
  });
  const [gorunenSayi, setGorunenSayi] = useState(SAYFA_BOYU);

  const talepler = sorgu.data?.odeme_talepleri;
  const sunucuOzeti = sorgu.data?.ozet;
  const ozet = useMemo<OdemeOzeti | null>(
    () =>
      sunucuOzeti
        ? {
            yil: sunucuOzeti.yil,
            odenenToplam: sunucuOzeti.odenen_toplam,
            odenenSayisi: sunucuOzeti.odenen_sayisi,
          }
        : null,
    [sunucuOzeti],
  );
  const turetilen = useMemo(() => {
    const liste = talepler ?? [];
    const yonetim = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
    const cokOrtakli = yonetim || new Set(liste.map((t) => t.ortak_kodu)).size > 1;
    const bekleyenTalepler = liste.filter((t) => t.durum !== 'odendi').sort(karsilastir);
    const yapilanlar = liste
      .filter((t) => t.durum === 'odendi')
      .sort((a, b) => karsilastir(b, a))
      .map(satirKur);
    const bekleyenler = bekleyenTalepler.map(satirKur);
    const ilk = bekleyenTalepler[0];
    const siradaki = !cokOrtakli && ilk ? satirKur(ilk) : null;
    let cevap: Cevap;
    if (cokOrtakli) cevap = { tur: 'personel', sayi: bekleyenler.length };
    else if (ilk) cevap = { tur: 'siradaki', tarih: ilk.odeme_tarihi, satir: yatacakSatir(ilk) };
    else cevap = { tur: 'bekleyenYok' };
    const belgeEksik = !cokOrtakli && bekleyenTalepler.some((t) => t.belge_durumu === 'bekleniyor');
    return {
      cokOrtakli,
      bekleyenler,
      yapilanlar,
      siradaki,
      cevap,
      belgeEksik,
      bos: liste.length === 0,
    };
  }, [talepler, oturum]);

  const { refetch } = sorgu;
  const yenidenDene = useCallback(() => {
    void refetch();
  }, [refetch]);
  const dahaFazlaGoster = useCallback(() => setGorunenSayi((s) => s + SAYFA_BOYU), []);

  const hata = sorgu.error
    ? sorgu.error instanceof ApiHatasi
      ? sorgu.error.mesaj
      : sorgu.error.message
    : null;

  const gorunenYapilanlar = useMemo(
    () => turetilen.yapilanlar.slice(0, gorunenSayi),
    [turetilen.yapilanlar, gorunenSayi],
  );
  const gorunenAylar = useMemo(() => aylaraBol(gorunenYapilanlar), [gorunenYapilanlar]);

  return {
    ...turetilen,
    yukleniyor: sorgu.isPending,
    hata,
    yenidenDene,
    gorunenYapilanlar,
    gorunenAylar,
    ozet,
    dahaFazlaVar: turetilen.yapilanlar.length > gorunenSayi,
    dahaFazlaGoster,
  };
}
