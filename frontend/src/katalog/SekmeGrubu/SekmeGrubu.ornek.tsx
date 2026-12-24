import type { JSX } from 'react';
import { SekmeGrubu } from './SekmeGrubu';

export const ornekler: Record<string, () => JSX.Element> = {
  suzgec: () => <SekmeGrubu aria-label="Görev süzgeci" options={['Bugün', 'Bu hafta', 'Hepsi']} />,
};
