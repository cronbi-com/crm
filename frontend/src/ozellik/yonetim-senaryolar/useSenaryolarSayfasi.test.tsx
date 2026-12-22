/**
 * Kabul cümlesi: Sahip ve muhasebe senaryo listesini görür. Her satırda başlık, tür adı,
 * durum ve sunucunun sonuç cümlesi vardır. Liste boşsa boş durum gösterilir. Ortak rolü
 * sunucunun mesajıyla yasak durumunu görür.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useState, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { useSenaryolarSayfasi } from './useSenaryolarSayfasi';

function Sarmalayici({ children }: { children: ReactNode }) {
  const [istemci] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useSenaryolarSayfasi', () => {
  it('sahip için senaryoları tür adıyla listeler', async () => {
    const { result } = renderHook(() => useSenaryolarSayfasi(), { wrapper: Sarmalayici });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const g = result.current;
    if (g.durum !== 'hazir') throw new Error('hazır bekleniyordu');
    expect(g.sayi).toBe(g.satirlar.length);
    const ilk = g.satirlar.find((s) => s.no === 'S-0001');
    expect(ilk).toMatchObject({ baslik: 'Kadrolu uzman prim oranı', durum: 'tamamlandi' });
    expect(ilk?.ozetCumlesi).toMatch(/daha az prim ödenirdi/);
    await waitFor(() => {
      const son = result.current;
      expect(son.durum === 'hazir' ? son.satirlar[0]?.turAdi : null).toBe('Kadrolu uzman');
    });
  });

  it('muhasebe rolünde de listeyi verir', async () => {
    ornekRolSec('muhasebe');
    const { result } = renderHook(() => useSenaryolarSayfasi(), { wrapper: Sarmalayici });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
  });

  it('liste boşsa boş durumuna düşer', async () => {
    sunucu.use(http.get('*/api/v1/senaryolar', () => HttpResponse.json({ senaryolar: [] })));
    const { result } = renderHook(() => useSenaryolarSayfasi(), { wrapper: Sarmalayici });
    await waitFor(() => expect(result.current.durum).toBe('bos'));
  });

  it('ortak rolünde sunucunun mesajıyla yasak durumuna düşer', async () => {
    ornekRolSec('ortak');
    const { result } = renderHook(() => useSenaryolarSayfasi(), { wrapper: Sarmalayici });
    await waitFor(() => expect(result.current.durum).toBe('yasak'));
    const g = result.current;
    if (g.durum !== 'yasak') throw new Error('yasak bekleniyordu');
    expect(g.mesaj).toBe('Bu bilgiyi görme izniniz yok.');
  });
});
