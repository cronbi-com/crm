import type { JSX } from 'react';
import { ORNEK_MODEL } from '@/katalog/VeriGorunumu/ornekVeri';
import { SatirListesi } from './SatirListesi';

export const ornekler: Record<string, () => JSX.Element> = {
  Duz: () => <SatirListesi model={ORNEK_MODEL} baslik="Kasım 2026 ödülleri" />,
  Baglantili: () => (
    <SatirListesi
      model={{ ...ORNEK_MODEL, satirBaglantisi: (s) => `/hakedis/2026-11/satir/${s.kimlik}` }}
      baslik="Kasım 2026 ödülleri"
    />
  ),
};
