import type { JSX } from 'react';
import { AiDugmesi } from './AiDugmesi';

export const ornekler: Record<string, () => JSX.Element> = {
  ucEylem: () => (
    <AiDugmesi
      ai={{
        nesne: { tur: 'hakedis-ayi', kimlik: '2026-11' },
        konu: 'Kasım 2026 hakedişi',
        uretim: 'ornek',
      }}
    />
  ),
  kapaliEylem: () => (
    <AiDugmesi
      ai={{
        nesne: { tur: 'karar', kimlik: 'K-0002' },
        konu: 'Kadrolu uzman prim oranı kararı',
        eylemler: ['acikla', 'sor'],
        yasakEylemler: [{ eylem: 'rapor', neden: 'Bu karar için rapor yok.' }],
      }}
    />
  ),
};
