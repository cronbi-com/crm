import type { JSX } from 'react';
import { AnaDugme } from './AnaDugme';

export const ornekler: Record<string, () => JSX.Element> = {
  kararlar: () => <AnaDugme>Kararları görün</AnaDugme>,
  ayKapanisi: () => <AnaDugme>Ayı kapatın</AnaDugme>,
  yukleniyor: () => <AnaDugme loading>Ödemeleri onaylayın</AnaDugme>,
  devreDisi: () => <AnaDugme disabled>Faturayı gönderin</AnaDugme>,
};
