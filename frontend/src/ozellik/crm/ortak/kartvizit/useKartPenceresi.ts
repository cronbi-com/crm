import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Yuz } from './kart';
import { useAdresCapasi } from './useAdresCapasi';

type Dugme = HTMLButtonElement | HTMLAnchorElement;

/**
 * Büyük fotoğraf penceresinin açılması, kapanması ve odağın geri dönmesi.
 * `dugme` verilmezse odak, pencereyi açan düğmeye döner.
 */
export function useKartPenceresi(
  /** Sayfadaki yeri ve kaydı anlatan tek ad. Adresin sonuna yazılır. */
  yer: string,
  {
    dugme,
    kapaninca,
  }: { dugme?: RefObject<Dugme | null> | undefined; kapaninca?: (() => void) | undefined } = {},
) {
  const { acik, ac, kapat } = useAdresCapasi(`kartvizit-${yer}`);
  const [ilkYuz, setIlkYuz] = useState<Yuz>('on');
  // Pencere kapanma hareketi bitene kadar çizilir. Kapalıyken satır başına ek yük yoktur.
  const [cizilir, setCizilir] = useState(acik);
  if (acik && !cizilir) setCizilir(true);
  const tetik = useRef<HTMLElement | null>(null);
  // Odak, pencere ağaçtan çıkınca döner. Pencere durdukça odağı kendi içinde tutar.
  const cizildi = useRef(cizilir);
  useEffect(() => {
    if (cizildi.current && !cizilir) {
      const hedef = dugme ? dugme.current : tetik.current;
      // Düğme silinen kartla birlikte gittiyse odak ekranın başlığına gelir.
      if (hedef?.isConnected) hedef.focus();
      else document.querySelector<HTMLElement>('[data-adim-basligi]')?.focus();
    }
    cizildi.current = cizilir;
  }, [cizilir, dugme]);

  return {
    cizilir,
    ac(basilan: HTMLElement | null, yuz: Yuz = 'on') {
      tetik.current = basilan;
      setIlkYuz(yuz);
      ac();
    },
    pencere: {
      acik,
      kapat,
      ilkYuz,
      kapandi() {
        setCizilir(false);
        kapaninca?.();
      },
    },
  };
}
