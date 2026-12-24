import type { JSX } from 'react';
import { YukleniyorDurumu } from './YukleniyorDurumu';

export const ornekler: Record<string, () => JSX.Element> = {
  varsayilan: () => <YukleniyorDurumu />,
  liste: () => <YukleniyorDurumu bicim="liste" />,
  satirlar: () => <YukleniyorDurumu bicim="satirlar" />,
  kayit: () => <YukleniyorDurumu bicim="kayit" />,
  sayfa: () => <YukleniyorDurumu bicim="sayfa" />,
  ozelMetin: () => <YukleniyorDurumu metin="Kasım hakedişiniz yükleniyor" />,
};
