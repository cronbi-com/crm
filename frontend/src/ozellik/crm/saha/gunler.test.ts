import { describe, expect, it } from 'vitest';
import { gunKutulari, randevuCumlesi, saatEki, yakinSaatler } from './gunler';

describe('randevu günleri ve cümlesi', () => {
  it('kutular bugünden başlar ve ay sonunu geçer', () => {
    const kutular = gunKutulari('2026-12-30', 4);
    expect(kutular.map((k) => k.tarih)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(kutular[2]).toMatchObject({ gun: '1 Ocak', gunAdi: 'Cuma', sira: 2 });
  });

  it('cümle günü, saati ve işi söyler', () => {
    expect(randevuCumlesi('2026-12-28', '10:30', 'ziyaret')).toBe(
      "28 Aralık 2026 Pazartesi günü saat 10.30'da ziyaret.",
    );
  });

  it.each([
    ['08:00', 'de'],
    ['09:00', 'da'],
    ['10:00', 'da'],
    ['11:00', 'de'],
    ['13:00', 'te'],
    ['16:00', 'da'],
    ['20:00', 'de'],
    ['17:30', 'da'],
    ['17:45', 'te'],
  ])('%s saatinin eki %s olur', (saat, ek) => {
    expect(saatEki(saat)).toBe(ek);
  });

  it('dolan saate en yakın boş saatleri saat sırasıyla verir', () => {
    expect(yakinSaatler(['08:00', '10:00', '11:00', '11:30', '17:00'], '10:30')).toEqual([
      '10:00',
      '11:00',
      '11:30',
    ]);
  });
});
