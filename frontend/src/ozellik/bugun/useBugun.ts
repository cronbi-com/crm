import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import type { AiBaglami } from '@/katalog/ai';
import { ay, sayi, tarihGunu, tutar, yuzde } from '@/uygulama/bicim';
import { useYetkiler, yetkiliMi } from '@/uygulama/hooks/useYetkiler';
import {
  SOR_RAPOR,
  UC_EYLEM,
  ayKapanisiAi,
  hakedisAyiAi,
  hakedisSatiriAi,
  hedefAi,
  kararAi,
  seviyeAi,
} from './ai';
import { useKararlarSorgusu, useOzetSorgusu } from './model';

/**
 * "Bugün" ekranının görünüm modeli.
 *
 * Sunucunun özetini ekran cümlelerine çevirir. Hesap yapmaz.
 * Tutarlar yalnız biçimlenir. Sıra sunucudan geldiği gibi kalır.
 * Her bölüm, blok ve alan izne bağlıdır. İzinler sunucudan gelir.
 * İzin yoksa ya da sunucu veriyi göndermediyse o parça görünmez.
 */

const TUTAR_YERI = '{{tutar}}';

/** Ekrandaki tek cümle. Tutarlı cümlede tutarın yeri `{{tutar}}` ile gösterilir. */
export type Cumle =
  { tur: 'metin'; metin: string } | { tur: 'tutar'; kalip: string; deger: number };

export interface Yapilacak {
  no: number;
  metin: string;
  adres: string | null;
  /** İşin asıl kaydının AI bağlamı. Asıl kayıt yoksa boştur. */
  ai?: AiBaglami;
}

export interface HareketSatiri {
  anahtar: string;
  baslik: string;
  /** "YYYY-AA-GG" biçiminde tarih. */
  tarih: string | null;
  etiket: { tur: 'geri_alma' | 'duzeltme'; metin: string } | null;
  katki: string | null;
  cumleler: Cumle[];
  adres: string | null;
  /** Satırın AI bağlamı. Satırın AI düğmesi açıklama, soru ve raporu sunar. */
  ai?: AiBaglami;
}

/**
 * Kartta gösterilen tek rakam. Değer sunucudan gelir ve yalnız biçimlenir.
 * Rakamın yanında her zaman düz bir cümle durur.
 */
export interface Rakam {
  anahtar: string;
  /** Rakamın kısa adı. Örneğin "Tahsilat". */
  baslik: string;
  /** Biçimlenmiş değer. Örneğin "12.450 ₺" ya da "%30". */
  deger: string;
  cumle: string;
  /** Terimin kısa açıklaması. Örneğin katkı payının ne olduğu. */
  aciklama?: string;
}

export interface IkinciBolum {
  baslik: string;
  /** Bölümün kendi kaydı. Örneğin ayın seviyesi. Yoksa ekranın ana kaydı kullanılır. */
  ai?: AiBaglami;
  /** Terimin ilk geçtiği yerdeki kısa açıklama. */
  aciklama: string[];
  cumleler: Cumle[];
}

/** Bir bağlantının metni ve adresi. */
export interface Eylem {
  metin: string;
  adres: string;
}

export interface RakamBolumu {
  baslik: string;
  ogeler: Rakam[];
}

export interface YapilacakBolumu {
  baslik: string;
  bos: string;
  isler: Yapilacak[];
}

export interface HareketBolumu {
  baslik: string;
  bos: string;
  satirlar: HareketSatiri[];
  hepsi: Eylem;
}

export interface AgBolumu {
  baslik: string;
  cumle: string;
  baglanti: Eylem;
}

/** Bir ortak türüne bu ay ödenecek tutar. Sunucudan gelir. */
export interface OdemeTuru {
  tur: string;
  turAdi: string;
  tutar: number;
}

export interface OdemeDagilimi {
  baslik: string;
  /** Halkanın söylediği şeyin düz cümlesi. */
  ozet: string;
  /** Büyük tutar öncedir. Sıra sunucudan gelir. */
  turler: OdemeTuru[];
}

export interface OdemeGunleriBolumu {
  baslik: string;
  cumleler: string[];
}

export type KapanisDurumu = Sema<'AyKapanisiDurumu'>;

export interface KapanisBolumu {
  baslik: string;
  ayEtiketi: string;
  ayAdi: string;
  durumEtiketi: string;
  durum: KapanisDurumu;
  cumle: string;
  /** Ana düğme aynı yere gidiyorsa bağlantı yoktur. */
  baglanti: Eylem | null;
}

/** Bir uygulama içi adresin yolu ve arama değerleri. */
export interface AdresHedefi {
  yol: string;
  arama: Record<string, string>;
}

export interface BekleyenKarar {
  no: string;
  baslik: string;
  hedef: AdresHedefi;
  ai: AiBaglami;
}

export interface KararBolumu {
  baslik: string;
  giris: string;
  kararlar: BekleyenKarar[];
  /** Liste yüklenemediyse düz bir cümle. */
  hata: string | null;
}

export interface BaglantiBolumu {
  baslik: string;
  ogeler: Eylem[];
}

/** Her görünümde bulunan, izne bağlı ortak parçalar. */
export interface OrtakParcalar {
  /** Özetin ayı. Örneğin `2026-11`. */
  ay: string;
  /**
   * Ekranın ana kaydı: ortağın ayı ya da şirketin ay kapanışı.
   * Cevap bölümü, rakamlar ve sonraki adımlar bu kaydın AI bağlamını kullanır.
   */
  anaKayit: AiBaglami;
  /** Ekranın tek ana düğmesi. İzin yoksa düğme yoktur. */
  anaEylem: Eylem | null;
  /** Son olaylar zaman çizelgesi görünür mü? */
  olaylar: boolean;
  ag: AgBolumu | null;
}

export interface OrtakGorunumu extends OrtakParcalar {
  tur: 'ortak';
  bicim: Sema<'OdemeBicimi'>;
  cevapBasligi: string;
  /** Koyu cevap bölümünün cümleleri. Boşsa koyu bölüm çizilmez. */
  cevap: Cumle[];
  /** Bu ayın ana rakamları. Kartlarla gösterilir. */
  rakamlar: RakamBolumu | null;
  ikinci: IkinciBolum | null;
  yapilacaklar: YapilacakBolumu | null;
  hareketler: HareketBolumu | null;
}

export interface BordroYokGorunumu extends OrtakParcalar {
  tur: 'bordroYok';
  baslik: string;
  aciklama: string;
}

export interface YonetimGorunumu extends OrtakParcalar {
  tur: 'yonetim';
  cevapBasligi: string;
  /** Koyu cevap bölümünün cümleleri. Boşsa koyu bölüm çizilmez. */
  cevap: Cumle[];
  rakamlar: RakamBolumu | null;
  odemeDagilimi: OdemeDagilimi | null;
  odemeGunleri: OdemeGunleriBolumu | null;
  yapilacaklar: YapilacakBolumu | null;
  kararlar: KararBolumu | null;
  kapanis: KapanisBolumu | null;
  baglantilar: BaglantiBolumu | null;
}

export type BugunGorunumu = OrtakGorunumu | BordroYokGorunumu | YonetimGorunumu;

export type BugunDurumu =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | { durum: 'hazir'; gorunum: BugunGorunumu };

/** İzin denetimi. Anahtar ve üst anahtarları verildiyse doğrudur. */
export type Izin = (anahtar: string) => boolean;

/** İzinler uygulanmadan önceki ortak görünümü. Bütün bloklar doludur. */
type OrtakHam = Omit<
  OrtakGorunumu,
  keyof OrtakParcalar | 'rakamlar' | 'yapilacaklar' | 'hareketler'
> & {
  ay: string;
  rakamlar: RakamBolumu;
  yapilacaklar: YapilacakBolumu;
  hareketler: HareketBolumu;
};

/** Cümlenin düz metni. Testler ve ekran okuyucu metni kullanır. */
export function cumleMetni(cumle: Cumle): string {
  return cumle.tur === 'metin' ? cumle.metin : cumle.kalip.replace(TUTAR_YERI, tutar(cumle.deger));
}

function metin(m: string): Cumle {
  return { tur: 'metin', metin: m };
}

function tutarli(kalip: string, deger: number): Cumle {
  return { tur: 'tutar', kalip, deger };
}

/** Çeviri tutarın yerini `{{tutar}}` olarak bırakır. Tutarı TutarCumlesi yazar. */
const YER = { tutar: TUTAR_YERI };

/** Sunucunun işini ekran satırına çevirir. İşin asıl kaydı AI bağlamı olur. */
function yapilacak(t: TFunction, y: Sema<'Yapilacak'>): Yapilacak {
  return { no: y.no, metin: y.metin, adres: y.adres, ai: hedefAi(t, y.kayit) };
}

function yapilacaklar(t: TFunction, o: Sema<'OrtakOzeti'>): YapilacakBolumu {
  return {
    baslik: t('bugun:yapilacaklar.baslik'),
    bos: t('bugun:yapilacaklar.bos'),
    isler: o.yapilacaklar.map((y) => yapilacak(t, y)),
  };
}

function hareketCumleleri(t: TFunction, h: Sema<'HakedisHareketi'>): Cumle[] {
  switch (h.satir_turu) {
    case 'hakedis':
      return [tutarli(t('bugun:hareketler.kazanc', YER), h.hakedis)];
    case 'geri_alma':
      return [
        tutarli(t('bugun:hareketler.satirTutari', YER), h.hakedis),
        metin(t('bugun:hareketler.geriAlmaAciklamasi')),
      ];
    case 'duzeltme':
      return [
        tutarli(t('bugun:hareketler.satirTutari', YER), h.hakedis),
        metin(t('bugun:hareketler.duzeltmeAciklamasi')),
      ];
  }
}

function hareketEtiketi(t: TFunction, tur: Sema<'SatirTuru'>): HareketSatiri['etiket'] {
  if (tur === 'geri_alma') return { tur, metin: t('bugun:hareketler.geriAlma') };
  if (tur === 'duzeltme') return { tur, metin: t('bugun:hareketler.duzeltme') };
  return null;
}

function hareketBolumu(
  t: TFunction,
  satirlar: HareketSatiri[],
  baslik: string,
  bos: string,
): HareketBolumu {
  return {
    baslik,
    bos,
    satirlar,
    hepsi: { metin: t('bugun:hareketler.hepsi'), adres: '/hakedis' },
  };
}

function rakamBolumu(t: TFunction, ogeler: Rakam[]): RakamBolumu {
  return { baslik: t('bugun:rakamlar.baslik'), ogeler };
}

function nakitRakamlari(t: TFunction, o: Sema<'OrtakOzeti'>): Rakam[] {
  const ogeler: Rakam[] = [
    {
      anahtar: 'kazanc',
      baslik: t('bugun:rakamlar.kazancEtiketi'),
      deger: tutar(o.bu_ay_hakedis),
      cumle: t('bugun:rakamlar.kazanc'),
    },
    {
      anahtar: 'tahsilat',
      baslik: t('bugun:rakamlar.tahsilatEtiketi'),
      deger: tutar(o.tahsilat),
      cumle: t('bugun:rakamlar.tahsilat'),
    },
  ];
  if (o.oran !== null) {
    ogeler.push({
      anahtar: 'oran',
      baslik: t('bugun:rakamlar.oranEtiketi'),
      deger: yuzde(o.oran),
      cumle: t('bugun:rakamlar.oran'),
    });
  }
  if (o.sonraki_seviye_kalan !== null) {
    ogeler.push({
      anahtar: 'sonrakiKalan',
      baslik: t('bugun:rakamlar.sonrakiKalanEtiketi'),
      deger: tutar(o.sonraki_seviye_kalan),
      cumle: t('bugun:rakamlar.sonrakiKalan'),
    });
  }
  return ogeler;
}

function bordroRakamlari(t: TFunction, b: Sema<'BordroOzeti'>): Rakam[] {
  const ogeler: Rakam[] = [
    {
      anahtar: 'maas',
      baslik: t('bugun:rakamlar.maasEtiketi'),
      deger: tutar(b.maas),
      cumle: t('bugun:rakamlar.maas'),
    },
    {
      anahtar: 'ciro',
      baslik: t('bugun:rakamlar.ciroEtiketi'),
      deger: tutar(b.ciro),
      cumle: t('bugun:rakamlar.ciro'),
    },
    {
      anahtar: 'kota',
      baslik: t('bugun:rakamlar.kotaEtiketi'),
      deger: tutar(b.kota),
      cumle: t('bugun:rakamlar.kota'),
    },
  ];
  if (b.kota_tamam) {
    ogeler.push({
      anahtar: 'prim',
      baslik: t('bugun:rakamlar.primEtiketi'),
      deger: tutar(b.prim),
      cumle: t('bugun:rakamlar.prim'),
    });
  } else if (b.kotaya_kalan !== null) {
    ogeler.push({
      anahtar: 'kotayaKalan',
      baslik: t('bugun:rakamlar.kotayaKalanEtiketi'),
      deger: tutar(b.kotaya_kalan),
      cumle: t('bugun:rakamlar.kotayaKalan'),
    });
  }
  return ogeler;
}

/** Mevcut müşteri: rakamlar ay ve tavsiye sayısıdır. Hiçbiri tutar değildir. */
function ucretsizRakamlari(t: TFunction, u: Sema<'UcretsizKullanimOzeti'>): Rakam[] {
  return [
    {
      anahtar: 'toplamUcretsiz',
      baslik: t('bugun:rakamlar.toplamUcretsizEtiketi'),
      deger: sayi(u.toplam_ucretsiz_ay),
      cumle: t('bugun:rakamlar.toplamUcretsiz'),
    },
    {
      anahtar: 'buAyUcretsiz',
      baslik: t('bugun:rakamlar.buAyUcretsizEtiketi'),
      deger: sayi(u.bu_ay_ucretsiz_ay),
      cumle: t('bugun:rakamlar.buAyUcretsiz'),
    },
    {
      anahtar: 'bekleyenTavsiye',
      baslik: t('bugun:rakamlar.bekleyenTavsiyeEtiketi'),
      deger: sayi(u.bekleyen_tavsiye),
      cumle: t('bugun:rakamlar.bekleyenTavsiye'),
    },
  ];
}

function nakitGorunumu(t: TFunction, o: Sema<'OrtakOzeti'>): OrtakHam {
  const seviye: Cumle[] = [tutarli(t('bugun:seviye.tahsilat', YER), o.tahsilat)];
  const oranVar = o.oran !== null;
  if (o.oran !== null) seviye.push(metin(t('bugun:seviye.oran', { oran: yuzde(o.oran) })));
  if (o.sonraki_seviye_kalan !== null) {
    seviye.push(tutarli(t('bugun:seviye.sonrakiKalan', YER), o.sonraki_seviye_kalan));
    if (o.sonraki_oran !== null) {
      seviye.push(metin(t('bugun:seviye.sonrakiOran', { oran: yuzde(o.sonraki_oran) })));
    }
  } else if (oranVar) {
    seviye.push(metin(t('bugun:seviye.enUst')));
  }
  const satirlar = o.son_hareketler.map((h): HareketSatiri => ({
    anahtar: h.id,
    baslik: h.musteri_adi ?? t('bugun:hareketler.gizliMusteri'),
    tarih: h.tarih,
    etiket: hareketEtiketi(t, h.satir_turu),
    katki: h.katki === 'tanistir' ? t('bugun:hareketler.tanistir') : t('bugun:hareketler.kapatir'),
    cumleler: hareketCumleleri(t, h),
    adres: `/hakedis/${h.ay}/satir/${h.no}`,
    ai: hakedisSatiriAi(t, h.id, h.no, h.satir_turu === 'hakedis' ? UC_EYLEM : SOR_RAPOR),
  }));
  return {
    tur: 'ortak',
    ay: o.ay,
    bicim: o.odeme_bicimi,
    cevapBasligi: ay(o.ay),
    cevap: [
      tutarli(t('bugun:nakit.kazanc', YER), o.bu_ay_hakedis),
      metin(t('bugun:nakit.odemeGunu', { tarih: tarihGunu(o.odeme_tarihi) })),
    ],
    rakamlar: rakamBolumu(t, nakitRakamlari(t, o)),
    ikinci: {
      baslik: t('bugun:seviye.baslik'),
      ai: o.kota_seviyesi !== null ? seviyeAi(t, o.ay) : undefined,
      aciklama: oranVar
        ? [t('bugun:seviye.aciklama1'), t('bugun:seviye.aciklama2'), t('bugun:seviye.aciklama3')]
        : [],
      cumleler: seviye,
    },
    yapilacaklar: yapilacaklar(t, o),
    hareketler: hareketBolumu(t, satirlar, t('bugun:hareketler.baslik'), t('bugun:hareketler.bos')),
  };
}

function bordroGorunumu(t: TFunction, o: Sema<'OrtakOzeti'>, b: Sema<'BordroOzeti'>): OrtakHam {
  const kota: Cumle[] = [
    tutarli(t('bugun:bordro.ciro', YER), b.ciro),
    tutarli(t('bugun:bordro.kota', YER), b.kota),
  ];
  if (b.kota_tamam) {
    kota.push(
      metin(t('bugun:bordro.kotaTamam')),
      tutarli(t('bugun:bordro.prim', YER), b.prim),
      metin(t('bugun:bordro.primBordroda')),
    );
  } else {
    if (b.kotaya_kalan !== null) {
      kota.push(tutarli(t('bugun:bordro.kotayaKalan', YER), b.kotaya_kalan));
    }
    kota.push(metin(t('bugun:bordro.kotaDolarsa')));
  }
  const satirlar = b.son_aylar.map((k): HareketSatiri => ({
    anahtar: k.ay,
    baslik: ay(k.ay),
    tarih: null,
    etiket: null,
    katki: null,
    cumleler: [
      tutarli(t('bugun:bordro.ayMaasi', YER), k.maas),
      tutarli(t('bugun:bordro.ayPrimi', YER), k.prim),
    ],
    adres: `/hakedis/${k.ay}`,
    ai: hakedisAyiAi(t, k.ay),
  }));
  return {
    tur: 'ortak',
    ay: o.ay,
    bicim: o.odeme_bicimi,
    cevapBasligi: ay(o.ay),
    cevap: [
      tutarli(t('bugun:bordro.maas', YER), b.maas),
      metin(t('bugun:bordro.odemeGunu', { tarih: tarihGunu(o.odeme_tarihi) })),
    ],
    rakamlar: rakamBolumu(t, bordroRakamlari(t, b)),
    ikinci: {
      baslik: t('bugun:bordro.kotaBasligi'),
      aciklama: [t('bugun:bordro.kotaAciklamasi')],
      cumleler: kota,
    },
    yapilacaklar: yapilacaklar(t, o),
    hareketler: hareketBolumu(
      t,
      satirlar,
      t('bugun:bordro.sonAylarBasligi'),
      t('bugun:hareketler.bos'),
    ),
  };
}

function odulCumleleri(t: TFunction, odul: Sema<'UcretsizKullanimOdulu'>): Cumle[] {
  const musteri = odul.musteri_adi;
  switch (odul.durum) {
    case 'kazandi':
      return [
        metin(t('bugun:ucretsiz.kazandi1', { musteri })),
        metin(t('bugun:ucretsiz.kazandi2', { sayi: odul.tavsiye_eden_ucretsiz_ay })),
      ];
    case 'kosul_yok':
      return [
        metin(t('bugun:ucretsiz.kosulYok1', { musteri })),
        metin(t('bugun:ucretsiz.kosulYok2')),
      ];
    case 'sinir_doldu':
      return [
        metin(t('bugun:ucretsiz.sinirDoldu1', { musteri })),
        metin(t('bugun:ucretsiz.sinirDoldu2')),
        metin(t('bugun:ucretsiz.sinirDoldu3')),
      ];
    case 'bekliyor':
      return [metin(t('bugun:ucretsiz.bekliyor', { musteri }))];
  }
}

const BOS_UCRETSIZ: Sema<'UcretsizKullanimOzeti'> = {
  bu_ay_ucretsiz_ay: 0,
  toplam_ucretsiz_ay: 0,
  bekleyen_tavsiye: 0,
  son_oduller: [],
};

/** Mevcut müşteri: ödül nakit değildir. Bu görünümde hiçbir tutar yer almaz. */
function ucretsizGorunumu(
  t: TFunction,
  o: Sema<'OrtakOzeti'>,
  u: Sema<'UcretsizKullanimOzeti'>,
): OrtakHam {
  const satirlar = u.son_oduller.map((odul): HareketSatiri => ({
    anahtar: `${odul.musteri_kodu}-${odul.tarih}`,
    baslik: odul.musteri_adi,
    tarih: odul.tarih,
    etiket: null,
    katki: null,
    cumleler: odulCumleleri(t, odul),
    adres: null,
  }));
  return {
    tur: 'ortak',
    ay: o.ay,
    bicim: o.odeme_bicimi,
    cevapBasligi: ay(o.ay),
    cevap: [
      metin(t('bugun:ucretsiz.toplam', { sayi: u.toplam_ucretsiz_ay })),
      metin(
        u.bu_ay_ucretsiz_ay > 0
          ? t('bugun:ucretsiz.buAy', { sayi: u.bu_ay_ucretsiz_ay })
          : t('bugun:ucretsiz.buAyYok'),
      ),
    ],
    rakamlar: rakamBolumu(t, ucretsizRakamlari(t, u)),
    ikinci: {
      baslik: t('bugun:ucretsiz.baslik'),
      aciklama: [t('bugun:ucretsiz.aciklama1'), t('bugun:ucretsiz.aciklama2')],
      cumleler: [
        metin(
          u.bekleyen_tavsiye > 0
            ? t('bugun:ucretsiz.bekleyen', { sayi: u.bekleyen_tavsiye })
            : t('bugun:ucretsiz.bekleyenYok'),
        ),
      ],
    },
    yapilacaklar: yapilacaklar(t, o),
    hareketler: hareketBolumu(t, satirlar, t('bugun:ucretsiz.sonBasligi'), t('bugun:ucretsiz.bos')),
  };
}

/** Ekranda en çok bu kadar bekleyen karar listelenir. */
const LISTELENEN_KARAR = 3;

/** Sunucunun verdiği adresi (`/yol?ay=2026-10`) yol ve arama değerlerine ayırır. */
export function adresiAyir(adres: string): AdresHedefi {
  const [yol = adres, sorgu = ''] = adres.split('?');
  return { yol, arama: Object.fromEntries(new URLSearchParams(sorgu)) };
}

/** Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function kapanisCumlesi(t: TFunction, durum: KapanisDurumu, ayAdi: string): string {
  switch (durum) {
    case 'acik':
      return t('bugun:kapanis.acik', { ay: ayAdi });
    case 'on_kapanis':
      return t('bugun:kapanis.onKapanis', { ay: ayAdi });
    case 'onayli':
      return t('bugun:kapanis.onayli', { ay: ayAdi });
    case 'odeme_talebi_acildi':
      return t('bugun:kapanis.talepAcildi', { ay: ayAdi });
  }
}

function sirketCevabi(t: TFunction, o: Sema<'YonetimOzeti'>, izin: Izin): Cumle[] {
  const cevap: Cumle[] = [];
  if (izin('bugun.cevap.sirket.odenecek') && o.ortaklara_odenecek !== undefined) {
    cevap.push(tutarli(t('bugun:yonetim.odenecek', YER), o.ortaklara_odenecek));
  }
  if (izin('bugun.cevap.sirket.katki-payi') && o.sirkete_kalan !== undefined) {
    cevap.push(tutarli(t('bugun:yonetim.sirketeKalan', YER), o.sirkete_kalan));
  }
  if (izin('bugun.cevap.sirket.kararlar') && o.bekleyen_karar_sayisi !== undefined) {
    cevap.push(
      metin(
        o.bekleyen_karar_sayisi > 0
          ? t('bugun:yonetim.kararlar', { sayi: o.bekleyen_karar_sayisi })
          : t('bugun:yonetim.kararYok'),
      ),
    );
  }
  if (izin('bugun.cevap.sirket.kapanis') && o.ay_kapanisi_durumu !== undefined) {
    cevap.push(metin(kapanisCumlesi(t, o.ay_kapanisi_durumu, ay(o.ay))));
  }
  return cevap;
}

function sirketRakamlari(t: TFunction, o: Sema<'YonetimOzeti'>, izin: Izin): Rakam[] {
  const ogeler: Rakam[] = [];
  const ayAdi = ay(o.ay);
  if (izin('bugun.rakamlar.sirket.tahsilat') && o.tahsilat !== undefined) {
    ogeler.push({
      anahtar: 'sirketTahsilati',
      baslik: t('bugun:sirket.tahsilatEtiketi'),
      deger: tutar(o.tahsilat),
      cumle: t('bugun:sirket.tahsilat', { ay: ayAdi }),
    });
  }
  if (izin('bugun.rakamlar.sirket.ortak-odemesi') && o.ortaklara_odenecek !== undefined) {
    ogeler.push({
      anahtar: 'ortakOdemesi',
      baslik: t('bugun:sirket.ortakOdemesiEtiketi'),
      deger: tutar(o.ortaklara_odenecek),
      cumle: t('bugun:sirket.ortakOdemesi'),
    });
  }
  if (izin('bugun.rakamlar.sirket.katki-payi') && o.sirkete_kalan !== undefined) {
    ogeler.push({
      anahtar: 'katkiPayi',
      baslik: t('bugun:sirket.katkiPayiEtiketi'),
      deger: tutar(o.sirkete_kalan),
      cumle: t('bugun:sirket.katkiPayiKalan'),
      aciklama: t('bugun:sirket.katkiPayi'),
    });
  }
  if (izin('bugun.rakamlar.sirket.kararlar') && o.bekleyen_karar_sayisi !== undefined) {
    ogeler.push({
      anahtar: 'bekleyenKarar',
      baslik: t('bugun:sirket.bekleyenKararEtiketi'),
      deger: sayi(o.bekleyen_karar_sayisi),
      cumle:
        o.bekleyen_karar_sayisi > 0
          ? t('bugun:sirket.bekleyenKarar')
          : t('bugun:sirket.bekleyenKararYok'),
    });
  }
  return ogeler;
}

function odemeDagilimi(t: TFunction, o: Sema<'YonetimOzeti'>): OdemeDagilimi | null {
  const turler = (o.ortak_odemesi_turleri ?? []).map((d) => ({
    tur: d.tur,
    turAdi: d.tur_adi,
    tutar: d.tutar,
  }));
  const enBuyuk = turler[0];
  if (!enBuyuk) return null;
  return {
    baslik: t('bugun:halka.baslik'),
    ozet: t('bugun:halka.ozet', { ay: ay(o.ay), tur: enBuyuk.turAdi, sayi: turler.length }),
    turler,
  };
}

function odemeGunleri(t: TFunction, o: Sema<'YonetimOzeti'>): OdemeGunleriBolumu | null {
  const gunler = o.odeme_gunleri ?? [];
  if (gunler.length === 0) return null;
  return {
    baslik: t('bugun:odemeGunleri.baslik'),
    cumleler: gunler.map((g) =>
      t('bugun:odemeGunleri.gun', { ay: ay(g.ay), tarih: tarihGunu(g.tarih) }),
    ),
  };
}

function kararBolumu(
  t: TFunction,
  kararlar: Sema<'KararListesi'> | undefined,
  hatali: boolean,
): KararBolumu | null {
  if (hatali) {
    return {
      baslik: t('bugun:kararlar.baslik'),
      giris: '',
      kararlar: [],
      hata: t('bugun:kararlar.yuklenemedi'),
    };
  }
  const bekleyen = (kararlar?.kararlar ?? [])
    .filter((k) => k.durum === 'bekliyor')
    .slice(0, LISTELENEN_KARAR)
    .map((k) => ({
      no: k.no,
      baslik: k.baslik,
      hedef: adresiAyir(k.adres),
      ai: kararAi(k.no, k.baslik),
    }));
  if (bekleyen.length === 0) return null;
  return {
    baslik: t('bugun:kararlar.baslik'),
    giris: t('bugun:kararlar.giris'),
    kararlar: bekleyen,
    hata: null,
  };
}

function baglantiBolumu(t: TFunction, izin: Izin): BaglantiBolumu | null {
  const ogeler: Eylem[] = [];
  if (izin('bugun.baglantilar.yonetim.odemeler')) {
    ogeler.push({ metin: t('bugun:baglantilar.odemeler'), adres: '/yonetim/odemeler' });
  }
  if (izin('bugun.baglantilar.yonetim.vergi')) {
    ogeler.push({ metin: t('bugun:baglantilar.vergi'), adres: '/yonetim/vergi' });
  }
  if (izin('bugun.baglantilar.yonetim.ortaklar')) {
    ogeler.push({ metin: t('bugun:baglantilar.ortaklar'), adres: '/yonetim/ortaklar' });
  }
  return ogeler.length > 0 ? { baslik: t('bugun:baglantilar.baslik'), ogeler } : null;
}

function agBolumu(t: TFunction, izin: Izin, yonetim: boolean): AgBolumu | null {
  if (!izin('bugun.ag.kendi')) return null;
  return {
    baslik: yonetim ? t('bugun:ag.baslikYonetim') : t('bugun:ag.baslik'),
    cumle: yonetim ? t('bugun:ag.cumleYonetim') : t('bugun:ag.cumle'),
    baglanti: {
      metin: yonetim ? t('bugun:ag.baglantiYonetim') : t('bugun:ag.baglanti'),
      adres: '/ag',
    },
  };
}

/** Yönetim özetinden ekran görünümü kurar. Yalnız izin verilen ve gelen veri görünür. */
function yonetimGorunumu(
  t: TFunction,
  o: Sema<'YonetimOzeti'>,
  izin: Izin,
  kararlar: Sema<'KararListesi'> | undefined,
  kararlarHatali: boolean,
): YonetimGorunumu {
  const ayAdi = ay(o.ay);
  const kapanisAdresi = `/yonetim/ay-kapanisi/${o.ay}`;
  const kapanisVar = izin('bugun.kapanis.durum') && o.ay_kapanisi_durumu !== undefined;

  // Tek ana düğme. Önce kararlar, yoksa ay kapanışı.
  let anaEylem: Eylem | null = null;
  if (izin('bugun.kararlar.liste.eylem')) {
    anaEylem = { metin: t('bugun:eylem.kararlar'), adres: '/yonetim/kararlar' };
  } else if (kapanisVar) {
    anaEylem = { metin: t('bugun:eylem.kapanis'), adres: kapanisAdresi };
  }

  const rakamlar = sirketRakamlari(t, o, izin);
  const isler = o.yapilacaklar ?? null;
  return {
    tur: 'yonetim',
    ay: o.ay,
    anaKayit: ayKapanisiAi(t, o.ay),
    cevapBasligi: ayAdi,
    cevap: izin('bugun.cevap.sirket') ? sirketCevabi(t, o, izin) : [],
    anaEylem,
    rakamlar:
      izin('bugun.rakamlar.sirket') && rakamlar.length > 0 ? rakamBolumu(t, rakamlar) : null,
    odemeDagilimi: izin('bugun.rakamlar.odeme-dagilimi') ? odemeDagilimi(t, o) : null,
    odemeGunleri: izin('bugun.rakamlar.odeme-gunleri') ? odemeGunleri(t, o) : null,
    yapilacaklar:
      izin('bugun.yapilacaklar.liste') && isler !== null
        ? {
            baslik: t('bugun:yapilacaklar.baslik'),
            bos: t('bugun:yapilacaklar.bos'),
            isler: isler.map((y) => yapilacak(t, y)),
          }
        : null,
    kararlar: izin('bugun.kararlar.liste') ? kararBolumu(t, kararlar, kararlarHatali) : null,
    kapanis:
      kapanisVar && o.ay_kapanisi_durumu !== undefined
        ? {
            baslik: t('bugun:kapanis.baslik'),
            ayEtiketi: t('bugun:kapanis.ayEtiketi'),
            ayAdi,
            durumEtiketi: t('bugun:kapanis.durumEtiketi'),
            durum: o.ay_kapanisi_durumu,
            cumle: kapanisCumlesi(t, o.ay_kapanisi_durumu, ayAdi),
            baglanti:
              anaEylem?.adres === kapanisAdresi
                ? null
                : { metin: t('bugun:kapanis.baglanti'), adres: kapanisAdresi },
          }
        : null,
    baglantilar: izin('bugun.baglantilar.yonetim') ? baglantiBolumu(t, izin) : null,
    olaylar: izin('bugun.olaylar.liste'),
    ag: agBolumu(t, izin, true),
  };
}

/** İzinleri ortağın görünümüne uygular. */
function ortakGorunumu(t: TFunction, ham: OrtakHam, izin: Izin): OrtakGorunumu {
  const { ay: buAy, ...g } = ham;
  const cevapVar = izin('bugun.cevap.kendi');
  // Ücretsiz kullanımda tutar yoktur. Bu yüzden açıklama yerine soru ve rapor sunulur.
  const eylemler = ham.bicim === 'ucretsiz_kullanim' ? SOR_RAPOR : UC_EYLEM;
  return {
    ...g,
    ay: buAy,
    anaKayit: hakedisAyiAi(t, buAy, eylemler),
    cevap: cevapVar ? g.cevap : [],
    anaEylem: cevapVar ? { metin: t('bugun:eylem.ay'), adres: `/hakedis/${buAy}` } : null,
    rakamlar: izin('bugun.rakamlar.kendi') && g.rakamlar.ogeler.length > 0 ? g.rakamlar : null,
    ikinci: izin('bugun.seviye.durum') ? g.ikinci : null,
    yapilacaklar: izin('bugun.yapilacaklar.liste') ? g.yapilacaklar : null,
    hareketler: izin('bugun.hareketler.liste') ? g.hareketler : null,
    olaylar: izin('bugun.olaylar.liste'),
    ag: agBolumu(t, izin, false),
  };
}

/** Bütün izinleri veren denetim. Testler ve izin gerektirmeyen yerler kullanır. */
export const HER_IZIN: Izin = () => true;

/**
 * Özeti role, ödeme biçimine ve izinlere göre ekran görünümüne çevirir.
 * Karar listesi yalnız izin varsa ve yönetim özetinde gelir.
 */
export function bugunGorunumu(
  t: TFunction,
  ozet: Sema<'Ozet'>,
  izin: Izin = HER_IZIN,
  kararlar?: Sema<'KararListesi'>,
  kararlarHatali = false,
): BugunGorunumu {
  if (ozet.tur === 'yonetim') return yonetimGorunumu(t, ozet, izin, kararlar, kararlarHatali);
  switch (ozet.odeme_bicimi) {
    case 'bordro':
      return ozet.bordro
        ? ortakGorunumu(t, bordroGorunumu(t, ozet, ozet.bordro), izin)
        : {
            tur: 'bordroYok',
            ay: ozet.ay,
            anaKayit: hakedisAyiAi(t, ozet.ay, SOR_RAPOR),
            baslik: t('bugun:bordro.yokBaslik'),
            aciklama: t('bugun:bordro.yokAciklama'),
            anaEylem: null,
            olaylar: izin('bugun.olaylar.liste'),
            ag: agBolumu(t, izin, false),
          };
    case 'ucretsiz_kullanim':
      return ortakGorunumu(
        t,
        ucretsizGorunumu(t, ozet, ozet.ucretsiz_kullanim ?? BOS_UCRETSIZ),
        izin,
      );
    case 'nakit':
      return ortakGorunumu(t, nakitGorunumu(t, ozet), izin);
  }
}

/**
 * Ekranın durumu. İzinler, özet ve gerekiyorsa karar listesi birlikte beklenir.
 * Böylece iskelet bir kez görünür. Gizli içerik bir an bile görünmez.
 */
export function useBugun(): BugunDurumu {
  const { t } = useTranslation();
  const yetkiler = useYetkiler('bugun');
  const ozet = useOzetSorgusu();
  const izinler = yetkiler.durum === 'hazir' ? yetkiler.izinler : null;
  const kararGerekli =
    izinler !== null && yetkiliMi(izinler, 'bugun.kararlar.liste') && ozet.data?.tur === 'yonetim';
  const kararlar = useKararlarSorgusu(kararGerekli);

  if (yetkiler.durum === 'hata') return { durum: 'hata', tekrarDene: yetkiler.tekrarDene };
  if (ozet.isError) return { durum: 'hata', tekrarDene: () => void ozet.refetch() };
  if (izinler === null || ozet.isPending || (kararGerekli && kararlar.isPending)) {
    return { durum: 'yukleniyor' };
  }
  const izin: Izin = (anahtar) => yetkiliMi(izinler, anahtar);
  return {
    durum: 'hazir',
    gorunum: bugunGorunumu(t, ozet.data, izin, kararlar.data, kararGerekli && kararlar.isError),
  };
}
