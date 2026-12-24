import { sureGorunumuSuz } from '@/baglanti/kip';

/**
 * Aday listesinin görünümleri. İlk görünüm varsayılandır.
 * Zaman çizelgesi adaylara harcanan süreyi gösterir. Süreyi sunucu toplar.
 */
const TUM_GORUNUMLER = [
  'liste',
  'tablo',
  'pano',
  'bolunmus',
  'huni',
  'pivot',
  'takvim',
  'zaman',
] as const;
export type AdayGorunumu = (typeof TUM_GORUNUMLER)[number];
export const ADAY_GORUNUMLERI: readonly AdayGorunumu[] = sureGorunumuSuz(TUM_GORUNUMLER);
