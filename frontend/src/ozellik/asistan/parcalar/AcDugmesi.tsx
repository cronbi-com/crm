import type { ReactNode, Ref } from 'react';
import { CaretDownIcon } from '@/tasarim/simge';
import stiller from './parcalar.module.css';

/** Bir parçayı açıp kapatan küçük yazı düğmesi. Sondaki ok parçanın durumunu gösterir. */
export function AcDugmesi({
  acik,
  degistir,
  parca,
  dugmeRef,
  children,
}: {
  acik: boolean;
  degistir: (acik: boolean) => void;
  /** Açılan parçanın kimliği. */
  parca: string;
  dugmeRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={dugmeRef}
      type="button"
      className={stiller.acDugmesi}
      aria-expanded={acik}
      aria-controls={parca}
      onClick={() => degistir(!acik)}
    >
      <span>{children}</span>
      <CaretDownIcon aria-hidden size="1em" className={stiller.acOku} />
    </button>
  );
}
