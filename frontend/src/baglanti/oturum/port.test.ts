import { describe, expect, it } from 'vitest';
import { YONETIM_ROLLERI, yonetimRoluMu } from './port';

describe('yonetimRoluMu', () => {
  it('accepts only management roles', () => {
    expect(YONETIM_ROLLERI).toEqual(['sahip', 'muhasebe', 'operasyon', 'destek']);
    expect(yonetimRoluMu('sahip')).toBe(true);
    expect(yonetimRoluMu('muhasebe')).toBe(true);
    expect(yonetimRoluMu('operasyon')).toBe(true);
    expect(yonetimRoluMu('ag-lideri')).toBe(false);
    expect(yonetimRoluMu('ortak')).toBe(false);
  });
});
