/** Kabul cümlesi: Hazır seçim doğru kuralı kurar ve kural ekranda aynı seçimi yakar. */
import { describe, expect, it } from 'vitest';
import { gunKurali, gunUclari, sayiKurali, sayiUclari } from './alanSecimi';

describe('sayı uçları', () => {
  it.each([
    [null, null, null],
    [5, null, 'en-az'],
    [null, 5, 'en-cok'],
    [0, 5, 'arasinda'],
    [5, 5, 'esit'],
    [0, 0, 'esit'],
  ] as const)('%s ile %s arası "%s" kuralını kurar ve geri okunur', (enAz, enCok, islem) => {
    const kural = sayiKurali(enAz, enCok);
    expect(kural?.islem ?? null).toBe(islem);
    expect(sayiUclari(kural)).toEqual([enAz, enCok]);
  });

  it('hazır seçimle kurulamayan koşulda iki uç da boştur', () => {
    expect(sayiUclari({ islem: 'buyuk', deger: 5 })).toEqual([null, null]);
  });
});

describe('gün uçları', () => {
  it('tek gün seçilince filtre o gündür, öteki uç seçilince aralık olur', () => {
    const ilk = gunKurali([null, null], 0, '2026-12-01');
    expect(ilk).toEqual({ islem: 'gunu', deger: '2026-12-01' });
    const aralik = gunKurali(gunUclari(ilk), 1, '2026-12-25');
    expect(aralik).toEqual({ islem: 'arasinda', deger: ['2026-12-01', '2026-12-25'] });
    expect(gunUclari(aralik)).toEqual(['2026-12-01', '2026-12-25']);
  });

  it('uçlar ters duramaz, silinen gün kuralı kaldırır', () => {
    expect(gunKurali(['2026-12-01', '2026-12-25'], 0, '2026-12-30')).toEqual({
      islem: 'gunu',
      deger: '2026-12-30',
    });
    expect(gunKurali(['2026-12-01', '2026-12-25'], 1, null)).toBeNull();
  });
});
