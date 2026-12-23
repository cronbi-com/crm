/**
 * Kişi listesinin görünümleri. İlk görünüm varsayılandır.
 * Huni ilişkinin fırsattan satışa nasıl ilerlediğini gösterir. Özet tablo kişileri kurumunun
 * şehrine ve sektörüne göre sayar. Zaman çizelgesi kişiyle yapılan görüşmeleri gün gün gösterir.
 * Bütün sayıları sunucu hesaplar.
 */
export const KISI_GORUNUMLERI = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'huni',
  'pivot',
  'takvim',
  'zaman',
] as const;
export type KisiGorunumu = (typeof KISI_GORUNUMLERI)[number];
