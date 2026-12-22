/**
 * Görev listesinin görünümleri. İlk görünüm varsayılandır.
 * Huni yoktur. Görevin aşaması yoktur, yalnız açık ya da tamamlanmış olur.
 */
export const GOREV_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'takvim',
  'zaman',
  'pivot',
] as const;
export type GorevGorunumu = (typeof GOREV_GORUNUMLERI)[number];
