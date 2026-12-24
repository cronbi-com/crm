import type { JSX } from 'react';
import { ListeDuzeni } from './ListeDuzeni';

const bos = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  aramaVeGorunum: () => (
    <ListeDuzeni
      baslik="Adaylarım"
      soru="Bugün hangi adayla ilgilenmeliyim?"
      ozet={{ baslik: 'Adayların özeti', cumleler: ['11 açık aday var.', 'Bugün 3 iş var.'] }}
      anaEylem={{ etiket: 'Yeni aday ekleyin', tikla: bos }}
      suzgec={{
        baslik: 'Adayları süzün',
        araEtiketi: 'Ad ya da kurum yazın',
        ara: undefined,
        aramaYap: bos,
        secili: false,
        temizle: bos,
      }}
      gorunum={{
        etiket: 'Adayları nasıl görmek istiyorsunuz?',
        secenekler: [
          { kod: 'liste', ad: 'Liste', aciklama: 'Liste, adayları dizer.' },
          { kod: 'tablo', ad: 'Tablo', aciklama: 'Tablo, adayları alt alta gösterir.' },
        ],
        secili: 'liste',
        sec: bos,
      }}
    >
      <p>Kayıtlar burada durur.</p>
    </ListeDuzeni>
  ),
};
