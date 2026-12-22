import type { JSX } from 'react';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { BosDurum } from './BosDurum';

export const ornekler: Record<string, () => JSX.Element> = {
  hareketYok: () => (
    <BosDurum
      baslik="Bu ay henüz hareket yok."
      aciklama="Müşteriniz ödeme yapınca tutar burada görünür."
    />
  ),
  eylemli: () => (
    <BosDurum
      baslik="Ağınızda henüz ortak yok."
      aciklama="Davet bağlantınızı paylaşınca yeni ortaklar burada görünür."
      eylem={<IkincilDugme>Bağlantıyı kopyalayın</IkincilDugme>}
    />
  ),
};
