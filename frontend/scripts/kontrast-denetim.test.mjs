import { describe, expect, it } from 'vitest';
import * as tokenlar from '../src/tasarim/tokenlar.ts';
import { denetle, kontrastOrani, hexRgb } from './kontrast-denetim.mjs';

/** Gerçek tokenları bozan kötü örnek: gri gövde metni ve açık zeminde sarı metin. */
function kotuOrnek() {
  return {
    ...tokenlar,
    markaliRenkler(marka) {
      const gercek = tokenlar.markaliRenkler(marka);
      return {
        acik: { ...gercek.acik, metin: '#777777', vurguMetin: gercek.acik.vurguDolgu },
        koyu: gercek.koyu,
      };
    },
  };
}

describe('kontrastOrani', () => {
  it('siyah ve beyaz için 21 verir', () => {
    expect(kontrastOrani('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('aynı renk için 1 verir', () => {
    expect(kontrastOrani('#FFC20E', '#FFC20E')).toBeCloseTo(1, 5);
  });

  it('kısa onaltılık yazımı okur', () => {
    expect(hexRgb('#fff')).toEqual([255, 255, 255]);
  });

  it('geçersiz rengi reddeder', () => {
    expect(() => hexRgb('kirmizi')).toThrow();
  });
});

describe('denetle', () => {
  it('kötü örnekte başarısız olur', () => {
    const sonuc = denetle(kotuOrnek());
    expect(sonuc.gecti).toBe(false);
    const kalanlar = sonuc.satirlar.filter((satir) => !satir.gecti);
    expect(kalanlar.some((satir) => satir.on === 'metin' && satir.set === 'acik')).toBe(true);
    expect(kalanlar.some((satir) => satir.on === 'vurguMetin' && satir.set === 'acik')).toBe(true);
  });

  it('iki markayı ve iki seti denetler', () => {
    const sonuc = denetle(tokenlar);
    const anahtarlar = new Set(sonuc.satirlar.map((satir) => `${satir.marka}/${satir.set}`));
    expect(anahtarlar).toEqual(new Set(['istoc/acik', 'istoc/koyu', 'segika/acik', 'segika/koyu']));
  });

  it('gerçek tokenlarda geçer', () => {
    const sonuc = denetle(tokenlar);
    const kalanlar = sonuc.satirlar.filter((satir) => !satir.gecti);
    expect(kalanlar).toEqual([]);
    expect(sonuc.gecti).toBe(true);
  });
});
