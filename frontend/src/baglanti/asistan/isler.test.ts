// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi } from '../api/istemci';
import { sunucu } from '../api/mock/sunucu';
import { ornekRolSec } from '../api/mock/oturumSecimi';
import { oturumDurumunuSifirla, oturumuKapat } from '../api/mock/oturumDurumu';
import { calismaIsleriniGetir, calismaIsiMi } from './isler';

/** Kabul cümlesi: Süren işler sunucudan durumlarıyla gelir. Biçimi bozuk kayıt atılır. */
const KOK = 'http://localhost/api/v1';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('süren işler istemcisi', () => {
  it('sahip için dört işi getirir', async () => {
    const isler = await calismaIsleriniGetir(KOK);
    expect(isler.map((i) => i.kod)).toEqual([
      'ay-kapanisi-2026-11',
      'senaryo-S-0001',
      'aktarim-2026-10',
      'ay-kapanisi-2026-10',
    ]);
  });

  it('oturum yoksa ApiHatasi fırlatır', async () => {
    oturumuKapat();
    await expect(calismaIsleriniGetir(KOK)).rejects.toBeInstanceOf(ApiHatasi);
  });

  it('biçimi bozuk kaydı tanımaz', () => {
    expect(calismaIsiMi({ kod: 'x' })).toBe(false);
    expect(
      calismaIsiMi({
        kod: 'x',
        tur: 'senaryo',
        baslik: 'b',
        durum: 'uyuyor',
        durum_cumlesi: 'c',
        baslangic: null,
        bitis: null,
        adres: '/',
      }),
    ).toBe(false);
  });
});
