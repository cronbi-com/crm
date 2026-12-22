/**
 * Blok ve tür tablosunun ViewModel kancası.
 *
 * Sunucunun tablosunu kartlara çevirir. İki türü blok blok karşılaştırır.
 * Hesap yapılmaz. Yalnız sunucunun hücreleri sayılır ve yan yana konur.
 */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import { ekranDurumu, surumAdresi, type EkranDurumu } from './parcalar/surumListesi/ekranDurumu';
import { surumEtiketi, type SurumEtiketi } from './parcalar/surumListesi/surumBilgisi';
import {
  useKuralMatrisi,
  type KademeTablosu,
  type KuralMatrisi,
  type KuralMatrisiTuru,
} from './sorgular';

export interface MatrisBlogu {
  tur: string;
  ad: string;
  gorev: string;
  uygulanir: boolean;
  aciklama: string | null;
}

export interface TurKarti {
  kod: string;
  ad: string;
  turAdresi: string;
  /** Geçerli sürümün adresi. Sürüm yoksa boştur. */
  surumAdresi: string | null;
  surumAdi: string | null;
  surumEtiketi: SurumEtiketi | null;
  blokCumlesi: string;
  uygulananlar: MatrisBlogu[];
  uygulanmayanlar: MatrisBlogu[];
  /** Bütün bloklar, sunucunun tablo sırasıyla. Matris tablosu bu sırayı kullanır. */
  bloklar: MatrisBlogu[];
  kademeler: KademeTablosu[];
}

export interface KarsilastirmaSatiri {
  tur: string;
  ad: string;
  gorev: string;
  sol: { uygulanir: boolean; aciklama: string | null };
  sag: { uygulanir: boolean; aciklama: string | null };
  /** İki türde blok aynı anlatımla varsa doğrudur. */
  ayni: boolean;
}

export interface Karsilastirma {
  sol: TurKarti;
  sag: TurKarti;
  ozetCumlesi: string;
  satirlar: KarsilastirmaSatiri[];
  /** İki türde de olmayan blok sayısı. */
  ikisindeYokCumlesi: string | null;
}

function blokListesi(matris: KuralMatrisi, tur: KuralMatrisiTuru): MatrisBlogu[] {
  return matris.bloklar.map((b) => {
    const hucre = tur.bloklar.find((h) => h.tur === b.tur);
    return {
      tur: b.tur,
      ad: b.ad,
      gorev: b.gorev,
      uygulanir: hucre?.uygulanir === true,
      aciklama: hucre?.aciklama ?? null,
    };
  });
}

export function turKarti(t: TFunction, matris: KuralMatrisi, tur: KuralMatrisiTuru): TurKarti {
  const bloklar = blokListesi(matris, tur);
  const uygulananlar = bloklar.filter((b) => b.uygulanir);
  return {
    kod: tur.kod,
    ad: tur.ad,
    turAdresi: `/yonetim/turler/${tur.kod}`,
    surumAdresi: tur.surum === null ? null : surumAdresi(tur.kod, tur.surum),
    surumAdi: tur.surum === null ? null : t('yonetim-turler:surum.ad', { surum: tur.surum }),
    surumEtiketi: tur.surum_durumu === null ? null : surumEtiketi(tur.surum_durumu, t),
    blokCumlesi:
      uygulananlar.length === 0
        ? t('yonetim-turler:matris.blokYok')
        : t('yonetim-turler:matris.blokSayisi', {
            sayi: sayi(uygulananlar.length),
            toplam: sayi(bloklar.length),
          }),
    uygulananlar,
    uygulanmayanlar: bloklar.filter((b) => !b.uygulanir),
    bloklar,
    kademeler: tur.kademeler,
  };
}

function karsilastir(
  t: TFunction,
  matris: KuralMatrisi,
  sol: KuralMatrisiTuru,
  sag: KuralMatrisiTuru,
): Karsilastirma {
  const solBloklar = blokListesi(matris, sol);
  const sagBloklar = blokListesi(matris, sag);
  const hepsi: KarsilastirmaSatiri[] = solBloklar.map((b, i) => {
    const karsi = sagBloklar[i] ?? { uygulanir: false, aciklama: null };
    return {
      tur: b.tur,
      ad: b.ad,
      gorev: b.gorev,
      sol: { uygulanir: b.uygulanir, aciklama: b.aciklama },
      sag: { uygulanir: karsi.uygulanir, aciklama: karsi.aciklama },
      ayni: b.uygulanir && karsi.uygulanir && b.aciklama === karsi.aciklama,
    };
  });
  const satirlar = hepsi.filter((s) => s.sol.uygulanir || s.sag.uygulanir);
  const ayniSayisi = satirlar.filter((s) => s.ayni).length;
  const ikisindeYok = hepsi.length - satirlar.length;
  return {
    sol: turKarti(t, matris, sol),
    sag: turKarti(t, matris, sag),
    ozetCumlesi: t('yonetim-turler:karsilastirma.ozet', {
      ayni: sayi(ayniSayisi),
      farkli: sayi(satirlar.length - ayniSayisi),
    }),
    satirlar,
    ikisindeYokCumlesi:
      ikisindeYok > 0
        ? t('yonetim-turler:karsilastirma.ikisindeYok', { sayi: sayi(ikisindeYok) })
        : null,
  };
}

export interface TurMatrisiGorunumu {
  durum: EkranDurumu;
  kartlar: TurKarti[];
  /** Matrisin satırları: bloğun türü, adı ve görevi. Sunucunun sırasıyla. */
  matrisBloklari: { tur: string; ad: string; gorev: string }[];
  secenekler: { value: string; label: string }[];
  karsilastirma: Karsilastirma | null;
  /** Adresteki seçim geçersizse kullanılan türler. */
  secili: { sol: string; sag: string } | null;
}

/**
 * Tablo ekranının ViewModel kancası.
 * `sol` ve `sag` adresteki tür kodlarıdır. Geçersizse ilk iki tür seçilir.
 */
export function useTurMatrisi({
  sol,
  sag,
}: {
  sol?: string | undefined;
  sag?: string | undefined;
} = {}): TurMatrisiGorunumu {
  const { t } = useTranslation();
  const sorgu = useKuralMatrisi();
  const durum = ekranDurumu([sorgu]);
  const matris = sorgu.data;
  if (!matris) {
    return {
      durum,
      kartlar: [],
      matrisBloklari: [],
      secenekler: [],
      karsilastirma: null,
      secili: null,
    };
  }
  const turler = matris.turler;
  const bul = (kod: string | undefined) => turler.find((x) => x.kod === kod);
  const solTur = bul(sol) ?? turler[0];
  const sagTur = bul(sag) ?? turler.find((x) => x !== solTur) ?? solTur;
  return {
    durum,
    kartlar: turler.map((tur) => turKarti(t, matris, tur)),
    matrisBloklari: matris.bloklar.map((b) => ({ tur: b.tur, ad: b.ad, gorev: b.gorev })),
    secenekler: turler.map((tur) => ({ value: tur.kod, label: tur.ad })),
    karsilastirma: solTur && sagTur ? karsilastir(t, matris, solTur, sagTur) : null,
    secili: solTur && sagTur ? { sol: solTur.kod, sag: sagTur.kod } : null,
  };
}
