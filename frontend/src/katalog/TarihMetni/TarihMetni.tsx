import { tarih, tarihGunu } from '@/uygulama/bicim';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export interface TarihMetniOzellikleri {
  /** "YYYY-AA-GG" biçiminde tarih. */
  deger: string;
  /** true ise cümle içi biçim: "30 Kasım 2026 Pazartesi günü". */
  gunu?: boolean;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Tarihi "30 Kasım 2026 Pazartesi" biçiminde yazar. Sayısal tarih yazmaz. */
export function TarihMetni({ deger, gunu = false, ai }: TarihMetniOzellikleri) {
  return (
    <time {...aiOznitelikleri('tarih-metni', ai, tanim.ai.eylemler)} dateTime={deger}>
      {gunu ? tarihGunu(deger) : tarih(deger)}
    </time>
  );
}
