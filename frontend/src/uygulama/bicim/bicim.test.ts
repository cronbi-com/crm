import { describe, expect, it } from 'vitest';
import {
  ay,
  ayAdresi,
  gecerliAyMi,
  sayi,
  tarih,
  tarihGunu,
  tutar,
  yuzde,
  sayiyiOku,
} from './index';

describe('tutar', () => {
  it('tam tutarı kuruşsuz ve TL işaretiyle yazar', () => {
    expect(tutar(12450)).toBe('12.450 ₺');
  });
  it('kuruş varsa iki basamakla yazar', () => {
    expect(tutar(22068.69)).toBe('22.068,69 ₺');
  });
  it('istenirse kuruşu her zaman yazar', () => {
    expect(tutar(100, { kurusHer: true })).toBe('100,00 ₺');
  });
  it('eksi tutarı eksi işaretiyle yazar', () => {
    expect(tutar(-3310.3)).toBe('−3.310,30 ₺');
  });
  it('sayı olmayan değeri reddeder', () => {
    expect(() => tutar(Number.NaN)).toThrow(RangeError);
  });
});

describe('yuzde', () => {
  it('oranı yüzde işaretini başa koyarak yazar', () => {
    expect(yuzde(0.3)).toBe('%30');
    expect(yuzde(0.025)).toBe('%2,5');
    expect(yuzde(0.15)).toBe('%15');
  });
});

describe('sayi', () => {
  it('binlik ayıracı nokta olur', () => {
    expect(sayi(132000)).toBe('132.000');
  });
});

describe('tarih', () => {
  it('gün, ay adı, yıl ve gün adını yazar', () => {
    expect(tarih('2026-11-30')).toBe('30 Kasım 2026 Pazartesi');
    expect(tarih('2026-11-12')).toBe('12 Kasım 2026 Perşembe');
  });
  it('cümle içi biçimde "günü" ekler', () => {
    expect(tarihGunu('2026-11-18')).toBe('18 Kasım 2026 Çarşamba günü');
  });
  it('yanlış biçimi reddeder', () => {
    expect(() => tarih('30.11.2026')).toThrow(RangeError);
  });
});

describe('ay', () => {
  it('adres ayını ekran ayına çevirir', () => {
    expect(ay('2026-11')).toBe('Kasım 2026');
    expect(ay('2027-01')).toBe('Ocak 2027');
  });
  it('yanlış ayı reddeder', () => {
    expect(() => ay('2026-13')).toThrow(RangeError);
    expect(gecerliAyMi('2026-13')).toBe(false);
    expect(gecerliAyMi('2026-02')).toBe(true);
  });
  it('tarihten adres ayı üretir', () => {
    expect(ayAdresi('2026-11-30')).toBe('2026-11');
  });
});

describe('sayiyiOku', () => {
  it.each([
    ['50.000', '50000'],
    ['1.234.567,8', '1234567.8'],
    ['12,5', '12.5'],
    ['12.5', '12.5'],
    ['-3.000', '-3000'],
    ['5.000 TL', '5000'],
    ['0.125', '0.125'],
    ['-0.025', '-0.025'],
    ['1,234.56', 'NaN'],
  ])('%s sayısını %s okur', (yazilan, okunan) => {
    expect(sayiyiOku(yazilan)).toBe(okunan);
  });
});
