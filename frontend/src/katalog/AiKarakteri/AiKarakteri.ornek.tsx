import type { JSX } from 'react';
import { AiKarakteri } from './AiKarakteri';

export const ornekler: Record<string, () => JSX.Element> = {
  orta: () => <AiKarakteri />,
  kucuk: () => <AiKarakteri boyut="kucuk" />,
  bakiyor: () => <AiKarakteri bakis="asagi" bakiyor dikkat={false} />,
};
