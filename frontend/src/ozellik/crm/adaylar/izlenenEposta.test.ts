/** Kabul cümlesi: CRM e-postası açıkken adayın e-postası izlenen ekranda yazılır. Kapalıyken eski davranış kalır. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { izlenenEpostaAdresi } from './useAday';

const { adresEtkinMi } = vi.hoisted(() => ({ adresEtkinMi: vi.fn(() => true) }));
vi.mock('@/baglanti/kip', async (asil) => ({ ...(await asil<object>()), adresEtkinMi }));
afterEach(() => adresEtkinMi.mockReturnValue(true));

const aday = { kod: 'ADY-0001', durum: 'yeni', arama: null, eposta: 'a@ornek.test' } as never;
const degisik = (ek: object) => ({ ...(aday as object), ...ek }) as never;

describe('izlenenEpostaAdresi', () => {
  it('açıkken CRM ekranının adresini verir', () => {
    expect(izlenenEpostaAdresi(aday, true)).toBe('/crm/adaylar/ADY-0001/eposta');
  });

  it('süreci biten, aranmak istemeyen ya da adresi bozuk adayda bağlantı vermez', () => {
    for (const ek of [{ durum: 'kayip' }, { durum: 'donustu' }, { arama: 'aramayin' }]) {
      expect(izlenenEpostaAdresi(degisik(ek), true)).toBeNull();
    }
    expect(izlenenEpostaAdresi(degisik({ eposta: 'bozuk' }), true)).toBeNull();
    expect(izlenenEpostaAdresi(degisik({ eposta: null }), true)).toBeNull();
  });

  it('kapalıyken ya da yazma izni yokken karar vermez, mailto kalır', () => {
    expect(izlenenEpostaAdresi(aday, false)).toBeUndefined();
    adresEtkinMi.mockReturnValue(false);
    expect(izlenenEpostaAdresi(aday, true)).toBeUndefined();
  });
});
