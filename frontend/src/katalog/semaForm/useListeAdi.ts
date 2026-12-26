import { useEffect } from 'react';

/**
 * antd açılan listeye ad vermez. Liste alanın başlığıyla adlandırılır.
 * Böylece ekran okuyucu listeyi adıyla okur.
 */
export function useListeAdi(
  kimlik: string | undefined,
  baslik: string | undefined,
  acik: boolean,
  /** Seçenekler sonradan gelirse liste yeniden adlandırılır. */
  secenekSayisi = 0,
): void {
  useEffect(() => {
    if (!acik || !kimlik || !baslik) return undefined;
    const adVer = () => {
      const liste = document.getElementById(`${kimlik}_list`);
      if (liste?.getAttribute('role') === 'listbox') liste.setAttribute('aria-label', baslik);
    };
    adVer();
    const zamanlayici = window.setTimeout(adVer, 0);
    return () => window.clearTimeout(zamanlayici);
  }, [acik, kimlik, baslik, secenekSayisi]);
}
