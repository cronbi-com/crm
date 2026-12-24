import { afterEach, describe, expect, it, vi } from 'vitest';
import { azHareketMi, hareketSuresi } from './hareket';
import { hareket } from './tokenlar';

function azHareketiAyarla(istenir: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (sorgu: string) =>
      ({
        matches: istenir && sorgu.includes('prefers-reduced-motion'),
        media: sorgu,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('hareketSuresi', () => {
  it('normal durumda token süresini verir', () => {
    azHareketiAyarla(false);
    expect(azHareketMi()).toBe(false);
    expect(hareketSuresi('ortaAcilis')).toBe(hareket.sure.ortaAcilis);
    expect(hareketSuresi('uzunKapanis')).toBe(hareket.sure.uzunKapanis);
  });

  it('az hareket tercihinde her süre sıfırdır', () => {
    azHareketiAyarla(true);
    expect(azHareketMi()).toBe(true);
    for (const ad of Object.keys(hareket.sure) as (keyof typeof hareket.sure)[]) {
      expect(hareketSuresi(ad)).toBe(0);
    }
  });
});
