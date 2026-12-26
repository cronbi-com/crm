/**
 * Düğmenin kısa adı: tam adın son sözü. Düğme adları fiille biter.
 * Örnek: "Yeni aday ekleyin" adının kısası "Ekleyin" olur. Tam ad ekran okuyucuda kalır.
 */
export function kisaAd(ad: string): string {
  const son = ad.trim().split(/\s+/).at(-1) ?? '';
  return son.charAt(0).toLocaleUpperCase('tr') + son.slice(1);
}
