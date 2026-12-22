import { Button } from 'antd';
import type { JSX } from 'react';
import { KararKarti } from './KararKarti';

export const ornekler: Record<string, () => JSX.Element> = {
  OdemeOnayi: () => (
    <KararKarti
      baslik="Ödeme talebini onaylayın"
      aciklama="Ayşe Demir kasım ayı hakedişini istedi."
      tutarCumlesi="Ayşe Demir'e 6.620 ₺ ödenecek."
      sonTarih="2026-11-30"
      durum="bekliyor"
      eylem={<Button type="primary">Talebi onaylayın</Button>}
    />
  ),
  Gecikmis: () => (
    <KararKarti
      baslik="Faturayı isteyin"
      aciklama="Demir Ayakkabı ekim ayı faturasını göndermedi."
      sonTarih="2026-11-10"
      durum="gecikti"
      eylem={<Button type="primary">Hatırlatma gönderin</Button>}
    />
  ),
};
