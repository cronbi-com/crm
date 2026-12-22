import type { JSX } from 'react';
import { TutarCumlesi } from './TutarCumlesi';

export const ornekler: Record<string, () => JSX.Element> = {
  kazanc: () => <TutarCumlesi deger={12450} kalip="Bu ay {{tutar}} kazandınız." />,
  kuruslu: () => <TutarCumlesi deger={22068.69} kalip="Yılmaz Tekstil {{tutar}} ödedi." />,
  vurgusuz: () => (
    <TutarCumlesi deger={3100000} kalip="Şirkete {{tutar}} katkı payı kaldı." vurgu={false} />
  ),
};
