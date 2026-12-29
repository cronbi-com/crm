import type { JSX } from 'react';
import { DurumEtiketi, type EtiketDurumu } from './DurumEtiketi';

const DURUMLAR: EtiketDurumu[] = [
  'bekliyor',
  'odendi',
  'iptal',
  'taslak',
  'onayli',
  'on-kapanis',
  'acik',
  'kapandi',
  'uyari',
  'bagli-degil',
  'kurulmadi',
  'kayit',
];

export const ornekler: Record<string, () => JSX.Element> = {
  hepsi: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-bosluk-b2)' }}>
      {DURUMLAR.map((durum) => (
        <DurumEtiketi key={durum} durum={durum} />
      ))}
    </div>
  ),
  ozelMetin: () => <DurumEtiketi durum="bekliyor" metin="Fatura bekleniyor" />,
};
