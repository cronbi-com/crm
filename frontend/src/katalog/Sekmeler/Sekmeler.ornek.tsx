import type { JSX } from 'react';
import { Sekmeler } from './Sekmeler';

export const ornekler: Record<string, () => JSX.Element> = {
  ikiSekme: () => (
    <Sekmeler
      items={[
        { key: 'grafik', label: 'Grafik', children: 'Grafik burada durur.' },
        { key: 'tablo', label: 'Tablo', children: 'Tablo burada durur.' },
      ]}
    />
  ),
};
