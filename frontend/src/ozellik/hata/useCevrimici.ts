import { useSyncExternalStore } from 'react';

function abone(dinleyici: () => void): () => void {
  window.addEventListener('online', dinleyici);
  window.addEventListener('offline', dinleyici);
  return () => {
    window.removeEventListener('online', dinleyici);
    window.removeEventListener('offline', dinleyici);
  };
}

/** Cihaz internete bağlı mı? Bağlantı gidip gelince değer kendiliğinden değişir. */
export function useCevrimici(): boolean {
  return useSyncExternalStore(
    abone,
    () => navigator.onLine,
    () => true,
  );
}
