import { ay } from '@/uygulama/bicim';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export interface AyMetniOzellikleri {
  /** "YYYY-AA" biçiminde ay. */
  deger: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Ayı "Kasım 2026" biçiminde yazar. */
export function AyMetni({ deger, ai }: AyMetniOzellikleri) {
  return (
    <time {...aiOznitelikleri('ay-metni', ai, tanim.ai.eylemler)} dateTime={deger}>
      {ay(deger)}
    </time>
  );
}
