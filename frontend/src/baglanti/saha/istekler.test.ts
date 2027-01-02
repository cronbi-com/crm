/** Kabul cümlesi: Cevap gelmeyen okuma sonsuza kadar beklemez. Ekran giderse okuma da kesilir. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISTEK_SURESI_MS, sureDolduMu, sureyeBagla } from './istekler';

const cevapsiz = (sinyal: AbortSignal) =>
  new Promise<never>((_cozul, reddet) => {
    sinyal.addEventListener('abort', () => reddet(sinyal.reason as Error));
  });

describe('süreye bağlanan okuma', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('süre dolunca kesilir', async () => {
    const sonuc = sureyeBagla(new AbortController().signal, cevapsiz).catch((h: unknown) => h);
    await vi.advanceTimersByTimeAsync(ISTEK_SURESI_MS);
    expect(sureDolduMu(await sonuc)).toBe(true);
  });

  it('ekran giderse hemen kesilir, cevap gelirse sayaç kalmaz', async () => {
    const ekran = new AbortController();
    const sonuc = sureyeBagla(ekran.signal, cevapsiz).catch((h: unknown) => h);
    ekran.abort();
    expect(sureDolduMu(await sonuc)).toBe(true);
    expect(await sureyeBagla(new AbortController().signal, () => Promise.resolve('geldi'))).toBe(
      'geldi',
    );
    expect(vi.getTimerCount()).toBe(0);
  });
});
