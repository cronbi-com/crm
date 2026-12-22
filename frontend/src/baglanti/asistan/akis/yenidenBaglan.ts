/**
 * Kopan akışın yeniden bağlanma kuralı.
 *
 * Bekleme her denemede iki katına çıkar. Sunucu `retry` önerirse öneri daha uzunsa o kullanılır.
 * Üst sınır 4 saniyedir. En çok 3 deneme yapılır. Sonra akış hata verir.
 */
export const EN_COK_DENEME = 3;
const TABAN_MS = 500;
const TAVAN_MS = 4000;

/** `deneme` 1'den başlar. */
export function beklemeSuresi(deneme: number, sunucuOnerisi?: number): number {
  const ussel = Math.min(TAVAN_MS, TABAN_MS * 2 ** Math.max(0, deneme - 1));
  return Math.min(TAVAN_MS, Math.max(ussel, sunucuOnerisi ?? 0));
}

/** Verilen süre kadar bekler. Sinyal iptal edilirse hemen döner. */
export function bekle(ms: number, sinyal?: AbortSignal): Promise<void> {
  return new Promise((coz) => {
    if (sinyal?.aborted) {
      coz();
      return;
    }
    const zamanlayici = setTimeout(bitir, ms);
    function bitir() {
      clearTimeout(zamanlayici);
      sinyal?.removeEventListener('abort', bitir);
      coz();
    }
    sinyal?.addEventListener('abort', bitir, { once: true });
  });
}
