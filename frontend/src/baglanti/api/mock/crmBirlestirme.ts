/**
 * Mükerrer kayıtlar: tarama, iki kaydı karşılaştırma ve birleştirme. Kurallar backend ile aynıdır.
 *
 * - Adayda ve kişide aynı telefon ya da aynı e-posta yeter. Adayda aynı ad ve aynı kurum da yeter.
 * - Kullanıcı seçmezse kalan kaydın değeri kalır. O değer boşsa silinen kaydın değeri yazılır.
 * - Fırsata dönüşen aday silinmez. İki aday da dönüştüyse adaylar birleşmez.
 */
import { bolgeleriBirlestir, bolgeOku, type Bolge } from './crmBolge';
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  adayGruplari,
  bildirimEkle,
  birlestirenBaglami,
  crmDeposu,
  denetimYaz,
  etkinOzelAlanlar,
  gorunenAd,
  govdeOku,
  kurumBul,
  ozelDegerMetni,
  sade,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { KAYNAK_ADLARI, type AdayKaydi, type KisiKaydi, type KurumKaydi } from './crmVeri';
import { sayfala, sayfaOku, telefonRakamlari } from './crmSayfalama';
import { durumEtiketi, huniAdimi, konuBul, nedenBul } from './durumGruplari';
import { ornekProje } from './oturumDurumu';
import { fark } from './crmDenetimDegerleri';
import type { Sema } from './tipler';
import { ortakHaritasi } from './veri';
import {
  API,
  baglamAl,
  gorebilir,
  hata,
  HATALAR,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';

type Tur = Sema<'CrmMukerrerTuru'>;
export type Kayit =
  | { tur: 'aday'; satir: AdayKaydi }
  | { tur: 'kisi'; satir: KisiKaydi }
  | { tur: 'kurum'; satir: KurumKaydi };
type AlanBilgisi = Sema<'CrmKarsilastirmaAlani'>;
/** Karşılaştırılan alan ve seçilen değeri kalan kayda yazan işlev. */
export type Alan = AlanBilgisi & {
  yaz: () => void;
  yazBirlesen?: () => void;
  /** Kullanıcı bu bilgiyi formda sildi, benzer kayıtta aynısı var. Bir taraf boş olsa da sorulur. */
  sorulur?: boolean;
};

const TURLER: readonly Tur[] = ['aday', 'kisi', 'kurum'];
const TUR_ADLARI: Record<Tur, string> = { aday: 'aday', kisi: 'kişi', kurum: 'kurum' };
const NEDENLER: Record<Tur, string> = {
  aday: 'Bu adayların telefonu, e-postası ya da adı ve kurumu aynı.',
  kisi: 'Bu kişilerin e-postası ya da telefonu aynı.',
  kurum: 'Bu kurumların adı aynı.',
};
const GRUP_SINIRI = 10;
const EN_KISA_TELEFON = 7;
const HUNI_SIRASI = ['aday', 'gorusuldu', 'ilgileniyor', 'tanisma', 'ucretli'];
const EPOSTA_SIRASI = ['gonderilmedi', 'ulasmadi', 'gonderildi', 'yanit-geldi'];

const turMu = (deger: unknown): deger is Tur => TURLER.some((tur) => tur === deger);
export const kodSirasi = (x: string, y: string) => x.length - y.length || x.localeCompare(y);
export const surumu = (k: Kayit) => k.satir.surum ?? '1';
export const donustu = (k: Kayit) => k.tur === 'aday' && k.satir.durum === 'donustu';
const sorumluAdi = (kod: string) => ortakHaritasi.get(kod)?.ad ?? null;

export function kayitlar(b: Baglam, tur: Tur): Kayit[] {
  const depo = crmDeposu();
  const okuyucular: Record<Tur, () => Kayit[]> = {
    aday: () => depo.adaylar.map((satir) => ({ tur: 'aday', satir })),
    kisi: () => depo.kisiler.map((satir) => ({ tur: 'kisi', satir })),
    kurum: () => depo.kurumlar.map((satir) => ({ tur: 'kurum', satir })),
  };
  return okuyucular[tur]().filter((k) => gorebilir(b, k.satir.sahip_kodu));
}

// --- Tarama --------------------------------------------------------------------------

/** Kaydı benzerine bağlayan değerler. Bir değeri ortak olan iki kayıt aynı gruptadır. */
function anahtarlar(k: Kayit): string[] {
  if (k.tur === 'kurum') return [`ad:${sade(k.satir.ad)}`];
  const telefon = telefonRakamlari(k.satir.telefon);
  return [
    ...(k.satir.eposta ? [`eposta:${sade(k.satir.eposta)}`] : []),
    ...(telefon.length >= EN_KISA_TELEFON ? [`telefon:${telefon}`] : []),
    ...(k.tur === 'aday' && k.satir.kurum_adi
      ? [`ad:${sade(k.satir.ad)}|${sade(k.satir.kurum_adi)}`]
      : []),
  ];
}

/** Ortak değeri olan kayıtları gruplar. Bir kayıt iki grubu bağlıyorsa gruplar birleşir. */
function grupla(liste: readonly Kayit[]): Kayit[][] {
  let gruplar: { anahtarlar: Set<string>; kayitlar: Kayit[] }[] = [];
  for (const kayit of liste) {
    const yeni = { anahtarlar: new Set(anahtarlar(kayit)), kayitlar: [kayit] };
    const bagli = gruplar.filter((g) => [...yeni.anahtarlar].some((a) => g.anahtarlar.has(a)));
    for (const g of bagli) {
      g.anahtarlar.forEach((a) => yeni.anahtarlar.add(a));
      yeni.kayitlar.push(...g.kayitlar);
    }
    gruplar = [...gruplar.filter((g) => !bagli.includes(g)), yeni];
  }
  return gruplar
    .filter((g) => g.kayitlar.length > 1)
    .map((g) => g.kayitlar.sort((x, y) => kodSirasi(x.satir.kod, y.satir.kod)))
    .sort((x, y) => kodSirasi(x[0]?.satir.kod ?? '', y[0]?.satir.kod ?? ''));
}

function kurumAdi(b: Baglam, k: Kayit): string | null {
  if (k.tur === 'aday') return k.satir.kurum_adi || null;
  return k.tur === 'kisi' ? gorunenAd(b, kurumBul(k.satir.kurum_kodu)) : null;
}

function grupKaydi(b: Baglam, k: Kayit): Sema<'CrmMukerrerGrupKaydi'> {
  const kurum = kurumAdi(b, k);
  return {
    kayit_turu: k.tur,
    kayit_kodu: k.satir.kod,
    ad: k.satir.ad,
    aciklama:
      k.tur === 'kurum'
        ? `${k.satir.sehir}, ${k.satir.sektor}`
        : (kurum ?? 'Kurumu kayıtlı değil.'),
    telefon: k.tur === 'kurum' ? null : k.satir.telefon,
    eposta: k.tur === 'kurum' ? null : k.satir.eposta,
    kurum_adi: kurum,
    sorumlu_adi: sorumluAdi(k.satir.sahip_kodu),
  };
}

function grupYaniti(b: Baglam, tur: Tur, grup: readonly Kayit[]): Sema<'CrmMukerrerGrubu'> {
  const gorunen = grup.slice(0, GRUP_SINIRI);
  return {
    kimlik: `${tur}-${gorunen.map((k) => k.satir.kod).join('-')}`,
    kayit_turu: tur,
    neden: NEDENLER[tur],
    kayit_sayisi: grup.length,
    kayitlar: gorunen.map((k) => grupKaydi(b, k)),
  };
}

// --- Karşılaştırma ---------------------------------------------------------------------

/** Adayın durumunun açtığı açık işler. Müşterinin randevusu bu listede yoktur. */
function durumIsleri(k: Kayit) {
  // Randevu verilmişse durumun açtığı iş randevunun kendisidir.
  if (k.tur !== 'aday' || adayGruplari(k.satir).tanisma === 'planlandi') return [];
  return crmDeposu().gorevler.filter(
    (g) =>
      g.kayit_turu === 'aday' &&
      g.kayit_kodu === k.satir.kod &&
      g.durum_gorevi &&
      g.durum === 'acik',
  );
}

function bagliSayilari(k: Kayit): Sema<'CrmKarsilastirilanKayit'>['baglilar'] {
  const depo = crmDeposu();
  const { kod } = k.satir;
  const say = (liste: readonly { kayit_turu: string; kayit_kodu: string }[]) =>
    liste.filter((x) => x.kayit_turu === k.tur && x.kayit_kodu === kod).length;
  const firsat = depo.firsatlar.filter((f) =>
    k.tur === 'kisi' ? f.kisi_kodu === kod : k.tur === 'kurum' && f.kurum_kodu === kod,
  ).length;
  const kisi = k.tur === 'kurum' ? depo.kisiler.filter((x) => x.kurum_kodu === kod).length : 0;
  const sayilar = [
    { ad: 'not', sayi: say(depo.notlar) },
    { ad: 'gorev', sayi: say(depo.gorevler) },
    { ad: 'dosya', sayi: say(depo.ekler) },
    { ad: 'gecmis', sayi: say(depo.hareketler) },
    { ad: 'firsat', sayi: firsat },
    { ad: 'kisi', sayi: kisi },
    { ad: 'talep', sayi: depo.talepler.filter((t) => t[`${k.tur}_kodu`] === kod).length },
  ] as const;
  return sayilar.filter((x) => x.sayi > 0);
}

/** Satışta daha ileride olan aday. Biri kapalıysa ya da ikisi aynı adımdaysa öneri yoktur. */
function ileriKod(iki: readonly AdayKaydi[]): string | null {
  const [bir, ikinci] = iki.map((a) => {
    const g = adayGruplari(a);
    if (g.adim === 'kapali') return null;
    return HUNI_SIRASI.indexOf(huniAdimi(ornekProje(), g)) * 2 + Number(g.tanisma === 'planlandi');
  });
  if (bir == null || ikinci == null || bir === ikinci) return null;
  return iki[bir > ikinci ? 0 : 1]?.kod ?? null;
}

function durumMetni(a: AdayKaydi): string {
  const g = adayGruplari(a);
  const neden = nedenBul(ornekProje(), g.neden)?.ad;
  return neden ? `${durumEtiketi(g)} (${neden})` : durumEtiketi(g);
}

/** Durumun seçimi: dönüşen aday önce gelir, sonra "Aramayın" diyen müşteri. */
function durumKurali(iki: readonly AdayKaydi[]): Partial<AlanBilgisi> {
  const donusen = iki.find((a) => a.durum === 'donustu');
  if (donusen) {
    return { zorunlu_kod: donusen.kod, aciklama: 'Fırsata dönüşen adayın durumu değişmez.' };
  }
  const aramayin = iki.find((a) => adayGruplari(a).arama === 'aramayin');
  if (!aramayin) return { onerilen_kod: ileriKod(iki) };
  return {
    zorunlu_kod: aramayin.kod,
    aciklama: 'Bu müşteri aranmak istemiyor. Bu durum her zaman kalır.',
  };
}

/** İki kaydın alanları. `kalan` verilirse alanın `yaz` işlevi `silinen` kaydın değerini ona yazar. */
export function alanlar(b: Baglam, silinen: Kayit, kalan: Kayit): Alan[] {
  const liste: Alan[] = [];
  function ekle<T>(
    kod: string,
    ad: string,
    satirlar: readonly [silinen: T, kalan: T],
    oku: (satir: T) => string | null,
    yaz: (hedef: T, secilen: T) => void,
    ek: Partial<Alan> = {},
  ) {
    const degerler = satirlar.map((satir) => oku(satir) || null);
    if (degerler.every((d) => d === null)) return;
    liste.push({
      kod,
      ad,
      degerler,
      yalniz_kalan: false,
      zorunlu_kod: null,
      onerilen_kod: null,
      birlesen: null,
      aciklama: null,
      ...ek,
      yaz: () => {
        yaz(satirlar[1], satirlar[0]);
      },
    });
  }
  /** Değeri olduğu gibi ekranda yazan ve olduğu gibi kopyalanan alan. */
  function duz<K extends string>(
    kod: K,
    ad: string,
    satirlar: readonly [Record<K, string | null>, Record<K, string | null>],
  ) {
    ekle(
      kod,
      ad,
      satirlar,
      (k) => k[kod],
      (h, s) => {
        h[kod] = s[kod];
      },
    );
  }
  /** Üç alan tek bilgidir. Yoksa bir kaydın ilçesi öteki kaydın şehrine yazılabilirdi. */
  function bolge<K extends { kod: string; sehir?: string | null }>(iki: readonly [K, K]) {
    // Yazılmamış şehir "Belirtilmedi" görünür. O söz bilgi sayılmaz.
    const yeri = (k: K) =>
      bolgeOku({ ...k, sehir: k.sehir === 'Belirtilmedi' ? null : (k.sehir ?? null) });
    const metni = (yer: Bolge) => Object.values(yer).filter(Boolean).join(', ') || null;
    const birlesen = bolgeleriBirlestir(yeri(iki[0]), yeri(iki[1]));
    const metin = birlesen && metni(birlesen);
    ekle(
      'sehir',
      'Bölge',
      iki,
      (k) => metni(yeri(k)),
      (h, s) => {
        Object.assign(h, { ...bolgeOku(s), sehir: s.sehir });
      },
      {
        onerilen_kod: iki.find((k) => metin && metni(yeri(k)) === metin)?.kod ?? null,
        birlesen: metin,
        yazBirlesen: () => {
          Object.assign(iki[1], birlesen);
        },
      },
    );
  }
  const sorumlu = () => {
    ekle(
      'sorumlu',
      'Sorumlu',
      [silinen.satir, kalan.satir],
      (k) => sorumluAdi(k.sahip_kodu),
      (h, s) => {
        h.sahip_kodu = s.sahip_kodu;
      },
      b.personel
        ? {}
        : {
            yalniz_kalan: true,
            aciklama: 'Kalan kaydın sorumlusu değişmez. Sorumluyu yönetim değiştirir.',
          },
    );
  };

  if (silinen.tur === 'aday' && kalan.tur === 'aday') {
    const iki = [silinen.satir, kalan.satir] as const;
    duz('ad', 'Ad', iki);
    duz('telefon', 'Telefon', iki);
    duz('eposta', 'E-posta', iki);
    ekle(
      'kurum',
      'Kurum',
      iki,
      (k) => k.kurum_adi,
      (h, s) => {
        h.kurum_adi = s.kurum_adi;
      },
    );
    sorumlu();
    ekle(
      'durum',
      'Durum',
      iki,
      durumMetni,
      (h, s) => {
        const { arama, ilgi, tanisma, abonelik, neden } = adayGruplari(s);
        h.durum = s.durum;
        h.gruplar = { ...h.gruplar, arama, ilgi, tanisma, abonelik, neden };
      },
      durumKurali(iki),
    );
    ekle(
      'konu',
      'Müşterinin ilgilendiği konu',
      iki,
      (k) => konuBul(ornekProje(), adayGruplari(k).konu)?.ad ?? null,
      (h, s) => {
        h.gruplar = { ...h.gruplar, konu: adayGruplari(s).konu };
      },
    );
    ekle(
      'kaynak',
      'Kaynak',
      iki,
      (k) => KAYNAK_ADLARI[k.kaynak],
      (h, s) => {
        h.kaynak = s.kaynak;
      },
    );
    duz('ihtiyac', 'İhtiyaç', iki);
    bolge(iki);
    ekle(
      'job-title',
      'Unvan',
      iki,
      (k) => k.unvan ?? null,
      (h, s) => {
        h.unvan = s.unvan;
      },
    );
  } else if (silinen.tur === 'kisi' && kalan.tur === 'kisi') {
    const iki = [silinen.satir, kalan.satir] as const;
    duz('ad', 'Ad', iki);
    duz('telefon', 'Telefon', iki);
    duz('eposta', 'E-posta', iki);
    ekle(
      'kurum',
      'Kurum',
      iki,
      (k) => gorunenAd(b, kurumBul(k.kurum_kodu)),
      (h, s) => {
        h.kurum_kodu = s.kurum_kodu;
      },
    );
    sorumlu();
    duz('unvan', 'Unvan', iki);
  } else if (silinen.tur === 'kurum' && kalan.tur === 'kurum') {
    const iki = [silinen.satir, kalan.satir] as const;
    ekle(
      'ad',
      'Ad',
      iki,
      (k) => k.ad,
      (h, s) => {
        h.ad = s.ad;
      },
    );
    ekle(
      'sektor',
      'Sektör',
      iki,
      (k) => k.sektor,
      (h, s) => {
        h.sektor = s.sektor;
      },
    );
    bolge(iki);
    sorumlu();
    ekle(
      'ust_kurum',
      'Üst kurum',
      iki,
      (k) => gorunenAd(b, kurumBul(k.ust_kurum_kodu ?? null)),
      (h, s) => {
        h.ust_kurum_kodu = s.ust_kurum_kodu ?? null;
      },
    );
  }

  for (const tanim of etkinOzelAlanlar(kalan.tur)) {
    const { anahtar } = tanim;
    ekle(
      `ozel-${anahtar}`,
      tanim.etiket,
      [silinen.satir, kalan.satir],
      (k) => {
        const deger = k.ozel?.[anahtar];
        return deger === undefined ? null : ozelDegerMetni(tanim, deger);
      },
      (h, s) => {
        const oteki = Object.entries(h.ozel ?? {}).filter(([ad]) => ad !== anahtar);
        const deger = s.ozel?.[anahtar];
        h.ozel = Object.fromEntries(deger === undefined ? oteki : [...oteki, [anahtar, deger]]);
      },
    );
  }
  return liste;
}

/** Karşılaştırma yanıtındaki kayıt. */
export const kayitYaniti = (k: Kayit): Sema<'CrmKarsilastirilanKayit'> => ({
  kayit_kodu: k.satir.kod,
  ad: k.satir.ad,
  // Örnek kişi ve kurum kayıtlarında eklenme günü yoktur.
  kayit_tarihi: k.tur === 'aday' ? k.satir.kayit_tarihi : null,
  surum: surumu(k),
  baglilar: bagliSayilari(k),
  durum_isleri: durumIsleri(k).map((g) => g.baslik),
});

/** Yanıta giren alan. `yaz` işlevi yanıtta yoktur. */
export const alanYaniti = (a: Alan): AlanBilgisi => ({
  kod: a.kod,
  ad: a.ad,
  degerler: a.degerler,
  yalniz_kalan: a.yalniz_kalan,
  zorunlu_kod: a.zorunlu_kod,
  onerilen_kod: a.onerilen_kod,
  birlesen: a.birlesen,
  aciklama: a.aciklama,
});

/** İstekteki iki kayıt. Kullanıcının göremediği kayıt yok sayılır. */
function ikiKayit(
  b: Baglam,
  tur: unknown,
  bir: unknown,
  iki: unknown,
): [Kayit, Kayit] | OrnekYanit {
  if (!turMu(tur) || typeof bir !== 'string' || typeof iki !== 'string' || bir === iki) {
    return hata(400, 'birlestirme-gecersiz', 'Birleştirilecek iki ayrı kaydı gönderin.');
  }
  const gorunen = kayitlar(b, tur);
  const ilk = gorunen.find((k) => k.satir.kod === bir);
  const ikinci = gorunen.find((k) => k.satir.kod === iki);
  return ilk && ikinci ? [ilk, ikinci] : HATALAR.kayitYok();
}

export const donusumEngeli = (iki: readonly Kayit[]) =>
  iki.every(donustu) ? 'İki aday da fırsata dönüştü. Bu iki aday birleşmez.' : null;

// --- Birleştirme -------------------------------------------------------------------------

/** Değeri silinen kayıttan gelecek alanların kodları. Seçilmeyen alanın kuralı bellidir. */
export function silinendenGelenler(
  liste: readonly Alan[],
  gelen: unknown,
  silinen: string,
  kalan: string,
): Set<string> | OrnekYanit {
  const secilen = (gelen ?? {}) as Record<string, unknown>;
  const gecerli =
    typeof secilen === 'object' &&
    !Array.isArray(secilen) &&
    Object.entries(secilen).every(
      ([alan, kod]) => liste.some((a) => a.kod === alan) && (kod === silinen || kod === kalan),
    );
  if (!gecerli) return hata(400, 'alan-gecersiz', 'Kalacak bilgileri iki kayıttan seçin.');
  const sonuc = new Set<string>();
  for (const a of liste) {
    const zorunlu = a.zorunlu_kod ?? (a.yalniz_kalan ? kalan : null);
    const istenen = secilen[a.kod];
    if (zorunlu && istenen !== undefined && istenen !== zorunlu) {
      return hata(409, 'secim-olmaz', a.aciklama ?? '');
    }
    // `degerler` sırası silinen, kalan sırasıdır.
    const dolu = a.degerler[1] === null ? silinen : kalan;
    if ((zorunlu ?? istenen ?? a.onerilen_kod ?? dolu) === silinen) sonuc.add(a.kod);
  }
  return sonuc;
}

/** Kullanıcı seçmediyse iki kaydın birleşen değeri yazılır. */
export const birlesenYazilir = (a: Alan, secimler: unknown) =>
  a.birlesen !== null &&
  (secimler as Record<string, unknown> | null | undefined)?.[a.kod] === undefined;

/** Kalan kayıtta değişen bilgiler. `degerler` sırası silinen, kalan sırasıdır. */
export const birlesenFarklari = (
  liste: readonly Alan[],
  gelenler: ReadonlySet<string>,
  secimler: unknown,
) =>
  liste.flatMap((a) => {
    const birlesir = birlesenYazilir(a, secimler);
    if (!birlesir && !gelenler.has(a.kod)) return [];
    return fark(a.ad, a.degerler[1], birlesir ? a.birlesen : a.degerler[0]);
  });

/** Seçilen ve birleşen bilgileri kalan kayda yazar. */
export function degerleriYaz(
  liste: readonly Alan[],
  gelenler: ReadonlySet<string>,
  secimler: unknown,
) {
  for (const a of liste) {
    if (birlesenYazilir(a, secimler)) a.yazBirlesen?.();
    else if (gelenler.has(a.kod)) a.yaz();
  }
}

/** E-posta taslağının anahtarı kaydın kodunu taşır. Kalan kayıtta taslak varsa o taslak kalır. */
function taslaklariTasi(eski: string, yeni: string): void {
  const { eposta } = crmDeposu();
  const parca = (kod: string) => `"aday","${kod}"`;
  const satirlar = Object.entries(eposta.taslaklar);
  const tasinan = satirlar.filter(([ad]) => ad.includes(parca(eski)));
  const yerinde = satirlar.filter(([ad]) => !ad.includes(parca(eski)));
  eposta.taslaklar = Object.fromEntries([
    ...tasinan.map(([ad, taslak]) => [ad.replace(parca(eski), parca(yeni)), taslak] as const),
    ...yerinde,
  ]);
}

/** Kaynağa bağlı kayıtları hedefe taşır ve kaynağı siler. */
function tasiVeSil(tur: Tur, eski: string, yeni: string): void {
  const depo = crmDeposu();
  for (const liste of [depo.notlar, depo.gorevler, depo.hareketler, depo.ekler, depo.bildirimler]) {
    for (const oge of liste) {
      if (oge.kayit_turu === tur && oge.kayit_kodu === eski) oge.kayit_kodu = yeni;
    }
  }
  for (const bag of depo.kisiBaglari) {
    if (tur === bag.tur && bag.kayit === eski) bag.kayit = yeni;
    if (tur === 'kisi' && bag.kisi === eski) bag.kisi = yeni;
  }
  if (tur === 'kisi') {
    for (const e of depo.ekler) if (e.kart?.kisi === eski) e.kart = { ...e.kart, kisi: yeni };
  }
  for (const t of depo.talepler) if (t[`${tur}_kodu`] === eski) t[`${tur}_kodu`] = yeni;
  if (tur === 'aday') {
    for (const r of depo.randevuBaglantilari) if (r.aday_kodu === eski) r.aday_kodu = yeni;
    taslaklariTasi(eski, yeni);
    depo.adaylar = depo.adaylar.filter((a) => a.kod !== eski);
  } else if (tur === 'kisi') {
    for (const f of depo.firsatlar) if (f.kisi_kodu === eski) f.kisi_kodu = yeni;
    depo.kisiler = depo.kisiler.filter((k) => k.kod !== eski);
  } else {
    for (const k of depo.kisiler) if (k.kurum_kodu === eski) k.kurum_kodu = yeni;
    for (const f of depo.firsatlar) if (f.kurum_kodu === eski) f.kurum_kodu = yeni;
    for (const k of depo.kurumlar) if (k.ust_kurum_kodu === eski) k.ust_kurum_kodu = yeni;
    depo.kurumlar = depo.kurumlar.filter((k) => k.kod !== eski);
  }
}

/** Kullanıcıya sorulmayan aday kuralları: "Aramayın", e-posta durumu ve son görüşme günü. */
function adayKurallari(iki: readonly Kayit[]) {
  const adaylar = iki.flatMap((k) => (k.tur === 'aday' ? [k.satir] : []));
  const gruplar = adaylar.map(adayGruplari);
  const sirasi = (kod: string | null) => EPOSTA_SIRASI.indexOf(kod ?? '');
  const eposta = gruplar
    .map((g) => g.eposta_durumu)
    .sort((x, y) => sirasi(y) - sirasi(x))
    .at(0);
  return {
    gruplar: {
      ...(gruplar.some((g) => g.arama === 'aramayin') ? { arama: 'aramayin' } : {}),
      ...(eposta ? { eposta_durumu: eposta } : {}),
    },
    sonTemas:
      adaylar
        .flatMap((a) => a.son_temas_tarihi ?? [])
        .sort()
        .at(-1) ?? null,
  };
}

/** Kaynak kaydı hedefe işler ve kaynağı siler. Sürümü çağıran denetler. */
export function ikisiniBirlestir(
  b: Baglam,
  kaynak: Kayit,
  hedef: Kayit,
  secimler: unknown,
): OrnekYanit {
  const engel = donusumEngeli([kaynak, hedef]);
  if (engel) return hata(409, 'donusmus-aday', engel);
  if (donustu(kaynak)) {
    return hata(
      409,
      'donusmus-aday',
      'Fırsata dönüşen aday silinmez. Kalacak kayıt olarak onu seçin.',
    );
  }
  const kod = hedef.satir.kod;
  const liste = alanlar(b, kaynak, hedef);
  const gelenler = silinendenGelenler(liste, secimler, kaynak.satir.kod, kod);
  if (gelenler instanceof HttpResponse) return gelenler;

  const kural = adayKurallari([kaynak, hedef]);
  const eskiSahip = hedef.satir.sahip_kodu;
  // Seçilmeyen durumun açtığı iş kapanır. İki kayıttan yalnız kalan durumun işi sürer.
  // Backend işi "Canceled" yapar. İptal edilen iş panelde görünmez.
  const iptal = new Set(durumIsleri(gelenler.has('durum') ? hedef : kaynak));
  crmDeposu().gorevler = crmDeposu().gorevler.filter((g) => !iptal.has(g));
  degerleriYaz(liste, gelenler, secimler);
  tasiVeSil(kaynak.tur, kaynak.satir.kod, kod);
  if (hedef.tur === 'aday') {
    hedef.satir.gruplar = { ...hedef.satir.gruplar, ...kural.gruplar };
    hedef.satir.son_temas_tarihi = kural.sonTemas;
  } else if (hedef.tur === 'kurum' && hedef.satir.ust_kurum_kodu === kod) {
    hedef.satir.ust_kurum_kodu = null;
  }
  hedef.satir.surum = sonrakiSurum(surumu(hedef));

  const { ad, sahip_kodu: sahip } = hedef.satir;
  denetimYaz(
    b,
    'birlestirme',
    `iki ${TUR_ADLARI[hedef.tur]} kaydını “${ad}” adlı kayıtta birleştirdi. Silinen kaydın kodu ${kaynak.satir.kod}.`,
    { kod, ad },
    birlesenFarklari(liste, gelenler, secimler),
  );
  if (sahip !== eskiSahip) {
    bildirimEkle(b, sahip, {
      tur: 'atama',
      cumle: `${b.oturum.kullanici.ad} “${ad}” adlı kaydı size atadı.`,
      kayit_turu: hedef.tur,
      kayit_kodu: kod,
    });
  }
  return yanit({ kayit_turu: hedef.tur, kayit_kodu: kod } satisfies Sema<'CrmBirlestirmeSonucu'>);
}

export const crmBirlestirmeIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/mukerrerler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const tur = sorgu.get('tur');
    if (tur !== null && !turMu(tur)) {
      return hata(400, 'tur-gecersiz', 'Kayıt türü aday, kisi ya da kurum olmalı.');
    }
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const bulunan = TURLER.map((t) => ({ tur: t, gruplar: grupla(kayitlar(b, t)) }));
    const sirali = bulunan
      .filter((x) => tur === null || x.tur === tur)
      .flatMap((x) => x.gruplar.map((grup) => ({ tur: x.tur, grup })));
    const sayfa = sayfala('grup', sirali, istek);
    return yanit({
      gruplar: sayfa.kayitlar.map((x) => grupYaniti(b, x.tur, x.grup)),
      turler: bulunan.map((x) => ({ kod: x.tur, sayi: x.gruplar.length })),
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmMukerrerListesi'>);
  }),

  http.get(`${API}/crm/mukerrerler/karsilastir`, ({ request }) => {
    const b = birlestirenBaglami();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const iki = ikiKayit(b, sorgu.get('kayit_turu'), sorgu.get('bir'), sorgu.get('iki'));
    if (iki instanceof HttpResponse) return iki;
    const donusen = iki.filter(donustu);
    return yanit({
      kayit_turu: iki[0].tur,
      engel: donusumEngeli(iki),
      kalmasi_gereken: donusen.length === 1 ? (donusen[0]?.satir.kod ?? null) : null,
      kayitlar: iki.map(kayitYaniti),
      alanlar: alanlar(b, iki[0], iki[1]).map(alanYaniti),
    } satisfies Sema<'CrmKarsilastirma'>);
  }),

  http.post(`${API}/crm/birlestir`, async ({ request }) => {
    const b = birlestirenBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const iki = ikiKayit(b, govde?.kayit_turu, govde?.kaynak_kodu, govde?.hedef_kodu);
    if (iki instanceof HttpResponse) return iki;
    const [kaynak, hedef] = iki;
    const eskiMi = (k: Kayit, surum: unknown) => surum != null && surum !== surumu(k);
    if (eskiMi(kaynak, govde?.kaynak_surum) || eskiMi(hedef, govde?.hedef_surum)) {
      return SURUM_ESKI();
    }
    return ikisiniBirlestir(b, kaynak, hedef, govde?.alanlar);
  }),
];
