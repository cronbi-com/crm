import { describe, expect, it } from 'vitest';
import i18n from 'i18next';
import { sayfalariAra } from './sayfaArama';

/** Kabul cümlesi: "Ara" kipi sayfaları Türkçe adıyla bulur. Ortak yönetim sayfalarını görmez. */
const cevir = (anahtar: string) => i18n.t(anahtar);

describe('sayfalariAra', () => {
  it('boş aramada sonuç vermez', () => {
    expect(sayfalariAra('  ', { personel: true, ay: '2026-11', cevir })).toEqual([]);
  });

  it('büyük harf ve Türkçe harf farkını yok sayar', () => {
    const sonuc = sayfalariAra('ODEME', { personel: false, ay: '2026-11', cevir });
    expect(sonuc.map((s) => s.yol)).toContain('/odemeler');
  });

  it('ay parametresini seçili ayla doldurur', () => {
    const sonuc = sayfalariAra('kapanış', { personel: true, ay: '2026-10', cevir });
    expect(sonuc.map((s) => s.yol)).toContain('/yonetim/ay-kapanisi/2026-10');
  });

  it('ortak yönetim sayfalarını görmez', () => {
    const sonuc = sayfalariAra('kapanış', { personel: false, ay: '2026-11', cevir });
    expect(sonuc.some((s) => s.yol.startsWith('/yonetim'))).toBe(false);
  });

  it('eski adıyla aranan "Genel özet" sayfasını bulur', () => {
    for (const aranan of ['dashboard', 'genel özet']) {
      const sonuc = sayfalariAra(aranan, { personel: false, ay: '2026-11', cevir });
      expect(sonuc.map((s) => [s.baslik, s.yol])).toContainEqual(['Genel özet', '/dashboard']);
    }
  });

  it('başka parametre isteyen ve giriş gerektirmeyen sayfaları vermez', () => {
    const sonuc = sayfalariAra('a', { personel: true, ay: '2026-11', cevir });
    expect(sonuc.every((s) => !s.yol.includes('$'))).toBe(true);
    expect(sonuc.some((s) => s.yol === '/giris')).toBe(false);
  });
});
