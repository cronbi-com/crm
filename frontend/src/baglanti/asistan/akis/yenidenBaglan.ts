/**
 * Kopan akışın yeniden bağlanma kuralı.
 *
 * Bekleme her denemede iki katına çıkar. Sunucu `retry` önerirse öneri daha uzunsa o kullanılır.
 * Üst sınır 4 saniyedir. En çok 3 deneme yapılır. Sonra akış hata verir.
 */
export const EN_COK_DENEME = 3;
/**
 * Sunucu akışı açık tutmaz. O ana kadarki olayları verip kapatır. Olaysız düzgün kapanış hata değildir.
 * Yeni olay bu kadar süre gelmezse çalışma kopmuş sayılır. Süre sunucudaki iş sınırından (5 dakika) uzundur.
 */
export const EN_UZUN_SESSIZLIK_MS = 6 * 60 * 1000;
export const YOKLAMA_ARALIGI_MS = 1000;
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
