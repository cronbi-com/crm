import { afterEach, describe, expect, it } from 'vitest';
import { ORNEK_ROLLER, ornekRolSec, seciliOrnekRol } from './oturumSecimi';

afterEach(() => {
  window.localStorage.clear();
});

describe('oturumSecimi', () => {
  it('altı rolü sırayla verir', () => {
    expect(ORNEK_ROLLER).toEqual([
      'sahip',
      'muhasebe',
      'operasyon',
      'destek',
      'ag-lideri',
      'ortak',
    ]);
  });

  it('seçim yoksa Sahip rolünü verir', () => {
    expect(seciliOrnekRol()).toBe('sahip');
  });

  it('seçilen rolü sp-ornek-rol anahtarında saklar', () => {
    ornekRolSec('ortak');
    expect(window.localStorage.getItem('sp-ornek-rol')).toBe('ortak');
    expect(seciliOrnekRol()).toBe('ortak');
  });

  it('bilinmeyen değeri yok sayar', () => {
    window.localStorage.setItem('sp-ornek-rol', 'kral');
    expect(seciliOrnekRol()).toBe('sahip');
  });
});
