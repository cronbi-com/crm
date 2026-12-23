/**
 * Kurum listesinin görünümleri. İlk görünüm varsayılandır.
 * Huni kurumla ilişkinin fırsattan satışa nasıl ilerlediğini gösterir. Sayıları sunucu hesaplar.
 */
export const KURUM_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'huni',
  'pivot',
  'takvim',
  'zaman',
] as const;
export type KurumGorunumu = (typeof KURUM_GORUNUMLERI)[number];
