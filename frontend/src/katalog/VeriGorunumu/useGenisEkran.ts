import { useSyncExternalStore } from 'react';

const GENIS_SORGU = '(min-width: 1024px)';

function abone(bildir: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => undefined;
  }
  const sorgu = window.matchMedia(GENIS_SORGU);
  sorgu.addEventListener('change', bildir);
  return () => sorgu.removeEventListener('change', bildir);
}

function anlik(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia(GENIS_SORGU).matches;
}

/** Ekran 1024 CSS px ya da daha genişse true döner. Telefon önce gelir. */
export function useGenisEkran(): boolean {
  return useSyncExternalStore(abone, anlik, () => false);
}
