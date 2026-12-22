import { describe, expect, it } from 'vitest';
import type { AsistanOlayi } from '../port';
import { bosCevap, olayUygula } from './cevap';

/** Kabul cümlesi: Olay akışı tek bir cevap görünümüne dönüşür. Yalnız gerçek araç adımları listelenir. */
function uygula(olaylar: AsistanOlayi[]) {
  return olaylar.reduce(olayUygula, bosCevap());
}

describe('olayUygula', () => {
  it('ayrıntılı adımı girdi ve sonuçla tutar', () => {
    const cevap = uygula([
      {
        tur: 'adim',
        arac: 'ozet_getir',
        durum: 'bitti',
        ozet: 'Özet okundu.',
        sira: 1,
        girdi: { ay: '2026-11' },
        sonuc: '12 ₺',
      } as AsistanOlayi,
    ]);
    expect(cevap.adimlar).toEqual([
      {
        sira: 1,
        arac: 'ozet_getir',
        durum: 'bitti',
        ozet: 'Özet okundu.',
        girdi: [['ay', '2026-11']],
        sonuc: '12 ₺',
      },
    ]);
  });

  it('başladı adımını aynı aracın bitti adımıyla değiştirir', () => {
    const cevap = uygula([
      { tur: 'adim', arac: 'ozet_getir', durum: 'basladi', ozet: 'Okunuyor.' },
      { tur: 'adim', arac: 'ozet_getir', durum: 'bitti', ozet: 'Okundu.' },
    ]);
    expect(cevap.adimlar).toHaveLength(1);
    expect(cevap.adimlar[0]).toMatchObject({ durum: 'bitti', sira: 1, girdi: [] });
  });

  it('metni birleştirir, kart ve kaynakları ekler, bitti ile kapanır', () => {
    const cevap = uygula([
      { tur: 'metin', parca: 'Bu ay ' },
      { tur: 'metin', parca: '12 ₺ kazandınız.' },
      { tur: 'kart', katalogKimligi: 'kaynak', veri: {} },
      { tur: 'kaynak', baslik: 'Kasım 2026', adres: '/hakedis/2026-11' },
      { tur: 'bitti', uretim: 'kural', zaman: '2026-11-18' } as AsistanOlayi,
    ]);
    expect(cevap.metin).toBe('Bu ay 12 ₺ kazandınız.');
    expect(cevap.kartlar).toHaveLength(1);
    expect(cevap.kaynaklar).toEqual([{ baslik: 'Kasım 2026', adres: '/hakedis/2026-11' }]);
    expect(cevap).toMatchObject({ bitti: true, uretim: 'kural', zaman: '2026-11-18' });
  });

  it('düz bitti olayında üretim bilinmez', () => {
    expect(uygula([{ tur: 'bitti' }])).toMatchObject({ bitti: true, uretim: null });
  });
});
