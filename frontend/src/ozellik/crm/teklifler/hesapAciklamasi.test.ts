/**
 * Kabul cümlesi: Teklif ekranı "döviz kuru örnek değerdir" cümlesini yalnız örnek veriyle çalışırken
 * gösterir. Canlı sitede kuru backend verir ve bu cümle yazmaz.
 */
import { describe, expect, it } from 'vitest';
import { hesapAciklamalari } from './hesapAciklamasi';

const t = (anahtar: string) => anahtar;

describe('hesapAciklamalari', () => {
  it('örnek veriyle çalışırken kurun örnek olduğunu da söyler', () => {
    expect(hesapAciklamalari(t, true)).toEqual(['crm:teklif.hesapAciklama', 'crm:teklif.kurOrnek']);
  });

  it('canlı sitede yalnız tutarları kimin hesapladığını söyler', () => {
    expect(hesapAciklamalari(t, false)).toEqual(['crm:teklif.hesapAciklama']);
  });
});
