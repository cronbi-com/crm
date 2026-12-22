import { beforeEach, describe, expect, it } from 'vitest';
import { konusmaDeposu } from './konusmaDeposu';

/**
 * Kabul cümlesi: Konuşma listesi sayfa değişince kaybolmaz.
 * Liste oturuma aittir. Oturum değişince liste silinir.
 */
describe('konusmaDeposu', () => {
  beforeEach(() => konusmaDeposu.sifirla());

  it('boş bir konuşmayla başlar ve kip "sor" olur', () => {
    const d = konusmaDeposu.durum();
    expect(d.konusmalar).toHaveLength(1);
    expect(d.kip).toBe('sor');
    expect(d.aktif).toBe(d.konusmalar[0]?.kimlik);
  });

  it('konuşma listesini ve etkin konuşmayı yazar', () => {
    konusmaDeposu.kaydet({
      konusmalar: [
        { kimlik: 'a', no: 1, baslik: 'İlk soru' },
        { kimlik: 'b', no: 2 },
      ],
      aktif: 'b',
    });
    const d = konusmaDeposu.durum();
    expect(d.konusmalar.map((k) => k.kimlik)).toEqual(['a', 'b']);
    expect(d.aktif).toBe('b');
  });

  it('kipi değiştirir', () => {
    konusmaDeposu.kipSec('ara');
    expect(konusmaDeposu.durum().kip).toBe('ara');
  });

  it('oturum değişince konuşmaları siler', () => {
    konusmaDeposu.oturumAyarla('murat|istoc|sahip');
    konusmaDeposu.kaydet({
      konusmalar: [{ kimlik: 'a', no: 1, baslik: 'Gizli soru' }],
      aktif: 'a',
    });
    konusmaDeposu.oturumAyarla('ayse|istoc|ortak');
    const d = konusmaDeposu.durum();
    expect(d.oturum).toBe('ayse|istoc|ortak');
    expect(d.konusmalar).toHaveLength(1);
    expect(JSON.stringify(d)).not.toContain('Gizli soru');
  });

  it('aynı oturumda konuşmaları korur', () => {
    konusmaDeposu.oturumAyarla('murat|istoc|sahip');
    konusmaDeposu.kaydet({ konusmalar: [{ kimlik: 'a', no: 1, baslik: 'Soru' }], aktif: 'a' });
    konusmaDeposu.oturumAyarla('murat|istoc|sahip');
    expect(konusmaDeposu.durum().konusmalar[0]?.baslik).toBe('Soru');
  });
});
