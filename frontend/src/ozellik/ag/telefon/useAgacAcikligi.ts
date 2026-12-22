import { useCallback, useState } from 'react';
import type { AgSatiri } from '../useAgEkrani';

export interface AgacAcikligi {
  acikMi: (satir: AgSatiri) => boolean;
  degistir: (satir: AgSatiri) => void;
}

/**
 * Telefon ağacında hangi kişinin altının açık olduğunu tutar.
 * İlk seviye görünür, daha derinler kapalı başlar.
 * Bakan ortağın kendi satırı açık başlar. Böylece 1. seviye hemen görünür.
 */
export function useAgacAcikligi(): AgacAcikligi {
  const [secimler, setSecimler] = useState<ReadonlyMap<string, boolean>>(new Map());

  const acikMi = useCallback(
    (satir: AgSatiri) => secimler.get(satir.kod) ?? satir.kendisi,
    [secimler],
  );

  const degistir = useCallback((satir: AgSatiri) => {
    setSecimler((onceki) => {
      const sonraki = new Map(onceki);
      sonraki.set(satir.kod, !(onceki.get(satir.kod) ?? satir.kendisi));
      return sonraki;
    });
  }, []);

  return { acikMi, degistir };
}
