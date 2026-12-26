/** Kabul cümlesi: Frontend `thoptan` proje kodunu tanır. Thoptan iStoc'un durum listesini kullanır. */
import { describe, expect, it } from 'vitest';
import { ilkAramaMetni, ilkIsGunu, kol } from './durumGruplari';

describe('kol', () => {
  it('Thoptan ve iStoc aynı listeyi, Segika kendi listesini kullanır', () => {
    expect(['istoc', 'thoptan', 'segika'].map(kol)).toEqual(['istoc', 'istoc', 'segika']);
  });
});

describe('ilk arama önerisi', () => {
  it.each([
    ['2026-11-18', 'Adayı bugün arayın.'],
    ['2026-11-21', 'Adayı 23 Kasım 2026 Pazartesi günü arayın.'],
    ['2026-11-22', 'Adayı 23 Kasım 2026 Pazartesi günü arayın.'],
  ])('%s günü cümle önerilen günü yazar', (bugun, cumle) => {
    expect(ilkAramaMetni(ilkIsGunu(bugun), bugun)).toBe(cumle);
  });
});
