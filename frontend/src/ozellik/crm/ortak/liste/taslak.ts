/** Pencerede kurulan ama daha uygulanmamış filtre. Yarım kalan değer burada durabilir. */
import {
  degersizMi,
  degerUygunMu,
  grupMu,
  ISLEMLER,
  type Islem,
  type ListeAlani,
  type ListeKosulu,
  type ListeKurali,
} from '@/baglanti/api/crmListeIslemleri';
import type { AlanKurali } from './alanSecimi';
import { secilenIllerdekiler } from './bolgeSecimi';
import { sutunDurumu, sutunKuraliniYaz } from './kosul';

export interface TaslakKural {
  anahtar: string;
  alan: string;
  islem: Islem;
  deger: unknown;
}
export interface TaslakGrup {
  anahtar: string;
  bag: 've' | 'veya';
  kurallar: TaslakKural[];
}
export type TaslakOge = TaslakKural | TaslakGrup;
export interface Taslak {
  bag: 've' | 'veya';
  ogeler: TaslakOge[];
}

let sayac = 0;
const yeniAnahtar = () => {
  sayac += 1;
  return `oge-${sayac}`;
};

export const taslakGrupMu = (oge: TaslakOge): oge is TaslakGrup => 'kurallar' in oge;

/** Alanın ve koşulun ilk değeri. "Evet ya da hayır" kutusu "Evet" ile açılır. */
export const ilkDeger = (alan: ListeAlani | undefined, islem: Islem): unknown =>
  alan?.tur === 'evet-hayir' && !degersizMi(islem) ? true : undefined;

export function yeniKural(alan: ListeAlani): TaslakKural {
  const islem = ISLEMLER[alan.tur][0] as Islem;
  return { anahtar: yeniAnahtar(), alan: alan.alan, islem, deger: ilkDeger(alan, islem) };
}

/** Yeni grup "veya" ile açılır. Üstteki kurallar "ve" ile bağlıysa grup ancak böyle bir şey değiştirir. */
export function yeniGrup(alan: ListeAlani, ustBag: 've' | 'veya'): TaslakGrup {
  return {
    anahtar: yeniAnahtar(),
    bag: ustBag === 've' ? 'veya' : 've',
    kurallar: [yeniKural(alan)],
  };
}

const kuraldan = (kural: ListeKurali): TaslakKural => ({
  anahtar: yeniAnahtar(),
  alan: kural.alan,
  islem: kural.islem,
  deger: kural.deger,
});

/** Listede kalkmış alanın kuralı pencereye alınmaz. Kullanıcı görmediği kuralı düzeltemez. */
export function taslakKur(kosul: ListeKosulu | null, alanlar: readonly ListeAlani[]): Taslak {
  const bilinen = (kural: ListeKurali) =>
    alanlar.some((a) => a.alan === kural.alan && ISLEMLER[a.tur].includes(kural.islem));
  const ogeler = (kosul?.kurallar ?? []).flatMap((oge): TaslakOge[] => {
    if (!grupMu(oge)) return bilinen(oge) ? [kuraldan(oge)] : [];
    const kurallar = oge.kurallar.filter(bilinen).map(kuraldan);
    return kurallar.length > 0 ? [{ anahtar: yeniAnahtar(), bag: oge.bag, kurallar }] : [];
  });
  return { bag: kosul?.bag ?? 've', ogeler };
}

export function kuralaCevir({ alan, islem, deger }: TaslakKural): ListeKurali {
  if (degersizMi(islem)) return { alan, islem };
  const temiz = typeof deger === 'string' ? deger.trim() : deger;
  return { alan, islem, deger: temiz as ListeKurali['deger'] };
}

/** Taslağın filtresi. `cevir` verilmezse yazılan metnin başındaki ve sonundaki boşluk silinir. */
export function kosulaCevir(
  { bag, ogeler }: Taslak,
  cevir: (kural: TaslakKural) => ListeKurali = kuralaCevir,
): ListeKosulu | null {
  if (ogeler.length === 0) return null;
  return {
    bag,
    kurallar: ogeler.map((oge) =>
      taslakGrupMu(oge) ? { bag: oge.bag, kurallar: oge.kurallar.map(cevir) } : cevir(oge),
    ),
  };
}

const CIFTLER: readonly Islem[][] = [
  [
    'icerir',
    'icermez',
    'esit',
    'esit-degil',
    'baslar',
    'biter',
    'buyuk',
    'en-az',
    'kucuk',
    'en-cok',
  ],
  ['gunu', 'once', 'sonra'],
  ['son-gun', 'gelecek-gun'],
  ['biri', 'hicbiri'],
];

/** Koşul değişince yazılan değer, yeni koşula da uyuyorsa kalır. */
export function islemDegistir(kural: TaslakKural, islem: Islem, alan: ListeAlani): TaslakKural {
  const uyar = CIFTLER.some((grup) => grup.includes(kural.islem) && grup.includes(islem));
  return { ...kural, islem, deger: uyar ? kural.deger : ilkDeger(alan, islem) };
}

/** Yazılan değer olduğu gibi kalır. Kullanıcı yazarken sondaki boşluk silinmez. */
const oldugu = ({ alan, islem, deger }: TaslakKural): ListeKurali => ({
  alan,
  islem,
  ...(deger === undefined ? {} : { deger: deger as ListeKurali['deger'] }),
});

/** Alanın taslaktaki yeri. Alan bir grubun içindeyse "ayrintili" döner. */
export const taslakDurumu = (taslak: Taslak, alan: string) =>
  sutunDurumu(kosulaCevir(taslak, oldugu), alan);

/** Alanın tek kuralını yazar ya da kaldırır. Öteki kurallar korunur. */
export function alaniYaz(
  taslak: Taslak,
  alanlar: readonly ListeAlani[],
  alan: string,
  kural: AlanKurali | null,
  kalkanlar?: string[],
): Taslak {
  const yeni = alanKosulunuYaz(kosulaCevir(taslak, oldugu), alanlar, alan, kural, kalkanlar);
  return taslakKur(yeni, alanlar);
}

export function alanKosulunuYaz(
  kosul: ListeKosulu | null,
  alanlar: readonly ListeAlani[],
  alan: string,
  kural: AlanKurali | null,
  kalkanlar?: string[],
): ListeKosulu | null {
  let yeni = sutunKuraliniYaz(kosul, alan, kural ? ({ alan, ...kural } as ListeKurali) : null);
  if (alan === 'sehir' && kural?.islem === 'biri' && Array.isArray(kural.deger)) {
    const iller = kural.deger.map(String);
    for (const ad of ['ilce', 'is_merkezi']) {
      const durum = sutunDurumu(yeni, ad);
      const tanim = alanlar.find((a) => a.alan === ad);
      if (
        !tanim ||
        durum.tur !== 'tek' ||
        durum.kural.islem !== 'biri' ||
        !Array.isArray(durum.kural.deger)
      )
        continue;
      const uygun = new Set(secilenIllerdekiler(tanim.secenekler, iller).map((s) => s.kod));
      const deger = durum.kural.deger.map(String).filter((kod) => {
        if (uygun.has(kod)) return true;
        kalkanlar?.push(tanim.secenekler.find((s) => s.kod === kod)?.ad ?? kod);
        return false;
      });
      if (deger.length !== durum.kural.deger.length)
        yeni = sutunKuraliniYaz(yeni, ad, deger.length ? { alan: ad, islem: 'biri', deger } : null);
    }
  }
  return yeni;
}

export const taslakKurallari = (taslak: Taslak): TaslakKural[] =>
  taslak.ogeler.flatMap((oge) => (taslakGrupMu(oge) ? oge.kurallar : [oge]));

/** Değeri tamam olan kurallar. Canlı sayı yarım kalan kuralı beklemez. */
export function tamamlar(taslak: Taslak, alanlar: readonly ListeAlani[]): Taslak {
  const tamam = (kural: TaslakKural) => {
    const alan = alanlar.find((a) => a.alan === kural.alan);
    const { islem, deger } = kuralaCevir(kural);
    return !!alan && (degersizMi(islem) || degerUygunMu(alan.tur, islem, deger));
  };
  const ogeler = taslak.ogeler.flatMap((oge): TaslakOge[] => {
    if (!taslakGrupMu(oge)) return tamam(oge) ? [oge] : [];
    const kurallar = oge.kurallar.filter(tamam);
    return kurallar.length > 0 ? [{ ...oge, kurallar }] : [];
  });
  return { ...taslak, ogeler };
}
