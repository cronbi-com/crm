import { useEffect } from 'react';

/** Yeni adayın sayfası açılınca arama düğmesine gelen dokunuş bu süre boyunca sayılmaz, milisaniye. */
const PAY = 600;

/**
 * "Kaydedin ve sıradaki adaya geçin" ile "Telefonla arayın" aynı yerdedir.
 * Kaydetme düğmesine iki kez basan kişi yeni adayı istemeden aramaz.
 * Klavyenin ve ekran okuyucunun tıklamasında `detail` sıfırdır. O tıklama engellenmez.
 */
export function useSabirsizDokunus(etkin: boolean) {
  useEffect(() => {
    if (!etkin) return undefined;
    const yut = (olay: MouseEvent) => {
      if (olay.detail === 0 || !(olay.target instanceof Element)) return;
      if (!olay.target.closest('a[href^="tel:"][data-katalog="ana-dugme"]')) return;
      olay.preventDefault();
      olay.stopPropagation();
    };
    window.addEventListener('click', yut, true);
    const sinir = setTimeout(() => window.removeEventListener('click', yut, true), PAY);
    return () => {
      clearTimeout(sinir);
      window.removeEventListener('click', yut, true);
    };
  }, [etkin]);
}
