/**
 * Aday listesinin görünümleri. İlk görünüm varsayılandır.
 * Zaman çizelgesi adaylara harcanan süreyi gösterir. Süreyi sunucu toplar.
 */
export const ADAY_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'huni',
  'pivot',
  'takvim',
  'zaman',
] as const;
export type AdayGorunumu = (typeof ADAY_GORUNUMLERI)[number];
