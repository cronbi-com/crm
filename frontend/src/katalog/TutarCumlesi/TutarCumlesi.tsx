import { tutar } from '@/uygulama/bicim';
import stiller from './TutarCumlesi.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

const YER_TUTUCU = '{{tutar}}';

export interface TutarCumlesiOzellikleri {
  /** Sunucudan gelen tutar. Burada hesap yapılmaz. */
  deger: number;
  /** Tam cümle. Tutarın yeri `{{tutar}}` ile gösterilir. */
  kalip: string;
  /** Tutar kalın yazılır. Varsayılan: açık. */
  vurgu?: boolean;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Tutarı her zaman bir cümlenin içinde gösterir. Tek başına sayı yazılmaz. */
export function TutarCumlesi({ deger, kalip, vurgu = true, ai }: TutarCumlesiOzellikleri) {
  const yer = kalip.indexOf(YER_TUTUCU);
  if (yer < 0) {
    throw new RangeError('Kalıp {{tutar}} yerini içermelidir.');
  }
  const once = kalip.slice(0, yer);
  const sonra = kalip.slice(yer + YER_TUTUCU.length);
  const tutarMetni = tutar(deger);
  return (
    <span
      className={stiller.cumle}
      {...aiOznitelikleri('tutar-cumlesi', ai, tanim.ai.eylemler, true)}
    >
      {once}
      {vurgu ? (
        <strong className={stiller.tutar}>{tutarMetni}</strong>
      ) : (
        <span className={stiller.duz}>{tutarMetni}</span>
      )}
      {sonra}
    </span>
  );
}
