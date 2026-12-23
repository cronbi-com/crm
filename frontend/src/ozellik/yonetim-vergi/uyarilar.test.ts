/**
 * Kabul cümlesi: Vergi ekranı "bu oranlar örnek veridir" cümlesini yalnız örnek veriyle çalışırken
 * gösterir. Canlı sitede bu cümle yazmaz. Mali müşavir uyarısı her zaman yazar.
 */
import { describe, expect, it } from 'vitest';
import { vergiUyarilari } from './uyarilar';

const t = (anahtar: string) => anahtar;

describe('vergiUyarilari', () => {
  it('örnek veriyle çalışırken iki cümleyi de verir', () => {
    expect(vergiUyarilari(t, true)).toEqual([
      'yonetim-vergi:uyari.onay',
      'yonetim-vergi:uyari.ornek',
    ]);
  });

  it('canlı sitede örnek veri cümlesini vermez', () => {
    expect(vergiUyarilari(t, false)).toEqual(['yonetim-vergi:uyari.onay']);
  });
});
