import type { JSX } from 'react';
import { NumaraliAdimlar } from './NumaraliAdimlar';

export const ornekler: Record<string, () => JSX.Element> = {
  yapilacaklar: () => (
    <NumaraliAdimlar
      baslik="Yapılacaklar"
      adimlar={[
        { metin: 'Kasım faturanızı kesin.', durum: 'yapildi' },
        { metin: 'Faturayı sisteme yükleyin.', durum: 'siradaki' },
        { metin: 'Ödemenin gelmesini bekleyin.' },
      ]}
    />
  ),
  tutarAciklamasi: () => (
    <NumaraliAdimlar
      adimlar={[
        { metin: 'Yılmaz Tekstil 12 Kasım 2026 Perşembe günü 22.068 ₺ ödedi.' },
        { metin: 'Bu müşteriyi siz getirdiniz.' },
        { metin: 'Kasım ayında toplam 132.000 ₺ tahsilat yaptınız. Bu yüzden oranınız %30 oldu.' },
        { metin: '22.068 ₺ × %30 = 6.620 ₺ hakediş kazandınız.' },
      ]}
    />
  ),
};
