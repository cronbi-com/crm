import type { JSX } from 'react';
import { Gecis } from './Gecis';

export const ornekler: Record<string, () => JSX.Element> = {
  kayit: () => (
    <Gecis anahtar="kasim">
      <p>Kasım 2026 hakedişi</p>
    </Gecis>
  ),
};
