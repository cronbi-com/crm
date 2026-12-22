/** Kişi listesinin görünümleri. İlk görünüm varsayılandır. */
export const KISI_GORUNUMLERI = ['liste', 'tablo', 'pano', 'bolunmus'] as const;
export type KisiGorunumu = (typeof KISI_GORUNUMLERI)[number];
