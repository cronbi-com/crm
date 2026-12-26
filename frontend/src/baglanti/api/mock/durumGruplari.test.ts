/** Kabul cümlesi: Frontend `thoptan` proje kodunu tanır. Thoptan iStoc'un durum listesini kullanır. */
import { describe, expect, it } from 'vitest';
import { kol } from './durumGruplari';

describe('kol', () => {
  it('Thoptan ve iStoc aynı listeyi, Segika kendi listesini kullanır', () => {
    expect(['istoc', 'thoptan', 'segika'].map(kol)).toEqual(['istoc', 'istoc', 'segika']);
  });
});
