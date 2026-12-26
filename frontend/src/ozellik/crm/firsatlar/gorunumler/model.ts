/**
 * Fırsat görünümlerinin saf modeli. Burada ağ isteği ve durum yoktur.
 * Sayıları, toplamları ve oranları sunucu verir. Bu dosya onları cümleye ve tablo hücresine çevirir.
 */
import type { TFunction } from 'i18next';
import { sureGorunumuSuz } from '@/baglanti/kip';
import { sayi, tarih, tutar, yuzde } from '@/uygulama/bicim';
import { kayitAdresi } from '../../ortak/GorevListesi';
import type { Huni, Pivot, TakvimGunu, ZamanCizelgesi } from '../../sorgular';

const TUM_GORUNUMLER = ['pano', 'tablo', 'bolunmus', 'huni', 'pivot', 'takvim', 'zaman'] as const;

export type Gorunum = (typeof TUM_GORUNUMLER)[number];
export const GORUNUMLER: readonly Gorunum[] = sureGorunumuSuz(TUM_GORUNUMLER);

/**
 * Adresteki görünümü okur. Tanınmayan değer panodur.
 * Fırsatların ayrı kart listesi yoktur. Öteki listelerin `liste` adı burada tabloyu açar.
 */
export function gorunumOku(deger: unknown): Gorunum {
  if (deger === 'liste') return 'tablo';
  return GORUNUMLER.find((g) => g === deger) ?? 'pano';
}

export function gorunumAdi(t: TFunction, gorunum: Gorunum): string {
  switch (gorunum) {
    case 'pano':
      return t('crm:gorunum.ad.pano');
    case 'tablo':
      return t('crm:gorunum.ad.tablo');
    case 'bolunmus':
      return t('crm:gorunum.ad.bolunmus');
    case 'huni':
      return t('crm:gorunum.ad.huni');
    case 'pivot':
      return t('crm:gorunum.ad.pivot');
    case 'takvim':
      return t('crm:gorunum.ad.takvim');
    case 'zaman':
      return t('crm:gorunum.ad.zaman');
  }
}

export function gorunumAciklamasi(t: TFunction, gorunum: Gorunum): string | undefined {
  switch (gorunum) {
    case 'pano':
      return t('crm:gorunum.aciklama.pano');
    case 'tablo':
      return undefined;
    case 'bolunmus':
      return t('crm:gorunum.aciklama.bolunmus');
    case 'huni':
      return t('crm:gorunum.aciklama.huni');
    case 'pivot':
      return t('crm:gorunum.aciklama.pivot');
    case 'takvim':
      return t('crm:gorunum.aciklama.takvim');
    case 'zaman':
      return t('crm:gorunum.aciklama.zaman');
  }
}

export interface HuniAdimi {
  kod: string;
  ad: string;
  sayi: number;
  tutar: number;
  ulasanCumlesi: string;
  gecisCumlesi: string | null;
}

export function huniCumleleri(t: TFunction, huni: Huni, personel: boolean) {
  const adimlar: HuniAdimi[] = huni.adimlar.map((adim) => ({
    kod: adim.kod,
    ad: adim.ad,
    sayi: adim.ulasan_sayisi,
    tutar: adim.ulasan_tutar,
    ulasanCumlesi: t('crm:gorunum.huni.ulasan', { sayi: sayi(adim.ulasan_sayisi) }),
    gecisCumlesi:
      adim.gecis_orani === null
        ? null
        : t('crm:gorunum.huni.gecis', { oran: yuzde(adim.gecis_orani) }),
  }));
  const ilk = adimlar[0];
  const son = adimlar[adimlar.length - 1];
  const bos = !ilk || ilk.sayi === 0;
  const ozet: string[] = [];
  if (!bos && huni.kazanma_orani !== null) {
    ozet.push(
      personel
        ? t('crm:gorunum.huni.projeKazanma', { oran: yuzde(huni.kazanma_orani) })
        : t('crm:gorunum.huni.kazanma', { oran: yuzde(huni.kazanma_orani) }),
    );
    if (huni.kaybedilen_sayisi === 0) ozet.push(t('crm:gorunum.huni.kaybedilenYok'));
    else {
      ozet.push(
        personel
          ? t('crm:gorunum.huni.projeKaybedilen', { sayi: sayi(huni.kaybedilen_sayisi) })
          : t('crm:gorunum.huni.kaybedilen', { sayi: sayi(huni.kaybedilen_sayisi) }),
      );
    }
  }
  return {
    bos,
    adimlar,
    ozet,
    grafikOzeti:
      bos || !son
        ? t('crm:gorunum.huni.grafikBos')
        : t('crm:gorunum.huni.grafikOzeti', {
            ilkSayi: sayi(ilk.sayi),
            sonSayi: sayi(son.sayi),
          }),
  };
}

export type PivotOlcusu = 'tutar' | 'sayi';

export function pivotOlcusuOku(deger: unknown): PivotOlcusu {
  return deger === 'sayi' ? 'sayi' : 'tutar';
}

export function pivotTablosu(t: TFunction, pivot: Pivot, olcu: PivotOlcusu) {
  const yaz = (hucre: { firsat_sayisi: number; toplam_tutar: number }) =>
    olcu === 'tutar' ? tutar(hucre.toplam_tutar) : sayi(hucre.firsat_sayisi);
  return {
    satirBasligi:
      pivot.satir_boyutu === 'kurum'
        ? t('crm:gorunum.pivot.satirBasligiKurum')
        : t('crm:gorunum.pivot.satirBasligiAy'),
    sutunlar: pivot.sutunlar.map((sutun) => sutun.ad),
    satirlar: pivot.satirlar.map((satir) => ({
      kod: satir.kod,
      ad: satir.ad,
      // Hücreler sütun sırasıyla yazılır. Eksik hücre sıfır sayılmaz, boş kalır.
      hucreler: pivot.sutunlar.map((sutun) => {
        const hucre = satir.hucreler.find((h) => h.sutun === sutun.kod);
        return hucre ? yaz(hucre) : '';
      }),
      toplam: yaz(satir),
    })),
    toplamlar: pivot.sutunlar.map((sutun) => {
      const hucre = pivot.sutun_toplamlari.find((h) => h.sutun === sutun.kod);
      return hucre ? yaz(hucre) : '';
    }),
    genelToplam: yaz(pivot),
  };
}

export type PivotTablosu = ReturnType<typeof pivotTablosu>;

/**
 * Ayın günlerini Pazartesi ile başlayan haftalara böler. Ay dışındaki hücre `null` olur.
 * Haftanın gününü sunucu verir. Burada tarih hesabı yapılmaz.
 */
export function haftalaraBol(gunler: readonly TakvimGunu[]): (TakvimGunu | null)[][] {
  const haftalar: (TakvimGunu | null)[][] = [];
  let hafta: (TakvimGunu | null)[] = [];
  for (const gun of gunler) {
    if (hafta.length === 0) hafta = Array.from({ length: gun.hafta_gunu - 1 }, () => null);
    hafta.push(gun);
    if (hafta.length === 7) {
      haftalar.push(hafta);
      hafta = [];
    }
  }
  if (hafta.length > 0) {
    while (hafta.length < 7) hafta.push(null);
    haftalar.push(hafta);
  }
  return haftalar;
}

export function haftaGunuAdi(t: TFunction, gun: number): string {
  switch (gun) {
    case 1:
      return t('crm:gorunum.takvim.gunler.g1');
    case 2:
      return t('crm:gorunum.takvim.gunler.g2');
    case 3:
      return t('crm:gorunum.takvim.gunler.g3');
    case 4:
      return t('crm:gorunum.takvim.gunler.g4');
    case 5:
      return t('crm:gorunum.takvim.gunler.g5');
    case 6:
      return t('crm:gorunum.takvim.gunler.g6');
    default:
      return t('crm:gorunum.takvim.gunler.g7');
  }
}

/** Süreyi yazar. Kısa biçim tablo hücresi içindir. Uzun biçim cümle içindir. */
export function sureMetni(t: TFunction, dakika: number, bicim: 'kisa' | 'uzun'): string {
  const saat = Math.floor(dakika / 60);
  const kalan = dakika % 60;
  if (bicim === 'kisa') {
    if (saat === 0) return t('crm:gorunum.zaman.kisaDakika', { sayi: kalan });
    if (kalan === 0) return t('crm:gorunum.zaman.kisaSaat', { sayi: saat });
    return t('crm:gorunum.zaman.kisaSaatDakika', { saat, dakika: kalan });
  }
  if (saat === 0) return t('crm:gorunum.zaman.dakika', { sayi: kalan });
  if (kalan === 0) return t('crm:gorunum.zaman.saat', { sayi: saat });
  return t('crm:gorunum.zaman.saatDakika', { saat, dakika: kalan });
}

export function zamanTablosu(t: TFunction, cizelge: ZamanCizelgesi) {
  return {
    baslik: t('crm:gorunum.zaman.baslik', { gun: tarih(cizelge.hafta_baslangici) }),
    bos: cizelge.satirlar.length === 0,
    ozet:
      cizelge.toplam_dakika > 0
        ? t('crm:gorunum.zaman.ozet', { sure: sureMetni(t, cizelge.toplam_dakika, 'uzun') })
        : t('crm:gorunum.zaman.ozetYok'),
    gunler: cizelge.gunler.map((gun) => ({
      tarih: gun.tarih,
      ad: haftaGunuAdi(t, gun.hafta_gunu),
      // Ayın günü, baştaki sıfır olmadan.
      gun: String(Number(gun.tarih.slice(8, 10))),
      bugun: gun.bugun,
      toplam: sureMetni(t, gun.toplam_dakika, 'kisa'),
    })),
    satirlar: cizelge.satirlar.map((satir) => ({
      anahtar: `${satir.kayit_turu}:${satir.kayit_kodu}`,
      ad: satir.kayit_adi,
      adres: kayitAdresi(satir.kayit_turu, satir.kayit_kodu),
      hucreler: satir.hucreler.map((hucre) => sureMetni(t, hucre.dakika, 'kisa')),
      toplam: sureMetni(t, satir.toplam_dakika, 'kisa'),
    })),
    genelToplam: sureMetni(t, cizelge.toplam_dakika, 'kisa'),
    onceki: cizelge.onceki_hafta,
    sonraki: cizelge.sonraki_hafta,
  };
}

export type ZamanTablosu = ReturnType<typeof zamanTablosu>;
