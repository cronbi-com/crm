import { describe, expect, it } from 'vitest';
import { ayir, bicimle, birlestir, telefonSorunu } from './numara';
import { ULKELER, ulkeBul, ulkeUyarMi } from './ulkeler';

const oku = (metin: string, iso?: string) => {
  const p = ayir(metin, iso);
  return [p.ulke.iso, p.numara];
};
const ara = (soz: string) => ULKELER.filter((u) => ulkeUyarMi(u, soz)).map((u) => u.iso);

describe('ülke listesi', () => {
  it('Türkiye ile başlar ve her ülke bir kez geçer', () => {
    expect(ULKELER[0]).toMatchObject({ iso: 'TR', ad: 'Türkiye', kod: '90', bayrak: '🇹🇷' });
    expect(new Set(ULKELER.map((u) => u.iso)).size).toBe(ULKELER.length);
    expect(ULKELER.length).toBeGreaterThan(230);
    for (const u of ULKELER) {
      expect(u.kod).toMatch(/^[1-9]\d{0,3}$/);
      expect(u.ad, u.iso).not.toBe(u.iso);
    }
  });

  it('adla, sade harfle, takma adla ve kodla bulur', () => {
    expect(ara('turkiye')).toEqual(['TR']);
    expect(ara('İNGİLTERE')).toEqual(['GB']);
    expect(ara('abd')).toContain('US');
    expect(ara('+90')).toEqual(['TR']);
    expect(ara('0049')).toEqual(['DE']);
    expect(ara('zzz')).toEqual([]);
  });
});

describe('ayir', () => {
  it.each([
    ['', undefined, 'TR', ''],
    ['+90 555 123 45 67', undefined, 'TR', '555 123 45 67'],
    ['+905551234567', undefined, 'TR', '5551234567'],
    ['0555 123 45 67', undefined, 'TR', '555 123 45 67'],
    ['905551234567', undefined, 'TR', '5551234567'],
    ['+90 (0555) 123-45-67', undefined, 'TR', '555 123 45 67'],
    ['0049 30 123456', undefined, 'DE', '30 123456'],
    ['+44 20 7946 0000', undefined, 'GB', '20 7946 0000'],
    ['+1 868 555 0000', undefined, 'TT', '555 0000'],
    ['+1 416 555 0000', undefined, 'US', '416 555 0000'],
    ['+1 416 555 0000', 'CA', 'CA', '416 555 0000'],
    ['030 123456', 'DE', 'DE', '030 123456'],
  ])('%s (%s) → %s %s', (metin, secili, iso, numara) => {
    expect(oku(metin, secili)).toEqual([iso, numara]);
  });

  it('tanınmayan kodda yazılanı korur', () => {
    const parca = ayir('+4');
    expect(parca).toMatchObject({ numara: '+4', eksikKod: true });
    expect(birlestir(parca)).toBe('+4');
  });
});

describe('birlestir ve bicimle', () => {
  it('numara yoksa boş metin verir', () => {
    expect(birlestir(ayir('+90 '))).toBe('');
  });

  it('Türkiye numarasını boşluklarla yazar', () => {
    expect(birlestir(bicimle(ayir('05551234567')))).toBe('+90 555 123 45 67');
    expect(birlestir(bicimle(ayir('4441234')))).toBe('+90 444 12 34');
  });

  it('sunucunun 20 karakter sınırını aşmaz', () => {
    expect(birlestir(ayir('+49 1 7 6 1 2 3 4 5 6 7 8'))).toBe('+49 17612345678');
  });

  it('ülke değişince numara korunur', () => {
    const almanya = ulkeBul('DE');
    if (!almanya) throw new Error('Almanya tabloda olmalı.');
    expect(birlestir({ ...ayir('555 123'), ulke: almanya })).toBe('+49 555 123');
  });
});

describe('telefonSorunu', () => {
  it.each([
    ['+90 555 123 45 67', null],
    ['+90 0555 123 45 67', null],
    ['+90 444 12 34', null],
    ['+90 555 123', 'turkiye'],
    ['+90 555 123 45 678', 'turkiye'],
    ['+49 30 123456', null],
    ['+49 30', 'uzunluk'],
    ['+4', 'uzunluk'],
    ['0212 555 00 00', null],
  ])('%s → %s', (metin, sorun) => {
    expect(telefonSorunu(metin)).toBe(sorun);
  });
});
