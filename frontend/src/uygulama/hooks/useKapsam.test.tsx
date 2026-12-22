import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { KapsamSaglayici, useKapsam } from './useKapsam';

function sarmala({ children }: { children: ReactNode }) {
  return <KapsamSaglayici>{children}</KapsamSaglayici>;
}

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
