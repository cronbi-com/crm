import type { JSX } from 'react';
import { UretimEtiketi } from './UretimEtiketi';

export const ornekler: Record<string, () => JSX.Element> = {
  kurallar: () => <UretimEtiketi uretim="kural" veriZamani="2026-11-19T02:10:00" />,
  yapayZeka: () => <UretimEtiketi uretim="yapay-zeka" />,
  ornekVeri: () => <UretimEtiketi uretim="ornek" veriZamani="2026-11-19" />,
};
