import type { JSX } from 'react';
import { VeriGorunumu } from './VeriGorunumu';
import { ORNEK_MODEL } from './ornekVeri';

export const ornekler: Record<string, () => JSX.Element> = {
  OdulListesi: () => <VeriGorunumu model={ORNEK_MODEL} baslik="Kasım 2026 ödülleri" />,
  Baglantili: () => (
    <VeriGorunumu
      model={{ ...ORNEK_MODEL, satirBaglantisi: (s) => `/hakedis/2026-11/satir/${s.kimlik}` }}
      baslik="Kasım 2026 ödülleri"
    />
  ),
};
