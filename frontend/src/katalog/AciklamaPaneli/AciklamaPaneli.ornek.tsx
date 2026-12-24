import type { JSX } from 'react';
import { AciklamaPaneli } from './AciklamaPaneli';

const kapat = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  hazir: () => (
    <AciklamaPaneli
      acik
      kapat={kapat}
      konu="Kasım 2026 hakedişi"
      durum="hazir"
      ozetCumlesi="Kasım 2026 ayında 3.310,30 ₺ hakediş kazandınız."
      adimlar={[
        { blok: 'tahsilat', aciklama: 'Kasım 2026 ayında 22.068,69 ₺ tahsilat yaptınız.' },
        { blok: 'sonuc', aciklama: '22.068,69 ₺ × %15 = 3.310,30 ₺ hakediş kazandınız.' },
      ]}
      kaynaklar={[
        { kimlik: '1', baslik: 'Kasım 2026 hakedişi', adres: '/hakedis/2026-11' },
        { kimlik: '2', baslik: 'Hakediş kuralı', adres: null },
      ]}
      veriZamani="2026-11-18"
      ornekVeri
    />
  ),
  yukleniyor: () => (
    <AciklamaPaneli acik kapat={kapat} konu="Kasım 2026 hakedişi" durum="yukleniyor" />
  ),
  hata: () => (
    <AciklamaPaneli acik kapat={kapat} konu="Kasım 2026 hakedişi" durum="hata" tekrarDene={kapat} />
  ),
};
