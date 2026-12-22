/**
 * Kabul cümlesi:
 * Kullanıcı kime soracağını, sık sorulan soruların numaralı cevaplarını
 * ve iletişim yollarını bir bakışta görür.
 */
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ADRESLER } from '@/uygulama/adresler';
import { useYardim } from './useYardim';

const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

describe('useYardim', () => {
  it('kime sorulacağını kısa cevapla verir', () => {
    const { result } = renderHook(() => useYardim());
    expect(result.current.cevap.ana).toMatch(/muhasebe/i);
    expect(result.current.cevap.ek).toMatch(/operasyon/i);
  });

  it('üç konu kişisi verir ve yalnız biri ana eylemdir', () => {
    const { result } = renderHook(() => useYardim());
    const { kisiler } = result.current;
    expect(kisiler).toHaveLength(3);
    expect(kisiler.filter((k) => k.ana)).toHaveLength(1);
    expect(kisiler[0]?.ana).toBe(true);
    expect(kisiler[0]?.eposta).toBe('muhasebe@ornek.test');
  });

  it('her kişinin e-posta adresi geçerlidir ve eylem yazısı fiille biter', () => {
    const { result } = renderHook(() => useYardim());
    for (const kisi of result.current.kisiler) {
      expect(kisi.eposta).toMatch(EPOSTA);
      expect(kisi.baglanti).toBe(`mailto:${kisi.eposta}`);
      expect(kisi.konu.length).toBeGreaterThan(0);
      expect(kisi.aciklama.length).toBeGreaterThan(0);
      expect(kisi.eylemEtiketi).toMatch(/yazın$/);
    }
  });

  it('beş ile yedi arasında soruyu sırayla numaralar', () => {
    const { result } = renderHook(() => useYardim());
    const { sorular } = result.current;
    expect(sorular.length).toBeGreaterThanOrEqual(5);
    expect(sorular.length).toBeLessThanOrEqual(7);
    sorular.forEach((soru, sira) => {
      expect(soru.numara).toBe(`${sira + 1}.`);
      expect(soru.soru).toMatch(/\?$/);
      expect(soru.cevap.length).toBeGreaterThan(0);
    });
    expect(sorular[0]?.baglanti?.yol).toBe('/odemeler');
  });

  it('her bağlantı gerçek bir adrese gider', () => {
    const { result } = renderHook(() => useYardim());
    const yollar = new Set(ADRESLER.map((a) => a.yol));
    const baglantilar = result.current.sorular.flatMap((s) => (s.baglanti ? [s.baglanti] : []));
    expect(baglantilar.length).toBeGreaterThanOrEqual(4);
    for (const baglanti of baglantilar) {
      expect(yollar.has(baglanti.yol), baglanti.yol).toBe(true);
      expect(baglanti.etiket.length).toBeGreaterThan(0);
    }
  });

  it('stopajı gündelik sözle açıklar', () => {
    const { result } = renderHook(() => useYardim());
    const stopaj = result.current.sorular.find((s) => /stopaj/i.test(s.soru));
    expect(stopaj?.cevap).toContain('devlete ödenen vergidir');
  });

  it('adreslerin örnek olduğunu söyler', () => {
    const { result } = renderHook(() => useYardim());
    expect(result.current.ornekNotu).toBe('Bu iletişim adresleri örnektir.');
  });
});
