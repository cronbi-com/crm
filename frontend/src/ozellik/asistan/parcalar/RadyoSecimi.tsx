import { useEffect, useId, useRef } from 'react';
import stiller from './parcalar.module.css';

/**
 * Yan yana duran küçük tek seçim. Yerel radyo düğmeleri kullanılır. Ok tuşları seçenekler arasında gezer.
 * "satir" biçimi hep tek satırdır ve dar yerde kendi içinde yatay kayar. "sarili" alt satıra geçer.
 */
export function RadyoSecimi<T extends string>({
  etiket,
  aciklama,
  deger,
  secenekler,
  sec,
  bicim,
}: {
  /** Seçimin erişilebilir adı. */
  etiket: string;
  /** Seçimi anlatan öğenin kimliği. */
  aciklama?: string;
  deger: T;
  secenekler: readonly { deger: T; etiket: string }[];
  sec: (deger: T) => void;
  bicim: 'satir' | 'sarili';
}) {
  const ad = useId();
  const kap = useRef<HTMLFieldSetElement>(null);
  // Seçili seçenek kayan satırın görünen yerine gelir. Sayfa kaymaz.
  useEffect(() => {
    const satir = kap.current;
    const secili = satir?.querySelector('input:checked')?.closest('label');
    if (!satir || !secili) return;
    const bas = secili.offsetLeft - satir.offsetLeft;
    const son = bas + secili.offsetWidth;
    if (bas < satir.scrollLeft) satir.scrollLeft = bas;
    else if (son > satir.scrollLeft + satir.clientWidth) satir.scrollLeft = son - satir.clientWidth;
  }, [deger]);
  return (
    <fieldset ref={kap} className={stiller.kipler} data-bicim={bicim} aria-describedby={aciklama}>
      <legend className={stiller.gizli}>{etiket}</legend>
      {secenekler.map((secenek) => (
        <label key={secenek.deger} className={stiller.kip}>
          <input
            type="radio"
            name={ad}
            value={secenek.deger}
            checked={deger === secenek.deger}
            onChange={() => sec(secenek.deger)}
            className={stiller.gizliGirdi}
          />
          <span className={stiller.kipAdi}>{secenek.etiket}</span>
        </label>
      ))}
    </fieldset>
  );
}
