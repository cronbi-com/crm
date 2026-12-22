/**
 * Kabul cümlesi: Örnek sunucu düz cümleyi sabit kurallarla süzgece çevirir.
 * Aynı cümle her zaman aynı süzgeci verir. Anlamadığı parçayı uydurmaz, ayrıca bildirir.
 */
import { describe, expect, it } from 'vitest';
import { cumleyiCoz } from './suzgec';
import { BU_AY, ONCEKI_AY } from './yardimci';

describe('süzgeç çözümü', () => {
  it('ortak cümlesinden tür ve durum çıkarır, ayı anlamadığını söyler', () => {
    const c = cumleyiCoz('yonetim-ortaklar', 'Geçen ay pasif olan çözüm ortakları');
    expect(c.arama).toEqual({ durum: 'pasif', tur: 'cozum-ortagi' });
    expect(c.anlasilmayan).toEqual(['Geçen ay']);
    expect(c.uretim).toBe('ornek-kural');
  });

  it('tırnaklı adı ad aramasına yazar', () => {
    const c = cumleyiCoz('yonetim-ortaklar', 'Adında "Yıldız" geçen ortaklar');
    expect(c.arama).toEqual({ ara: 'Yıldız' });
    expect(c.anlasilmayan).toEqual([]);
  });

  it('ödeme cümlesinden ay ve belge çıkarır', () => {
    expect(cumleyiCoz('yonetim-odemeler', 'Geçen ay faturası gelmeyen talepler').arama).toEqual({
      ay: ONCEKI_AY,
      belge: 'bekleniyor',
    });
    expect(cumleyiCoz('yonetim-odemeler', 'Bu ay ödenen talepler').arama).toEqual({
      ay: BU_AY,
      durum: 'odendi',
    });
  });

  it('anlamadığı cümlede süzgeç vermez', () => {
    const c = cumleyiCoz('yonetim-senaryolar', 'bugün hava güzel');
    expect(c.arama).toEqual({});
    expect(c.anlasilmayan).toEqual(['bugün hava güzel']);
  });
});
