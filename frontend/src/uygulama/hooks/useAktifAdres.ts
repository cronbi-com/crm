import { useMatches } from '@tanstack/react-router';
import { BULUNAMADI_KIMLIGI } from '@/uygulama/adresler';

export interface AktifAdres {
  /** Açık ekranın adres kimliği. Yönlendirici hazır değilse `null` olur. */
  kimlik: string | null;
  /** Ekran giriş istemeden açılır mı? Bulunamadı ekranı da açıktır. */
  acik: boolean;
  bulunamadi: boolean;
}

/** Şu an açık olan ekranın adres bilgisini yönlendiriciden okur. */
export function useAktifAdres(): AktifAdres {
  return useMatches({
    select: (eslesmeler) => {
      if (eslesmeler.length === 0) {
        return { kimlik: null, acik: false, bulunamadi: false };
      }
      const yaprak = [...eslesmeler].reverse().find((e) => e.staticData.adresKimligi);
      // Hiçbir adres eşleşmediyse ya da bir rota "bulunamadı" attıysa ekran 404 olur.
      const bulunamadi = !yaprak || eslesmeler.some((e) => e.status === 'notFound');
      if (bulunamadi) {
        return { kimlik: BULUNAMADI_KIMLIGI, acik: true, bulunamadi };
      }
      return {
        kimlik: yaprak?.staticData.adresKimligi ?? null,
        acik: yaprak?.staticData.acik === true,
        bulunamadi,
      };
    },
    structuralSharing: true,
  });
}
