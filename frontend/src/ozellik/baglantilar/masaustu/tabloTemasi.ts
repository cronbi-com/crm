import type { ThemeConfig } from 'antd';

/**
 * Masaüstü tablolarının antd bileşen tokenları. Değerler merkezi CSS değişkenlerinden gelir.
 * Katalogdaki veri tablosuyla aynı görünümü verir.
 */
export const TABLO_TEMASI: ThemeConfig = {
  components: {
    Table: {
      headerBg: 'var(--sp-renk-yuzey-ikincil)',
      headerColor: 'var(--sp-renk-baslik)',
      headerSplitColor: 'transparent',
      headerBorderRadius: 0,
      rowHoverBg: 'var(--sp-renk-zemin)',
      borderColor: 'var(--sp-renk-ayirici)',
      rowExpandedBg: 'var(--sp-renk-zemin)',
    },
  },
};
