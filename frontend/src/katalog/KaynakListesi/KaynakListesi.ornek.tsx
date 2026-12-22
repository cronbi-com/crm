import type { JSX } from 'react';
import { KaynakListesi } from './KaynakListesi';

export const ornekler: Record<string, () => JSX.Element> = {
  iki: () => (
    <KaynakListesi
      baslik="Kaynaklar (2)"
      aciklama="Cevap bu kayıtlara dayanır."
      kaynaklar={[
        { baslik: 'Kasım 2026', adres: '/hakedis/2026-11' },
        { baslik: 'Ödemelerim', adres: '/odemeler' },
      ]}
    />
  ),
};
