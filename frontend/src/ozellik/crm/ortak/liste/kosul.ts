/**
 * Liste filtresinin saf işlemleri. Burada ağ isteği, adres ve ekran yoktur.
 * Filtre adreste `filtre`, sıralama `sirala` adıyla durur. Kuralları sunucu yeniden denetler.
 */
import {
  EN_COK_SIRA,
  grupMu,
  type ListeAlani,
  type ListeKosulu,
  type ListeKurali,
  type ListeKuralGrubu,
} from '@/baglanti/api/crmListeIslemleri';

export type KosulOgesi = ListeKurali | ListeKuralGrubu;

export interface Sira {
  alan: string;
  ters: boolean;
}

const nesneMi = (deger: unknown): deger is Record<string, unknown> =>
  typeof deger === 'object' && deger !== null && !Array.isArray(deger);

function ogeMi(oge: unknown, ust: boolean): boolean {
  if (!nesneMi(oge)) return false;
  if (!('kurallar' in oge)) return typeof oge.alan === 'string' && typeof oge.islem === 'string';
  return ust && grupBicimiMi(oge, false);
}

function grupBicimiMi(grup: Record<string, unknown>, ust: boolean): boolean {
  return (
    (grup.bag === 've' || grup.bag === 'veya') &&
    Array.isArray(grup.kurallar) &&
    grup.kurallar.length > 0 &&
    grup.kurallar.every((oge) => ogeMi(oge, ust))
  );
}

/** Adresteki filtreyi okur. Biçimi bozuk olan değer yok sayılır. Alanı ve değeri sunucu denetler. */
export function filtreOku(ham: unknown): ListeKosulu | null {
  return nesneMi(ham) && grupBicimiMi(ham, true) ? (ham as unknown as ListeKosulu) : null;
}

/** Adresteki sıralamayı okur. Örnek: `-tutar,ad`. */
export function siralaOku(ham: unknown): Sira[] {
  if (typeof ham !== 'string') return [];
  return ham
    .split(',')
    .filter((parca) => /^-?[\w.]+$/.test(parca))
    .slice(0, EN_COK_SIRA)
    .map((parca) => ({ alan: parca.replace(/^-/, ''), ters: parca.startsWith('-') }));
}

export function siralaYaz(siralar: readonly Sira[]): string {
  return siralar.map((s) => `${s.ters ? '-' : ''}${s.alan}`).join(',');
}

/** Filtredeki kuralların sayısı. Grubun içindeki kurallar da sayılır. */
export function kuralSayisi(kosul: ListeKosulu | null): number {
  return (kosul?.kurallar ?? []).reduce(
    (toplam, oge) => toplam + (grupMu(oge) ? oge.kurallar.length : 1),
    0,
  );
}

/** Filtrede bu alanı soran bir kural var mı? Grupların içine de bakar. */
export function alanFiltrede(kosul: ListeKosulu | null, alan: string): boolean {
  return (kosul?.kurallar ?? []).some((oge) =>
    grupMu(oge) ? oge.kurallar.some((k) => k.alan === alan) : oge.alan === alan,
  );
}

/** Filtreden bir öğeyi çıkarır. Kural kalmazsa filtre kalkar. */
export function ogeyiCikar(kosul: ListeKosulu, sira: number): ListeKosulu | null {
  const kurallar = kosul.kurallar.filter((_, i) => i !== sira);
  return kurallar.length > 0 ? { ...kosul, kurallar } : null;
}

export type SutunDurumu =
  | { tur: 'yok' }
  | { tur: 'tek'; kural: ListeKurali }
  /** Alanın kuralları sütun başlığından düzenlenemez. Ayrıntılı filtre penceresi gerekir. */
  | { tur: 'ayrintili' };

/** Sütunun filtredeki yeri. Sütun başlığı yalnız tek ve "ve" ile bağlı kuralı düzenler. */
export function sutunDurumu(kosul: ListeKosulu | null, alan: string): SutunDurumu {
  if (!kosul) return { tur: 'yok' };
  const veIle = kosul.bag === 've' || kosul.kurallar.length === 1;
  const ustteki = kosul.kurallar.filter((oge): oge is ListeKurali => !grupMu(oge));
  const kendi = ustteki.filter((k) => k.alan === alan);
  const grupta = kosul.kurallar.some(
    (oge) => grupMu(oge) && oge.kurallar.some((k) => k.alan === alan),
  );
  if (kendi.length === 0 && !grupta) {
    // "Veya" ile bağlı kurallar tek gruba alınır. İçinde grup varsa bu yapılamaz.
    return veIle || ustteki.length === kosul.kurallar.length
      ? { tur: 'yok' }
      : { tur: 'ayrintili' };
  }
  const [kural] = kendi;
  return veIle && kural && kendi.length === 1 && !grupta
    ? { tur: 'tek', kural }
    : { tur: 'ayrintili' };
}

/** Sütun başlığından kurulan kuralı filtreye yazar. `null` kuralı kaldırır. Öteki kurallar korunur. */
export function sutunKuraliniYaz(
  kosul: ListeKosulu | null,
  alan: string,
  kural: ListeKurali | null,
): ListeKosulu | null {
  if (!kosul) return kural ? { bag: 've', kurallar: [kural] } : null;
  const sira = kosul.kurallar.findIndex((oge) => !grupMu(oge) && oge.alan === alan);
  if (sira >= 0) {
    if (!kural) return ogeyiCikar(kosul, sira);
    return { ...kosul, kurallar: kosul.kurallar.map((oge, i) => (i === sira ? kural : oge)) };
  }
  if (!kural) return kosul;
  if (kosul.bag === 've' || kosul.kurallar.length === 1) {
    return { bag: 've', kurallar: [...kosul.kurallar, kural] };
  }
  const eskiler = kosul.kurallar.filter((oge): oge is ListeKurali => !grupMu(oge));
  return { bag: 've', kurallar: [{ bag: 'veya', kurallar: eskiler }, kural] };
}

/** Başlığa basınca sıradaki sıralama: küçükten büyüğe, büyükten küçüğe, sonra sıralama yok. */
export function siradakiSiralama(siralar: readonly Sira[], alan: string): Sira[] {
  const simdiki = siralar[0]?.alan === alan ? siralar[0] : undefined;
  if (!simdiki) return [{ alan, ters: false }];
  return simdiki.ters ? [] : [{ alan, ters: true }];
}

/**
 * Tabloda görünen sütunlar, ekrandaki sırayla. İlk alan kaydın adıdır ve hep görünür.
 * Kayıtlı seçimdeki kalkmış alan atlanır.
 */
export function gorunenSutunlar(
  alanlar: readonly ListeAlani[],
  secim: readonly string[] | null,
): ListeAlani[] {
  if (!secim) return alanlar.filter((a, i) => i === 0 || a.varsayilan);
  const [ilk] = alanlar;
  const secilen = secim.flatMap((ad) => alanlar.find((a) => a.alan === ad) ?? []);
  return ilk && !secilen.includes(ilk) ? [ilk, ...secilen] : secilen;
}
