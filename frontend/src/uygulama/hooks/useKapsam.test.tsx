import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ayListesi, KapsamSaglayici, useKapsam } from './useKapsam';

function sarmala({ children }: { children: ReactNode }) {
  return <KapsamSaglayici>{children}</KapsamSaglayici>;
}

describe('ayListesi', () => {
  it('günün ayından geriye altı ay verir ve yıl başını geçer', () => {
    expect(ayListesi(new Date('2027-02-10T09:00:00Z'))).toEqual([
      '2027-02',
      '2027-01',
      '2026-12',
      '2026-11',
      '2026-10',
      '2026-09',
    ]);
  });

  it('ayı Türkiye saatine göre okur', () => {
    expect(ayListesi(new Date('2026-12-31T21:30:00Z'))[0]).toBe('2027-01');
  });
});

describe('useKapsam', () => {
  it('varsayılan ay listenin ilk ayıdır', () => {
    const { result } = renderHook(() => useKapsam(), { wrapper: sarmala });
    expect(result.current.aylar.length).toBeGreaterThan(0);
    expect(result.current.ay).toBe(result.current.aylar[0]);
    expect(result.current.ay).toMatch(/^\d{4}-\d{2}$/);
  });

  it('seçilen ayı saklar', () => {
    const { result } = renderHook(() => useKapsam(), { wrapper: sarmala });
    const ikinci = result.current.aylar[1];
    act(() => result.current.aySec(ikinci));
    expect(result.current.ay).toBe(ikinci);
  });

  it('sağlayıcı olmadan da varsayılan ayı döner', () => {
    const { result } = renderHook(() => useKapsam());
    expect(result.current.ay).toBe(result.current.aylar[0]);
  });
});
