import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ayKapanislariniSifirla } from '@/baglanti/api/mock/yonetim';
import { useKararlar } from './useKararlar';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ayKapanislariniSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function sarmalayici() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Sarmal({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
  };
}

describe('useKararlar', () => {
  it('Sahip kapanış kararını ilk sırada ve seçeneksiz görür', async () => {
    const { result } = renderHook(() => useKararlar(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const [ilk] = result.current.kartlar;
    expect(ilk?.tur).toBe('ay_kapanisi');
    expect(ilk?.eylem).toBe('kapanis');
    expect(ilk?.tutarCumlesi).toMatch(/₺/);
    expect(ilk?.tutarCumlesi).not.toContain('{{tutar}}');
    expect(ilk?.baglanti.to).toBe('/yonetim/ay-kapanisi/2026-10');
    expect(result.current.bekleyenSayisi).toBe(4);
    const k2 = result.current.kartlar.find((k) => k.no === 'K-0002');
    expect(k2?.eylem).toBe('sec');
    expect(k2?.kartDurumu).toBe('bekliyor');
  });

  it('Sahip K-0002 kararını onaylayınca karar verilmiş olur ve sayı düşer', async () => {
    const { result } = renderHook(() => useKararlar(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    await act(async () => {
      await result.current.sec('K-0002', 'onayla');
    });
    await waitFor(() => expect(result.current.bekleyenSayisi).toBe(3));
    const k2 = result.current.kartlar.find((k) => k.no === 'K-0002');
    expect(k2?.eylem).toBe('onaylandi');
    expect(k2?.kartDurumu).toBe('tamamlandi');
    expect(result.current.sonSecim).toBe('onayla');
    expect(result.current.secimHatasi).toBeNull();
  });

  it('verilmiş kararı yeniden seçmek sunucu mesajını gösterir', async () => {
    const { result } = renderHook(() => useKararlar(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    await act(async () => {
      await result.current.sec('K-0003', 'reddet');
    });
    await act(async () => {
      await result.current.sec('K-0003', 'onayla');
    });
    expect(result.current.secimHatasi).toBe('Bu karar daha önce verildi.');
  });

  it('muhasebe seçenek görmez, kararı Sahip verir', async () => {
    ornekRolSec('muhasebe');
    const { result } = renderHook(() => useKararlar(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.kartlar.some((k) => k.eylem === 'sec')).toBe(false);
    expect(result.current.kartlar.find((k) => k.no === 'K-0002')?.eylem).toBe('sahipVerir');
  });

  it('adresteki sorguyu arama parametresine çevirir', async () => {
    const { result } = renderHook(() => useKararlar(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const k2 = result.current.kartlar.find((k) => k.no === 'K-0002');
    expect(k2?.baglanti).toEqual({ to: '/yonetim/senaryolar/S-0001', search: {} });
  });

  it('ortak rolü yetkiYok durumuna düşer', async () => {
    ornekRolSec('ortak');
    const { result } = renderHook(() => useKararlar(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('yetkiYok'));
  });
});
