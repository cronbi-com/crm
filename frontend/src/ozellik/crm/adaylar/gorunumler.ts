/**
 * Aday listesinin görünümleri. İlk görünüm varsayılandır.
 * Zaman çizelgesi yoktur. Sunucudaki süre kaydı yalnız fırsatları tutar.
 */
export const ADAY_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'huni',
  'pivot',
  'takvim',
] as const;
export type AdayGorunumu = (typeof ADAY_GORUNUMLERI)[number];
