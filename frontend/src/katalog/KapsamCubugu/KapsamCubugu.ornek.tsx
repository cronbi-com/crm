import type { JSX } from 'react';
import { KapsamCubugu } from './KapsamCubugu';

export const ornekler: Record<string, () => JSX.Element> = {
  ekranVeAy: () => (
    <KapsamCubugu
      parcalar={[
        { anahtar: 'ekran', tur: 'ekran', etiket: 'Ödeme talepleri' },
        { anahtar: 'kabuk-ay', tur: 'ay', etiket: 'Kasım 2026' },
      ]}
    />
  ),
  suzgecli: () => (
    <KapsamCubugu
      parcalar={[
        { anahtar: 'ekran', tur: 'ekran', etiket: 'Çözüm ortakları' },
        { anahtar: 'kabuk-ay', tur: 'ay', etiket: 'Kasım 2026' },
        { anahtar: 'durum', tur: 'suzgec', etiket: 'Durum: Pasif', kaldirilabilir: true },
      ]}
      kaldir={() => undefined}
    />
  ),
};
