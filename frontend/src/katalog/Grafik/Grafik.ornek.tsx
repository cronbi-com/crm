import type { JSX } from 'react';
import { Grafik } from './Grafik';

const SECENEK = {
  xAxis: { type: 'category', data: ['Ekim 2026', 'Kasım 2026'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: [2, 4] }],
};

export const ornekler: Record<string, () => JSX.Element> = {
  cubuk: () => (
    <Grafik ozet="Kasım 2026 ayında 4 müşteri kazandınız." secenek={SECENEK}>
      <p>Ekim 2026 ayında 2 müşteri kazandınız.</p>
    </Grafik>
  ),
};
