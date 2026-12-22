/**
 * Kişi listesinin görünümleri. İlk görünüm varsayılandır.
 * Huni, özet tablo ve zaman çizelgesi yoktur. Kişinin aşaması, ikinci sayım boyutu ve süresi yoktur.
 */
export const KISI_GORUNUMLERI = ['liste', 'tablo', 'pano', 'bolunmus', 'takvim'] as const;
export type KisiGorunumu = (typeof KISI_GORUNUMLERI)[number];
