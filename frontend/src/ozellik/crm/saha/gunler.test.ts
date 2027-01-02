import { describe, expect, it } from 'vitest';
import { gunKutulari, isGunu, randevuCumlesi, takipGunleri, saatEki, yakinSaatler } from './gunler';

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

describe('tek dokunuşluk takip günleri', () => {
  it('hafta sonu olan gün sonraki pazartesiye geçer', () => {
    expect(isGunu('2026-11-20')).toBe('2026-11-20');
    expect(isGunu('2026-11-21')).toBe('2026-11-23');
    expect(isGunu('2026-11-22')).toBe('2026-11-23');
  });

  it('yarın iş günüyse adı “yarin” olur, haftaya aynı gündür', () => {
    expect(takipGunleri('2026-11-18', '2026-11-19')).toEqual([
      { kimlik: 'yarin', tarih: '2026-11-19', gun: '19 Kasım', gunAdi: 'Perşembe' },
      { kimlik: 'haftaya', tarih: '2026-11-25', gun: '25 Kasım', gunAdi: 'Çarşamba' },
    ]);
  });

  it('cuma günü “yarın” yazmaz, sonraki iş gününün adını yazar', () => {
    expect(takipGunleri('2026-11-20', '2026-11-23')[0]).toEqual({
      kimlik: 'is-gunu',
      tarih: '2026-11-23',
      gun: '23 Kasım',
      gunAdi: 'Pazartesi',
    });
  });

  it('cumartesi günü iki düğme aynı günü göstermez', () => {
    expect(takipGunleri('2026-11-21', '2026-11-23').map((g) => g.tarih)).toEqual([
      '2026-11-23',
      '2026-11-30',
    ]);
  });
});
