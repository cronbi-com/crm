import type { JSX } from 'react';
import { OneriListesi } from './OneriListesi';

const oneriler = [
  {
    kimlik: 'belge',
    metin: 'Kasım 2026 faturanızı yükleyin.',
    neden: 'Kasım 2026 ödemeniz faturanız gelince yapılır.',
    tur: 'git' as const,
  },
  {
    kimlik: 'seviye',
    metin: 'Sonraki seviyeye ne kadar kaldı?',
    neden: 'Bu ay sonraki seviyeye geçebilirsiniz.',
  },
];

export const ornekler: Record<string, () => JSX.Element> = {
  yatay: () => <OneriListesi etiket="Sonraki adımlar" oneriler={oneriler} sec={() => {}} />,
  dikey: () => (
    <OneriListesi etiket="Sonraki adımlar" yon="dikey" oneriler={oneriler} sec={() => {}} />
  ),
};
