import { describe, expect, it } from 'vitest';
import { baglamKur, kapsamCipleri } from './kapsam';

/** Kabul cümlesi: Kapsam düğmeleri sayfa, ay ve ortağı gösterir. Kapatılan düğme soruya gitmez. */
describe('kapsam', () => {
  const cipler = kapsamCipleri({
    ekranKimligi: 'hakedis-ay',
    ekranAdi: 'Ay hakedişi',
    ay: '2026-11',
    ortakKodu: 'istoc-cozum-05',
    ortakAdi: 'Seda Özdemir',
  });

  it('üç düğme kurar ve ortağın kodu yerine adını yazar', () => {
    expect(cipler.map((c) => [c.tur, c.ad])).toEqual([
      ['sayfa', 'Ay hakedişi'],
      ['ay', 'Kasım 2026'],
      ['ortak', 'Seda Özdemir'],
    ]);
  });

  it('ortak yoksa ortak düğmesi olmaz', () => {
    const iki = kapsamCipleri({ ekranKimligi: 'bugun', ekranAdi: 'Bugün', ay: '2026-11' });
    expect(iki.map((c) => c.tur)).toEqual(['sayfa', 'ay']);
  });

  it('açık düğmeler bağlama girer', () => {
    expect(baglamKur(cipler, new Set())).toEqual({
      ekranKimligi: 'hakedis-ay',
      ay: '2026-11',
      ortakKodu: 'istoc-cozum-05',
    });
  });

  it('kapalı düğmeler bağlama girmez', () => {
    expect(baglamKur(cipler, new Set(['sayfa', 'ortak']))).toEqual({
      ekranKimligi: 'genel',
      ay: '2026-11',
    });
  });
});
