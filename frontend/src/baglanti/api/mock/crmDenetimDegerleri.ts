/**
 * Denetim satırındaki eski ve yeni değerler. Kurallar sunucudaki `denetim_degerleri.py` ile aynıdır.
 *
 * Alanın adı kullanıcının formda gördüğü addır. Değer ekranda okunacak hâldedir. Boş değer `null` olur.
 */
import { haftaGunluTarih, kurussuzTutarMetni } from './bicim';
import type { DenetimDegisikligi } from './crmYonetimVeri';

type Tanim = Record<string, unknown>;
type Degerler = Readonly<Record<string, unknown>>;

const dolu = (deger: unknown): unknown => (deger === undefined || deger === '' ? null : deger);

/** Değerin ekranda yazan hâli. `tanim` alanın form şemasındaki tanımıdır. */
export function degerMetni(tanim: Tanim, ham: unknown): string | null {
  const deger = dolu(ham);
  if (deger === null) return null;
  const etiketler = tanim['x-etiketler'] as Record<string, string> | undefined;
  if (etiketler) return etiketler[String(deger)] ?? String(deger);
  if (typeof deger === 'boolean') return deger ? 'Evet' : 'Hayır';
  // Gün adı yazılmaz: `29 Aralık 2026`.
  if (tanim.format === 'date') return haftaGunluTarih(String(deger)).replace(/ \S+$/, '');
  if (typeof deger === 'number') {
    if (String(tanim.title).includes('₺')) return kurussuzTutarMetni(deger);
    return String(deger).replace('.', ',');
  }
  return String(deger);
}

/** Okunacak hâldeki iki değerin farkı. Değer değişmediyse liste boştur. */
export function fark(
  alan: string,
  eski: string | null | undefined,
  yeni: string | null | undefined,
): DenetimDegisikligi[] {
  const degisiklik = { alan, eski: eski || null, yeni: yeni || null };
  return degisiklik.eski === degisiklik.yeni ? [] : [degisiklik];
}

/** Formun değişen alanları, formdaki sırayla. Sözlükte olmayan alan boş sayılır. */
export function formFarklari(
  alanlar: Record<string, Tanim>,
  eski: Degerler,
  yeni: Degerler,
): DenetimDegisikligi[] {
  const sira = (tanim: Tanim) => Number(tanim['x-sira'] ?? 0);
  return Object.entries(alanlar)
    .sort(([, x], [, y]) => sira(x) - sira(y))
    .filter(([ad, tanim]) => tanim.format !== 'password' && dolu(eski[ad]) !== dolu(yeni[ad]))
    .map(([ad, tanim]) => ({
      alan: String(tanim.title),
      eski: degerMetni(tanim, eski[ad]),
      yeni: degerMetni(tanim, yeni[ad]),
    }));
}
