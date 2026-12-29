/**
 * Kabul cümlesi: Uzun değerin kısa hâli eski ve yeni metnin farkını gösterir.
 */
import { describe, expect, it } from 'vitest';
import { degerOzeti } from './degerOzeti';

const UZUN = 'Müşteri fiyatı sordu ve yeniden aranmak istedi. '.repeat(20).trim();

describe('degerOzeti', () => {
  it('kısa değerlerde özet yoktur', () => {
    expect(degerOzeti('0532 000 00 01', '0532 000 00 02')).toBeNull();
    expect(degerOzeti(null, 'Arayın.')).toBeNull();
  });

  it('fark sondaysa özet farkın olduğu yerden başlar', () => {
    const ozet = degerOzeti(`${UZUN} Salı arayın.`, `${UZUN} Cuma arayın.`);
    expect(ozet?.eski).toMatch(/^… .*Salı arayın\.$/);
    expect(ozet?.yeni).toMatch(/^… .*Cuma arayın\.$/);
  });

  it('metnin sonu silindiyse iki özet aynı görünmez', () => {
    const ozet = degerOzeti(`${UZUN} Salı arayın.`, UZUN);
    expect(ozet?.eski).toContain('Salı arayın.');
    expect(ozet?.yeni).not.toBe(ozet?.eski);
    expect(ozet?.yeni).toBe(degerOzeti(`${UZUN} Salı arayın.`, UZUN)?.yeni);
  });

  it('fark boşluksuz uzun bir yazının ortasındaysa da görünür', () => {
    const ozet = degerOzeti(`${'a'.repeat(500)}X${'b'.repeat(300)}`, 'a'.repeat(500) + 'Y');
    expect(ozet?.eski).toContain('X');
    expect(ozet?.yeni).toContain('Y');
    expect(ozet?.eski?.length).toBeLessThanOrEqual(110);
  });

  it('yazılan değer silindiyse öteki değer boş kalır', () => {
    expect(degerOzeti(UZUN, null)).toEqual({
      eski: expect.stringMatching(/^Müşteri .* …$/) as string,
      yeni: null,
    });
  });

  it('çok satırlı değeri tek satıra toplar', () => {
    const kalemler = Array.from({ length: 8 }, (_, i) => `${i + 1} adet ürün`).join('\n');
    expect(degerOzeti(kalemler, 'Tek satır')?.eski).not.toContain('\n');
  });
});
