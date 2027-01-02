/**
 * Durum seçme ekranının ViewModel kancası.
 *
 * Ekranda bir grup açıktır: sırası gelen grup. Kullanıcı önceki gruplara dönebilir.
 * Sırası gelmeyen grup açılmaz. Durumların adını, açıklamasını ve sorularını sunucu verir.
 * Seçimi `useGorusmeSonucu` notla birlikte kaydeder. Görevi, geçmişi ve haberi sunucu yazar.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import {
  useBosSaatler,
  useDurumKatalogu,
  type Aday,
  type DurumCevaplari,
  type DurumGrubu,
} from '../sorgular';

export type YolGrubu = 'arama' | 'ilgi' | 'tanisma' | 'abonelik';
export const YOL: readonly YolGrubu[] = ['arama', 'ilgi', 'tanisma', 'abonelik'];

interface SecimAni {
  grup: YolGrubu;
  durum: string;
  /** Kişinin baktığı kaydın sürümü. Kayıt sonra değiştiyse sunucu hiçbir şey yazmaz. */
  surum: string;
}

/** Sonraki adımı açan durumun kodu. Kurulum ya da Demo adımında bu durumu katalog `bitirir` ile söyler. */
const ACAN_DURUM = { arama: 'gorusuldu', ilgi: 'ilgileniyor' } as const;

/** Arama sonuçlarının ekrandaki sırası. En sık seçilen başta, "Aranacak" en sondadır. */
const ARAMA_SIRASI = [
  'acmadi',
  'gorusuldu',
  'tekrar-aranacak',
  'ulasilamadi',
  'numara-yanlis',
  'aramayin',
];

/** Katalogdaki yeni bir durum kaybolmaz. Bilinen sonuçların ardına, "Aranacak" durumunun önüne gelir. */
function aramaYeri(kod: string): number {
  if (kod === 'aranacak') return ARAMA_SIRASI.length + 1;
  const yer = ARAMA_SIRASI.indexOf(kod);
  return yer === -1 ? ARAMA_SIRASI.length : yer;
}

export const yolGrubuMu = (kod: string): kod is YolGrubu => YOL.some((g) => g === kod);

/** `etkin` yanlışsa durum listesi istenmez. Yalnız okuyan kullanıcı durum seçmez. */
export function useDurumSecici(aday: Aday, personel: boolean, etkin = true) {
  const { t } = useTranslation();
  const katalog = useDurumKatalogu(etkin);
  const [acik, setAcik] = useState<YolGrubu | null>(null);
  /** Seçim, kişinin o an gördüğü grup ve sürümle durur. Kayıt arkada yenilenince ikisi de değişmez. */
  const [secimAni, setSecimAni] = useState<SecimAni | null>(null);
  const [eskiyen, setEskiyen] = useState<{ durum: string; cevaplar: DurumCevaplari } | null>(null);
  const [cevaplar, setCevaplar] = useState<DurumCevaplari>({});
  const secilen = secimAni?.durum ?? null;

  // Randevunun saati, adayın sorumlusunun boş saatlerinden seçilir.
  const randevuVeriliyor = secilen === 'planlandi';
  const saatler = useBosSaatler(aday.kod, randevuVeriliyor ? cevaplar.tarih : undefined);

  function bosSaatler() {
    if (!randevuVeriliyor) return null;
    let cumle = saatler.data?.cumle ?? t('crm:durumGrubu.saatlerYukleniyor');
    if (!cevaplar.tarih) cumle = t('crm:durumGrubu.onceGun');
    else if (saatler.error) cumle = hataMesaji(saatler.error) ?? t('crm:durum.islemHatasi');
    return { saatler: saatler.data?.saatler ?? [], yukleniyor: saatler.isFetching, cumle };
  }

  const gruplar = (katalog.data?.gruplar ?? []).filter((g): g is DurumGrubu & { kod: YolGrubu } =>
    yolGrubuMu(g.kod),
  );
  const seciliDurum = (kod: YolGrubu) =>
    gruplar.find((g) => g.kod === kod)?.durumlar.find((d) => d.kod === aday[kod]);
  const donustu = aday.durum === 'donustu';
  const aramayin = aday.arama === 'aramayin';

  /** Sıranın olduğu grup. Kayıt kapalıysa kaydı kapatan grup açılır. */
  function siradaki(): YolGrubu {
    if (yolGrubuMu(aday.adim)) return aday.adim;
    if (aday.adim === 'firsat') return 'abonelik';
    return YOL.find((kod) => seciliDurum(kod)?.kapatir) ?? 'arama';
  }
  const sira = siradaki();
  const acikKod = secimAni?.grup ?? acik ?? sira;

  function acilir(kod: YolGrubu): boolean {
    if (aramayin) return kod === 'arama';
    if (donustu) return kod === 'arama' || kod === 'abonelik';
    return YOL.indexOf(kod) <= YOL.indexOf(sira);
  }

  /**
   * Adımı bekleten koşul. Koşullar sunucunun kuralıdır (`durum_gruplari.adim`):
   * İlgi "Görüşüldü" ile, Kurulum "İlgileniyor" ile, Abonelik Kurulumu bitiren durumla açılır.
   * Birden çok koşul eksikse adımı en son açan koşul döner. Kayıtta duran cevap yeniden istenmez.
   */
  function bekleten(hedef: YolGrubu): { onceki: YolGrubu; durum: string } | null {
    const abonelik = seciliDurum('abonelik');
    const kosullar: { onceki: YolGrubu; acar: (d: DurumGrubu['durumlar'][number]) => boolean }[] = [
      { onceki: 'arama', acar: (d) => d.kod === ACAN_DURUM.arama },
      { onceki: 'ilgi', acar: (d) => d.kod === ACAN_DURUM.ilgi },
      { onceki: 'tanisma', acar: (d) => d.bitirir },
    ];
    const eksik = kosullar.slice(0, YOL.indexOf(hedef)).findLast(({ onceki, acar }) => {
      if (onceki === 'tanisma' && abonelik && !abonelik.kapatir) return false;
      const secili = seciliDurum(onceki);
      return !secili || !acar(secili);
    });
    const acan = eksik && gruplar.find((g) => g.kod === eksik.onceki)?.durumlar.find(eksik.acar);
    return eksik && acan ? { onceki: eksik.onceki, durum: acan.ad } : null;
  }

  /**
   * Kilitli bütün adımların açma yolu. Adları katalog verir. Kilit yoksa `null` döner.
   * `giris` yalnız kaydın hâli yolu değiştirdiyse yazar. Sırası gelmeyen adıma ayrı giriş gerekmez.
   */
  function kilitBilgisi(): { giris: string | null; adimlar: string[] } | null {
    if (aramayin && !personel) return { giris: t('crm:durumGrubu.kilitli'), adimlar: [] };
    const adi = (kod: YolGrubu) => gruplar.find((g) => g.kod === kod)?.ad ?? '';
    const adimlar = gruplar
      .filter((g) => !acilir(g.kod))
      .flatMap((g) => {
        const adim = g.ad;
        if (donustu) {
          return g.kod === 'abonelik'
            ? t('crm:durumGrubu.acilmaDisinda', {
                adim,
                onceki: adi('arama'),
                durum: seciliDurum('arama')?.ad ?? '',
              })
            : t('crm:durumGrubu.acilmaz', { adim });
        }
        const kosul = bekleten(g.kod);
        return kosul
          ? t('crm:durumGrubu.acilma', { adim, onceki: adi(kosul.onceki), durum: kosul.durum })
          : [];
      });
    if (adimlar.length === 0) return null;
    let giris: string | null = null;
    if (aramayin && donustu) giris = t('crm:durumGrubu.aranmazDonustu');
    else if (aramayin) giris = t('crm:durumGrubu.aranmaz');
    else if (donustu) giris = t('crm:durumGrubu.donustu');
    return { giris, adimlar };
  }

  const acikGrup = gruplar.find((g) => g.kod === acikKod) ?? null;
  // Fırsata dönüşen adayda Arama grubunda yalnız "Aramayın" seçilir.
  const gorunen = (acikGrup?.durumlar ?? []).filter(
    (d) => !donustu || aramayin || acikKod !== 'arama' || d.kod === 'aramayin',
  );
  const durumlar =
    acikKod === 'arama' ? gorunen.toSorted((a, b) => aramaYeri(a.kod) - aramaYeri(b.kod)) : gorunen;

  function birak() {
    setSecimAni(null);
    setEskiyen(null);
    setCevaplar({});
  }

  return {
    hazir: gruplar.length > 0,
    /** Bu müşterinin kaydını yalnız yönetim yeniden açar. */
    kilitli: aramayin && !personel,
    /** "Aramayın" denen kaydı yeniden açabilir mi? Sunucunun kuralı: `aday_durumu._denetle`. */
    yenidenAcar: personel,
    gruplar: gruplar.map((g) => ({
      kod: g.kod,
      ad: g.ad,
      acik: g.kod === acikKod,
      sirada: g.kod === sira,
      acilir: acilir(g.kod),
      bitti: acilir(g.kod) && YOL.indexOf(g.kod) < YOL.indexOf(sira),
    })),
    kilit: kilitBilgisi(),
    soru: acikGrup?.soru ?? '',
    durumlar,
    kayitli: aday[acikKod],
    /** Kayıtlı durum daha önceki bir aramanın sonucu mu? Kişi yeniden arayınca aynısını seçebilir. */
    kayitliSonuc: acikKod === 'arama' && aday.arama !== 'aranacak',
    secilen: durumlar.find((d) => d.kod === secilen) ?? null,
    eposta:
      katalog.data?.gruplar
        .find((g) => g.kod === 'eposta_durumu')
        ?.durumlar.find((d) => d.kod === aday.eposta_durumu)?.ad ?? null,
    konular: katalog.data?.konular ?? [],
    nedenler: katalog.data?.nedenler ?? [],
    cevaplar,
    bosSaatler: bosSaatler(),
    /** Gün değişince seçilen saat silinir. Yeni günün boş saatleri başkadır. */
    cevapla: (yeni: DurumCevaplari) =>
      setCevaplar((eski) => ({
        ...eski,
        ...(randevuVeriliyor && 'tarih' in yeni ? { saat: undefined } : {}),
        ...yeni,
      })),
    grupAc: (kod: YolGrubu) => {
      birak();
      setAcik(kod);
    },
    durumSec: (kod: string) => {
      birak();
      if (kod === secilen) return;
      setSecimAni({ grup: acikKod, durum: kod, surum: aday.surum });
      setAcik(acikKod);
      // Kişi aynı durumu yeniden seçerse verdiği cevapları yeniden yazmaz.
      if (eskiyen?.durum === kod) setCevaplar(eskiyen.cevaplar);
    },
    /** Kaydedilecek seçim. Durum seçilmediyse boştur. */
    secim: secimAni ? { ...secimAni, cevaplar } : null,
    /** Kayıt bu sırada değişti. Seçim kalkar, kişi güncel durumu görür ve yeniden seçer. */
    eskidi: () => {
      birak();
      setAcik(null);
      if (secilen) setEskiyen({ durum: secilen, cevaplar });
    },
    /** Kayıttan sonra seçim silinir ve sırası gelen grup açılır. */
    sifirla: () => {
      birak();
      setAcik(null);
    },
  };
}

export type DurumSeciciModeli = ReturnType<typeof useDurumSecici>;
