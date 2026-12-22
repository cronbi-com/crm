import { describe, expect, it } from 'vitest';
import { kodOzeti, rastgeleMetin } from './pkce';

describe('pkce', () => {
  it('matches the RFC 7636 appendix B example', async () => {
    await expect(kodOzeti('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('makes url-safe random text of the expected length', () => {
    const metin = rastgeleMetin(32);
    expect(metin).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rastgeleMetin(32)).not.toBe(metin);
  });
});
