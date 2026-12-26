import type { JSX } from 'react';
import { SecimDugmesi } from './SecimDugmesi';

export const ornekler: Record<string, () => JSX.Element> = {
  durum: () => <SecimDugmesi>Durum seçin</SecimDugmesi>,
  devreDisi: () => <SecimDugmesi disabled>Aşama seçin</SecimDugmesi>,
};
