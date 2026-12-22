import { useCallback, useState } from 'react';
import type { AgSatiri } from '../useAgEkrani';

export type TopluDurum = 'acik' | 'kapali' | null;

export interface AgacAcikligiMasaustu {
  /** Son toplu seçim. Bir dal tek başına değişince boş olur. */
  toplu: TopluDurum;
  acikMi: (satir: AgSatiri) => boolean;
  degistir: (satir: AgSatiri) => void;
  hepsiniAc: (satirlar: AgSatiri[]) => void;
  hepsiniKapat: () => void;
}

function altiOlanKodlar(satirlar: AgSatiri[], hedef: Map<string, boolean>, deger: boolean) {
  for (const satir of satirlar) {
    if (satir.altlar.length > 0) {
      hedef.set(satir.kod, deger);
      altiOlanKodlar(satir.altlar, hedef, deger);
    }
  }
}

/**
 * Masaüstü ağacında hangi kişinin altının açık olduğunu tutar.
 * Bakan ortağın kendi satırı açık başlar. Böylece 1. seviye hemen görünür.
 * Seçili kişinin üstleri de açık başlar. Böylece seçili kişi ağaçta görünür.
 */
/*
 * Açıklık durumu sayfa yeniden kurulsa da korunur.
 * "/ag" ile "/ag/$ortakKodu" arasında geçince ağaç olduğu gibi kalır. Böylece sayfa sıçramaz.
 */
let saklanan: { secimler: ReadonlyMap<string, boolean>; hepsiKapali: boolean; toplu: TopluDurum } =
  { secimler: new Map(), hepsiKapali: false, toplu: null };

export function useAgacAcikligiMasaustu(seciliYol: ReadonlySet<string>): AgacAcikligiMasaustu {
  const [secimler, setSecimlerIc] = useState<ReadonlyMap<string, boolean>>(saklanan.secimler);
  const [hepsiKapali, setHepsiKapaliIc] = useState(saklanan.hepsiKapali);
  const [toplu, setTopluIc] = useState<TopluDurum>(saklanan.toplu);
  const setSecimler = useCallback(
    (
      deger:
        | ReadonlyMap<string, boolean>
        | ((o: ReadonlyMap<string, boolean>) => ReadonlyMap<string, boolean>),
    ) => {
      setSecimlerIc((onceki) => {
        const sonraki = typeof deger === 'function' ? deger(onceki) : deger;
        saklanan = { ...saklanan, secimler: sonraki };
        return sonraki;
      });
    },
    [],
  );
  const setHepsiKapali = useCallback((deger: boolean) => {
    saklanan = { ...saklanan, hepsiKapali: deger };
    setHepsiKapaliIc(deger);
  }, []);
  const setToplu = useCallback((deger: TopluDurum) => {
    saklanan = { ...saklanan, toplu: deger };
    setTopluIc(deger);
  }, []);

  const varsayilan = useCallback(
    (satir: AgSatiri) => !hepsiKapali && (satir.kendisi || seciliYol.has(satir.kod)),
    [hepsiKapali, seciliYol],
  );

  const acikMi = useCallback(
    (satir: AgSatiri) => secimler.get(satir.kod) ?? varsayilan(satir),
    [secimler, varsayilan],
  );

  const degistir = useCallback(
    (satir: AgSatiri) => {
      setToplu(null);
      setSecimler((onceki) => {
        const sonraki = new Map(onceki);
        sonraki.set(satir.kod, !(onceki.get(satir.kod) ?? varsayilan(satir)));
        return sonraki;
      });
    },
    [varsayilan, setSecimler, setToplu],
  );

  const hepsiniAc = useCallback(
    (satirlar: AgSatiri[]) => {
      const sonraki = new Map<string, boolean>();
      altiOlanKodlar(satirlar, sonraki, true);
      setHepsiKapali(false);
      setToplu('acik');
      setSecimler(sonraki);
    },
    [setHepsiKapali, setToplu, setSecimler],
  );

  const hepsiniKapat = useCallback(() => {
    setHepsiKapali(true);
    setToplu('kapali');
    setSecimler(new Map());
  }, [setHepsiKapali, setToplu, setSecimler]);

  return { toplu, acikMi, degistir, hepsiniAc, hepsiniKapat };
}

/** Seçili kişiye giden yoldaki üst kişilerin kodları. Seçili kişi bulunmazsa boştur. */
export function seciliYolu(satirlar: AgSatiri[], kod: string | null): Set<string> {
  const yol = new Set<string>();
  if (!kod) return yol;
  function ara(liste: AgSatiri[]): boolean {
    for (const satir of liste) {
      if (satir.kod === kod) return true;
      if (ara(satir.altlar)) {
        yol.add(satir.kod);
        return true;
      }
    }
    return false;
  }
  ara(satirlar);
  return yol;
}
