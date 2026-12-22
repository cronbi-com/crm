import type { JSX } from 'react';
import { KayitArama } from './KayitArama';

export const ornekler: Record<string, () => JSX.Element> = {
  kapali: () => (
    <KayitArama
      sonuclar={[
        {
          tur: 'musteri',
          kimlik: 'IST-0001',
          baslik: 'Örnek Lojistik',
          aciklama: 'Müşteri kodu IST-0001.',
          adres: '/musteriler/IST-0001',
        },
      ]}
      acik={false}
      acikDegisti={() => {}}
      sec={() => {}}
      turAdi={() => 'Müşteri'}
    >
      {({ tusBasildi }) => <input aria-label="Kayıt arayın" onKeyDown={tusBasildi} />}
    </KayitArama>
  ),
};
