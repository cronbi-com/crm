/**
 * Bir alanın hazır seçimleri ile filtre kuralı arasındaki çeviri. Burada ekran ve ağ yoktur.
 * Kullanıcı "50.000 TL üstü" satırına basar, kuralı bu dosya kurar.
 */
import type { Islem, ListeKurali } from '@/baglanti/api/crmListeIslemleri';
import type { SutunDurumu } from './kosul';

/** Alanın kuralı, alan adı olmadan. Yarım kalan değer burada durabilir. */
export interface AlanKurali {
  islem: Islem;
  deger?: unknown;
}

type Uc = number | null;

/** Hazır seçimlerle kurulabilen koşullar. Ötekiler "Koşullar" bölümünden kurulur. */
const HAZIR: readonly Islem[] = [
  'biri',
  'icerir',
  'esit',
  'en-az',
  'en-cok',
  'arasinda',
  'donem',
  'gunu',
  'bos',
];
export const hazirMi = (kural: Pick<ListeKurali, 'islem'>) => HAZIR.includes(kural.islem);

/** Alanın filtresi hazır seçimlerle gösterilemiyor mu? O zaman alan "Koşullar" bölümünden düzenlenir. */
export const kosullardaMi = (durum: SutunDurumu) =>
  durum.tur === 'ayrintili' || (durum.tur === 'tek' && !hazirMi(durum.kural));

/** İki uçtan sayı kuralı kurar. Boş uç sınırsızdır. İki uç da boşsa kural yoktur. */
export function sayiKurali(enAz: Uc, enCok: Uc): AlanKurali | null {
  if (enAz === null && enCok === null) return null;
  if (enAz === enCok) return { islem: 'esit', deger: enAz };
  if (enCok === null) return { islem: 'en-az', deger: enAz };
  if (enAz === null) return { islem: 'en-cok', deger: enCok };
  return { islem: 'arasinda', deger: [enAz, enCok] };
}

export function sayiUclari(kural: AlanKurali | null): [Uc, Uc] {
  const oku = (x: unknown): Uc => (typeof x === 'number' ? x : null);
  switch (kural?.islem) {
    case 'esit':
      return [oku(kural.deger), oku(kural.deger)];
    case 'en-az':
      return [oku(kural.deger), null];
    case 'en-cok':
      return [null, oku(kural.deger)];
    case 'arasinda': {
      const [enAz, enCok] = Array.isArray(kural.deger) ? (kural.deger as unknown[]) : [];
      return [oku(enAz), oku(enCok)];
    }
    default:
      return [null, null];
  }
}

/** Seçilen günlerden kural kurar. Tek gün seçilirse öteki uç da o gündür. Uçlar ters duramaz. */
export function gunKurali(
  [ilk, son]: readonly [string | null, string | null],
  degisen: 0 | 1,
  gun: string | null,
): AlanKurali | null {
  if (gun === null) return null;
  const oteki = degisen === 0 ? son : ilk;
  const duzgun = oteki !== null && (degisen === 0 ? gun <= oteki : oteki <= gun);
  const [a, b] = duzgun ? (degisen === 0 ? [gun, oteki] : [oteki, gun]) : [gun, gun];
  return a === b ? { islem: 'gunu', deger: a } : { islem: 'arasinda', deger: [a, b] };
}

export function gunUclari(kural: AlanKurali | null): [string | null, string | null] {
  const oku = (x: unknown) => (typeof x === 'string' && x !== '' ? x : null);
  if (kural?.islem === 'gunu') return [oku(kural.deger), oku(kural.deger)];
  if (kural?.islem !== 'arasinda' || !Array.isArray(kural.deger)) return [null, null];
  return [oku(kural.deger[0]), oku(kural.deger[1])];
}
