import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { genislikAyarla, matchMediaKur } from '@/test/matchMediaTaklidi';
import { useYerlesim } from './useYerlesim';

describe('useYerlesim', () => {
  it('1024 pikselin altında telefon döner', () => {
    matchMediaKur(1023);
    const { result } = renderHook(() => useYerlesim());
    expect(result.current).toBe('telefon');
  });

  it('1024 piksel ve üstünde masaüstü döner', () => {
    matchMediaKur(1024);
    const { result } = renderHook(() => useYerlesim());
    expect(result.current).toBe('masaustu');
  });

  it('pencere boyutu değişince güncellenir', () => {
    matchMediaKur(320);
    const { result } = renderHook(() => useYerlesim());
    expect(result.current).toBe('telefon');
    act(() => genislikAyarla(1440));
    expect(result.current).toBe('masaustu');
    act(() => genislikAyarla(375));
    expect(result.current).toBe('telefon');
  });
});
