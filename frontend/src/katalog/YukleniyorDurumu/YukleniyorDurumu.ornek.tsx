import type { JSX } from 'react';
import { YukleniyorDurumu } from './YukleniyorDurumu';

export const ornekler: Record<string, () => JSX.Element> = {
  varsayilan: () => <YukleniyorDurumu />,
  ozelMetin: () => <YukleniyorDurumu metin="Kasım hakedişiniz yükleniyor" />,
};
