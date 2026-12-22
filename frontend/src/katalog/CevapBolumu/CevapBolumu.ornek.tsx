import type { JSX } from 'react';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { CevapBolumu } from './CevapBolumu';

export const ornekler: Record<string, () => JSX.Element> = {
  ortakBugun: () => (
    <CevapBolumu baslik="Bu ayın özeti">
      <p>
        <TutarCumlesi deger={12450} kalip="Bu ay {{tutar}} kazandınız." />
      </p>
      <p>Ödeme 30 Kasım 2026 Pazartesi günü yapılacak.</p>
    </CevapBolumu>
  ),
  sahipOzet: () => (
    <CevapBolumu>
      <p>
        <TutarCumlesi deger={1240000} kalip="Bu ay ortaklara {{tutar}} ödeyeceksiniz." />
      </p>
    </CevapBolumu>
  ),
};
