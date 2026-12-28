import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

/**
 * Menü uzundur ve kendi içinde kayar. Açık sayfanın bağlantısı görünen alanın dışında kalabilir.
 * Bu kanca adres değişince açık bağlantıyı menünün görünen alanına getirir.
 * Kaydırma anında olur. Sayfanın kendisi kaymaz, yalnız menü kayar.
 */
export function useAcikOgeyiGoster(ogeSayisi: number) {
  const menu = useRef<HTMLElement>(null);
  const yol = useLocation({ select: (konum) => konum.pathname });
  useEffect(() => {
    const kutu = menu.current;
    const acik = kutu?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!kutu || !acik) return;
    const kutuAlani = kutu.getBoundingClientRect();
    const ogeAlani = acik.getBoundingClientRect();
    // Menünün alt kenarı ekranın dışına taşabilir. Bu yüzden görünen alan ekranla sınırlanır.
    const ust = Math.max(kutuAlani.top, 0);
    // Menünün altındaki sabit bölüm öğenin üstünü örter. O yükseklik görünen alandan çıkar.
    const sabit = kutu.querySelector<HTMLElement>('[data-menu-alti]');
    if (sabit?.contains(acik)) return;
    const ortulen = sabit && getComputedStyle(sabit).position === 'sticky' ? sabit.offsetHeight : 0;
    const alt = Math.min(kutuAlani.bottom, window.innerHeight) - ortulen;
    if (ogeAlani.top < ust) {
      kutu.scrollTop -= ust - ogeAlani.top + PAY;
    } else if (ogeAlani.bottom > alt) {
      kutu.scrollTop += ogeAlani.bottom - alt + PAY;
    }
    // Menü rol yüklenince dolar. Bu yüzden öğe sayısı değişince de yeniden bakılır.
  }, [yol, ogeSayisi]);
  return menu;
}

/** Açık bağlantı kenara yapışmasın diye bırakılan boşluk. Birimi pikseldir. */
const PAY = 16;
