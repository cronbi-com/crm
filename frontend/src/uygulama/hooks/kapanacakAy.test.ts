import { describe, expect, it } from 'vitest';
import { ayBittiMi, KAPSAM_AYLARI, kapanacakAy } from './useKapsam';

const [buAy, gecenAy, eskiAy] = KAPSAM_AYLARI;

describe('kapanacakAy', () => {
  it('süren ay kapatılamaz: menü biten son ayı açar', () => {
    expect(ayBittiMi(buAy)).toBe(false);
    expect(kapanacakAy(buAy)).toBe(gecenAy);
  });

  it('kullanıcının seçtiği eski ay değişmez', () => {
    expect(ayBittiMi(eskiAy)).toBe(true);
    expect(kapanacakAy(eskiAy)).toBe(eskiAy);
  });
});
