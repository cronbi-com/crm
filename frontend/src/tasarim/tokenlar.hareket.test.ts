import { describe, expect, it } from 'vitest';
import { hareket } from './tokenlar';

/**
 * Hareket ölçeği. Sayılar `docs/tasarim/HAREKET.md` dosyasındaki kurallardan gelir.
 * Durum değişimi 100 ile 220 milisaniye arasında kalır. Böylece hareket işi yavaşlatmaz.
 */
describe('hareket tokenları', () => {
  it('varsayılan eğri simetrik easeInOut Cubic eğrisidir', () => {
    expect(hareket.egri.varsayilan).toBe('cubic-bezier(.65, 0, .35, 1)');
    expect(hareket.egri.guclu).toBe('cubic-bezier(.76, 0, .24, 1)');
  });

  it('bütün süreler pozitiftir ve 100 ile 220 milisaniye arasındadır', () => {
    for (const [ad, sure] of Object.entries(hareket.sure)) {
      expect(sure, ad).toBeGreaterThanOrEqual(100);
      expect(sure, ad).toBeLessThanOrEqual(220);
    }
  });

  it('her açılışın bir kapanışı vardır ve kapanış açılıştan uzun değildir', () => {
    const adlar = Object.keys(hareket.sure);
    for (const ad of adlar.filter((a) => a.endsWith('Acilis'))) {
      const kapanis = ad.replace('Acilis', 'Kapanis') as keyof typeof hareket.sure;
      expect(adlar, ad).toContain(kapanis);
      expect(hareket.sure[kapanis]).toBeLessThanOrEqual(
        hareket.sure[ad as keyof typeof hareket.sure],
      );
    }
  });

  it('eski yavaş sahne süreleri yoktur', () => {
    expect(Object.keys(hareket.sure)).toEqual([
      'kisaAcilis',
      'kisaKapanis',
      'ortaAcilis',
      'ortaKapanis',
      'uzunAcilis',
      'uzunKapanis',
    ]);
  });

  it('iskelet gecikmesi en uzun hareketten uzundur ve giriş yolu küçüktür', () => {
    expect(hareket.gecikme.yukleniyor).toBeGreaterThan(hareket.sure.uzunAcilis);
    expect(hareket.mesafe.giris).toBeLessThanOrEqual(12);
  });

  it('yerinde değişen içerik ilk karede okunur', () => {
    expect(hareket.saydamlik.giris).toBeGreaterThanOrEqual(0.3);
    expect(hareket.saydamlik.giris).toBeLessThan(1);
  });
});
