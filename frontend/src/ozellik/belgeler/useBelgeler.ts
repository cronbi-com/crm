import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiHatasi, ORNEK_VERI_ETKIN, sorguAnahtari, type Sema } from '@/baglanti/api';
import { aiEylemManifesti, type AiBaglami } from '@/katalog/ai';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { ay, sayi, tarih, tutar, yuzde } from '@/uygulama/bicim';

type Belge = Sema<'Belge'>;
type BelgeTuru = Sema<'BelgeTuru'>;
type BelgeListesi = Sema<'BelgeListesi'>;

/**
 * Ekranın kipi sunucudaki `ortak_belge_turu` alanından gelir.
 * - `ortak`: ortak belge keser ve yükler.
 * - `bordro`: kadrolu uzman. Prim bordroya eklenir.
 * - `ucretsiz`: mevcut müşteri. Ödül ücretsiz kullanım olarak verilir.
 * - `yonetim`: yönetim ekibi. Bütün belgeleri görür ama yükleyemez.
 */
export type BelgeKipi = 'ortak' | 'bordro' | 'ucretsiz' | 'yonetim';

export interface Cevap {
  ana: string;
  ek: string[];
}

/** Faturaya yazılacak bir bilgi. `deger` varsa cümle `{{tutar}}` yerini içerir. */
export interface FaturaCumlesi {
  anahtar: 'kdvHaric' | 'kdv' | 'toplam' | 'stopaj';
  kalip: string;
  deger: number | null;
}

export interface AliciBilgisi {
  anahtar: 'unvan' | 'vergiDairesi' | 'vergiNo' | 'adres';
  etiket: string;
  deger: string;
}

export interface SiradakiBelge {
  no: string;
  /** Adımlar bölümünün AI bağlamı. Eylemler sunucunun eylem listesinden gelir. */
  ai: AiBaglami;
  /** Cevap bölümünün ve tutar cümlelerinin AI bağlamı. Açıklama, soru ve rapor sunar. */
  tutarAi: AiBaglami;
  /** "Faturaya yazacaklarınız" bölümünün AI bağlamı. Konu bölümü adlandırır. */
  faturaAi: AiBaglami;
  /** "Faturayı kime keseceksiniz" bölümünün AI bağlamı. Konu bölümü adlandırır. */
  aliciAi: AiBaglami;
  faturaCumleleri: FaturaCumlesi[];
  alici: AliciBilgisi[];
  adimlar: { metin: string }[];
}

export interface DurumSatiri {
  kimlik: string;
  ay: string;
  ortak: string;
  belgeTuru: string;
  toplam: string;
  sonGun: string;
  etiket: { durum: EtiketDurumu; metin: string };
  dosya: string;
  /** Satırın AI bağlamı. Konu ay ve belge türüdür. Tutar konuya girmez. */
  ai: AiBaglami;
}

export const SAYFA_BOYU = 12;

/** Örnek API ile aynı sınır: 5 MB. */
export const EN_BUYUK_DOSYA = 5 * 1024 * 1024;
const IZINLI_TURLER = ['application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png'];
const IZINLI_UZANTILAR = /\.(pdf|xml|jpe?g|png)$/i;
export const DOSYA_KABUL =
  '.pdf,.xml,.jpg,.jpeg,.png,application/pdf,application/xml,text/xml,image/jpeg,image/png';

const DURUM_SIRASI: Record<Belge['durum'], number> = { kesilmeli: 0, yuklendi: 1, onaylandi: 2 };

function kipBul(tur: BelgeTuru | null): BelgeKipi {
  if (tur === null) return 'yonetim';
  if (tur === 'bordro') return 'bordro';
  if (tur === 'yok') return 'ucretsiz';
  return 'ortak';
}

/** Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function turSozu(t: TFunction, tur: BelgeTuru): string {
  switch (tur) {
    case 'fatura':
      return t('belgeler:liste.tur.fatura');
    case 'serbest_meslek_makbuzu':
      return t('belgeler:liste.tur.serbestMeslekMakbuzu');
    case 'gider_pusulasi':
      return t('belgeler:liste.tur.giderPusulasi');
    case 'bordro':
      return t('belgeler:liste.tur.bordro');
    case 'yok':
      return t('belgeler:liste.tur.yok');
  }
}

function etiketBul(t: TFunction, durum: Belge['durum'], kip: BelgeKipi): DurumSatiri['etiket'] {
  switch (durum) {
    case 'kesilmeli':
      return {
        durum: 'bekliyor',
        metin:
          kip === 'yonetim'
            ? t('belgeler:liste.durum.kesilmeliYonetim')
            : t('belgeler:liste.durum.kesilmeli'),
      };
    case 'yuklendi':
      return { durum: 'acik', metin: t('belgeler:liste.durum.yuklendi') };
    case 'onaylandi':
      return { durum: 'onayli', metin: t('belgeler:liste.durum.onaylandi') };
  }
}

/** `{{tutar}}` yerini TutarCumlesi doldurur. Bu yüzden çeviriye aynen geri verilir. */
const TUTAR_YERI = { tutar: '{{tutar}}' };

function faturaCumleleri(t: TFunction, fatura: Belge['fatura']): FaturaCumlesi[] {
  const cumleler: FaturaCumlesi[] = [
    {
      anahtar: 'kdvHaric',
      kalip: t('belgeler:fatura.kdvHaric', TUTAR_YERI),
      deger: fatura.kdv_haric,
    },
  ];
  if (fatura.kdv_orani !== null && fatura.kdv !== null) {
    cumleler.push({
      anahtar: 'kdv',
      kalip: t('belgeler:fatura.kdv', { ...TUTAR_YERI, oran: yuzde(fatura.kdv_orani) }),
      deger: fatura.kdv,
    });
  }
  cumleler.push({
    anahtar: 'toplam',
    kalip: t('belgeler:fatura.toplam', TUTAR_YERI),
    deger: fatura.toplam,
  });
  if (fatura.stopaj_orani === null || fatura.stopaj === null) {
    cumleler.push({ anahtar: 'stopaj', kalip: t('belgeler:fatura.stopajMuhasebe'), deger: null });
  } else if (fatura.stopaj_orani === 0 || fatura.stopaj === 0) {
    cumleler.push({ anahtar: 'stopaj', kalip: t('belgeler:fatura.stopajYok'), deger: null });
  } else {
    cumleler.push({
      anahtar: 'stopaj',
      kalip: t('belgeler:fatura.stopaj', { ...TUTAR_YERI, oran: yuzde(fatura.stopaj_orani) }),
      deger: fatura.stopaj,
    });
  }
  return cumleler;
}

function aliciBilgisi(t: TFunction, alici: Belge['alici']): AliciBilgisi[] {
  return [
    { anahtar: 'unvan', etiket: t('belgeler:alici.unvan'), deger: alici.unvan },
    {
      anahtar: 'vergiDairesi',
      etiket: t('belgeler:alici.vergiDairesi'),
      deger: alici.vergi_dairesi,
    },
    { anahtar: 'vergiNo', etiket: t('belgeler:alici.vergiNo'), deger: alici.vergi_no },
    { anahtar: 'adres', etiket: t('belgeler:alici.adres'), deger: alici.adres },
  ];
}

function cevapBul(
  t: TFunction,
  kip: BelgeKipi,
  belgeler: Belge[],
  siradaki: Belge | undefined,
): Cevap {
  const yuklenen = belgeler.filter((b) => b.durum === 'yuklendi').length;
  const bekleyen = belgeler.filter((b) => b.durum === 'kesilmeli').length;
  switch (kip) {
    case 'bordro':
      return { ana: t('belgeler:cevap.bordro'), ek: [t('belgeler:cevap.bordroEk')] };
    case 'ucretsiz':
      return { ana: t('belgeler:cevap.ucretsiz'), ek: [t('belgeler:cevap.ucretsizEk')] };
    case 'yonetim':
      return {
        ana:
          bekleyen > 0
            ? t('belgeler:cevap.yonetimBekleyen', { sayi: sayi(bekleyen) })
            : t('belgeler:cevap.yonetimBekleyenYok'),
        ek: yuklenen > 0 ? [t('belgeler:cevap.yonetimKontrol', { sayi: sayi(yuklenen) })] : [],
      };
    case 'ortak':
      if (siradaki) {
        return {
          ana: siradaki.aciklama,
          ek: [t('belgeler:cevap.sonGun', { tarih: tarih(siradaki.son_tarih) })],
        };
      }
      return {
        ana: t('belgeler:cevap.belgeYok'),
        ek: yuklenen > 0 ? [t('belgeler:cevap.kontrolEdiliyor', { sayi: sayi(yuklenen) })] : [],
      };
  }
}

/** Belgenin AI bağlamı. Eylemler sunucudan gelir (C6). */
function belgeAi(
  t: TFunction,
  b: Belge,
  kip: BelgeKipi,
  veriZamani: string | undefined,
): AiBaglami {
  const degerler = { ay: ay(b.ay), ortak: b.ortak_adi };
  return {
    nesne: { tur: 'belge-eslesmesi', kimlik: b.no },
    konu:
      kip === 'yonetim' ? t('belgeler:ai.konuYonetim', degerler) : t('belgeler:ai.konu', degerler),
    uretim: ORNEK_VERI_ETKIN ? 'ornek' : 'kural',
    veriZamani,
    ...aiEylemManifesti(b.eylemler),
  };
}

/**
 * Yalnız açıklama, soru ve rapor kalır. Tutar cümlesinde taslak istenmez.
 * Sunucunun kapattığı açıklama, soru ya da rapor kapalı kalır.
 */
function ucluBaglam(ai: AiBaglami, konu: string): AiBaglami {
  return {
    ...ai,
    konu,
    eylemler: ai.eylemler?.filter((e) => e === 'acikla' || e === 'sor' || e === 'rapor'),
    yasakEylemler: ai.yasakEylemler?.filter((y) => y.eylem !== 'taslak'),
  };
}

/**
 * Sıradaki belgenin bölümlerini kurar. Her bölüm aynı belgenin AI bağlamını taşır.
 * Bölümlerin konusu ayrıdır. Böylece ekran okuyucu AI düğmelerini birbirinden ayırır.
 */
function siradakiKur(
  t: TFunction,
  b: Belge,
  kip: BelgeKipi,
  veriZamani: string | undefined,
): SiradakiBelge {
  const ai = belgeAi(t, b, kip, veriZamani);
  const degerler = { ay: ay(b.ay) };
  return {
    no: b.no,
    ai: { ...ai, konu: t('belgeler:ai.adimKonusu', degerler) },
    tutarAi: ucluBaglam(ai, ai.konu ?? ''),
    faturaAi: ucluBaglam(ai, t('belgeler:ai.faturaKonusu', degerler)),
    aliciAi: ucluBaglam(ai, t('belgeler:ai.aliciKonusu', degerler)),
    faturaCumleleri: faturaCumleleri(t, b.fatura),
    alici: aliciBilgisi(t, b.alici),
    adimlar: b.adimlar.map((metin) => ({ metin })),
  };
}

async function belgeleriGetir(): Promise<BelgeListesi> {
  const { data } = await api.GET('/belgeler');
  if (!data) throw new ApiHatasi('istek-hatasi', '', 0);
  return data;
}

/** Belgelerim ekranının görünüm modeli. Bütün tutarlar ve cümleler sunucudan gelir. */
export function useBelgeler() {
  const { t } = useTranslation();
  const sorgu = useQuery({ queryKey: sorguAnahtari.belgeler(), queryFn: belgeleriGetir });
  const [gorunenSayi, setGorunenSayi] = useState(SAYFA_BOYU);

  const { dataUpdatedAt } = sorgu;
  const turetilen = useMemo(() => {
    const zaman = dataUpdatedAt > 0 ? new Date(dataUpdatedAt).toISOString() : undefined;
    const veri = sorgu.data;
    const kip = kipBul(veri?.ortak_belge_turu ?? null);
    const belgeler = veri?.belgeler ?? [];
    const kesilmeliler = belgeler
      .filter((b) => b.durum === 'kesilmeli')
      .sort((a, b) => a.son_tarih.localeCompare(b.son_tarih));
    const siradakiBelge = kip === 'ortak' ? kesilmeliler[0] : undefined;
    const siradaki = siradakiBelge ? siradakiKur(t, siradakiBelge, kip, zaman) : null;
    const tumSatirlar: DurumSatiri[] = [...belgeler]
      .sort(
        (a, b) =>
          DURUM_SIRASI[a.durum] - DURUM_SIRASI[b.durum] ||
          // Bekleyen belgede en yakın son gün üstte olur. Diğerlerinde en yeni belge üstte olur.
          (a.durum === 'kesilmeli'
            ? a.son_tarih.localeCompare(b.son_tarih)
            : b.son_tarih.localeCompare(a.son_tarih)) ||
          a.ortak_adi.localeCompare(b.ortak_adi, 'tr'),
      )
      .map((b) => ({
        kimlik: b.no,
        ay: ay(b.ay),
        ortak: b.ortak_adi,
        belgeTuru: turSozu(t, b.tur),
        toplam: tutar(b.fatura.toplam),
        sonGun: tarih(b.son_tarih),
        etiket: etiketBul(t, b.durum, kip),
        dosya: b.dosya?.ad ?? t('belgeler:liste.dosyaYok'),
        ai: belgeAi(t, b, kip, zaman),
      }));
    return {
      kip,
      cevap: cevapBul(t, kip, belgeler, siradakiBelge),
      siradaki,
      tumSatirlar,
    };
  }, [sorgu.data, dataUpdatedAt, t]);

  const dahaFazlaGoster = useCallback(() => setGorunenSayi((s) => s + SAYFA_BOYU), []);
  const { refetch } = sorgu;
  const tekrarDene = useCallback(() => void refetch(), [refetch]);

  const durum: 'yukleniyor' | 'hata' | 'hazir' = sorgu.isPending
    ? 'yukleniyor'
    : sorgu.isError
      ? 'hata'
      : 'hazir';
  const { tumSatirlar, kip, cevap, siradaki } = turetilen;
  const gorunen = tumSatirlar.slice(0, gorunenSayi);
  return {
    durum,
    tekrarDene,
    kip,
    cevap,
    siradaki,
    ortakSutunu: kip === 'yonetim',
    durumSatirlari: gorunen,
    sayiCumlesi: t('belgeler:liste.sayi', {
      toplam: sayi(tumSatirlar.length),
      gorunen: sayi(gorunen.length),
    }),
    dahaFazlaVar: tumSatirlar.length > gorunenSayi,
    dahaFazlaGoster,
  };
}

/** Dosyayı göndermeden önce denetler. Sorun yoksa `null` döner. */
export function dosyaSorunu(t: TFunction, dosya: File | null): string | null {
  if (!dosya || dosya.size === 0) return t('belgeler:yukleme.dosyaYok');
  if (!IZINLI_TURLER.includes(dosya.type) && !IZINLI_UZANTILAR.test(dosya.name)) {
    return t('belgeler:yukleme.dosyaTuru');
  }
  if (dosya.size > EN_BUYUK_DOSYA) return t('belgeler:yukleme.dosyaBuyuk');
  return null;
}

async function belgeYukle({ belgeNo, dosya }: { belgeNo: string; dosya: File }): Promise<Belge> {
  const { data } = await api.POST('/belgeler', {
    body: { belge_no: belgeNo, dosya: '' },
    bodySerializer: () => {
      const form = new FormData();
      form.append('belge_no', belgeNo);
      form.append('dosya', dosya);
      return form;
    },
  });
  if (!data) throw new ApiHatasi('istek-hatasi', '', 0);
  return data;
}

/** Faturayı seçme, denetleme ve yükleme durumu. */
export function useBelgeYukleme(belgeNo: string | null) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const [dosya, setDosya] = useState<File | null>(null);
  const [dogrulamaHatasi, setDogrulamaHatasi] = useState<string | null>(null);
  const yukleme = useMutation({
    mutationFn: belgeYukle,
    onSuccess: async () => {
      setDosya(null);
      await Promise.all([
        istemci.invalidateQueries({ queryKey: sorguAnahtari.belgeler() }),
        istemci.invalidateQueries({ queryKey: sorguAnahtari.odemeler() }),
      ]);
    },
  });
  const { reset, mutate, isPending } = yukleme;

  const dosyaSec = useCallback(
    (yeni: File | null) => {
      reset();
      setDosya(yeni);
      setDogrulamaHatasi(yeni ? dosyaSorunu(t, yeni) : null);
    },
    [reset, t],
  );

  const yukle = useCallback(() => {
    if (isPending) return;
    const sorun = dosyaSorunu(t, dosya);
    setDogrulamaHatasi(sorun);
    if (sorun || !dosya || !belgeNo) return;
    mutate({ belgeNo, dosya });
  }, [belgeNo, dosya, isPending, mutate, t]);

  const sunucuHatasi = yukleme.error
    ? yukleme.error instanceof ApiHatasi && yukleme.error.mesaj
      ? yukleme.error.mesaj
      : t('belgeler:yukleme.genelHata')
    : null;

  return {
    dosyaAdi: dosya?.name ?? null,
    dosyaSec,
    yukle,
    yukleniyor: isPending,
    basarili: yukleme.isSuccess,
    hata: dogrulamaHatasi ?? sunucuHatasi,
  };
}
