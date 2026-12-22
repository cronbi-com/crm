import type { JSX } from 'react';
import { IkincilDugme } from './IkincilDugme';

export const ornekler: Record<string, () => JSX.Element> = {
  kopyala: () => <IkincilDugme>Bağlantıyı kopyalayın</IkincilDugme>,
  tekrarDene: () => <IkincilDugme>Tekrar deneyin</IkincilDugme>,
  devreDisi: () => <IkincilDugme disabled>Raporu indirin</IkincilDugme>,
};
