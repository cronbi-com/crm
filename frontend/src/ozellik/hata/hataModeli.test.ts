import { describe, expect, it } from 'vitest';
import { hataTuru } from './hataModeli';

describe('hataTuru', () => {
  it.each([
    ['hata-403', true, 'yetki-yok'],
    ['hata-404', true, 'bulunamadi'],
    ['hata-500', true, 'sorun'],
    ['hata-cevrimdisi', true, 'cevrimdisi'],
    ['bilinmeyen', true, 'bulunamadi'],
  ])('%s while online is %s', (kimlik, cevrimici, tur) => {
    expect(hataTuru(kimlik, cevrimici)).toBe(tur);
  });

  it('shows the offline page instead of the server error when the device is offline', () => {
    expect(hataTuru('hata-500', false)).toBe('cevrimdisi');
  });

  it('keeps 403 and 404 as they are when offline', () => {
    expect(hataTuru('hata-403', false)).toBe('yetki-yok');
    expect(hataTuru('hata-404', false)).toBe('bulunamadi');
  });
});
