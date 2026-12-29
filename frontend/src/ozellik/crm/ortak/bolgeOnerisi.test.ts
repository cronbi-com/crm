/** Kabul cümlesi: Formda yazarken bölge adları önerilir. İlçe ve iş merkezi seçilen şehre göre daralır. */
import { describe, expect, it } from 'vitest';
import { bolgeOnerileri, bolgeUymaz } from './bolgeOnerisi';

const VERI = {
  iller: [
    { ad: 'Ankara', ilceler: ['Yenimahalle'] },
    { ad: 'İstanbul', ilceler: ['Bağcılar', 'Şişli'] },
    { ad: 'Kastamonu', ilceler: ['İnebolu'] },
  ],
  is_merkezleri: [
    { ad: 'İSTOÇ', il: 'İstanbul', ilce: 'Bağcılar', tur: '', sektor: '' },
    { ad: 'OSTİM', il: 'Ankara', ilce: 'Yenimahalle', tur: '', sektor: '' },
  ],
};
const oneri = bolgeOnerileri(VERI);
const uymaz = bolgeUymaz(VERI);

describe('bölge önerileri', () => {
  it('Türkçe harf ve büyük küçük harf ayırmadan bulur, sözle başlayan önce gelir', () => {
    expect(oneri.sehir('ist')).toEqual(['İstanbul']);
    expect(oneri.sehir('a')).toEqual(['Ankara', 'İstanbul', 'Kastamonu']);
    expect(oneri.is_merkezi('istoc', '')).toEqual(['İSTOÇ']);
  });
  it('şehir yazılıysa yalnız o şehrin yerleri gelir', () => {
    expect(oneri.ilce('', 'istanbul')).toEqual(['Bağcılar', 'Şişli']);
    expect(oneri.is_merkezi('', 'Ankara')).toEqual(['OSTİM']);
    expect(oneri.ilce('bağ', 'Ankara')).toEqual([]);
  });
  it('boş kutuda ve tam yazılmış adda liste açılmaz', () => {
    expect(oneri.sehir('')).toEqual([]);
    expect(oneri.ilce('', '')).toEqual([]);
    expect(oneri.sehir('istanbul')).toEqual(['İstanbul']);
    expect(oneri.sehir('İstanbul')).toEqual([]);
  });
});

describe('şehre uymayan değer', () => {
  it('listede başka şehirde yazan ilçe ve iş merkezi uymaz', () => {
    expect(uymaz.ilce('bagcilar', 'Ankara')).toBe(true);
    expect(uymaz.is_merkezi('İSTOÇ', 'ankara')).toBe(true);
    expect(uymaz.ilce('Bağcılar', 'İstanbul')).toBe(false);
    expect(uymaz.is_merkezi('OSTİM', 'Ankara')).toBe(false);
  });
  it('tanınmayan değere ve tanınmayan şehre dokunmaz', () => {
    expect(uymaz.ilce('Kreuzberg', 'Ankara')).toBe(false);
    expect(uymaz.is_merkezi('Küçük Çarşı', 'Ankara')).toBe(false);
    expect(uymaz.is_merkezi('İSTOÇ', 'Berlin')).toBe(false);
    expect(uymaz.ilce('Bağcılar', '')).toBe(false);
  });
});
