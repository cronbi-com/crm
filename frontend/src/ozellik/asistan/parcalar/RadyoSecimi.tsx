import { useId } from 'react';
import stiller from './parcalar.module.css';

/** Yan yana duran tek seçim. Yerel radyo düğmeleri kullanılır. Ok tuşları seçenekler arasında gezer. */
export function RadyoSecimi<T extends string>({
  etiket,
  deger,
  secenekler,
  sec,
}: {
  /** Seçimin erişilebilir adı. */
  etiket: string;
  deger: T;
  secenekler: readonly { deger: T; etiket: string }[];
  sec: (deger: T) => void;
}) {
  const ad = useId();
  return (
    <fieldset className={stiller.kipler}>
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
          <span>{secenek.etiket}</span>
        </label>
      ))}
    </fieldset>
  );
}
