/** Teklif sayfasındaki tutar sorusunun başlığı. Fırsat sayfası adresin sonuna bu kimliği ekler. */
export const FIRSAT_SORUSU = 'firsat-sorusu';

export const soruyaOdaklan = (): void => document.getElementById(FIRSAT_SORUSU)?.focus();
