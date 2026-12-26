import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';

const AY_SAYISI = 6;

/** Verilen günün ayından geriye doğru aylar. İlk ay o günün ayıdır. Gün Türkiye saatiyle okunur. */
export function ayListesi(gun: Date): string[] {
  const parcalar = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(gun);
  const oku = (tur: 'year' | 'month') => Number(parcalar.find((p) => p.type === tur)?.value);
  const sira = oku('year') * 12 + oku('month') - 1;
  return Array.from({ length: AY_SAYISI }, (_, geri) => {
    const ay = sira - geri;
    return `${Math.floor(ay / 12)}-${String((ay % 12) + 1).padStart(2, '0')}`;
  });
}

/**
 * Masaüstü kapsam çubuğundaki aylar. İlk ay seçili başlar.
 *
 * Örnek veri 18 Kasım 2026 gününe göre yazıldı. O yüzden örnek veriyle liste o aydan başlar.
 * Gerçek sunucuyla liste bugünün ayından başlar.
 */
export const KAPSAM_AYLARI: readonly string[] = ayListesi(
  ORNEK_VERI_ETKIN ? new Date('2026-11-18T09:00:00Z') : new Date(),
);

/** Ay bitti mi? İçinde bulunulan ay bitmemiştir. */
export function ayBittiMi(ay: string): boolean {
  return ay < KAPSAM_AYLARI[0];
}

/**
 * "Ay kapanışı" menüsünün açtığı ay. Süren ay kapatılamaz, sırada biten son ay vardır.
 * Kullanıcı kapsamda eski bir ay seçtiyse o ay açılır.
 */
export function kapanacakAy(ay: string): string {
  return ayBittiMi(ay) ? ay : KAPSAM_AYLARI[1];
}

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
