/**
 * Kabul cümlesi: Teklif formu yarım kalemi sunucuya göndermez.
 * Ürünü ve miktarı yazılmış kalemler hesap için gider. Tutar hesabı ön yüzde yapılmaz.
 */
import { describe, expect, it } from 'vitest';
import { hesaplanacakAlanlar } from './useTeklifHesabi';

describe('hesaplanacakAlanlar', () => {
  it('form boşken ya da kalem yokken hesap istemez', () => {
    expect(hesaplanacakAlanlar(null)).toBeNull();
    expect(hesaplanacakAlanlar({ para_birimi: 'TRY' })).toBeNull();
    expect(hesaplanacakAlanlar({ para_birimi: 'TRY', kalemler: [] })).toBeNull();
    expect(hesaplanacakAlanlar({ kalemler: [{ urun_kodu: 'URN-0001', miktar: 1 }] })).toBeNull();
  });

  it('ürünü seçilmemiş ve miktarı geçersiz kalemi ayıklar', () => {
    expect(
      hesaplanacakAlanlar({
        para_birimi: 'USD',
        gecerlilik_tarihi: '2026-12-01',
        kalemler: [
          { urun_kodu: 'URN-0002', miktar: 2, iskonto_yuzdesi: 10 },
          { miktar: 1 },
          { urun_kodu: 'URN-0001', miktar: 0 },
          { urun_kodu: 'URN-0001', miktar: 1.5 },
          null,
        ],
      }),
    ).toEqual({
      para_birimi: 'USD',
      kalemler: [{ urun_kodu: 'URN-0002', miktar: 2, iskonto_yuzdesi: 10 }],
    });
  });

  it('fiyatın nasıl gösterileceğini de gönderir', () => {
    const kalemler = [{ urun_kodu: 'URN-0002', miktar: 1, kapsam: 'Aylık, 100 kullanıcı' }];
    const alanlar = { sunum: 'secenek', para_birimi: 'TRY', kalemler };
    expect(hesaplanacakAlanlar({ ...alanlar, kosullar: 'x' })).toEqual(alanlar);
  });
});
