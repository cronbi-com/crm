import type { Sema } from '@/baglanti/api';
import { sadeMetin } from '@/baglanti/api/sadeMetin';

/** Yazılan söze uyan adlar. Sözle başlayanlar önce gelir. Tam yazılmış ad önerilmez. */
function uyanlar(adlar: readonly string[], metin: string): string[] {
  const aranan = sadeMetin(metin);
  const tekil = [...new Set(adlar)];
  if (tekil.includes(metin)) return [];
  const bulunan = tekil.filter((ad) => sadeMetin(ad).includes(aranan));
  const bastan = bulunan.filter((ad) => sadeMetin(ad).startsWith(aranan));
  return [...bastan, ...bulunan.filter((ad) => !bastan.includes(ad))];
}

/**
 * Formdaki şehir, ilçe ve iş merkezi önerileri. İkinci değer formda yazan şehirdir.
 * Tanınan şehir yazılıysa yalnız o şehrin yerleri gelir. Kutu boşken de liste açılır.
 */
export function bolgeOnerileri({ iller, is_merkezleri: merkezler }: Sema<'CrmBolgeler'>) {
  const ilBul = (sehir: string) => iller.find((il) => sadeMetin(il.ad) === sadeMetin(sehir));
  return {
    sehir: (metin: string) =>
      metin
        ? uyanlar(
            iller.map((il) => il.ad),
            metin,
          )
        : [],
    ilce: (metin: string, sehir: string) => {
      const il = ilBul(sehir);
      if (!il && !metin) return [];
      return uyanlar(il?.ilceler ?? iller.flatMap((x) => x.ilceler), metin);
    },
    is_merkezi: (metin: string, sehir: string) => {
      const il = ilBul(sehir);
      if (!il && !metin) return [];
      return uyanlar(
        merkezler.filter((m) => !il || m.il === il.ad).map((m) => m.ad),
        metin,
      );
    },
  };
}
