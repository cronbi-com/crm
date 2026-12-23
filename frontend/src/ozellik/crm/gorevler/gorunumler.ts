/**
 * Görev listesinin görünümleri. İlk görünüm varsayılandır.
 * Huni açılan görevlerin kaçının gününün geldiğini, kaçının tamamlandığını ve kaçının zamanında
 * tamamlandığını gösterir. Sayıları sunucu hesaplar.
 */
export const GOREV_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'takvim',
  'zaman',
  'pivot',
  'huni',
] as const;
export type GorevGorunumu = (typeof GOREV_GORUNUMLERI)[number];
