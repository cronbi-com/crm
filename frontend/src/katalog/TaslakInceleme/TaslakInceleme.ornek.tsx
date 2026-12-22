import type { JSX } from 'react';
import { TaslakInceleme, type TaslakIncelemeVerisi } from './TaslakInceleme';

/** Örnek veri. Tutarlar örnek sunucunun karar dosyasından alınmıştır. */
const kuralTaslagi: TaslakIncelemeVerisi = {
  tur: 'kural',
  surum: 1,
  durum: 'taslak',
  baslik: 'Kadrolu uzman için prim oranı değişikliği',
  istek: 'Prim oranını yüzde 10 yapın.',
  once: {
    ozet: 'Taslakta prim oranı %5.',
    alanlar: [{ alan: 'maas-prim.prim_orani', etiket: 'Prim oranı', deger: '%5' }],
  },
  sonra: {
    ozet: 'Onaylarsanız prim oranı %10 olur.',
    alanlar: [{ alan: 'maas-prim.prim_orani', etiket: 'Prim oranı', deger: '%10' }],
  },
  farklar: [{ alan: 'maas-prim.prim_orani', etiket: 'Prim oranı', once: '%5', sonra: '%10' }],
  gerekce: [{ kural: 'kural.istekteki-deger', cumle: 'Yeni değeri siz yazdınız: %10.' }],
  kaynaklar: [
    {
      tur: 'kural-surumu',
      baslik: 'Kadrolu uzman, sürüm 2 taslağı',
      adres: '/yonetim/turler/kadrolu-uzman/kurallar/2',
    },
  ],
  etki: null,
  onay_turu: 'kural',
  geri_alinabilir: true,
};

const kararTaslagi: TaslakIncelemeVerisi = {
  ...kuralTaslagi,
  tur: 'karar',
  baslik: 'Ekim 2026 ödemelerini onaylayın',
  istek: '',
  once: {
    ozet: 'Ekim 2026 için 28 ortağa ödeme bekliyor.',
    alanlar: [{ alan: 'durum', etiket: 'Kararın durumu', deger: 'Bekliyor' }],
  },
  sonra: {
    ozet: 'Onaylarsanız karar onaylanır.',
    alanlar: [{ alan: 'durum', etiket: 'Kararın durumu', deger: 'Onaylandı' }],
  },
  farklar: [{ alan: 'durum', etiket: 'Kararın durumu', once: 'Bekliyor', sonra: 'Onaylandı' }],
  etki: { tutar: 862976.37, cumle: 'Ortaklara KDV hariç toplam {{tutar}} ödenecek.' },
  onay_turu: 'para',
  geri_alinabilir: false,
};

const bos = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  KuralTaslagi: () => <TaslakInceleme taslak={kuralTaslagi} onayla={bos} reddet={bos} ornek />,
  ParaEtkiliKarar: () => <TaslakInceleme taslak={kararTaslagi} onayla={bos} reddet={bos} ornek />,
  Yukleniyor: () => <TaslakInceleme taslak={null} onayla={bos} reddet={bos} />,
  Degisti: () => (
    <TaslakInceleme
      taslak={{ ...kuralTaslagi, surum: 2 }}
      onayla={bos}
      reddet={bos}
      uyari="Taslak değişti. Yeni hâlini inceleyin."
    />
  ),
};
