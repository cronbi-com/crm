import { describe, expect, it } from 'vitest';
import { haftaGunluTarih, kurussuzTutarMetni } from './bicim';

describe('örnek API biçim yardımcıları', () => {
  it('tarihi gün adıyla yazar', () => {
    expect(haftaGunluTarih('2024-05-08')).toBe('8 Mayıs 2024 Çarşamba');
    expect(haftaGunluTarih('2026-11-30')).toBe('30 Kasım 2026 Pazartesi');
  });

  it('tam tutarı kuruşsuz, kuruşlu tutarı iki haneyle yazar', () => {
    expect(kurussuzTutarMetni(30000)).toBe('30.000 ₺');
    expect(kurussuzTutarMetni(3310.3)).toBe('3.310,30 ₺');
  });
});
