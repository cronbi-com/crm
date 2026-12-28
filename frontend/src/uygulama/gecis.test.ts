import { describe, expect, it } from 'vitest';
import { gecisHedefi } from './gecis';

const SUNUCU = 'https://sunucu.ornek.test';

describe('gecisHedefi', () => {
  it('parola anahtarını sunucuya gitmeyen bölüme taşır', () => {
    expect(gecisHedefi('/gecis', '#/update-password?key=abc&password_expired=true', SUNUCU)).toBe(
      `${SUNUCU}/update-password#key=abc&password_expired=true`,
    );
  });

  it('projenin kodunu sunucunun okuduğu bölümde bırakır', () => {
    expect(gecisHedefi('/gecis', '#/update-password?proje=segika&key=abc', SUNUCU)).toBe(
      `${SUNUCU}/update-password?proje=segika#key=abc`,
    );
  });

  it('kısa yöntem yolunu açar', () => {
    expect(gecisHedefi('/gecis', '#/islem/www.login.login_via_key?key=abc', SUNUCU)).toBe(
      `${SUNUCU}/api/method/frappe.www.login.login_via_key?key=abc`,
    );
  });

  it.each([
    '',
    '#',
    '#//kotu.test/a',
    '#/\\kotu.test',
    '#https://kotu.test',
    '#javascript:alert(1)',
  ])('başka siteye geçmez: %s', (parca) => {
    expect(gecisHedefi('/gecis', parca, SUNUCU)).toBeNull();
  });

  it('öteki sayfalara karışmaz', () => {
    expect(gecisHedefi('/giris', '#/update-password?key=abc', SUNUCU)).toBeNull();
    expect(gecisHedefi('/gecis', '#/update-password?key=abc', '')).toBeNull();
  });
});
