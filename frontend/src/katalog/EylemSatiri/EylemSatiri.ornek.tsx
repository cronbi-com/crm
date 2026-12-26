import type { JSX } from 'react';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { EylemSatiri } from './EylemSatiri';

export const ornekler: Record<string, () => JSX.Element> = {
  kayit: () => (
    <EylemSatiri
      yer="kayit"
      eylemler={[
        { kimlik: 'not', etiket: 'Not ekleyin', kisaEtiket: 'Not' },
        { kimlik: 'randevu', etiket: 'Randevu verin', kisaEtiket: 'Randevu' },
      ]}
    />
  ),
  satir: () => (
    <EylemSatiri>
      <IkincilDugme>Görev ekleyin</IkincilDugme>
      <IkincilDugme>Bilgileri düzenleyin</IkincilDugme>
    </EylemSatiri>
  ),
};
