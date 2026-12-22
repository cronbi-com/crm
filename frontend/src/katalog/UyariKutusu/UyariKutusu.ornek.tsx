import type { JSX } from 'react';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from './UyariKutusu';

export const ornekler: Record<string, () => JSX.Element> = {
  basliksiz: () => <UyariKutusu>Kasım faturanız henüz gelmedi.</UyariKutusu>,
  baslikli: () => (
    <UyariKutusu baslik="Fatura eksik">
      Kasım faturanızı 28 Kasım 2026 Cumartesi gününe kadar yükleyin. Fatura gelmezse ödeme gecikir.
    </UyariKutusu>
  ),
  eylemli: () => (
    <UyariKutusu baslik="Fatura eksik" eylem={<IkincilDugme>Faturayı yükleyin</IkincilDugme>}>
      Kasım faturanız henüz gelmedi. Fatura gelmezse ödeme gecikir.
    </UyariKutusu>
  ),
};
