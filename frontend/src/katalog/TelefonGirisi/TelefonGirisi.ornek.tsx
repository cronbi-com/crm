import type { JSX } from 'react';
import { TelefonGirisi } from './TelefonGirisi';

export const ornekler: Record<string, () => JSX.Element> = {
  Bos: () => <TelefonGirisi aria-label="Telefon" />,
  Dolu: () => <TelefonGirisi aria-label="Telefon" value="+90 555 000 00 00" />,
};
