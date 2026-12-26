import type { DatePickerProps } from 'antd';
import stiller from './takvim.module.css';

const TASMA = { adjustX: true, adjustY: true, shiftX: true, shiftY: true };

/**
 * Açılan takvimin yeri. Takvim ne altta ne üstte sığarsa ekranın içine kaydırılır.
 * Böylece 320 px genişlikte her gün ve ay değiştirme düğmeleri görünür kalır.
 * Kaydırma hesabı `offset` değerini de ekler ve takvimi taşırır. Bu yüzden kutuyla aralığı stil verir.
 */
export const TAKVIM: Pick<DatePickerProps, 'builtinPlacements' | 'classNames'> = {
  builtinPlacements: {
    bottomLeft: { points: ['tl', 'bl'], offset: [0, 0], overflow: TASMA },
    topLeft: { points: ['bl', 'tl'], offset: [0, 0], overflow: TASMA },
  },
  classNames: { popup: { root: stiller.takvim ?? '' } },
};
