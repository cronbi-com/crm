import type { ThemeConfig } from 'antd';

/** Odakta kenarlık rengi değişmez. Renkli kenarlık çevreleyen ikinci bir gösterge olurdu. */
const DURGUN_KENAR = 'var(--sp-renk-kenar)';

/** Girdi ailesinin etkin durum gölgeleri. antd bunları halka olarak çizer. */
const golgesizGirdi = {
  activeBorderColor: DURGUN_KENAR,
  activeShadow: 'none',
  errorActiveShadow: 'none',
  warningActiveShadow: 'none',
} as const;

/**
 * antd 6 odak halkalarını token düzeyinde kapatır.
 * `focusOutline: false` ve `lineWidthFocus: 0` genFocusOutline çizgisini sıfırlar.
 * `controlOutlineWidth: 0` ve `controlOutline` saydam olunca `0 0 0 Npx` halkaları kaybolur.
 * Görünür odak göstergesini odak.css çizer. tasarim/tema.ts bu ayarları birleştirir.
 */
export const odakTemaAyarlari: ThemeConfig = {
  token: {
    focusOutline: false,
    lineWidthFocus: 0,
    controlOutlineWidth: 0,
    controlOutline: 'transparent',
    controlTmpOutline: 'transparent',
    colorErrorOutline: 'transparent',
    colorWarningOutline: 'transparent',
  },
  components: {
    Input: golgesizGirdi,
    InputNumber: golgesizGirdi,
    DatePicker: golgesizGirdi,
    Mentions: golgesizGirdi,
    Select: { activeOutlineColor: 'transparent', activeBorderColor: DURGUN_KENAR },
    Button: { defaultShadow: 'none', primaryShadow: 'none', dangerShadow: 'none' },
  },
};
