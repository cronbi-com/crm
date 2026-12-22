import type { JSX } from 'react';
import { IzAdimlari } from './IzAdimlari';

export const ornekler: Record<string, () => JSX.Element> = {
  HakedisIzi: () => (
    <IzAdimlari
      adimlar={[
        {
          blok: 'tahsilat',
          aciklama: 'Yılmaz Tekstil 12 Kasım 2026 Perşembe günü 22.068 ₺ ödedi.',
        },
        { blok: 'sahiplik', aciklama: 'Bu müşteriyi siz getirdiniz.' },
        {
          blok: 'kademe',
          aciklama: 'Kasım ayında toplam 132.000 ₺ tahsilat yaptınız. Bu yüzden oranınız %30 oldu.',
          kuralSurumu: '3',
        },
        { blok: 'sonuc', aciklama: '22.068 ₺ × %30 = 6.620 ₺ hakediş kazandınız.' },
      ]}
    />
  ),
};
