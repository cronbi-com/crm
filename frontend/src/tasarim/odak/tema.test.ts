import { describe, expect, it } from 'vitest';
import { odakTemaAyarlari } from './tema';

describe('odakTemaAyarlari', () => {
  it('antd odak halkası tokenlarını sıfırlar', () => {
    expect(odakTemaAyarlari.token).toMatchObject({
      focusOutline: false,
      lineWidthFocus: 0,
      controlOutlineWidth: 0,
      controlOutline: 'transparent',
    });
  });

  it.each(['Input', 'InputNumber', 'DatePicker', 'Mentions'] as const)(
    '%s etkin gölgeleri yok',
    (ad) => {
      expect(odakTemaAyarlari.components?.[ad]).toMatchObject({
        activeShadow: 'none',
        errorActiveShadow: 'none',
        warningActiveShadow: 'none',
        activeBorderColor: 'var(--sp-renk-kenar)',
      });
    },
  );

  it('Button ve Select gölgeleri yok', () => {
    expect(odakTemaAyarlari.components?.Button).toMatchObject({
      defaultShadow: 'none',
      primaryShadow: 'none',
      dangerShadow: 'none',
    });
    expect(odakTemaAyarlari.components?.Select).toMatchObject({
      activeOutlineColor: 'transparent',
      activeBorderColor: 'var(--sp-renk-kenar)',
    });
  });
});
