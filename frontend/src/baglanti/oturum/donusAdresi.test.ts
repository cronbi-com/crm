import { afterEach, describe, expect, it } from 'vitest';
import {
  DONUS_ADRESI_ANAHTARI,
  donusAdresiniAl,
  donusAdresiniKaydet,
  donusAdresiniOku,
  guvenliDonusAdresi,
} from './donusAdresi';

afterEach(() => {
  window.sessionStorage.clear();
});

describe('guvenliDonusAdresi', () => {
  it.each(['/hakedis/2026-11', '/ag?tur=cozum-ortagi', '/', '/yonetim#kararlar'])(
    'accepts the same-site path %s',
    (adres) => {
      expect(guvenliDonusAdresi(adres)).toBe(adres);
    },
  );

  it.each([
    'https://kotu.ornek.test/',
    '//kotu.ornek.test',
    '/\\kotu.ornek.test',
    'javascript:alert(1)',
    'hakedis',
    '',
    42,
    null,
    undefined,
  ])('rejects %s', (adres) => {
    expect(guvenliDonusAdresi(adres)).toBeNull();
  });

  it('rejects the login path so the user never loops back to it', () => {
    expect(guvenliDonusAdresi('/giris')).toBeNull();
    expect(guvenliDonusAdresi('/giris?donus=/ag')).toBeNull();
  });
});

describe('donusAdresi store', () => {
  it('keeps the address in session storage and reads it once', () => {
    donusAdresiniKaydet('/hakedis/2026-11?tur=x');
    expect(window.sessionStorage.getItem(DONUS_ADRESI_ANAHTARI)).toBe('/hakedis/2026-11?tur=x');
    expect(donusAdresiniOku()).toBe('/hakedis/2026-11?tur=x');
    expect(donusAdresiniOku()).toBe('/hakedis/2026-11?tur=x');
    expect(donusAdresiniAl()).toBe('/hakedis/2026-11?tur=x');
    expect(donusAdresiniAl()).toBeNull();
  });

  it('does not store an unsafe or login address', () => {
    donusAdresiniKaydet('https://kotu.ornek.test/');
    donusAdresiniKaydet('/giris');
    expect(donusAdresiniAl()).toBeNull();
  });

  it('ignores an unsafe value that someone wrote into storage', () => {
    window.sessionStorage.setItem(DONUS_ADRESI_ANAHTARI, '//kotu.ornek.test');
    expect(donusAdresiniAl()).toBeNull();
  });
});
