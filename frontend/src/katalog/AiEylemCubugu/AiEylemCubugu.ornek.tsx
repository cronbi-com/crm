import type { JSX } from 'react';
import { AiEylemCubugu } from './AiEylemCubugu';

const sec = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  uclu: () => (
    <AiEylemCubugu
      uclu
      bicim="sayfa"
      eylemler={['acikla', 'sor', 'rapor']}
      konu="Kasım 2026 hakedişi"
      sec={sec}
    />
  ),
  kapaliEylem: () => (
    <AiEylemCubugu
      uclu
      bicim="sayfa"
      eylemler={['acikla']}
      yasakEylemler={[{ eylem: 'rapor', neden: 'Bu karar için rapor yok.' }]}
      konu="Prim kararı"
      sec={sec}
    />
  ),
  satir: () => (
    <AiEylemCubugu bicim="satir" eylemler={['acikla', 'taslak']} konu="Prim kararı" sec={sec} />
  ),
};
