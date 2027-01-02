import { useSyncExternalStore } from 'react';

/** Alt çubuk bu yükseklikte yapışmaz. Değer `AltEylemCubugu.module.css` ile aynıdır. */
const SORGU = '(max-height: 420px)';

function liste(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(SORGU);
}

function abone(dinleyici: () => void): () => void {
  const sorgu = liste();
  sorgu?.addEventListener('change', dinleyici);
  return () => sorgu?.removeEventListener('change', dinleyici);
}

/** Ekran kısa mı? Yatay telefonda alt çubuk sayfanın sonundadır, ana düğme orada bulunmaz. */
export function useKisaEkran(): boolean {
  return useSyncExternalStore(
    abone,
    () => liste()?.matches ?? false,
    () => false,
  );
}
