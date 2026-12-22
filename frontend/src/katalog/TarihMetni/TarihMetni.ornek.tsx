import type { JSX } from 'react';
import { TarihMetni } from './TarihMetni';

export const ornekler: Record<string, () => JSX.Element> = {
  Tarih: () => <TarihMetni deger="2026-11-30" />,
  CumleIcinde: () => (
    <p>
      Ödeme <TarihMetni deger="2026-12-05" gunu /> yapılacak.
    </p>
  ),
};
