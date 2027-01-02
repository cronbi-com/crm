/**
 * Kabul cümlesi: Yazma işi sunucunun cevabıyla biter, ekranın yenilenmesini beklemez.
 * Teklif okuması yeniden denemeyle birlikte en çok 30 saniye sürer.
 */
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getiriciAyarla } from '@/baglanti/api/istemci';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ISTEK_SURESI_MS, sureDolduMu } from '@/baglanti/saha/istekler';
import { useGorevEkle } from '@/uygulama/hooks/useGorevYazma';
import { teklifleriOku, useAdayDurumSec, useAdayDurumTasi, useGorusmeEkle } from './sorgular';

beforeAll(() => {
  ornekRolSec('sahip');
  sunucu.listen();
});
afterEach(() => {
  sunucu.resetHandlers();
  getiriciAyarla(null);
  crmSifirla();
});
afterAll(() => sunucu.close());

describe('kaydın yazmaları', () => {
  it.each([
    ['durum grubu', useAdayDurumSec],
    ['genel durum', useAdayDurumTasi],
    ['görüşme ekleme', useGorusmeEkle],
    ['görev ekleme', useGorevEkle],
  ] as const)('%s: okumalar yolda kalsa da biter', async (_ad, kanca) => {
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => {
        useQuery({
          queryKey: ['crm', 'yolda'],
          queryFn: () => new Promise<never>(() => undefined),
        });
        return kanca();
      },
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={istemci}>{children}</QueryClientProvider>
        ),
      },
    );
    const cevap = { aday: { kod: 'ADY-0001', surum: '2' } };
    sunucu.use(
      http.post('*/api/v1/crm/adaylar/:kod/durum', () => HttpResponse.json(cevap)),
      http.patch('*/api/v1/crm/adaylar/:kod', () => HttpResponse.json(cevap)),
      http.post('*/api/v1/crm/hareketler', () => HttpResponse.json(cevap)),
      http.post('*/api/v1/crm/gorevler', () => HttpResponse.json(cevap)),
    );
    act(() => result.current.mutate({ kod: 'ADY-0001', surum: '1' } as never));
    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 3_000 });
  });
});

describe('teklif okuması', () => {
  it('ilk deneme geç hata verse de toplam 30 saniyede biter', async () => {
    vi.useFakeTimers();
    try {
      let deneme = 0;
      getiriciAyarla((istek) => {
        deneme += 1;
        return new Promise((cozul, reddet) => {
          istek.signal.addEventListener('abort', () =>
            reddet(new DOMException('kesildi', 'AbortError')),
          );
          if (deneme === 1)
            setTimeout(() => cozul(new Response('{}', { status: 500 })), ISTEK_SURESI_MS - 5_000);
        });
      });
      const sonuc = teklifleriOku('FRS-0001').catch((h: unknown) => h);
      await vi.advanceTimersByTimeAsync(ISTEK_SURESI_MS - 1_000);
      expect(deneme).toBe(2);
      let bitti = false;
      void sonuc.then(() => {
        bitti = true;
      });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(bitti).toBe(true);
      expect(sureDolduMu(await sonuc)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
