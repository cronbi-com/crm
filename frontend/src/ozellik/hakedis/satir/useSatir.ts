import { useTranslation } from 'react-i18next';
import { ApiHatasi, type Sema } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { ay as ayAdi, gecerliAyMi, tarih } from '@/uygulama/bicim';
import { useHakedisAciklamasiSorgusu, useHakedisAyiSorgusu } from '../model';
import { katkiCumlesi } from '../parcalar/sozler';

/**
 * "Bu tutar neden bu kadar?" ekranının görünüm modeli.
 *
 * Önce ay verisinde satırı numarasıyla bulur. Sonra sunucunun hesap izini alır.
 * Bu dosya tutar hesaplamaz. Cümleleri çeviri kalıplarıyla kurar.
 * İz cümleleri sunucunun yazdığı gibi kalır.
 * Yönetim ekibi ortaksız adreste aynı numaralı birden çok satır görürse ortak seçer.
 * Yönetim ekibi için cümleler ortağın adıyla kurulur.
 */

export interface SatirGirdisi {
  /** Adresteki ay, örneğin "2026-11". */
  ay?: string;
  /** Adresteki satır numarası. Ay içinde ve ortak içinde verilir. */
  no?: string;
  /** Yönetim ekibi için ortak kodu. Adresin `?ortak=` kısmından gelir. */
  ortak?: string;
}

export interface SatirBaglantisi {
  metin: string;
  yol: string;
  arama?: { ortak: string };
}

export interface IlgiliSatirBilgisi {
  tur: 'geri_alma' | 'duzeltme';
  baslik: string;
  cumle: string;
  baglanti: SatirBaglantisi | null;
}

export interface SonrakiSatirBilgisi {
  baslik: string;
  baglanti: SatirBaglantisi;
}

export interface KaynakBilgisi {
  baslik: string;
  cumle: string;
  numaraCumlesi: string;
  odemeTutari: number;
  odemeKalibi: string;
  tarihCumlesi: string;
  /** Sunucunun izi katkıyı zaten söylüyorsa boştur. */
  katkiCumlesi: string | null;
  donemCumlesi: string;
}

export interface SatirIcerigi {
  /** Satırın sunucudaki kimliği. Asistana bu kimlik gider. */
  kimlik: string;
  no: number;
  /** Yalnız yönetim ekibi için dolar. */
  ortakAdi: string | null;
  tutar: number;
  tutarKalibi: string;
  dususCumlesi: string | null;
  /** Yalnız yönetim ekibi için. Satırın hangi ortağa ait olduğunu söyler. */
  ortakCumlesi: string | null;
  musteriCumlesi: string;
  tarihCumlesi: string;
  izBasligi: string;
  adimlar: Array<{ blok: string; aciklama: string }>;
  surumCumlesi: string;
  surumAciklamasi: string;
  kaynak: KaynakBilgisi;
  ilgili: IlgiliSatirBilgisi | null;
  sonraki: SonrakiSatirBilgisi | null;
}

export type SatirDurumu = 'yukleniyor' | 'hata' | 'bulunamadi' | 'ortakSecin' | 'hazir';

export interface SatirModeli {
  durum: SatirDurumu;
  geri: SatirBaglantisi;
  icerik: SatirIcerigi | null;
  /** Durum `ortakSecin` iken her ortağın satırına giden bağlantı. */
  ortakSecenekleri: SatirBaglantisi[];
  tekrarDene: () => void;
}

const SATIR_NO = /^[1-9]\d{0,8}$/;

function arama(ortak: string | undefined): { arama?: { ortak: string } } {
  return ortak ? { arama: { ortak } } : {};
}

function satirYolu(ay: string, no: number): string {
  return `/hakedis/${ay}/satir/${String(no)}`;
}

export function useSatir({ ay, no, ortak }: SatirGirdisi): SatirModeli {
  const { t } = useTranslation();
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const ayGecerli = typeof ay === 'string' && gecerliAyMi(ay);
  const noGecerli = typeof no === 'string' && SATIR_NO.test(no);
  const sorgulanacakAy = ayGecerli ? ay : '';
  const satirNo = noGecerli ? Number(no) : 0;

  const ayAdresi = ayGecerli ? `/hakedis/${sorgulanacakAy}` : '/hakedis';
  const geri: SatirBaglantisi = ayGecerli
    ? {
        metin: t('hakedis:satir.geriDon', { ay: ayAdi(sorgulanacakAy) }),
        yol: ayAdresi,
        ...arama(ortak),
      }
    : { metin: t('hakedis:satir.aylaraDon'), yol: '/hakedis' };

  // Adres geçersizse istek atılmaz.
  const aySorgusu = useHakedisAyiSorgusu(sorgulanacakAy, ortak, ayGecerli && noGecerli);
  const satirlar = ayGecerli && noGecerli ? (aySorgusu.data?.satirlar ?? []) : [];
  const eslesenler = satirlar.filter((s) => s.no === satirNo);
  // Ortaksız adreste birden çok eşleşme varsa satır seçilmez. Kullanıcı ortağı seçer.
  const bulunan = eslesenler.length === 1 || ortak ? (eslesenler[0] ?? null) : null;
  const aciklamaSorgusu = useHakedisAciklamasiSorgusu(bulunan?.id ?? null);

  const tekrarDene = () => {
    void aySorgusu.refetch();
    if (bulunan) void aciklamaSorgusu.refetch();
  };

  const sonuc = (
    durum: SatirDurumu,
    icerik: SatirIcerigi | null = null,
    ortakSecenekleri: SatirBaglantisi[] = [],
  ): SatirModeli => ({ durum, geri, icerik, ortakSecenekleri, tekrarDene });

  if (!ayGecerli || !noGecerli) return sonuc('bulunamadi');
  if (aySorgusu.isPending) return sonuc('yukleniyor');
  if (aySorgusu.isError) return sonuc('hata');
  if (eslesenler.length > 1 && !ortak) {
    const secenekler = [...eslesenler]
      .sort((a, b) => a.ortak_adi.localeCompare(b.ortak_adi, 'tr-TR'))
      .map((s) => ({
        metin: s.ortak_adi,
        yol: satirYolu(sorgulanacakAy, satirNo),
        arama: { ortak: s.ortak_kodu },
      }));
    return sonuc('ortakSecin', null, secenekler);
  }
  if (!bulunan) return sonuc('bulunamadi');
  if (aciklamaSorgusu.isPending || oturumYukleniyor) return sonuc('yukleniyor');
  if (aciklamaSorgusu.isError) {
    const hata = aciklamaSorgusu.error;
    return sonuc(hata instanceof ApiHatasi && hata.durum === 404 ? 'bulunamadi' : 'hata');
  }

  const satir = aciklamaSorgusu.data.satir;
  // Personel ortaksız açtıysa ay verisinde birden çok ortak olabilir.
  // Bağlantılar doğru satıra gitsin diye satırın ortağı adrese eklenir.
  const cokOrtakli = new Set(satirlar.map((s) => s.ortak_kodu)).size > 1;
  const baglantiOrtagi = ortak ?? (cokOrtakli ? satir.ortak_kodu : undefined);

  const adimlar = [...aciklamaSorgusu.data.iz]
    .sort((a, b) => a.sira - b.sira)
    .map((a) => ({ blok: a.blok, aciklama: a.aciklama }));
  const ad = { ortak: satir.ortak_adi };
  let dususCumlesi: string | null = null;
  if (satir.satir_turu === 'geri_alma') {
    dususCumlesi = personel ? t('hakedis:satir.dususPersonel', ad) : t('hakedis:satir.dusus');
  }
  let katki: string | null;
  if (personel) {
    katki =
      satir.katki === 'tanistir'
        ? t('hakedis:satir.kaynak.katkiPersonel.tanistir', ad)
        : t('hakedis:satir.kaynak.katkiPersonel.kapatir', ad);
  } else {
    const cumle = katkiCumlesi(t, satir.katki);
    katki = adimlar.some((a) => a.aciklama.includes(cumle)) ? null : cumle;
  }

  const icerik: SatirIcerigi = {
    kimlik: satir.id,
    no: satir.no,
    ortakAdi: personel ? satir.ortak_adi : null,
    tutar: satir.hakedis,
    tutarKalibi: tutarKalibi(t, satir.satir_turu, personel ? satir.ortak_adi : null),
    dususCumlesi,
    ortakCumlesi: personel ? t('hakedis:satir.ortak', ad) : null,
    musteriCumlesi: t('hakedis:satir.musteri', { musteri: satir.musteri_adi }),
    tarihCumlesi: t('hakedis:satir.tarih', { tarih: tarih(satir.tarih) }),
    izBasligi: t('hakedis:satir.izBasligi'),
    adimlar,
    surumCumlesi: t('hakedis:satir.surum', { surum: satir.kural_surumu }),
    surumAciklamasi: t('hakedis:satir.surumAciklamasi'),
    kaynak: {
      baslik: t('hakedis:satir.kaynak.baslik'),
      cumle:
        satir.satir_turu === 'geri_alma'
          ? t('hakedis:satir.kaynak.iade', { musteri: satir.musteri_adi })
          : t('hakedis:satir.kaynak.odeme', { musteri: satir.musteri_adi }),
      numaraCumlesi: t('hakedis:satir.kaynak.numara', { kimlik: satir.odeme_kimligi }),
      odemeTutari: satir.odeme_tutari,
      odemeKalibi: t('hakedis:satir.kaynak.tutar'),
      tarihCumlesi: t('hakedis:satir.kaynak.tarih', { tarih: tarih(satir.tarih) }),
      katkiCumlesi: katki,
      donemCumlesi: donemCumlesi(t, satir.donem),
    },
    ilgili: ilgiliBilgisi(t, satir, sorgulanacakAy, baglantiOrtagi),
    sonraki: sonrakiBilgisi(t, satir, satirlar, baglantiOrtagi),
  };
  return sonuc('hazir', icerik);
}

type Ceviri = ReturnType<typeof useTranslation>['t'];

function donemCumlesi(t: Ceviri, donem: Sema<'Donem'>): string {
  switch (donem) {
    case 'ilk_12_ay':
      return t('hakedis:satir.kaynak.donem.ilk_12_ay');
    case '2_yil':
      return t('hakedis:satir.kaynak.donem.2_yil');
    case '3_yil':
      return t('hakedis:satir.kaynak.donem.3_yil');
    case '4_yil':
      return t('hakedis:satir.kaynak.donem.4_yil');
  }
}

/** Kalıptaki `{{tutar}}` yeri korunur. TutarCumlesi bu yeri doldurur. */
function tutarKalibi(t: Ceviri, tur: Sema<'SatirTuru'>, ortakAdi: string | null): string {
  switch (tur) {
    case 'hakedis':
      return ortakAdi
        ? t('hakedis:satir.tutar.hakedisPersonel', {
            ortak: ortakAdi,
            tutar: '{{tutar}}',
            interpolation: { escapeValue: false },
          })
        : t('hakedis:satir.tutar.hakedis');
    case 'duzeltme':
      return t('hakedis:satir.tutar.duzeltme');
    case 'geri_alma':
      return t('hakedis:satir.tutar.geriAlma');
  }
}

function ilgiliBilgisi(
  t: Ceviri,
  satir: Sema<'HakedisSatiri'>,
  buAy: string,
  ortak: string | undefined,
): IlgiliSatirBilgisi | null {
  if (satir.satir_turu === 'hakedis') return null;
  const geriAlma = satir.satir_turu === 'geri_alma';
  const tur = geriAlma ? 'geri_alma' : 'duzeltme';
  const baslik = geriAlma
    ? t('hakedis:satir.ilgili.geriAlmaBaslik')
    : t('hakedis:satir.ilgili.duzeltmeBaslik');
  const eski = satir.ilgili_satir;
  if (!eski) {
    const cumle = geriAlma
      ? t('hakedis:satir.ilgili.geriAlmaBilinmiyor')
      : t('hakedis:satir.ilgili.duzeltmeBilinmiyor');
    return { tur, baslik, cumle, baglanti: null };
  }
  const ayni = eski.ay === buAy;
  const degerler = { no: eski.no, ay: ayAdi(eski.ay) };
  let cumle: string;
  if (geriAlma) {
    cumle = ayni
      ? t('hakedis:satir.ilgili.geriAlmaAyni', degerler)
      : t('hakedis:satir.ilgili.geriAlmaBaska', degerler);
  } else {
    cumle = ayni
      ? t('hakedis:satir.ilgili.duzeltmeAyni', degerler)
      : t('hakedis:satir.ilgili.duzeltmeBaska', degerler);
  }
  return {
    tur,
    baslik,
    cumle,
    baglanti: {
      metin: t('hakedis:satir.ilgili.eskiSatiriGorun', { no: eski.no }),
      yol: satirYolu(eski.ay, eski.no),
      ...arama(ortak),
    },
  };
}

function sonrakiBilgisi(
  t: Ceviri,
  satir: Sema<'HakedisSatiri'>,
  satirlar: Sema<'HakedisSatiri'>[],
  ortak: string | undefined,
): SonrakiSatirBilgisi | null {
  const sonraki = satirlar.find((s) => s.ilgili_satir?.id === satir.id && s.id !== satir.id);
  if (!sonraki) return null;
  const geriAlma = sonraki.satir_turu === 'geri_alma';
  return {
    baslik: geriAlma
      ? t('hakedis:satir.sonraki.geriAlindi')
      : t('hakedis:satir.sonraki.duzeltildi'),
    baglanti: {
      metin: geriAlma
        ? t('hakedis:satir.sonraki.geriAlmaGorun')
        : t('hakedis:satir.sonraki.duzeltmeGorun'),
      yol: satirYolu(sonraki.ay, sonraki.no),
      ...arama(ortak),
    },
  };
}
