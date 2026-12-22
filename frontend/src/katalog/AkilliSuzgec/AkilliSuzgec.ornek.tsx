import type { JSX } from 'react';
import { AkilliSuzgec } from './AkilliSuzgec';
import type { AkilliSuzgecSonucu } from './denetim';

const ORNEK_SONUC: AkilliSuzgecSonucu = {
  arama: { durum: 'pasif' },
  parcalar: [{ anahtar: 'durum', deger: 'pasif', etiket: 'Durum: Pasif' }],
  aciklama: 'Durumu pasif olan ortaklar gösteriliyor.',
  anlasilmayan: [],
  uretim: 'ornek-kural',
};

const cozumle = () => Promise.resolve(ORNEK_SONUC);
const uygula = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  Bos: () => (
    <AkilliSuzgec
      izinliAnahtarlar={['tur', 'durum', 'ara']}
      mevcut={{}}
      oneriler={['Pasif ortaklar', 'Etkin ortaklar']}
      cozumle={cozumle}
      uygula={uygula}
    />
  ),
};
