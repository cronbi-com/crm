import type { Sender } from '@ant-design/x';
import type { ComponentRef } from 'react';

/** Sender bileşeninin ref tipi. Paket bu tipi kökten dışa aktarmaz. */
export type SenderRef = ComponentRef<typeof Sender>;
