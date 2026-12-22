import type { JSX } from 'react';
import { HataDurumu } from './HataDurumu';

export const ornekler: Record<string, () => JSX.Element> = {
  varsayilan: () => <HataDurumu />,
  tekrarDenemeli: () => (
    <HataDurumu baslik="Hakediş bilgisi açılmadı." tekrarDene={() => undefined} />
  ),
};
