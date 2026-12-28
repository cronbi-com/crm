/** Kabul cümlesi: Formda yazarken bölge adları önerilir. İlçe ve iş merkezi seçilen şehre göre daralır. */
import { describe, expect, it } from 'vitest';
import { bolgeOnerileri } from './bolgeOnerisi';

const oneri = bolgeOnerileri({
  iller: [
    { ad: 'Ankara', ilceler: ['Yenimahalle'] },
    { ad: 'İstanbul', ilceler: ['Bağcılar', 'Şişli'] },
    { ad: 'Kastamonu', ilceler: ['İnebolu'] },
  ],
  is_merkezleri: [
    { ad: 'İSTOÇ', il: 'İstanbul', ilce: 'Bağcılar', tur: '', sektor: '' },
    { ad: 'OSTİM', il: 'Ankara', ilce: 'Yenimahalle', tur: '', sektor: '' },
  ],
});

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
