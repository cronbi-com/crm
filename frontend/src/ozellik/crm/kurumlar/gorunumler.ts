/** Kurum listesinin görünümleri. İlk görünüm varsayılandır. */
export const KURUM_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'pivot',
  'takvim',
  'zaman',
] as const;
export type KurumGorunumu = (typeof KURUM_GORUNUMLERI)[number];
