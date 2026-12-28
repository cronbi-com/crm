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

type Bolgeler = Sema<'CrmBolgeler'>;

/** Yazılan şehrin listedeki kaydı. Şehir tanınmıyorsa boştur. */
export const ilBul = ({ iller }: Bolgeler, sehir: string) =>
  iller.find((il) => sadeMetin(il.ad) === sadeMetin(sehir));

/**
 * Değer listede yalnız başka şehirlerde mi yazıyor? Şehir değişince böyle değer kalkar.
 * Listede olmayan şehre, ilçeye ve iş merkezine dokunulmaz. Onlara sunucu karar verir.
 */
export function bolgeUymaz(bolgeler: Bolgeler) {
  const uymaz =
    (yerler: readonly { ad: string; il: string }[]) => (metin: string, sehir: string) => {
      const il = ilBul(bolgeler, sehir);
      const ayni = yerler.filter((yer) => sadeMetin(yer.ad) === sadeMetin(metin));
      return Boolean(il) && ayni.length > 0 && !ayni.some((yer) => yer.il === il?.ad);
    };
  return {
    ilce: uymaz(bolgeler.iller.flatMap((il) => il.ilceler.map((ad) => ({ ad, il: il.ad })))),
    is_merkezi: uymaz(bolgeler.is_merkezleri),
  };
}

/**
 * Formdaki şehir, ilçe ve iş merkezi önerileri. İkinci değer formda yazan şehirdir.
 * Tanınan şehir yazılıysa yalnız o şehrin yerleri gelir. Kutu boşken de liste açılır.
 */
export function bolgeOnerileri(bolgeler: Bolgeler) {
  const { iller, is_merkezleri: merkezler } = bolgeler;
  return {
    sehir: (metin: string) =>
      metin
        ? uyanlar(
            iller.map((il) => il.ad),
            metin,
          )
        : [],
    ilce: (metin: string, sehir: string) => {
      const il = ilBul(bolgeler, sehir);
      if (!il && !metin) return [];
      return uyanlar(il?.ilceler ?? iller.flatMap((x) => x.ilceler), metin);
    },
    is_merkezi: (metin: string, sehir: string) => {
      const il = ilBul(bolgeler, sehir);
      if (!il && !metin) return [];
      return uyanlar(
        merkezler.filter((m) => !il || m.il === il.ad).map((m) => m.ad),
        metin,
      );
    },
  };
}
