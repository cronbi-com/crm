/** "/yonetim/odemeler?ay=2026-10" adresini yol ve arama değerlerine ayırır. */
export function adresiAyir(adres: string): { yol: string; arama: Record<string, string> } {
  const [yol = '/', sorgu = ''] = adres.split('?');
  return { yol, arama: Object.fromEntries(new URLSearchParams(sorgu)) };
}
