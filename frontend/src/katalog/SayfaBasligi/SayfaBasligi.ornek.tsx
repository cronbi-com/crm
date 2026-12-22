import type { JSX } from 'react';
import { SayfaBasligi } from './SayfaBasligi';

export const ornekler: Record<string, () => JSX.Element> = {
  yalinBaslik: () => <SayfaBasligi baslik="Bugün" />,
  soruyla: () => (
    <SayfaBasligi
      baslik="Kasım 2026 hakedişi"
      aciklama="Bu ay ne kadar kazandınız ve ne zaman ödenecek?"
    />
  ),
  geriBaglantisiyla: () => (
    <SayfaBasligi
      ust={<a href="/hakedis/2026-11">Hakediş sayfasına dönün</a>}
      baslik="Bu tutar neden bu kadar?"
      aciklama="22.068 ₺ tahsilattan 6.620 ₺ hakediş nasıl çıktı?"
    />
  ),
};
