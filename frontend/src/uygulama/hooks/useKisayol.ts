import { useEffect } from 'react';

/** Ctrl+K ya da Cmd+K tuşuna basıldı mı? */
export function kisayolMu(olay: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>) {
  return (olay.ctrlKey || olay.metaKey) && !olay.altKey && olay.key.toLowerCase() === 'k';
}

/** Ctrl+K ya da Cmd+K niyet yüzeyini açar. Tarayıcının kendi kısayolu engellenir. */
export function useKisayol(ac: () => void, etkin = true): void {
  useEffect(() => {
    if (!etkin) return undefined;
    const dinle = (olay: KeyboardEvent) => {
      if (!kisayolMu(olay)) return;
      olay.preventDefault();
      ac();
    };
    window.addEventListener('keydown', dinle);
    return () => window.removeEventListener('keydown', dinle);
  }, [ac, etkin]);
}
