import type { JSX } from 'react';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { BilgiKutusu } from './BilgiKutusu';

export const ornekler: Record<string, () => JSX.Element> = {
  basliksiz: () => <BilgiKutusu>Ödemeler her ayın son iş günü yapılır.</BilgiKutusu>,
  baslikli: () => (
    <BilgiKutusu baslik="Oran nasıl belirlenir?">
      Oranınız o aydaki toplam tahsilatınıza göre belirlenir. Bu ay oranınız %30 oldu.
    </BilgiKutusu>
  ),
  eylemli: () => (
    <BilgiKutusu baslik="Ödeme günü" eylem={<IkincilDugme>Ödemeleri görün</IkincilDugme>}>
      Ödemeler her ayın son iş günü yapılır.
    </BilgiKutusu>
  ),
};
