import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Masaüstü kapsam çubuğundaki seçili ay.
 *
 * Şimdilik ay listesi sabittir. Sunucu ay listesini verince bu liste sunucudan gelir.
 */
export const KAPSAM_AYLARI: readonly string[] = [
  '2026-11',
  '2026-10',
  '2026-09',
  '2026-08',
  '2026-07',
  '2026-06',
];

export interface Kapsam {
  /** Seçili ay, `2026-11` biçiminde. */
  ay: string;
  aylar: readonly string[];
  aySec: (ay: string) => void;
}

const varsayilan: Kapsam = {
  ay: KAPSAM_AYLARI[0],
  aylar: KAPSAM_AYLARI,
  aySec: () => undefined,
};

const KapsamBaglami = createContext<Kapsam>(varsayilan);

export function KapsamSaglayici({ children }: { children: ReactNode }) {
  const [ay, aySec] = useState<string>(KAPSAM_AYLARI[0]);
  const deger = useMemo<Kapsam>(() => ({ ay, aylar: KAPSAM_AYLARI, aySec }), [ay]);
  return <KapsamBaglami.Provider value={deger}>{children}</KapsamBaglami.Provider>;
}

export function useKapsam(): Kapsam {
  return useContext(KapsamBaglami);
}
