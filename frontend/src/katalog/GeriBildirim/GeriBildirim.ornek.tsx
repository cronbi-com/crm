import type { JSX } from 'react';
import { GeriBildirim, type GeriBildirimMetinleri } from './GeriBildirim';

export const ORNEK_METINLER: GeriBildirimMetinleri = {
  soru: 'Bu cevap faydalı mı?',
  iyi: 'Faydalı',
  kotu: 'Faydalı değil',
  nedenEtiketi: 'İsterseniz nedenini kısaca yazın.',
  nedenGonder: 'Nedeni gönderin',
  alindi: 'Teşekkürler. Geri bildiriminiz alındı.',
  nedenAlindi: 'Teşekkürler. Nedeniniz alındı.',
  hata: 'Geri bildirim gönderilemedi. Cevabı kullanmaya devam edebilirsiniz.',
};

export const ornekler: Record<string, () => JSX.Element> = {
  bos: () => <GeriBildirim metinler={ORNEK_METINLER} gonder={() => Promise.resolve()} />,
};
