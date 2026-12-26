import { useState } from 'react';
import type { KartDegisimi } from './KartEylemleri';

/** Hangi kartın penceresi açık? Kapanırken içerik kaybolmasın diye son kart tutulur. */
export function useKartCekmecesi() {
  const [secili, setSecili] = useState<{ kod: string; ad: string } | null>(null);
  const [acik, setAcik] = useState(false);
  return {
    secili,
    acik,
    ac: (kod: string, ad: string) => {
      setSecili({ kod, ad });
      setAcik(true);
    },
    kapat: () => setAcik(false),
    /** Kartın düğmesi. Yazamayan kullanıcıya düğme çizilmez. */
    degisim: (kod: string, etiket: string, yazabilir: boolean): KartDegisimi | undefined =>
      yazabilir
        ? {
            etiket,
            ac: (ad) => {
              setSecili({ kod, ad });
              setAcik(true);
            },
          }
        : undefined,
  };
}

export type KartCekmecesiModeli = ReturnType<typeof useKartCekmecesi>;
