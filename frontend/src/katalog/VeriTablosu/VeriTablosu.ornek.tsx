import type { JSX } from 'react';
import { ORNEK_MODEL } from '@/katalog/VeriGorunumu/ornekVeri';
import { VeriTablosu } from './VeriTablosu';

export const ornekler: Record<string, () => JSX.Element> = {
  Duz: () => <VeriTablosu model={ORNEK_MODEL} baslik="Kasım 2026 ödülleri" />,
  Baglantili: () => (
    <VeriTablosu
      model={{ ...ORNEK_MODEL, satirBaglantisi: (s) => `/hakedis/2026-11/satir/${s.kimlik}` }}
      baslik="Kasım 2026 ödülleri"
    />
  ),
};
