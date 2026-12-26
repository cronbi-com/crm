import { ULKE_SOZLERI } from './ulkeSozleri';
import {
  koddanUlke,
  sadelestir,
  takmaAdlar,
  ULKELER,
  ulkeBul,
  VARSAYILAN_ULKE,
  type Ulke,
} from './ulkeler';

/**
 * Ülke araması yazım hatasına dayanıklıdır.
 * Ad (Türkçe, İngilizce, Almanca ve yerel), kısaltma, plaka kodu, şehir, para birimi,
 * bayrak ve telefon kodu aranır.
 */
export interface UlkeAramaSonucu {
  ulkeler: readonly Ulke[];
  /** Yazılan söz hiçbir ülkeye benzemiyorsa yanlıştır. Liste o zaman yalnız öneri taşır. */
  bulundu: boolean;
  /** Listenin başındaki sık seçilen ülke sayısı. Yalnız arama boşken vardır. */
  sikSecilen?: number;
}

interface Dizin {
  /** Ülkenin Türkçe, İngilizce, Almanca, yerel ve takma adları. */
  tamAdlar: readonly string[];
  /** Aynı adlar, her sözcüğünden başlatılmış hâliyle. */
  adlar: readonly string[];
  sehirler: readonly string[];
  /** Üç harfli kod. Yalnız tamamı yazılınca bulunur. */
  uclu: string;
  /** Araç plakasındaki ülke kodu. Yalnız tamamı yazılınca bulunur. */
  plakalar: readonly string[];
  /** Para biriminin kodu, simgesi, Türkçe ve İngilizce adı: "try", "₺", "türk lirası". */
  paralar: readonly string[];
  /** Ülkenin kendi bastığı para. USD, ABD'nin parasıdır. Aynı parayı kullanan öteki ülkelerin değildir. */
  kendiParalari: readonly string[];
}

/** Arama için sade metin. Nokta, kısa çizgi ve kesme işareti boşluk sayılır. "U.S.A." de bulunur. */
function sade(metin: string): string {
  return sadelestir(metin.replace(/(?<=\p{L})\.(?=\p{L}|$)/gu, ''))
    .replace(/[.,'’()&/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Adı her sözcüğünden başlatır. "Arabistan" yazan kişi "Suudi Arabistan" ülkesini bulur. */
const sozcukBaslari = (ad: string): string[] =>
  sade(ad)
    .split(' ')
    .filter(Boolean)
    .map((_, sira, hepsi) => hepsi.slice(sira).join(' '));

function paraSimgesi(para: string): string {
  const parcalar = new Intl.NumberFormat('tr', {
    style: 'currency',
    currency: para,
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(1);
  return parcalar.find((p) => p.type === 'currency')?.value.toLowerCase() ?? '';
}

/** Dizin ilk aramada bir kez kurulur. */
let dizin: Map<string, Dizin> | null = null;

function dizinAl(): Map<string, Dizin> {
  if (dizin) return dizin;
  const ulkeDilleri = ['en', 'de'].map((dil) => new Intl.DisplayNames(dil, { type: 'region' }));
  const paraDilleri = ['tr', 'en'].map((dil) => new Intl.DisplayNames(dil, { type: 'currency' }));
  const paraSozleri = (para: string): string[] => [
    sade(para),
    paraSimgesi(para),
    ...paraDilleri.flatMap((d) => sozcukBaslari(d.of(para) ?? '')),
  ];
  dizin = new Map(
    ULKELER.map((u) => {
      const soz = ULKE_SOZLERI.get(u.iso);
      const paralar = soz?.paralar ?? [];
      const adlar = [
        u.ad,
        ...takmaAdlar(u.iso),
        ...ulkeDilleri.map((d) => d.of(u.iso) ?? ''),
        ...(soz?.yerelAdlar ?? []),
      ];
      return [
        u.iso,
        {
          tamAdlar: adlar.map(sade),
          adlar: adlar.flatMap(sozcukBaslari),
          sehirler: (soz?.sehirler ?? []).flatMap(sozcukBaslari),
          uclu: sade(soz?.uclu ?? ''),
          plakalar: (soz?.plakalar ?? []).map(sade),
          paralar: paralar.flatMap(paraSozleri),
          // Para kodunun ilk iki harfi onu basan ülkedir.
          kendiParalari: paralar.filter((p) => p.startsWith(u.iso)).flatMap(paraSozleri),
        },
      ];
    }),
  );
  return dizin;
}

/**
 * Küçük puan üstte çıkar. Uymayan ülke `null` alır.
 * Tam uyan ad ve kod önce gelir. Yarım yazılan ad, şehir ve para sonra gelir.
 */
function puanla(ulke: Ulke, soz: string): number | null {
  const d = dizinAl().get(ulke.iso);
  if (!d) return null;
  if (ulke.iso.toLowerCase() === soz) return 0;
  if (d.uclu === soz) return 1;
  if (d.tamAdlar.includes(soz)) return 2;
  if (d.adlar.includes(soz)) return 3;
  if (soz.length > 1 && d.plakalar.includes(soz)) return 4;
  if (d.kendiParalari.includes(soz)) return 5;
  if (d.adlar.some((ad) => ad.startsWith(soz))) return 6;
  if (d.plakalar.includes(soz)) return 7;
  if (d.sehirler.some((s) => s.startsWith(soz))) return 8;
  if (d.paralar.some((p) => p.startsWith(soz))) return 9;
  return null;
}

/**
 * Yazılan sözün, adın başına uzaklığı: eksik, fazla, yanlış ya da yeri değişmiş harf sayısı.
 * Adın kalan harfleri sayılmaz, çünkü kişi adı daha bitirmemiş olabilir.
 */
function basaUzaklik(yazilan: string, ad: string): number {
  let onceki2: number[] = [];
  let onceki = Array.from({ length: ad.length + 1 }, (_, i) => i);
  for (let i = 1; i <= yazilan.length; i += 1) {
    const satir = [i];
    for (let j = 1; j <= ad.length; j += 1) {
      const ayni = yazilan[i - 1] === ad[j - 1];
      let deger = Math.min(
        (onceki[j] ?? 0) + 1,
        (satir[j - 1] ?? 0) + 1,
        (onceki[j - 1] ?? 0) + (ayni ? 0 : 1),
      );
      if (i > 1 && j > 1 && yazilan[i - 1] === ad[j - 2] && yazilan[i - 2] === ad[j - 1]) {
        deger = Math.min(deger, (onceki2[j - 2] ?? 0) + 1);
      }
      satir.push(deger);
    }
    onceki2 = onceki;
    onceki = satir;
  }
  return Math.min(...onceki);
}

/** Kısa sözde bir, uzun sözde iki harf yanlışı bağışlanır. */
function hataPayi(soz: string): number {
  if (soz.length < 4) return 0;
  return soz.length < 7 ? 1 : 2;
}

/** Aynı puanda öne geçen ülkeler. Örneğin "ruble" yazınca önce Rusya, "riyal" yazınca önce Suudi Arabistan çıkar. */
const ONDEKILER = [
  VARSAYILAN_ULKE,
  'DE',
  'US',
  'GB',
  'FR',
  'IT',
  'ES',
  'NL',
  'RU',
  'SA',
  'AE',
  'CN',
  'JP',
];

const onSirasi = (ulke: Ulke): number => {
  const sira = ONDEKILER.indexOf(ulke.iso);
  return sira === -1 ? ONDEKILER.length : sira;
};

function sirala(puan: (ulke: Ulke) => number | null): Ulke[] {
  // Sıralama kararlıdır: puan ve öncelik eşitse ülkeler alfabe sırasında kalır.
  return ULKELER.map((ulke) => ({ ulke, puan: puan(ulke) }))
    .filter((x): x is { ulke: Ulke; puan: number } => x.puan !== null)
    .sort((a, b) => a.puan - b.puan || onSirasi(a.ulke) - onSirasi(b.ulke))
    .map((x) => x.ulke);
}

/** Arama boşken sık seçilen ülkeler üstte durur. Sonra bütün ülkeler alfabe sırasında gelir. */
const SIK_SECILEN = ONDEKILER.slice(0, 6).flatMap((iso) => ULKELER.filter((u) => u.iso === iso));
const HEPSI = [...SIK_SECILEN, ...ULKELER.filter((u) => !SIK_SECILEN.includes(u))];

export function ulkeAra(yazilan: string): UlkeAramaSonucu {
  const ham = yazilan.trim();
  if (ham === '') return { ulkeler: HEPSI, bulundu: true, sikSecilen: SIK_SECILEN.length };

  const kod = /^(?:\+|00)?\s*(\d+)$/.exec(ham)?.[1];
  if (kod) {
    const uyan = sirala((u) => (u.kod === kod ? 0 : u.kod.startsWith(kod) ? 1 : null));
    // Ortak kodda ana ülke öne geçer. +1 yazınca ABD, Kanada'dan önce gelir.
    const ana = koddaAnaUlke(kod);
    if (uyan.length > 0) {
      return { ulkeler: ana ? [ana, ...uyan.filter((u) => u !== ana)] : uyan, bulundu: true };
    }
    return oneri();
  }

  const bayrak = ULKELER.filter((u) => u.bayrak === ham);
  if (bayrak.length > 0) return { ulkeler: bayrak, bulundu: true };

  const soz = sade(ham);
  if (soz === '') return oneri();
  const uyan = sirala((u) => puanla(u, soz));
  if (uyan.length > 0) return { ulkeler: uyan, bulundu: true };

  const pay = hataPayi(soz);
  if (pay > 0) {
    const benzeyen = sirala((u) => {
      const d = dizinAl().get(u.iso);
      const uzaklik = Math.min(
        ...[...(d?.adlar ?? []), ...(d?.sehirler ?? [])].map((ad) => basaUzaklik(soz, ad)),
      );
      return uzaklik <= pay ? uzaklik : null;
    });
    if (benzeyen.length > 0) return { ulkeler: benzeyen, bulundu: true };
  }
  return oneri();
}

/** Hiçbir ülke uymadı. Liste boş kalmaz, Türkiye seçilebilir. */
function oneri(): UlkeAramaSonucu {
  const varsayilan = ulkeBul(VARSAYILAN_ULKE);
  return { ulkeler: varsayilan ? [varsayilan] : [], bulundu: false };
}

function koddaAnaUlke(kod: string): Ulke | undefined {
  const ulke = koddanUlke(kod);
  return ulke?.kod === kod ? ulke : undefined;
}
