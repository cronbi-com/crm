import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  OTURUM_SURESI_MS,
  OturumPortuSaglayici,
  useCikisYap,
  useGirisYap,
  useOturum,
} from './hooks';
import type { Oturum, OturumPortu } from './port';

const ornekOturum: Oturum = {
  kullanici: { ad: 'Murat Bey', eposta: 'murat@ornek.com' },
  roller: ['sahip'],
  aktifRol: 'sahip',
  ortakKodu: null,
  proje: 'istoc',
};

function sahtePort(baslangic: Oturum | null): OturumPortu {
  return {
    mevcutOturum: vi.fn(() => Promise.resolve(baslangic)),
    girisYap: vi.fn(() => Promise.resolve(ornekOturum)),
    cikisYap: vi.fn(() => Promise.resolve()),
    csrfBelirteci: () => null,
  };
}

function sarmalayici(port: OturumPortu, istemci: QueryClient) {
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={istemci}>
        <OturumPortuSaglayici port={port}>{children}</OturumPortuSaglayici>
      </QueryClientProvider>
    );
  };
}

function yeniIstemci(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe('oturum hooks', () => {
  it('useOturum returns the session from the injected port', async () => {
    const port = sahtePort(ornekOturum);
    const { result } = renderHook(() => useOturum(), {
      wrapper: sarmalayici(port, yeniIstemci()),
    });
    expect(result.current.yukleniyor).toBe(true);
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.oturum).toEqual(ornekOturum);
    expect(result.current.hata).toBeNull();
  });

  it('useOturum returns null when nobody is signed in', async () => {
    const { result } = renderHook(() => useOturum(), {
      wrapper: sarmalayici(sahtePort(null), yeniIstemci()),
    });
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.oturum).toBeNull();
  });

  it('useOturum exposes the port error', async () => {
    const port = sahtePort(null);
    port.mevcutOturum = vi.fn(() => Promise.reject(new Error('bozuk')));
    const { result } = renderHook(() => useOturum(), {
      wrapper: sarmalayici(port, yeniIstemci()),
    });
    await waitFor(() => expect(result.current.hata).not.toBeNull());
    expect(result.current.oturum).toBeNull();
  });

  it('yanıt gelmeyen oturum okuması süre dolunca hata verir', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { result } = renderHook(() => useOturum(), {
        wrapper: sarmalayici(
          { ...sahtePort(null), mevcutOturum: () => new Promise(() => undefined) },
          yeniIstemci(),
        ),
      });
      await act(() => vi.advanceTimersByTimeAsync(OTURUM_SURESI_MS + 100));
      expect(result.current.hata).toMatchObject({ kod: 'oturum-baglanti-yok' });
      expect(result.current.yukleniyor).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('useGirisYap writes the session into the cache', async () => {
    const port = sahtePort(null);
    const istemci = yeniIstemci();
    const { result } = renderHook(() => useGirisYap(), { wrapper: sarmalayici(port, istemci) });
    await act(() => result.current.mutateAsync({ eposta: 'murat@ornek.com', parola: 'x' }));
    expect(port.girisYap).toHaveBeenCalledWith({ eposta: 'murat@ornek.com', parola: 'x' });
    expect(istemci.getQueryData(['oturum'])).toEqual(ornekOturum);
  });

  it('useGirisYap: girişten önce başlayan oturum okuması oturumu silmez', async () => {
    let eskiOkumaBitir: (deger: Oturum | null) => void = () => undefined;
    const port: OturumPortu = {
      ...sahtePort(null),
      mevcutOturum: vi.fn(
        () =>
          new Promise<Oturum | null>((coz) => {
            eskiOkumaBitir = coz;
          }),
      ),
    };
    const istemci = yeniIstemci();
    const { result } = renderHook(() => ({ oturum: useOturum(), giris: useGirisYap() }), {
      wrapper: sarmalayici(port, istemci),
    });
    await waitFor(() => expect(port.mevcutOturum).toHaveBeenCalled());
    await act(async () => {
      await result.current.giris.mutateAsync({ eposta: 'murat@ornek.com', parola: 'x' });
    });
    await act(async () => {
      eskiOkumaBitir(null);
      await Promise.resolve();
    });
    expect(istemci.getQueryData(['oturum'])).toEqual(ornekOturum);
    await waitFor(() => expect(result.current.oturum.oturum).toEqual(ornekOturum));
  });

  it('useCikisYap clears the session and other queries', async () => {
    const port = sahtePort(ornekOturum);
    const istemci = yeniIstemci();
    istemci.setQueryData(['oturum'], ornekOturum);
    istemci.setQueryData(['hakedis', '2026-11'], { tutar: 10 });
    const { result } = renderHook(() => useCikisYap(), { wrapper: sarmalayici(port, istemci) });
    await act(() => result.current.mutateAsync());
    expect(port.cikisYap).toHaveBeenCalled();
    expect(istemci.getQueryData(['oturum'])).toBeNull();
    expect(istemci.getQueryData(['hakedis', '2026-11'])).toBeUndefined();
  });
});
