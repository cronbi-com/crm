import type { JSX } from 'react';
import { RaporPaneli, type RaporVerisi } from './RaporPaneli';

/** Örnek rapor. Sayılar örnek sunucunun Kasım 2026 hakediş raporundan alınmıştır. */
const ORNEK: RaporVerisi = {
  baslik: 'Son 2 ayın hakedişi',
  ozetCumlesi: 'Kasım 2026 ayında 3.310,30 ₺ hakediş kazandınız.',
  grafik: {
    tur: 'cubuk',
    ozet: 'Grafik Ekim 2026 ile Kasım 2026 arasındaki aylık hakedişi gösterir.',
    etiketler: ['Ekim 2026', 'Kasım 2026'],
    seriler: [{ ad: 'Hakediş', degerler: [3310.3, 3310.3] }],
    birim: 'tl',
  },
  tablo: {
    sutunlar: [
      { anahtar: 'ay', baslik: 'Ay', tur: 'ay' },
      { anahtar: 'hakedis', baslik: 'Hakediş', tur: 'tutar' },
    ],
    satirlar: [
      { ay: '2026-10', hakedis: 3310.3 },
      { ay: '2026-11', hakedis: 3310.3 },
    ],
  },
  nedenSonuc: [
    {
      neden: 'Kasım 2026 ayında toplam 22.068,69 ₺ tahsilat yaptınız.',
      sonuc: 'Bu tahsilatla 1. seviyedesiniz.',
    },
    { neden: '1. seviyedesiniz.', sonuc: 'Oranınız %15 oldu.' },
  ],
  kaynaklar: [{ baslik: 'Kasım 2026 hakedişi', adres: '/hakedis/2026-11' }],
  uretim: 'kural',
  veriZamani: '2026-11-18',
};

const kapat = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  hazir: () => (
    <RaporPaneli acik kapat={kapat} konu="Kasım 2026 hakedişi" durum="hazir" rapor={ORNEK} />
  ),
  yukleniyor: () => (
    <RaporPaneli acik kapat={kapat} konu="Kasım 2026 hakedişi" durum="yukleniyor" />
  ),
  yok: () => <RaporPaneli acik kapat={kapat} konu="Ödeme takvimi kararı" durum="yok" />,
};
