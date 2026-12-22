import type { JSX } from 'react';
import { MarkaliSecim } from './MarkaliSecim';

const aylar = [
  { value: '2026-11', label: 'Kasım 2026' },
  { value: '2026-10', label: 'Ekim 2026' },
  { value: '2026-09', label: 'Eylül 2026' },
];

export const ornekler: Record<string, () => JSX.Element> = {
  AySecimi: () => <MarkaliSecim etiket="Hangi ayı görmek istiyorsunuz?" options={aylar} />,
  Secili: () => (
    <MarkaliSecim etiket="Hangi ayı görmek istiyorsunuz?" options={aylar} defaultValue="2026-11" />
  ),
};
