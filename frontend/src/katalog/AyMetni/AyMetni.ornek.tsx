import type { JSX } from 'react';
import { AyMetni } from './AyMetni';

export const ornekler: Record<string, () => JSX.Element> = {
  Ay: () => <AyMetni deger="2026-11" />,
  CumleIcinde: () => (
    <p>
      <AyMetni deger="2026-11" /> ayı henüz kapanmadı.
    </p>
  ),
};
