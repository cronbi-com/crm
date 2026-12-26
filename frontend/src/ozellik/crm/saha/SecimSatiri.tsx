import { Checkbox, ConfigProvider, Radio } from 'antd';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Simge } from '@/tasarim/simge';
import stiller from './secimSatiri.module.css';

/** İşaret 24 pikseldir. Satırın bütünü dokunma alanıdır. */
const ISARET = 24;
const TEMA = {
  components: {
    Checkbox: { controlInteractiveSize: ISARET },
    Radio: { radioSize: ISARET, dotSize: 10 },
  },
};

/** Simge yazının yanında durur ve onu tekrar eder. Ekran okuyucu yalnız yazıyı okur. */
function Yazi({ simge: Resim, children }: { simge: Simge; children: ReactNode }) {
  return (
    <span className={stiller.yazi}>
      <Resim aria-hidden size={ISARET} className={stiller.simge} />
      <span>{children}</span>
    </span>
  );
}

/** Birden çok seçilebilen satır. İkinci dokunuş işareti kaldırır. */
export function OnayliSatir({
  secili,
  degisti,
  simge,
  children,
}: {
  secili: boolean;
  degisti: (secili: boolean) => void;
  simge: Simge;
  children: ReactNode;
}) {
  return (
    <ConfigProvider theme={TEMA}>
      <Checkbox
        className={stiller.satir}
        checked={secili}
        onChange={(olay) => degisti(olay.target.checked)}
      >
        <Yazi simge={simge}>{children}</Yazi>
      </Checkbox>
    </ConfigProvider>
  );
}

/** Ok tuşları yalnız odağı taşır. Seçim boşluk ya da Enter ile yapılır, soru erken ilerlemez. */
function oklarlaGez(olay: KeyboardEvent<HTMLDivElement>) {
  const { target, key } = olay;
  if (!(target instanceof HTMLInputElement)) return;
  if (key === 'Enter') {
    olay.preventDefault();
    target.click();
    return;
  }
  const yon = ['ArrowDown', 'ArrowRight'].includes(key)
    ? 1
    : ['ArrowUp', 'ArrowLeft'].includes(key)
      ? -1
      : 0;
  if (yon === 0) return;
  olay.preventDefault();
  const hepsi = [...olay.currentTarget.querySelectorAll('input')];
  hepsi.at((hepsi.indexOf(target) + yon) % hepsi.length)?.focus();
}

export interface TekSecenek<K extends string> {
  kod: K;
  ad: ReactNode;
  simge: Simge;
}

/** Tek seçilen satırlar. Solda yuvarlak işaret durur. */
export function TekSecim<K extends string>({
  etiket,
  secenekler,
  secili,
  sec,
}: {
  /** Grubun adı. Ekran okuyucu okur. */
  etiket: string;
  secenekler: readonly TekSecenek<K>[];
  secili: K | undefined;
  sec: (kod: K) => void;
}) {
  return (
    <ConfigProvider theme={TEMA}>
      <div role="radiogroup" aria-label={etiket} className={stiller.liste} onKeyDown={oklarlaGez}>
        {secenekler.map(({ kod, ad, simge }) => (
          <Radio
            key={kod}
            className={stiller.satir}
            checked={kod === secili}
            onChange={() => sec(kod)}
          >
            <Yazi simge={simge}>{ad}</Yazi>
          </Radio>
        ))}
      </div>
    </ConfigProvider>
  );
}
