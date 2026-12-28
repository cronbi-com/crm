// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { yerindeTut } from './yerindeTut';

const ayni = (x: string) => x;

describe('yerindeTut', () => {
  it('listeden çıkan satırı eski yerinde tutar', () => {
    expect(yerindeTut(['a', 'c'], [{ satir: 'b', sira: 1 }], ayni)).toEqual(['a', 'b', 'c']);
  });

  it('hâlâ listede olan satırı iki kez yazmaz', () => {
    expect(yerindeTut(['a', 'b', 'c'], [{ satir: 'b', sira: 1 }], ayni)).toEqual(['a', 'b', 'c']);
  });

  it('birden çok satırı kendi sırasına koyar ve kısa listede sona ekler', () => {
    const tutulan = [
      { satir: 'd', sira: 3 },
      { satir: 'b', sira: 1 },
    ];
    expect(yerindeTut(['a', 'c'], tutulan, ayni)).toEqual(['a', 'b', 'c', 'd']);
    expect(yerindeTut([], tutulan, ayni)).toEqual(['b', 'd']);
  });
});
